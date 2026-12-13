import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { checkAdminMfa, requireAuth, safeJsonError } from "@/lib/auth/guard";
import {
  getCurrentBillingMonthJst,
  mapProfileRowToUserAccount,
  mapSessionRowToPublicSummary,
  ProfileRow,
} from "@/lib/supabase/mappers";
import { fetchViewerWatchSecondsWithFallback } from "@/lib/supabase/pagination";
import { sanitizeDisplayText } from "@/lib/security/urlValidator";
import type { UserDeviceRecord, UserSessionSummary } from "@/lib/rbac";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function enrichAccountResponse(supabase: SupabaseClient, profile: ProfileRow) {
  const billingMonth = getCurrentBillingMonthJst();
  const [watchSeconds, devicesRes, sessionRes, referrerRes, referralCountRes] =
    await Promise.all([
      fetchViewerWatchSecondsWithFallback(supabase, profile.id, billingMonth),
      supabase
        .from("user_devices")
        .select("device_id, device_label, first_seen_at, last_seen_at, ip_hash")
        .eq("user_id", profile.id)
        .eq("is_revoked", false)
        .order("last_seen_at", { ascending: false }),
      supabase
        .from("user_sessions")
        .select(
          "active_session_id, active_device_id, active_device_label, last_heartbeat_at, switch_count_24h, suspicious_sharing_flag"
        )
        .eq("user_id", profile.id)
        .maybeSingle(),
      profile.referred_by_user_id
        ? supabase
            .from("profiles")
            .select("display_name")
            .eq("id", profile.referred_by_user_id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      profile.is_referrer || profile.is_admin
        ? supabase
            .from("profiles")
            .select("*", { count: "exact", head: true })
            .eq("referred_by_user_id", profile.id)
            .eq("subscription_status", "active")
            .eq("billing_source", "stripe")
        : Promise.resolve({ count: null, error: null }),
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

  const account = mapProfileRowToUserAccount(profile, {
    registeredDevices,
    sessionSummary,
  });
  account.monthlyWatchMinutes = Math.round(watchSeconds / 60);

  const referrerName =
    !referrerRes.error && referrerRes.data?.display_name
      ? String(referrerRes.data.display_name)
      : null;

  let referralSummary: { activeCount: number; monthlyScheduledRevenue: number } | null = null;
  if (profile.is_referrer || profile.is_admin) {
    const activeCount = !referralCountRes.error ? (referralCountRes.count ?? 0) : 0;
    referralSummary = {
      activeCount,
      monthlyScheduledRevenue: activeCount * 200,
    };
  }

  return {
    account,
    referrerName,
    referralSummary,
  };
}

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (!auth.ok) return auth.response;

  try {
    const payload = await enrichAccountResponse(auth.ctx.supabase, auth.ctx.profile);
    return NextResponse.json(
      {
        ...payload,
        source: "supabase",
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return safeJsonError(500, "アカウント情報の取得に失敗しました", error);
  }
}

export async function PATCH(request: Request) {
  const auth = await requireAuth(request);
  if (!auth.ok) return auth.response;

  const { supabase, authUser, profile } = auth.ctx;

  let body: Record<string, unknown>;
  try {
    const parsed = (await request.json()) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return safeJsonError(400, "リクエスト形式が不正です");
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return safeJsonError(400, "リクエストJSONが不正です");
  }

  // Block any self-service modification of billing status, privileges, or payout flags
  if (
    body.subscriptionStatus !== undefined ||
    body.subscription_status !== undefined ||
    body.isAdmin !== undefined ||
    body.is_admin !== undefined ||
    body.isPlayer !== undefined ||
    body.is_player !== undefined ||
    body.isReferrer !== undefined ||
    body.is_referrer !== undefined ||
    body.freeAccessType !== undefined ||
    body.free_access_type !== undefined ||
    body.countFreeWatchForPayout !== undefined ||
    body.count_free_watch_for_payout !== undefined ||
    body.billingSource !== undefined ||
    body.billing_source !== undefined
  ) {
    return safeJsonError(
      403,
      "契約ステータス・権限の変更は決済または運営管理からのみ行えます"
    );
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

  if (body.bankStatus !== undefined) {
    if (!profile.is_player && !profile.is_referrer && !profile.is_admin) {
      return safeJsonError(
        403,
        "振込先口座の設定はプレイヤー・紹介者・運営のみ利用できます"
      );
    }
    if (!profile.is_player && !profile.is_referrer && profile.is_admin === true) {
      const mfaResponse = checkAdminMfa(auth.ctx);
      if (mfaResponse) return mfaResponse;
    }
    if (body.bankStatus !== "登録済" && body.bankStatus !== "未登録") {
      return safeJsonError(400, "振込先口座のステータスが不正です");
    }
    updates.bank_status = body.bankStatus === "登録済" ? "registered" : "unregistered";
  }

  if (Object.keys(updates).length <= 1) {
    return safeJsonError(400, "更新対象の項目が指定されていません");
  }

  try {
    const { data, error } = await supabase
      .from("profiles")
      .update(updates)
      .eq("id", authUser.id)
      .select("*")
      .single();

    if (error || !data) {
      return safeJsonError(500, "アカウント情報の更新に失敗しました", error);
    }

    const enriched = await enrichAccountResponse(supabase, data as ProfileRow);
    return NextResponse.json(
      {
        updated: true,
        ...enriched,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return safeJsonError(500, "アカウント情報の更新に失敗しました", error);
  }
}
