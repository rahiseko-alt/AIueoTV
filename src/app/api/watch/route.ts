import { NextResponse } from "next/server";
import {
  checkFreeMemberMonthlyWatchQuota,
  evaluateWatchAccess,
  formatFreeMonthlyLimitMessage,
  requireAdmin,
  requireAuth,
  safeJsonError,
  verifyActiveUserSession,
} from "@/lib/auth/guard";
import { verifyWatchSessionToken } from "@/lib/security/watchToken";
import { getCurrentBillingMonthJst, isUuid } from "@/lib/supabase/mappers";
import { fetchMonthlyWatchSummaryWithFallback } from "@/lib/supabase/pagination";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isMissingWatchRpcError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = error.code || "";
  const msg = (error.message || "").toLowerCase();
  return (
    code === "PGRST202" ||
    code === "42883" ||
    msg.includes("record_verified_watch_heartbeat")
  );
}

function toMinutesMap(src: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(src)) {
    out[k] = Math.round(v / 60);
  }
  return out;
}

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const monthParam = new URL(request.url).searchParams.get("month");
  const billingMonth =
    monthParam && /^\d{4}-\d{2}$/.test(monthParam)
      ? monthParam
      : getCurrentBillingMonthJst();

  try {
    const summary = await fetchMonthlyWatchSummaryWithFallback(ctx.supabase, billingMonth);

    return NextResponse.json(
      {
        billingMonth,
        byProgram: toMinutesMap(summary.validSecByProgram),
        freeByProgram: toMinutesMap(summary.freeSecByProgram),
        byViewer: toMinutesMap(summary.secByViewer),
        byPlayer: toMinutesMap(summary.validSecByPlayer),
        freeByPlayer: toMinutesMap(summary.freeSecByPlayer),
        validSecondsByProgram: summary.validSecByProgram,
        freeSecondsByProgram: summary.freeSecByProgram,
        secondsByViewer: summary.secByViewer,
        validSecondsByPlayer: summary.validSecByPlayer,
        freeSecondsByPlayer: summary.freeSecByPlayer,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return safeJsonError(500, "視聴集計の取得に失敗しました", error);
  }
}

export async function POST(request: Request) {
  const auth = await requireAuth(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  let body: {
    programId?: unknown;
    watchSessionToken?: unknown;
    sessionId?: unknown;
    deviceId?: unknown;
    playedSeconds?: unknown;
    seq?: unknown;
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return safeJsonError(400, "不正なリクエスト形式です");
  }

  if (!body || typeof body !== "object") {
    return safeJsonError(400, "リクエストデータが不足しています");
  }

  if (!isUuid(body.programId)) {
    return safeJsonError(400, "番組IDが不正です");
  }
  const programId = body.programId;

  const sessionCheck = await verifyActiveUserSession(
    ctx.supabase,
    ctx.authUser.id,
    body.sessionId,
    body.deviceId
  );
  if (!sessionCheck.ok) {
    return safeJsonError(
      sessionCheck.status,
      sessionCheck.reason === "session-verification-unavailable"
        ? "セッション検証が一時的に利用できません"
        : "この端末の視聴セッションが無効です",
      undefined,
      { reason: sessionCheck.reason }
    );
  }

  const sessionId = String(body.sessionId);
  const deviceId = String(body.deviceId);

  const tokenCheck = verifyWatchSessionToken(body.watchSessionToken, {
    uid: ctx.authUser.id,
    pid: programId,
    sid: sessionId,
    did: deviceId,
  });
  if (!tokenCheck.valid) {
    return safeJsonError(403, "視聴セッション署名が無効です", undefined, {
      reason: tokenCheck.reason,
    });
  }
  const tokenPayload = tokenCheck.payload;

  const access = evaluateWatchAccess(ctx.profile);
  if (!access.allowed) {
    return safeJsonError(403, "視聴権限がありません", undefined, {
      reason: "no-watch-access",
    });
  }

  const rawPlayed =
    typeof body.playedSeconds === "number"
      ? body.playedSeconds
      : typeof body.playedSeconds === "string" && body.playedSeconds.trim() !== ""
        ? Number(body.playedSeconds)
        : NaN;
  if (!Number.isFinite(rawPlayed) || rawPlayed <= 0) {
    return safeJsonError(400, "playedSeconds は正の数値で指定してください");
  }

  const seq =
    typeof body.seq === "number"
      ? body.seq
      : typeof body.seq === "string" && body.seq.trim() !== ""
        ? Number(body.seq)
        : NaN;
  if (!Number.isInteger(seq) || seq < 1 || seq > 100_000) {
    return safeJsonError(400, "視聴シーケンス（seq）が不正です");
  }

  const rawPlayedRounded = Math.min(65, Math.max(1, Math.round(rawPlayed)));
  const billingMonth = getCurrentBillingMonthJst();

  const quota = await checkFreeMemberMonthlyWatchQuota(
    ctx.supabase,
    ctx.profile,
    ctx.authUser.id,
    billingMonth
  );
  if (!quota.ok) {
    return safeJsonError(503, "視聴上限の確認が一時的に利用できません", quota.error, {
      reason: "quota-check-unavailable",
    });
  }
  if (quota.exceeded) {
    return safeJsonError(
      403,
      formatFreeMonthlyLimitMessage(quota.limitSeconds),
      undefined,
      {
        reason: "free-monthly-limit-exceeded",
        usedSeconds: quota.usedSeconds,
        limitSeconds: quota.limitSeconds,
        remainingSeconds: 0,
      }
    );
  }

  try {
    // Atomic PostgreSQL RPC (locks viewer profile + verifies watch_sessions (jti, seq) + caps + inserts)
    const { data: rpcData, error: rpcErr } = await ctx.supabase.rpc(
      "record_verified_watch_heartbeat",
      {
        p_viewer_id: ctx.authUser.id,
        p_program_id: programId,
        p_session_id: sessionId,
        p_device_id: deviceId,
        p_token_jti: tokenPayload.jti,
        p_token_iat: tokenPayload.iat,
        p_seq: seq,
        p_raw_played: rawPlayedRounded,
        p_watch_type: access.watchType,
        p_access_counted: access.isCountedForPayout,
        p_billing_month: billingMonth,
      }
    );

    if (!rpcErr && rpcData && typeof rpcData === "object") {
      const rpcRes = rpcData as {
        status?: string;
        persisted?: boolean;
        creditedSeconds?: number;
        watchType?: "paid" | "free" | "self";
        isCountedForPayout?: boolean;
        retryAfterSec?: number;
      };

      if (rpcRes.status === "ok" && rpcRes.persisted) {
        const creditedSeconds = Number(rpcRes.creditedSeconds || 0);
        const nextUsedSeconds = quota.limited ? quota.usedSeconds + creditedSeconds : 0;
        const freeLimitReached =
          quota.limited && nextUsedSeconds >= quota.limitSeconds;
        return NextResponse.json(
          {
            persisted: true,
            creditedSeconds,
            watchType: rpcRes.watchType || "free",
            isCountedForPayout: Boolean(rpcRes.isCountedForPayout),
            ...(quota.limited
              ? {
                  freeLimitReached,
                  remainingSeconds: Math.max(0, quota.limitSeconds - nextUsedSeconds),
                  limitSeconds: quota.limitSeconds,
                  ...(freeLimitReached
                    ? { limitMessage: formatFreeMonthlyLimitMessage(quota.limitSeconds) }
                    : {}),
                }
              : {}),
          },
          { headers: { "Cache-Control": "no-store" } }
        );
      }

      if (rpcRes.status === "program_not_found") {
        return safeJsonError(404, "番組が見つかりません");
      }

      if (rpcRes.status === "profile_not_found" || rpcRes.status === "binding_mismatch") {
        return safeJsonError(403, "視聴セッションの整合性確認に失敗しました", undefined, {
          reason: rpcRes.status,
        });
      }

      if (rpcRes.status === "replay_seq") {
        return safeJsonError(409, "送信済みの視聴シーケンスです", undefined, {
          reason: "replay-seq",
        });
      }

      if (rpcRes.status === "watch_too_short" || rpcRes.status === "heartbeat_too_frequent") {
        const retryAfterSec = Math.max(1, Number(rpcRes.retryAfterSec || 15));
        const msg =
          rpcRes.status === "watch_too_short"
            ? "初回視聴ログの送信が早すぎます"
            : "視聴ログの送信間隔が短すぎます";
        const reason =
          rpcRes.status === "watch_too_short"
            ? "watch-too-short"
            : "heartbeat-too-frequent";
        const res = safeJsonError(429, msg, undefined, { reason, retryAfterSec });
        res.headers.set("Retry-After", String(retryAfterSec));
        return res;
      }

      if (rpcRes.status === "insufficient_seconds") {
        return safeJsonError(400, "有効な視聴秒数が不足しています");
      }
    }

    if (rpcErr && !isMissingWatchRpcError(rpcErr)) {
      return safeJsonError(500, "視聴ログの記録処理に失敗しました", rpcErr);
    }

    return safeJsonError(
      503,
      "視聴計測のデータベース関数が利用できないため記録を停止しました",
      rpcErr,
      { reason: "watch-rpc-unavailable" }
    );
  } catch (error) {
    return safeJsonError(500, "視聴ログの記録中にエラーが発生しました", error);
  }
}
