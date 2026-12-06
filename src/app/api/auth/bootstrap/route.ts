import { NextResponse } from "next/server";
import { extractBearerToken, safeJsonError } from "@/lib/auth/guard";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import {
  getCurrentBillingMonthJst,
  mapProfileRowToUserAccount,
  mapSessionRowToPublicSummary,
  ProfileRow,
} from "@/lib/supabase/mappers";
import { fetchViewerWatchSecondsWithFallback } from "@/lib/supabase/pagination";
import { checkDistributedRateLimit, getClientIp } from "@/lib/security/rateLimit";
import { hashFreeInviteToken } from "@/lib/security/freeInviteToken";
import { normalizeReferralCode, sanitizeDisplayText } from "@/lib/security/urlValidator";
import {
  computeTwoWeekExpiryIso,
  UserDeviceRecord,
  UserSessionSummary,
} from "@/lib/rbac";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function sanitizeFallbackDisplayName(raw: unknown, maxLen: number): string | null {
  if (typeof raw !== "string") return null;
  const direct = sanitizeDisplayText(raw, maxLen);
  if (direct) return direct;
  const stripped = raw.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "").trim();
  return stripped.length > 0 ? stripped.slice(0, maxLen) : null;
}

export async function POST(request: Request) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return safeJsonError(503, "認証サーバーが利用できません");
  }

  const rl = await checkDistributedRateLimit(
    supabase,
    `bootstrap:${getClientIp(request)}`,
    15,
    60_000
  );
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: "リクエスト回数が上限に達しました。しばらく待ってから再試行してください",
        retryAfterSec: rl.retryAfterSec,
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(rl.retryAfterSec),
          "Cache-Control": "no-store",
        },
      }
    );
  }

  const token = extractBearerToken(request);
  if (!token) {
    return safeJsonError(401, "認証が必要です");
  }

  const { data: userData, error: userError } = await supabase.auth.getUser(token);
  if (userError || !userData?.user) {
    return safeJsonError(401, "認証トークンが無効または期限切れです", userError);
  }

  const authUser = userData.user;
  let body: {
    referralCode?: unknown;
    freeInviteToken?: unknown;
    displayName?: unknown;
  } = {};
  try {
    const parsed = (await request.json()) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      body = parsed as typeof body;
    }
  } catch {
    body = {};
  }

  let requestedDisplayName: string | null = null;
  if (typeof body.displayName === "string") {
    const stripped = body.displayName
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "")
      .trim();
    if (stripped.length > 60) {
      return safeJsonError(400, "表示名は60文字以内で指定してください");
    }
    requestedDisplayName = sanitizeDisplayText(body.displayName, 60);
  }

  const fallbackName =
    requestedDisplayName ||
    sanitizeFallbackDisplayName(authUser.user_metadata?.display_name, 60) ||
    sanitizeFallbackDisplayName(authUser.user_metadata?.full_name, 60) ||
    sanitizeFallbackDisplayName(authUser.user_metadata?.name, 60) ||
    sanitizeFallbackDisplayName(authUser.email?.split("@")[0], 60) ||
    "ユーザー";

  const generatedRefCode = authUser.id.replace(/-/g, "").slice(0, 8).toUpperCase();

  // Ensure profile exists
  const { data: existingProfile, error: existingProfileError } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", authUser.id)
    .maybeSingle();

  if (existingProfileError) {
    return safeJsonError(500, "アカウント情報の取得に失敗しました", existingProfileError);
  }

  let profile = existingProfile as ProfileRow | null;
  let isBrandNewProfile = false;

  if (!profile) {
    isBrandNewProfile = true;
    const defaultExpiry = computeTwoWeekExpiryIso();
    const { data: inserted, error: insertError } = await supabase
      .from("profiles")
      .upsert(
        {
          id: authUser.id,
          email: authUser.email || `${authUser.id}@users.aiueo.tv`,
          display_name: fallbackName,
          referral_code: generatedRefCode,
          free_access_type: "two_weeks",
          free_access_expires_at: defaultExpiry,
          count_free_watch_for_payout: false,
        },
        { onConflict: "id" }
      )
      .select("*")
      .single();

    if (insertError || !inserted) {
      return safeJsonError(500, "アカウントの初期作成に失敗しました", insertError);
    }
    profile = inserted as ProfileRow;
  }

  const updates: Record<string, unknown> = {};

  if (requestedDisplayName && requestedDisplayName !== profile.display_name) {
    updates.display_name = requestedDisplayName;
  }

  // Initial admin promotion ONLY when zero admins exist AND verified email matches INITIAL_ADMIN_EMAIL
  const initialAdminEmail = process.env.INITIAL_ADMIN_EMAIL?.trim().toLowerCase();
  const isEmailVerified = Boolean(
    authUser.email_confirmed_at ||
      (authUser as { confirmed_at?: string | null }).confirmed_at ||
      authUser.app_metadata?.provider === "google"
  );
  if (
    initialAdminEmail &&
    isEmailVerified &&
    authUser.email?.trim().toLowerCase() === initialAdminEmail &&
    !profile.is_admin
  ) {
    const adminRes = await supabase
      .from("profiles")
      .select("*", { count: "exact", head: true })
      .eq("is_admin", true);

    if (!adminRes.error && (adminRes.count ?? 0) === 0) {
      updates.is_admin = true;
      updates.is_player = true;
      updates.is_referrer = true;
      updates.free_access_type = "unlimited";
      updates.free_access_expires_at = null;
      updates.count_free_watch_for_payout = false;
    }
  }

  // Lock immutable referred_by_user_id ONLY on fresh unbilled signup (works both pre- and post-trigger)
  const metaRef =
    typeof authUser.user_metadata?.referred_by_code === "string"
      ? authUser.user_metadata.referred_by_code
      : "";
  const normalizedRefCode =
    body.referralCode !== undefined && body.referralCode !== null && body.referralCode !== ""
      ? normalizeReferralCode(body.referralCode)
      : normalizeReferralCode(metaRef);

  const metaFreeToken =
    typeof authUser.user_metadata?.free_invite_token === "string"
      ? authUser.user_metadata.free_invite_token
      : "";
  const rawFreeInviteToken =
    body.freeInviteToken !== undefined && body.freeInviteToken !== null && body.freeInviteToken !== ""
      ? body.freeInviteToken
      : metaFreeToken;
  const freeInviteTokenHash = hashFreeInviteToken(rawFreeInviteToken);

  const joinedMs = profile.joined_at ? Date.parse(profile.joined_at) : NaN;
  const isRecentTriggerProfile =
    Number.isFinite(joinedMs) &&
    Date.now() - joinedMs >= -60_000 &&
    Date.now() - joinedMs <= 10 * 60 * 1000 &&
    profile.subscription_status === "none" &&
    (profile.billing_source ?? "none") === "none" &&
    !profile.referred_by_user_id &&
    profile.free_access_type === "two_weeks";
  const canApplyInitialReferral =
    (isBrandNewProfile || isRecentTriggerProfile) &&
    !profile.referred_by_user_id &&
    profile.subscription_status === "none" &&
    (profile.billing_source ?? "none") === "none";

  if (normalizedRefCode && canApplyInitialReferral) {
    const codeVariants = Array.from(
      new Set([
        normalizedRefCode,
        normalizedRefCode.toLowerCase(),
        normalizedRefCode.toUpperCase(),
      ])
    );

    const { data: candidates } = await supabase
      .from("profiles")
      .select("id, is_admin, is_referrer, referral_code")
      .in("referral_code", codeVariants)
      .limit(5);

    const referrer =
      candidates?.find((c) => c.referral_code === normalizedRefCode) ||
      candidates?.find(
        (c) => (c.referral_code || "").toLowerCase() === normalizedRefCode.toLowerCase()
      ) ||
      null;

    if (
      referrer?.id &&
      referrer.id !== profile.id &&
      (referrer.is_referrer === true || referrer.is_admin === true)
    ) {
      updates.referred_by_user_id = referrer.id;
    }
  }

  // Dedicated admin-issued free invite token: verified, consumed, and privilege granted
  // atomically inside a SINGLE PostgreSQL transaction via consume_free_invite_token().
  // (Normal referral codes can NEVER escalate to unlimited free access.)
  if (freeInviteTokenHash && canApplyInitialReferral) {
    const { data: consumeRes, error: consumeErr } = await supabase.rpc(
      "consume_free_invite_token",
      {
        p_token_hash: freeInviteTokenHash,
        p_user_id: profile.id,
      }
    );

    if (
      !consumeErr &&
      consumeRes &&
      typeof consumeRes === "object" &&
      (consumeRes as { ok?: boolean }).ok === true
    ) {
      const rpcObj = consumeRes as {
        ok?: boolean;
        createdByUserId?: string;
        privilegeGranted?: boolean;
      };
      if (rpcObj.privilegeGranted === true) {
        // Privilege was already atomically committed on profiles inside the RPC transaction.
        profile = {
          ...profile,
          free_access_type: "unlimited",
          free_access_expires_at: null,
          count_free_watch_for_payout: false,
          referred_by_user_id:
            profile.referred_by_user_id ||
            (typeof rpcObj.createdByUserId === "string" && rpcObj.createdByUserId !== profile.id
              ? rpcObj.createdByUserId
              : null),
        };
      } else {
        updates.free_access_type = "unlimited";
        updates.free_access_expires_at = null;
        updates.count_free_watch_for_payout = false;

        if (
          !updates.referred_by_user_id &&
          typeof rpcObj.createdByUserId === "string" &&
          rpcObj.createdByUserId !== profile.id
        ) {
          updates.referred_by_user_id = rpcObj.createdByUserId;
        }
      }
    }
  }

  const googleIdentityData = (
    authUser.identities?.find((id) => id.provider === "google") || authUser.identities?.[0]
  )?.identity_data as Record<string, unknown> | undefined;

  const rawAvatarUrl =
    (typeof authUser.user_metadata?.avatar_url === "string" &&
      authUser.user_metadata.avatar_url.trim()) ||
    (typeof authUser.user_metadata?.picture === "string" &&
      authUser.user_metadata.picture.trim()) ||
    (typeof googleIdentityData?.avatar_url === "string" &&
      googleIdentityData.avatar_url.trim()) ||
    (typeof googleIdentityData?.picture === "string" &&
      googleIdentityData.picture.trim()) ||
    null;

  const googleAvatarUrl =
    rawAvatarUrl && rawAvatarUrl.startsWith("https://") && rawAvatarUrl.length <= 2048
      ? rawAvatarUrl
      : null;

  if (googleAvatarUrl && googleAvatarUrl !== profile.avatar_url) {
    updates.avatar_url = googleAvatarUrl;
  }

  if (Object.keys(updates).length > 0) {
    updates.updated_at = new Date().toISOString();
    const { data: updated, error: updateError } = await supabase
      .from("profiles")
      .update(updates)
      .eq("id", authUser.id)
      .select("*")
      .single();

    if (updateError) {
      // Allow omitting ONLY avatar_url if that column is not yet present; never strip control/role columns
      if ("avatar_url" in updates) {
        const fallbackUpdates = { ...updates };
        delete fallbackUpdates.avatar_url;
        if (Object.keys(fallbackUpdates).length > 1) {
          const { data: legacyUpdated, error: legacyUpdateErr } = await supabase
            .from("profiles")
            .update(fallbackUpdates)
            .eq("id", authUser.id)
            .select("*")
            .single();
          if (legacyUpdateErr || !legacyUpdated) {
            return safeJsonError(500, "アカウント情報の更新に失敗しました", legacyUpdateErr);
          }
          profile = legacyUpdated as ProfileRow;
        }
      } else {
        return safeJsonError(500, "アカウント情報の更新に失敗しました", updateError);
      }
    } else if (updated) {
      profile = updated as ProfileRow;
    }
  }

  const billingMonth = getCurrentBillingMonthJst();
  const [watchSecondsResult, devicesRes, sessionRes, referrerRes, referralCountRes] =
    await Promise.all([
      fetchViewerWatchSecondsWithFallback(supabase, profile.id, billingMonth).catch((err) => {
        console.warn("[Bootstrap] watch seconds fetch failed:", err);
        return 0;
      }),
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

  const mappedAccount = mapProfileRowToUserAccount(profile, {
    registeredDevices,
    sessionSummary,
  });
  mappedAccount.monthlyWatchMinutes = Math.round(watchSecondsResult / 60);
  if (!mappedAccount.avatarUrl && googleAvatarUrl) {
    mappedAccount.avatarUrl = googleAvatarUrl;
  }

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

  return NextResponse.json(
    {
      account: mappedAccount,
      referrerName,
      referralSummary,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
