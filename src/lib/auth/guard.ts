import { NextResponse } from "next/server";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import type { ProfileRow } from "@/lib/supabase/mappers";
import { isValidClientIdentifier } from "@/lib/security/urlValidator";

export interface AuthContext {
  supabase: SupabaseClient;
  authUser: User;
  profile: ProfileRow;
  accessToken: string;
}

export type AuthGuardResult =
  | { ok: true; ctx: AuthContext }
  | { ok: false; response: NextResponse };

export function safeJsonError(
  status: number,
  publicMessage: string,
  internalError?: unknown,
  extra?: Record<string, unknown>
): NextResponse {
  if (internalError !== undefined) {
    console.error(`[API Error ${status}] ${publicMessage}:`, internalError);
  }
  return NextResponse.json(
    { error: publicMessage, ...(extra || {}) },
    { status, headers: { "Cache-Control": "no-store" } }
  );
}

export function extractBearerToken(request: Request): string {
  const header = request.headers.get("authorization") || "";
  if (!header.toLowerCase().startsWith("bearer ")) {
    return "";
  }
  return header.slice(7).trim();
}

export async function requireAuth(request: Request): Promise<AuthGuardResult> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return {
      ok: false,
      response: safeJsonError(503, "認証サーバーが利用できません"),
    };
  }

  const token = extractBearerToken(request);
  if (!token) {
    return {
      ok: false,
      response: safeJsonError(401, "認証が必要です"),
    };
  }

  const { data: userData, error: userError } = await supabase.auth.getUser(token);
  if (userError || !userData?.user) {
    return {
      ok: false,
      response: safeJsonError(401, "認証トークンが無効または期限切れです", userError),
    };
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userData.user.id)
    .maybeSingle();

  if (profileError) {
    return {
      ok: false,
      response: safeJsonError(500, "アカウント情報の取得に失敗しました", profileError),
    };
  }

  if (!profile) {
    return {
      ok: false,
      response: safeJsonError(403, "アカウントの初期登録が完了していません"),
    };
  }

  return {
    ok: true,
    ctx: {
      supabase,
      authUser: userData.user,
      profile: profile as ProfileRow,
      accessToken: token,
    },
  };
}

export function extractJwtAal(accessToken: string): string | null {
  try {
    const parts = accessToken.split(".");
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const json = Buffer.from(padded, "base64").toString("utf8");
    const payload = JSON.parse(json) as { aal?: unknown };
    return typeof payload.aal === "string" ? payload.aal : null;
  } catch {
    return null;
  }
}

export function checkAdminMfa(ctx: AuthContext): NextResponse | null {
  const requireMfaEnv = process.env.REQUIRE_ADMIN_MFA?.trim().toLowerCase() === "true";
  const hasVerifiedMfaFactor = Array.isArray(ctx.authUser.factors)
    ? ctx.authUser.factors.some((f) => f.status === "verified")
    : false;

  if (requireMfaEnv || hasVerifiedMfaFactor) {
    const aal = extractJwtAal(ctx.accessToken);
    if (aal !== "aal2") {
      return safeJsonError(
        403,
        "運営管理操作には二段階認証（MFA）でのログインが必要です。アカウント設定からMFA認証を完了してください。",
        undefined,
        { mfaRequired: true, currentAal: aal || "aal1" }
      );
    }
  }

  return null;
}

export async function requireAdmin(request: Request): Promise<AuthGuardResult> {
  const auth = await requireAuth(request);
  if (!auth.ok) return auth;
  if (auth.ctx.profile.is_admin !== true) {
    return {
      ok: false,
      response: safeJsonError(403, "運営管理者権限が必要です"),
    };
  }

  const mfaResponse = checkAdminMfa(auth.ctx);
  if (mfaResponse) {
    return { ok: false, response: mfaResponse };
  }

  return auth;
}

export async function requirePlayerOrAdmin(request: Request): Promise<AuthGuardResult> {
  const auth = await requireAuth(request);
  if (!auth.ok) return auth;
  if (auth.ctx.profile.is_player !== true && auth.ctx.profile.is_admin !== true) {
    return {
      ok: false,
      response: safeJsonError(403, "プレイヤーまたは運営管理者権限が必要です"),
    };
  }
  if (auth.ctx.profile.is_player !== true && auth.ctx.profile.is_admin === true) {
    const mfaResponse = checkAdminMfa(auth.ctx);
    if (mfaResponse) {
      return { ok: false, response: mfaResponse };
    }
  }
  return auth;
}

export async function requireReferrerOrAdmin(request: Request): Promise<AuthGuardResult> {
  const auth = await requireAuth(request);
  if (!auth.ok) return auth;
  if (auth.ctx.profile.is_referrer !== true && auth.ctx.profile.is_admin !== true) {
    return {
      ok: false,
      response: safeJsonError(403, "紹介者または運営管理者権限が必要です"),
    };
  }
  if (auth.ctx.profile.is_referrer !== true && auth.ctx.profile.is_admin === true) {
    const mfaResponse = checkAdminMfa(auth.ctx);
    if (mfaResponse) {
      return { ok: false, response: mfaResponse };
    }
  }
  return auth;
}

