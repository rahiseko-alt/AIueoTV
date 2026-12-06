import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { recordAdminAuditLog, requireAdmin, safeJsonError } from "@/lib/auth/guard";
import {
  calculatePlatformLedger,
  ClosedSnapshotBreakdownLike,
  computeRecipientAdjustmentDeltas,
  PayoutAdjustmentRecord,
  PlayerWatchSecondsMapEntry,
} from "@/lib/payouts";
import { hashClientIpSalted } from "@/lib/security/rateLimit";
import {
  detectWatchAnomalies,
  WatchAnomalySummary,
  WatchLogAnomalyInput,
} from "@/lib/security/watchAnomaly";
import {
  getCurrentBillingMonthJst,
  isUuid,
  mapProfileRowToUserAccount,
  ProfileRow,
} from "@/lib/supabase/mappers";
import {
  fetchAllProfilesPaginated,
  fetchMonthlyNetPaymentsByUser,
  fetchMonthlyViewerPlayerWatchSummaryPaginated,
  fetchMonthlyWatchSummaryWithFallback,
} from "@/lib/supabase/pagination";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function normalizeBillingMonth(raw: unknown): string {
  if (typeof raw === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(raw.trim())) {
    return raw.trim();
  }
  return getCurrentBillingMonthJst();
}

