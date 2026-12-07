import { NextResponse } from "next/server";
import {
  recordAdminAuditLog,
  requireAdmin,
  safeJsonError,
} from "@/lib/auth/guard";
import {
  appStatusToDb,
  getCurrentBillingMonthJst,
  isUuid,
  mapProfileRowToUserAccount,
  mapSessionRowToPublicSummary,
  ProfileRow,
} from "@/lib/supabase/mappers";
import {
  fetchMonthlyWatchSummaryWithFallback,
  fetchViewerWatchSecondsWithFallback,
} from "@/lib/supabase/pagination";
import { hashClientIpSalted } from "@/lib/security/rateLimit";
import { sanitizeDisplayText } from "@/lib/security/urlValidator";
import {
  computeTwoWeekExpiryIso,
  FreeAccessType,
  SubscriptionStatus,
  UserDeviceRecord,
  UserSessionSummary,
} from "@/lib/rbac";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isValidSubscriptionStatus(val: unknown): val is SubscriptionStatus {
  return val === "継続中" || val === "支払い失敗" || val === "解約済" || val === "未契約";
}

function isValidFreeAccessType(val: unknown): val is FreeAccessType {
  return val === "none" || val === "two_weeks" || val === "unlimited";
}

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  const { supabase } = auth.ctx;
  const billingMonth = getCurrentBillingMonthJst();

  try {
    const [profilesRes, watchSummary, devicesRes, sessionsRes] = await Promise.all([
      supabase
        .from("profiles")
        .select("*")
        .order("joined_at", { ascending: false }),
      fetchMonthlyWatchSummaryWithFallback(supabase, billingMonth),
      supabase
        .from("user_devices")
        .select("user_id, device_id, device_label, first_seen_at, last_seen_at, ip_hash")
        .eq("is_revoked", false)
        .order("last_seen_at", { ascending: false }),
      supabase
        .from("user_sessions")
        .select(
          "user_id, active_session_id, active_device_id, active_device_label, last_heartbeat_at, switch_count_24h, suspicious_sharing_flag"
        ),
    ]);

    if (profilesRes.error) {
      return safeJsonError(500, "会員一覧の取得に失敗しました", profilesRes.error);
    }

    const devicesByUser = new Map<string, UserDeviceRecord[]>();
    if (!devicesRes.error && devicesRes.data) {
      for (const d of devicesRes.data) {
        const list = devicesByUser.get(d.user_id) || [];
        list.push({
          deviceId: d.device_id,
          deviceLabel: d.device_label,
          firstSeenAt: d.first_seen_at,
          lastSeenAt: d.last_seen_at,
          ipHash: d.ip_hash ?? null,
        });
        devicesByUser.set(d.user_id, list);
      }
    }

    const sessionByUser = new Map<string, UserSessionSummary>();
    if (!sessionsRes.error && sessionsRes.data) {
      for (const s of sessionsRes.data) {
        sessionByUser.set(s.user_id, mapSessionRowToPublicSummary(s));
      }
    }

    const accounts = ((profilesRes.data || []) as ProfileRow[]).map((row) => {
      const account = mapProfileRowToUserAccount(row, {
        registeredDevices: devicesByUser.get(row.id) || [],
        sessionSummary: sessionByUser.get(row.id),
      });
      const totalSec = watchSummary.secByViewer[row.id] || 0;
      account.monthlyWatchMinutes = Math.round(totalSec / 60);
      return account;
    });

    return NextResponse.json(
      { accounts, source: "supabase" },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return safeJsonError(500, "会員一覧の取得に失敗しました", error);
  }
}

