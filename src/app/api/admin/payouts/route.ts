import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { recordAdminAuditLog, requireAdmin, safeJsonError } from "@/lib/auth/guard";
import {
  calculatePlatformLedger,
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
  const [profileRows, watchSummary, netPayments, anomalyRpcRes] = await Promise.all([
    fetchAllProfilesPaginated<ProfileRow>(supabase),
    fetchMonthlyWatchSummaryWithFallback(supabase, billingMonth),
    fetchMonthlyNetPaymentsByUser(supabase, billingMonth),
    supabase.rpc("get_monthly_viewer_player_watch_summary", {
      p_billing_month: billingMonth,
    }),
  ]);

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

  // Watch anomaly detection using full-table DB-side grouped RPC (eliminates 1,000-row truncation)
  // Fail-closed: if both RPC and fallback query fail, abort payout calculation/close.
  let anomalyInputs: WatchLogAnomalyInput[] = [];
  if (!anomalyRpcRes.error && Array.isArray(anomalyRpcRes.data)) {
    anomalyInputs = (
      anomalyRpcRes.data as Array<{
        viewer_id: string;
        player_id: string;
        valid_seconds: number;
      }>
    ).map((r) => ({
      viewer_id: String(r.viewer_id),
      player_id: String(r.player_id),
      program_id: "",
      watched_seconds: Number(r.valid_seconds || 0),
      is_counted_for_payout: true,
    }));
  } else {
    const rawFallback = await supabase
      .from("watch_logs")
      .select("viewer_id, player_id, program_id, watched_seconds, is_counted_for_payout")
      .eq("billing_month", billingMonth)
      .eq("is_counted_for_payout", true)
      .limit(10000);
    if (rawFallback.error) {
      throw new Error(`watch anomaly fallback query failed: ${rawFallback.error.message}`);
    }
    if (Array.isArray(rawFallback.data)) {
      anomalyInputs = rawFallback.data as WatchLogAnomalyInput[];
    }
  }
  const anomalies: WatchAnomalySummary = detectWatchAnomalies(anomalyInputs);

  // Strict real-money ledger:
  // - Uses authoritative per-user net paid amounts (paid - refunded) for revenue and pool splits
  // - Decouples paid month eligibility from current subscription cancellation status
  // - Excludes manual_comp/manual_test and demo programs
  const ledger = calculatePlatformLedger(accounts, [], {
    includeDemo: false,
    includeManualForSimulation: false,
    netPaidAmountByUser: netPayments.netByUser,
    watchSecondsByPlayer,
    anomalyHoldPlayerIds: new Set(anomalies.flaggedPlayerIds),
  });

  return {
    billingMonth,
    paidTransactionsCount: netPayments.paidTransactionsCount,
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
    const { data: existing, error: existErr } = await ctx.supabase
      .from("monthly_payout_snapshots")
      .select("id, billing_month")
      .eq("billing_month", billingMonth)
      .maybeSingle();

    if (existErr) {
      return safeJsonError(500, "確定済みスナップショットの確認に失敗しました", existErr);
    }
    if (existing) {
      return safeJsonError(
        409,
        `${billingMonth} の月次報酬はすでに確定済みです（再確定・上書きはできません）`
      );
    }

    const preview = await computeAuthoritativeMonthlyPayoutPreview(
      ctx.supabase,
      billingMonth
    );

    const breakdown = {
      paidTransactionsCount: preview.paidTransactionsCount,
      manualExcludedCount: preview.ledger.manualActiveCount,
      totalValidWatchSeconds: preview.ledger.totalValidWatchSeconds,
      unallocatedPlayerPoolJpy: preview.ledger.unallocatedPlayerPool,
      playerPayoutRows: preview.ledger.playerPayoutRows,
      referrerPayoutRows: preview.ledger.referrerPayoutRows,
      anomalies: preview.anomalies,
      clearedHoldPlayerIds: [] as string[],
      paidRecipientIds: [] as string[],
    };

    const { data: inserted, error: insertErr } = await ctx.supabase
      .from("monthly_payout_snapshots")
      .insert({
        billing_month: billingMonth,
        active_paid_members: preview.ledger.activeCustomers.length,
        total_revenue_jpy: preview.ledger.totalRevenue,
        player_pool_jpy: preview.ledger.totalPlayerPool,
        referrer_pool_jpy: preview.ledger.totalReferrerPool,
        operator_pool_jpy: preview.ledger.totalOperatorPool,
        breakdown,
        closed_by: ctx.authUser.id,
      })
      .select("*")
      .single();

    if (insertErr || !inserted) {
      if (insertErr?.code === "23505") {
        return safeJsonError(409, `${billingMonth} の月次報酬はすでに確定済みです`);
      }
      return safeJsonError(500, "月次報酬スナップショットの保存に失敗しました", insertErr);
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
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return safeJsonError(400, "不正なリクエスト形式です");
  }

  if (!isUuid(body?.snapshotId)) {
    return safeJsonError(400, "スナップショットIDが不正です");
  }

  const action = typeof body.action === "string" ? body.action.trim() : "";
  if (!["mark_recipient_paid", "clear_hold", "mark_month_paid"].includes(action)) {
    return safeJsonError(400, "許可されていない操作です");
  }

  try {
    const { data: snap, error: fetchErr } = await ctx.supabase
      .from("monthly_payout_snapshots")
      .select("*")
      .eq("id", body.snapshotId)
      .maybeSingle();

    if (fetchErr) {
      return safeJsonError(500, "スナップショットの取得に失敗しました", fetchErr);
    }
    if (!snap) {
      return safeJsonError(404, "対象のスナップショットが見つかりません");
    }

    const breakdown =
      snap.breakdown && typeof snap.breakdown === "object"
        ? { ...(snap.breakdown as Record<string, unknown>) }
        : {};

    const playerRows = Array.isArray(breakdown.playerPayoutRows)
      ? (breakdown.playerPayoutRows as Array<{
          id?: string;
          payoutHold?: boolean;
          totalPayout?: number;
          watchPayout?: number;
        }>)
      : [];
    const referrerRows = Array.isArray(breakdown.referrerPayoutRows)
      ? (breakdown.referrerPayoutRows as Array<{ id?: string; monthlyPayout?: number }>)
      : [];

    const validPlayerIds = new Set(
      playerRows.map((r) => r.id).filter((x): x is string => typeof x === "string")
    );
    const validRecipientIds = new Set([
      ...validPlayerIds,
      ...referrerRows.map((r) => r.id).filter((x): x is string => typeof x === "string"),
    ]);

    const payableRecipientIds = new Set<string>();
    for (const r of playerRows) {
      if (typeof r.id === "string" && Number(r.totalPayout ?? r.watchPayout ?? 0) > 0) {
        payableRecipientIds.add(r.id);
      }
    }
    for (const r of referrerRows) {
      if (typeof r.id === "string" && Number(r.monthlyPayout ?? 0) > 0) {
        payableRecipientIds.add(r.id);
      }
    }

    const paidIds = new Set<string>(
      Array.isArray(breakdown.paidRecipientIds)
        ? breakdown.paidRecipientIds.filter((x): x is string => typeof x === "string")
        : []
    );
    const clearedHolds = new Set<string>(
      Array.isArray(breakdown.clearedHoldPlayerIds)
        ? breakdown.clearedHoldPlayerIds.filter((x): x is string => typeof x === "string")
        : []
    );

    const unresolvedHoldIds = playerRows
      .filter((r) => r.payoutHold === true && typeof r.id === "string" && !clearedHolds.has(r.id))
      .map((r) => r.id as string);

    const updates: Record<string, unknown> = {};

    if (action === "mark_recipient_paid") {
      if (!isUuid(body.recipientId) || !validRecipientIds.has(body.recipientId)) {
        return safeJsonError(400, "スナップショット内に該当する受取人が見つかりません");
      }
      if (unresolvedHoldIds.includes(body.recipientId)) {
        return safeJsonError(
          409,
          "異常視聴検知による保留が未解除のため振込済みにできません。先に保留解除を行ってください。"
        );
      }
      paidIds.add(body.recipientId);
      breakdown.paidRecipientIds = Array.from(paidIds);
      updates.breakdown = breakdown;
    } else if (action === "clear_hold") {
      if (!isUuid(body.playerId) || !validPlayerIds.has(body.playerId)) {
        return safeJsonError(400, "スナップショット内に該当するプレイヤーが見つかりません");
      }
      clearedHolds.add(body.playerId);
      breakdown.clearedHoldPlayerIds = Array.from(clearedHolds);
      updates.breakdown = breakdown;
    } else if (action === "mark_month_paid") {
      if (unresolvedHoldIds.length > 0) {
        return safeJsonError(
          409,
          `未解除の異常保留プレイヤーが ${unresolvedHoldIds.length} 名残っているため月次振込完了にできません`
        );
      }
      const unpaidRecipientIds = Array.from(payableRecipientIds).filter(
        (id) => !paidIds.has(id)
      );
      if (unpaidRecipientIds.length > 0) {
        return safeJsonError(
          409,
          `未振込の報酬受取人が ${unpaidRecipientIds.length} 名残っているため月次振込完了にできません`
        );
      }
      updates.status = "paid";
      updates.paid_at = new Date().toISOString();
    }

    const { data: updated, error: updateErr } = await ctx.supabase
      .from("monthly_payout_snapshots")
      .update(updates)
      .eq("id", body.snapshotId)
      .select("*")
      .single();

    if (updateErr || !updated) {
      return safeJsonError(500, "スナップショットの更新に失敗しました", updateErr);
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