export {
  evaluateWatchAccess,
  formatFreeMonthlyLimitMessage,
  getFreeMemberMonthlyWatchLimitSeconds,
  isSubjectToFreeMonthlyWatchLimit,
} from "./watchAccess";
import {
  getFreeMemberMonthlyWatchLimitSeconds,
  isSubjectToFreeMonthlyWatchLimit,
  type WatchAccessProfileLike,
} from "./watchAccess";

export type FreeMonthlyWatchQuotaResult =
  | {
      ok: true;
      limited: false;
      exceeded: false;
      usedSeconds: 0;
      limitSeconds: null;
      remainingSeconds: null;
    }
  | {
      ok: true;
      limited: true;
      exceeded: boolean;
      usedSeconds: number;
      limitSeconds: number;
      remainingSeconds: number;
    }
  | {
      ok: false;
      error: unknown;
    };

/**
 * Check a free member's cumulative monthly watched seconds in `watch_logs`.
 * Paid Stripe subscribers and admins are exempt (`limited: false`).
 * Fails closed (`ok: false`) if the database query fails.
 */
export async function checkFreeMemberMonthlyWatchQuota(
  supabase: SupabaseClient,
  profile: WatchAccessProfileLike | null | undefined,
  userId: string,
  billingMonth: string
): Promise<FreeMonthlyWatchQuotaResult> {
  if (!isSubjectToFreeMonthlyWatchLimit(profile)) {
    return {
      ok: true,
      limited: false,
      exceeded: false,
      usedSeconds: 0,
      limitSeconds: null,
      remainingSeconds: null,
    };
  }

  const limitSeconds = getFreeMemberMonthlyWatchLimitSeconds();
  const pageSize = 1000;
  const maxPages = 50;
  let usedSeconds = 0;

  try {
    for (let page = 0; page < maxPages; page += 1) {
      const from = page * pageSize;
      const to = from + pageSize - 1;
      const { data, error } = await supabase
        .from("watch_logs")
        .select("watched_seconds")
        .eq("viewer_id", userId)
        .eq("billing_month", billingMonth)
        .range(from, to);

      if (error) {
        return { ok: false, error };
      }

      const rows = Array.isArray(data)
        ? (data as Array<{ watched_seconds?: number | string | null }>)
        : [];
      for (const row of rows) {
        const sec = Number(row.watched_seconds || 0);
        if (Number.isFinite(sec) && sec > 0) {
          usedSeconds += sec;
        }
      }

      if (usedSeconds >= limitSeconds || rows.length < pageSize) {
        break;
      }
    }
  } catch (error) {
    return { ok: false, error };
  }

  const remainingSeconds = Math.max(0, limitSeconds - usedSeconds);
  return {
    ok: true,
    limited: true,
    exceeded: usedSeconds >= limitSeconds,
    usedSeconds,
    limitSeconds,
    remainingSeconds,
  };
}

export async function verifyActiveUserSession(
  supabase: SupabaseClient,
  userId: string,
  sessionId: unknown,
  deviceId: unknown
): Promise<{ ok: true } | { ok: false; status: number; reason: string }> {
  if (!isValidClientIdentifier(sessionId) || !isValidClientIdentifier(deviceId)) {
    return { ok: false, status: 403, reason: "invalid-session-identifiers" };
  }

  const [deviceRes, sessionRes] = await Promise.all([
    supabase
      .from("user_devices")
      .select("device_id")
      .eq("user_id", userId)
      .eq("device_id", deviceId)
      .eq("is_revoked", false)
      .maybeSingle(),
    supabase
      .from("user_sessions")
      .select("active_session_id, active_device_id")
      .eq("user_id", userId)
      .maybeSingle(),
  ]);

  if (deviceRes.error || sessionRes.error) {
    return { ok: false, status: 503, reason: "session-verification-unavailable" };
  }

  if (!deviceRes.data) {
    return { ok: false, status: 403, reason: "device-not-registered" };
  }

  const active = sessionRes.data;
  if (
    !active ||
    !active.active_session_id ||
    active.active_session_id !== sessionId ||
    active.active_device_id !== deviceId
  ) {
    return { ok: false, status: 403, reason: "session-not-active" };
  }

  return { ok: true };
}

export async function recordAdminAuditLog(
  supabase: SupabaseClient,
  entry: {
    actorUserId: string;
    action: string;
    targetType: string;
    targetId: string;
    beforeData?: Record<string, unknown> | null;
    afterData?: Record<string, unknown> | null;
    ipHash?: string | null;
    strict?: boolean;
  }
): Promise<{ ok: boolean; error?: string }> {
  try {
    const { error } = await supabase.from("admin_audit_logs").insert({
      actor_user_id: entry.actorUserId,
      action: entry.action,
      target_type: entry.targetType,
      target_id: entry.targetId,
      before_data: entry.beforeData ?? null,
      after_data: entry.afterData ?? null,
      ip_hash: entry.ipHash ?? null,
    });
    if (error) {
      if (entry.strict) {
        console.error("[AuditLog] CRITICAL insert failure:", error.message);
      } else {
        console.warn("[AuditLog] skipped insert:", error.message);
      }
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (entry.strict) {
      console.error("[AuditLog] CRITICAL unexpected error:", message);
    } else {
      console.warn("[AuditLog] unexpected error:", err);
    }
    return { ok: false, error: message };
  }
}