async function computeAuthoritativeMonthlyPayoutPreview(
  supabase: SupabaseClient,
  billingMonth: string
) {
  const [profileRows, watchSummary, netPayments, viewerPlayerRows, pendingAdjRes] =
    await Promise.all([
      fetchAllProfilesPaginated<ProfileRow>(supabase),
      fetchMonthlyWatchSummaryWithFallback(supabase, billingMonth),
      fetchMonthlyNetPaymentsByUser(supabase, billingMonth),
      fetchMonthlyViewerPlayerWatchSummaryPaginated(supabase, billingMonth),
      supabase
        .from("payout_adjustments")
        .select("*")
        .eq("status", "pending")
        .lt("original_billing_month", billingMonth)
        .order("created_at", { ascending: true }),
    ]);

  if (pendingAdjRes.error) {
    throw new Error(`payout_adjustments query failed: ${pendingAdjRes.error.message}`);
  }

  const pendingAdjustments = (
    Array.isArray(pendingAdjRes.data) ? pendingAdjRes.data : []
  ) as PayoutAdjustmentRecord[];

  const closedSnapshotsByMonth = new Map<string, ClosedSnapshotBreakdownLike>();
  if (pendingAdjustments.length > 0) {
    const origMonths = Array.from(
      new Set(pendingAdjustments.map((a) => a.original_billing_month).filter(Boolean))
    );
    const { data: origSnaps, error: origSnapsErr } = await supabase
      .from("monthly_payout_snapshots")
      .select("billing_month, breakdown")
      .in("billing_month", origMonths);

    if (origSnapsErr) {
      throw new Error(`original closed snapshots lookup failed: ${origSnapsErr.message}`);
    }
    if (Array.isArray(origSnaps)) {
      for (const s of origSnaps as Array<{
        billing_month?: string;
        breakdown?: ClosedSnapshotBreakdownLike;
      }>) {
        if (typeof s.billing_month === "string" && s.breakdown) {
          closedSnapshotsByMonth.set(s.billing_month, s.breakdown);
        }
      }
    }
  }

  const accounts = profileRows.map((row) => ({
    ...mapProfileRowToUserAccount(row),
    monthlyWatchMinutes: Math.round((watchSummary.secByViewer[row.id] || 0) / 60),
  }));

  // Build authoritative watchSecondsByPlayer directly from watch_logs (includes soft-deleted programs)
  const watchSecondsByPlayer: Record<string, PlayerWatchSecondsMapEntry> = {};
  const allPlayerIds = new Set([
    ...Object.keys(watchSummary.validSecByPlayer),
    ...Object.keys(watchSummary.freeSecByPlayer),
  ]);
  for (const pid of allPlayerIds) {
    watchSecondsByPlayer[pid] = {
      validSeconds: watchSummary.validSecByPlayer[pid] || 0,
      freeSeconds: watchSummary.freeSecByPlayer[pid] || 0,
    };
  }

  // Watch anomaly detection using paginated DB-side grouped RPC (eliminates 1,000-row truncation)
  const anomalyInputs: WatchLogAnomalyInput[] = viewerPlayerRows.map((r) => ({
    viewer_id: r.viewer_id,
    player_id: r.player_id,
    program_id: "",
    watched_seconds: r.valid_seconds,
    is_counted_for_payout: true,
  }));
  const anomalies: WatchAnomalySummary = detectWatchAnomalies(anomalyInputs);

  const recipientAdjustments = computeRecipientAdjustmentDeltas(
    pendingAdjustments,
    accounts,
    closedSnapshotsByMonth
  );

  // Strict real-money ledger:
  // - Uses authoritative per-user net paid amounts (paid - refunded) for revenue and pool splits
  // - Decouples paid month eligibility from current subscription cancellation status
  // - Applies pending post-close refund / chargeback / chargeback_won adjustments per recipient
  // - Excludes manual_comp/manual_test and demo programs
  const ledger = calculatePlatformLedger(accounts, [], {
    includeDemo: false,
    includeManualForSimulation: false,
    netPaidAmountByUser: netPayments.netByUser,
    watchSecondsByPlayer,
    anomalyHoldPlayerIds: new Set(anomalies.flaggedPlayerIds),
    recipientAdjustments,
  });

  return {
    billingMonth,
    paidTransactionsCount: netPayments.paidTransactionsCount,
    totalPaidJpy: netPayments.totalPaidJpy,
    totalRefundedJpy: netPayments.totalRefundedJpy,
    pendingAdjustments,
    anomalies,
    ledger,
  };
}

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const monthParam = new URL(request.url).searchParams.get("month");
  const billingMonth = normalizeBillingMonth(monthParam);

  try {
    const [preview, snapshotsRes, adjustmentsRes] = await Promise.all([
      computeAuthoritativeMonthlyPayoutPreview(ctx.supabase, billingMonth),
      ctx.supabase
        .from("monthly_payout_snapshots")
        .select("*")
        .order("billing_month", { ascending: false })
        .limit(24),
      ctx.supabase
        .from("payout_adjustments")
        .select("*")
        .eq("original_billing_month", billingMonth)
        .order("created_at", { ascending: false }),
    ]);

    const snapshots = !snapshotsRes.error && Array.isArray(snapshotsRes.data)
      ? snapshotsRes.data
      : [];
    const currentSnapshot =
      snapshots.find((s) => s.billing_month === billingMonth) || null;
    const adjustments =
      !adjustmentsRes.error && Array.isArray(adjustmentsRes.data)
        ? adjustmentsRes.data
        : [];

    return NextResponse.json(
      {
        billingMonth,
        snapshot: currentSnapshot,
        snapshots: snapshots.map((s) => ({
          id: s.id,
          billing_month: s.billing_month,
          active_paid_members: s.active_paid_members,
          total_revenue_jpy: s.total_revenue_jpy,
          player_pool_jpy: s.player_pool_jpy,
          referrer_pool_jpy: s.referrer_pool_jpy,
          operator_pool_jpy: s.operator_pool_jpy,
          status: s.status || "closed",
          closed_at: s.closed_at,
          paid_at: s.paid_at || null,
        })),
        adjustments,
        pendingAdjustmentsToApply: preview.pendingAdjustments,
        preview: {
          activePaidMembers: preview.ledger.activeCustomers.length,
          manualExcludedCount: preview.ledger.manualActiveCount,
          paidTransactionsCount: preview.paidTransactionsCount,
          totalRevenueJpy: preview.ledger.totalRevenue,
          playerPoolJpy: preview.ledger.totalPlayerPool,
          referrerPoolJpy: preview.ledger.totalReferrerPool,
          operatorPoolJpy: preview.ledger.totalOperatorPool,
          totalValidWatchSeconds: preview.ledger.totalValidWatchSeconds,
          unallocatedPlayerPoolJpy: preview.ledger.unallocatedPlayerPool,
          totalAdjustmentPlayerJpy: preview.ledger.totalAdjustmentPlayerJpy,
          totalAdjustmentReferrerJpy: preview.ledger.totalAdjustmentReferrerJpy,
          totalAdjustmentOperatorJpy: preview.ledger.totalAdjustmentOperatorJpy,
          totalUnrecoveredShortfallJpy: preview.ledger.totalUnrecoveredShortfallJpy,
          unrecoveredShortfalls: preview.ledger.unrecoveredShortfalls,
          appliedAdjustmentIds: preview.ledger.appliedAdjustmentIds,
          playerPayoutRows: preview.ledger.playerPayoutRows,
          referrerPayoutRows: preview.ledger.referrerPayoutRows,
          anomalies: preview.anomalies,
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return safeJsonError(500, "月次報酬集計の取得に失敗しました", error);
  }
}

export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  let body: { billingMonth?: unknown };
  try {
    body = (await request.json()) as { billingMonth?: unknown };
  } catch {
    body = {};
  }

  const billingMonth = normalizeBillingMonth(body?.billingMonth);
  const currentMonth = getCurrentBillingMonthJst();
  if (billingMonth >= currentMonth) {
    return safeJsonError(
      400,
      "当月または未来の請求月はまだ確定できません（月末締切後の翌月以降に確定してください）"
    );
  }

  try {
    const preview = await computeAuthoritativeMonthlyPayoutPreview(
      ctx.supabase,
      billingMonth
    );

    const breakdown = {
      paidTransactionsCount: preview.paidTransactionsCount,
      manualExcludedCount: preview.ledger.manualActiveCount,
      totalValidWatchSeconds: preview.ledger.totalValidWatchSeconds,
      unallocatedPlayerPoolJpy: preview.ledger.unallocatedPlayerPool,
      totalAdjustmentPlayerJpy: preview.ledger.totalAdjustmentPlayerJpy,
      totalAdjustmentReferrerJpy: preview.ledger.totalAdjustmentReferrerJpy,
      totalAdjustmentOperatorJpy: preview.ledger.totalAdjustmentOperatorJpy,
      totalUnrecoveredShortfallJpy: preview.ledger.totalUnrecoveredShortfallJpy,
      unrecoveredShortfalls: preview.ledger.unrecoveredShortfalls,
      appliedAdjustmentIds: preview.ledger.appliedAdjustmentIds,
      playerPayoutRows: preview.ledger.playerPayoutRows,
      referrerPayoutRows: preview.ledger.referrerPayoutRows,
      anomalies: preview.anomalies,
      clearedHoldPlayerIds: [] as string[],
      paidRecipientIds: [] as string[],
    };

    // Execute monthly close atomically inside PostgreSQL with per-month pg_advisory_xact_lock
    // serialized against process_stripe_webhook_event(), re-verifying paid/refunded totals
    // and atomically marking applied payout_adjustments as 'applied'.
    const { data: closeRpcData, error: closeRpcErr } = await ctx.supabase.rpc(
      "close_monthly_payout_snapshot",
      {
        p_billing_month: billingMonth,
        p_expected_paid_jpy: preview.totalPaidJpy,
        p_expected_refunded_jpy: preview.totalRefundedJpy,
        p_active_paid_members: preview.ledger.activeCustomers.length,
        p_total_revenue_jpy: preview.ledger.totalRevenue,
        p_player_pool_jpy: preview.ledger.totalPlayerPool,
        p_referrer_pool_jpy: preview.ledger.totalReferrerPool,
        p_operator_pool_jpy: preview.ledger.totalOperatorPool,
        p_breakdown: breakdown,
        p_closed_by: ctx.authUser.id,
        p_applied_adjustment_ids: preview.ledger.appliedAdjustmentIds,
      }
    );

    if (closeRpcErr) {
      return safeJsonError(500, "月次報酬スナップショットの原子確定に失敗しました", closeRpcErr);
    }

    const closeRes =
      closeRpcData && typeof closeRpcData === "object"
        ? (closeRpcData as {
            status?: string;
            snapshot?: Record<string, unknown>;
          })
        : {};

    if (closeRes.status === "already_closed") {
      return safeJsonError(
        409,
        `${billingMonth} の月次報酬はすでに確定済みです（再確定・上書きはできません）`
      );
    }

    if (closeRes.status === "concurrent_payment_change") {
      return safeJsonError(
        409,
        "月次集計中に新たな決済または返金が発生しました。最新の集計を再読み込みしてから再確定してください。"
      );
    }

    if (closeRes.status === "concurrent_adjustment_change") {
      return safeJsonError(
        409,
        "月次集計中に返金調整の状態が変更されました。最新の集計を再読み込みしてから再確定してください。"
      );
    }

    const inserted = closeRes.snapshot;
    if (closeRes.status !== "ok" || !inserted) {
      return safeJsonError(500, "月次報酬スナップショットの保存結果が不正です");
    }

    const audit = await recordAdminAuditLog(ctx.supabase, {
      actorUserId: ctx.authUser.id,
      action: "payout.close_month",
      targetType: "monthly_payout_snapshot",
      targetId: String(inserted.id),
      afterData: {
        billing_month: billingMonth,
        active_paid_members: inserted.active_paid_members,
        total_revenue_jpy: inserted.total_revenue_jpy,
        player_pool_jpy: inserted.player_pool_jpy,
        referrer_pool_jpy: inserted.referrer_pool_jpy,
        applied_adjustment_count: preview.ledger.appliedAdjustmentIds.length,
        unrecovered_shortfall_jpy: preview.ledger.totalUnrecoveredShortfallJpy,
        anomaly_count: preview.anomalies.alerts.length,
      },
      ipHash: hashClientIpSalted(request),
      strict: true,
    });

    if (!audit.ok && process.env.NODE_ENV === "production") {
      await ctx.supabase
        .from("monthly_payout_snapshots")
        .delete()
        .eq("id", inserted.id);
      return safeJsonError(
        500,
        "監査ログの記録に失敗したため月次確定を取り消しました"
      );
    }

    return NextResponse.json(
      { snapshot: inserted },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return safeJsonError(500, "月次報酬の確定処理中にエラーが発生しました", error);
  }
}

export async function PATCH(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  let body: {
    snapshotId?: unknown;
    action?: unknown;
    recipientId?: unknown;
    playerId?: unknown;
    adjustmentId?: unknown;
    resolution?: unknown;
    resolutionNote?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return safeJsonError(400, "不正なリクエスト形式です");
  }

  const action = typeof body.action === "string" ? body.action.trim() : "";
  if (
    ![
      "mark_recipient_paid",
      "clear_hold",
      "mark_month_paid",
      "resolve_adjustment",
    ].includes(action)
  ) {
    return safeJsonError(400, "許可されていない操作です");
  }

  if (action === "resolve_adjustment") {
    if (!isUuid(body.adjustmentId)) {
      return safeJsonError(400, "調整IDが不正です");
    }
    const resolution = typeof body.resolution === "string" ? body.resolution.trim() : "";
    if (!["recovered_externally", "operator_absorbed"].includes(resolution)) {
      return safeJsonError(
        400,
        "解決区分は recovered_externally（外部回収）または operator_absorbed（運営負担）を指定してください"
      );
    }
    const resolutionNote =
      typeof body.resolutionNote === "string" ? body.resolutionNote.trim().slice(0, 500) : null;

    try {
      const { data: existingAdj, error: adjFetchErr } = await ctx.supabase
        .from("payout_adjustments")
        .select("*")
        .eq("id", body.adjustmentId)
        .maybeSingle();

      if (adjFetchErr) {
        return safeJsonError(500, "返金調整レコードの取得に失敗しました", adjFetchErr);
      }
      if (!existingAdj) {
        return safeJsonError(404, "対象の返金調整レコードが見つかりません");
      }
      if (
        existingAdj.status === "recovered_externally" ||
        existingAdj.status === "operator_absorbed"
      ) {
        return safeJsonError(409, "この返金調整はすでに解決確定済みです");
      }

      const { data: updatedAdj, error: adjUpdateErr } = await ctx.supabase
        .from("payout_adjustments")
        .update({
          status: resolution,
          resolution_note: resolutionNote,
          resolved_by: ctx.authUser.id,
          resolved_at: new Date().toISOString(),
        })
        .eq("id", body.adjustmentId)
        .select("*")
        .single();

      if (adjUpdateErr || !updatedAdj) {
        return safeJsonError(500, "返金調整の解決更新に失敗しました", adjUpdateErr);
      }

      await recordAdminAuditLog(ctx.supabase, {
        actorUserId: ctx.authUser.id,
        action: "payout.resolve_adjustment",
        targetType: "payout_adjustment",
        targetId: String(updatedAdj.id),
        afterData: {
          original_billing_month: updatedAdj.original_billing_month,
          amount_jpy: updatedAdj.amount_jpy,
          resolution,
          resolution_note: resolutionNote,
        },
        ipHash: hashClientIpSalted(request),
        strict: true,
      });

      return NextResponse.json(
        { adjustment: updatedAdj },
        { headers: { "Cache-Control": "no-store" } }
      );
    } catch (error) {
      return safeJsonError(500, "返金調整の解決処理中にエラーが発生しました", error);
    }
  }

  if (!isUuid(body?.snapshotId)) {
    return safeJsonError(400, "スナップショットIDが不正です");
  }

  if (action === "mark_recipient_paid" && !isUuid(body.recipientId)) {
    return safeJsonError(400, "受取人IDが不正です");
  }
  if (action === "clear_hold" && !isUuid(body.playerId)) {
    return safeJsonError(400, "プレイヤーIDが不正です");
  }

  try {
    // Row-locked atomic state update inside PostgreSQL (SELECT ... FOR UPDATE)
    // so concurrent admin updates to different recipients never overwrite each other.
    const { data: rpcData, error: rpcErr } = await ctx.supabase.rpc(
      "update_monthly_payout_snapshot_state",
      {
        p_snapshot_id: body.snapshotId,
        p_action: action,
        p_recipient_id: isUuid(body.recipientId) ? body.recipientId : null,
        p_player_id: isUuid(body.playerId) ? body.playerId : null,
      }
    );

    if (rpcErr) {
      return safeJsonError(500, "スナップショットの原子更新に失敗しました", rpcErr);
    }

    const res =
      rpcData && typeof rpcData === "object"
        ? (rpcData as {
            status?: string;
            count?: number;
            snapshot?: Record<string, unknown>;
          })
        : {};

    if (res.status === "not_found") {
      return safeJsonError(404, "対象のスナップショットが見つかりません");
    }
    if (res.status === "invalid_recipient") {
      return safeJsonError(400, "スナップショット内に該当する受取人が見つかりません");
    }
    if (res.status === "invalid_player") {
      return safeJsonError(400, "スナップショット内に該当するプレイヤーが見つかりません");
    }
    if (res.status === "hold_unresolved") {
      return safeJsonError(
        409,
        "異常視聴検知による保留が未解除のため振込済みにできません。先に保留解除を行ってください。"
      );
    }
    if (res.status === "holds_remaining") {
      return safeJsonError(
        409,
        `未解除の異常保留プレイヤーが ${res.count ?? 1} 名残っているため月次振込完了にできません`
      );
    }
    if (res.status === "unpaid_remaining") {
      return safeJsonError(
        409,
        `未振込の報酬受取人が ${res.count ?? 1} 名残っているため月次振込完了にできません`
      );
    }

    const updated = res.snapshot;
    if (res.status !== "ok" || !updated) {
      return safeJsonError(500, "スナップショットの更新結果が不正です");
    }

    await recordAdminAuditLog(ctx.supabase, {
      actorUserId: ctx.authUser.id,
      action: `payout.${action}`,
      targetType: "monthly_payout_snapshot",
      targetId: String(updated.id),
      afterData: {
        billing_month: updated.billing_month,
        action,
        recipientId: typeof body.recipientId === "string" ? body.recipientId : null,
        playerId: typeof body.playerId === "string" ? body.playerId : null,
      },
      ipHash: hashClientIpSalted(request),
      strict: true,
    });

    return NextResponse.json(
      { snapshot: updated },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return safeJsonError(500, "振込管理の更新中にエラーが発生しました", error);
  }
}