export async function PATCH(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  const { supabase, authUser } = auth.ctx;

  let body: {
    userId?: unknown;
    name?: unknown;
    isPlayer?: unknown;
    isReferrer?: unknown;
    isAdmin?: unknown;
    subscriptionStatus?: unknown;
    billingSource?: unknown;
    freeAccessType?: unknown;
    countFreeWatchForPayout?: unknown;
    bankStatus?: unknown;
    resetDevices?: unknown;
    clearSharingAlert?: unknown;
  };

  try {
    const parsed = (await request.json()) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return safeJsonError(400, "リクエスト形式が不正です");
    }
    body = parsed as typeof body;
  } catch {
    return safeJsonError(400, "リクエストJSONが不正です");
  }

  if (!isUuid(body.userId)) {
    return safeJsonError(400, "有効なユーザーID（UUID）を指定してください");
  }
  const targetUserId = body.userId;

  try {
    const { data: beforeData, error: beforeErr } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", targetUserId)
      .maybeSingle();

    if (beforeErr) {
      return safeJsonError(500, "対象アカウントの取得に失敗しました", beforeErr);
    }
    if (!beforeData) {
      return safeJsonError(404, "対象アカウントが見つかりません");
    }
    const beforeProfile = beforeData as ProfileRow;

    // Prevent self-demotion or demoting the last remaining admin
    if (body.isAdmin === false) {
      if (targetUserId === authUser.id) {
        return safeJsonError(400, "自分自身の運営管理者権限は解除できません");
      }
      const { count: adminCount, error: countErr } = await supabase
        .from("profiles")
        .select("*", { count: "exact", head: true })
        .eq("is_admin", true);

      if (countErr) {
        return safeJsonError(500, "運営管理者数の確認に失敗しました", countErr);
      }
      if ((adminCount ?? 0) <= 1) {
        return safeJsonError(400, "最後の運営管理者権限は解除できません");
      }
    }

    const updates: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    if (body.name !== undefined) {
      const cleanName = sanitizeDisplayText(body.name, 60);
      if (!cleanName) {
        return safeJsonError(400, "表示名は1〜60文字で入力してください");
      }
      updates.display_name = cleanName;
    }

    if (body.isPlayer !== undefined) {
      if (typeof body.isPlayer !== "boolean") {
        return safeJsonError(400, "プレイヤー権限の値が不正です");
      }
      updates.is_player = body.isPlayer;
    }

    if (body.isReferrer !== undefined) {
      if (typeof body.isReferrer !== "boolean") {
        return safeJsonError(400, "紹介者権限の値が不正です");
      }
      updates.is_referrer = body.isReferrer;
    }

    if (body.isAdmin !== undefined) {
      if (typeof body.isAdmin !== "boolean") {
        return safeJsonError(400, "運営権限の値が不正です");
      }
      updates.is_admin = body.isAdmin;
    }

    if (
      (updates.is_referrer === true || updates.is_admin === true) &&
      !beforeProfile.referral_code
    ) {
      updates.referral_code = targetUserId.replace(/-/g, "").slice(0, 8).toUpperCase();
    }

    if (body.subscriptionStatus !== undefined) {
      if (!isValidSubscriptionStatus(body.subscriptionStatus)) {
        return safeJsonError(400, "契約ステータスの値が不正です");
      }
      updates.subscription_status = appStatusToDb(body.subscriptionStatus);
      if (body.subscriptionStatus === "継続中") {
        updates.billing_source =
          body.billingSource === "manual_comp" ? "manual_comp" : "manual_test";
      } else if (
        beforeProfile.billing_source !== "stripe" ||
        body.subscriptionStatus === "未契約"
      ) {
        updates.billing_source = "none";
      }
    }

    if (body.freeAccessType !== undefined) {
      if (!isValidFreeAccessType(body.freeAccessType)) {
        return safeJsonError(400, "無料視聴権限の値が不正です");
      }
      updates.free_access_type = body.freeAccessType;
      updates.free_access_expires_at =
        body.freeAccessType === "two_weeks" ? computeTwoWeekExpiryIso() : null;
    }

    if (body.countFreeWatchForPayout !== undefined) {
      if (typeof body.countFreeWatchForPayout !== "boolean") {
        return safeJsonError(400, "無料視聴カウント設定の値が不正です");
      }
      updates.count_free_watch_for_payout = body.countFreeWatchForPayout;
    }

    if (body.bankStatus !== undefined) {
      if (body.bankStatus !== "登録済" && body.bankStatus !== "未登録") {
        return safeJsonError(400, "振込先口座ステータスの値が不正です");
      }
      updates.bank_status = body.bankStatus === "登録済" ? "registered" : "unregistered";
    }

    if (body.resetDevices === true) {
      const { error: devResetErr } = await supabase
        .from("user_devices")
        .update({ is_revoked: true })
        .eq("user_id", targetUserId);
      if (devResetErr) {
        return safeJsonError(500, "端末登録のリセットに失敗しました", devResetErr);
      }

      const { error: sessResetErr } = await supabase
        .from("user_sessions")
        .update({
          active_session_id: "",
          switch_count_24h: 0,
          suspicious_sharing_flag: false,
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", targetUserId);
      if (sessResetErr) {
        return safeJsonError(500, "セッション状態のリセットに失敗しました", sessResetErr);
      }
    } else if (body.clearSharingAlert === true) {
      const { error: alertClearErr } = await supabase
        .from("user_sessions")
        .update({
          switch_count_24h: 0,
          suspicious_sharing_flag: false,
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", targetUserId);
      if (alertClearErr) {
        return safeJsonError(500, "共有アラートの解除に失敗しました", alertClearErr);
      }
    }

    let rowData: ProfileRow = beforeProfile;
    if (Object.keys(updates).length > 1) {
      const { data, error } = await supabase
        .from("profiles")
        .update(updates)
        .eq("id", targetUserId)
        .select("*")
        .single();

      if (error) {
        // Retry without billing_source ONLY if that column is not yet migrated
        if ("billing_source" in updates) {
          const fallbackUpdates = { ...updates };
          delete fallbackUpdates.billing_source;
          if (Object.keys(fallbackUpdates).length > 1) {
            const { data: retryData, error: retryErr } = await supabase
              .from("profiles")
              .update(fallbackUpdates)
              .eq("id", targetUserId)
              .select("*")
              .single();
            if (retryErr || !retryData) {
              return safeJsonError(500, "アカウント情報の更新に失敗しました", retryErr);
            }
            rowData = retryData as ProfileRow;
          }
        } else {
          return safeJsonError(500, "アカウント情報の更新に失敗しました", error);
        }
      } else if (data) {
        rowData = data as ProfileRow;
      }
    }

    const actions: string[] = [];
    if (body.resetDevices === true) actions.push("reset_devices");
    if (body.clearSharingAlert === true) actions.push("clear_sharing_alert");
    if (Object.keys(updates).length > 1) actions.push("update_profile");

    await recordAdminAuditLog(supabase, {
      actorUserId: authUser.id,
      action: `crm_account.${actions.join("+") || "patch"}`,
      targetType: "profile",
      targetId: targetUserId,
      beforeData: {
        display_name: beforeProfile.display_name,
        is_player: beforeProfile.is_player,
        is_referrer: beforeProfile.is_referrer,
        is_admin: beforeProfile.is_admin,
        subscription_status: beforeProfile.subscription_status,
        billing_source: beforeProfile.billing_source ?? null,
        free_access_type: beforeProfile.free_access_type ?? null,
        free_access_expires_at: beforeProfile.free_access_expires_at ?? null,
        count_free_watch_for_payout: Boolean(beforeProfile.count_free_watch_for_payout),
        bank_status: beforeProfile.bank_status,
      },
      afterData: {
        display_name: rowData.display_name,
        is_player: rowData.is_player,
        is_referrer: rowData.is_referrer,
        is_admin: rowData.is_admin,
        subscription_status: rowData.subscription_status,
        billing_source: rowData.billing_source ?? null,
        free_access_type: rowData.free_access_type ?? null,
        free_access_expires_at: rowData.free_access_expires_at ?? null,
        count_free_watch_for_payout: Boolean(rowData.count_free_watch_for_payout),
        bank_status: rowData.bank_status,
        ...(body.resetDevices === true ? { resetDevices: true } : {}),
        ...(body.clearSharingAlert === true ? { clearSharingAlert: true } : {}),
      },
      ipHash: hashClientIpSalted(request),
    });

    const billingMonth = getCurrentBillingMonthJst();
    const [watchSeconds, devicesRes, sessionRes] = await Promise.all([
      fetchViewerWatchSecondsWithFallback(supabase, targetUserId, billingMonth),
      supabase
        .from("user_devices")
        .select("device_id, device_label, first_seen_at, last_seen_at, ip_hash")
        .eq("user_id", targetUserId)
        .eq("is_revoked", false)
        .order("last_seen_at", { ascending: false }),
      supabase
        .from("user_sessions")
        .select(
          "active_session_id, active_device_id, active_device_label, last_heartbeat_at, switch_count_24h, suspicious_sharing_flag"
        )
        .eq("user_id", targetUserId)
        .maybeSingle(),
    ]);

    const registeredDevices: UserDeviceRecord[] =
      !devicesRes.error && devicesRes.data
        ? devicesRes.data.map((d) => ({
            deviceId: d.device_id,
            deviceLabel: d.device_label,
            firstSeenAt: d.first_seen_at,
            lastSeenAt: d.last_seen_at,
            ipHash: d.ip_hash ?? null,
          }))
        : [];

    const sessionSummary: UserSessionSummary | undefined =
      !sessionRes.error && sessionRes.data
        ? mapSessionRowToPublicSummary(sessionRes.data)
        : undefined;

    const account = mapProfileRowToUserAccount(rowData, {
      registeredDevices,
      sessionSummary,
    });
    account.monthlyWatchMinutes = Math.round(watchSeconds / 60);

    return NextResponse.json(
      {
        updated: true,
        account,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return safeJsonError(500, "アカウント情報の更新に失敗しました", error);
  }
}
