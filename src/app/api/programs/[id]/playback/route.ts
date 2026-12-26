import { NextResponse } from "next/server";
import {
  checkFreeMemberMonthlyWatchQuota,
  evaluateWatchAccess,
  formatFreeMonthlyLimitMessage,
  requireAuth,
  safeJsonError,
  verifyActiveUserSession,
} from "@/lib/auth/guard";
import {
  buildSignedBunnyPlaybackUrl,
  issueWatchSessionToken,
} from "@/lib/security/watchToken";
import { getCurrentBillingMonthJst, isUuid } from "@/lib/supabase/mappers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isMissingDeletedAtError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (error.message || "").toLowerCase().includes("deleted_at");
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return safeJsonError(400, "番組IDが不正です");
  }

  let body: { sessionId?: unknown; deviceId?: unknown };
  try {
    body = (await request.json()) as { sessionId?: unknown; deviceId?: unknown };
  } catch {
    return safeJsonError(400, "不正なリクエスト形式です");
  }

  if (!body || typeof body !== "object") {
    return safeJsonError(400, "セッション情報が不足しています");
  }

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

  const access = evaluateWatchAccess(ctx.profile);
  if (!access.allowed) {
    return safeJsonError(
      403,
      "視聴権限がありません（見放題プランまたは有効な無料枠が必要です）",
      undefined,
      { reason: "no-watch-access" }
    );
  }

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
    type PlaybackProgramRow = {
      id: string;
      player_id: string;
      video_url: string;
      duration_seconds: number;
      is_published: boolean;
      deleted_at?: string | null;
    };

    const loadProgram = async (): Promise<{
      program: PlaybackProgramRow | null;
      error: unknown;
    }> => {
      const resWithDeleted = await ctx.supabase
        .from("programs")
        .select("id, player_id, video_url, duration_seconds, is_published, deleted_at")
        .eq("id", id)
        .maybeSingle();

      if (resWithDeleted.error && isMissingDeletedAtError(resWithDeleted.error)) {
        const legacyRes = await ctx.supabase
          .from("programs")
          .select("id, player_id, video_url, duration_seconds, is_published")
          .eq("id", id)
          .maybeSingle();
        return {
          program: (legacyRes.data as PlaybackProgramRow | null) ?? null,
          error: legacyRes.error,
        };
      }
      return {
        program: (resWithDeleted.data as PlaybackProgramRow | null) ?? null,
        error: resWithDeleted.error,
      };
    };

    const { program, error: progErr } = await loadProgram();
    if (progErr) {
      return safeJsonError(500, "番組情報の取得に失敗しました", progErr);
    }

    if (
      !program ||
      program.is_published !== true ||
      (program.deleted_at !== undefined && program.deleted_at !== null) ||
      !program.video_url
    ) {
      return safeJsonError(404, "番組が見つかりません");
    }

    const signed = buildSignedBunnyPlaybackUrl(
      program.video_url,
      program.duration_seconds
    );

    if (!signed.playbackUrl) {
      return safeJsonError(
        503,
        "動画の署名付き再生URLを発行できませんでした。配信設定を確認してください。",
        undefined,
        { reason: signed.reason || "playback-signing-unavailable" }
      );
    }

    const watchSessionToken = issueWatchSessionToken({
      uid: ctx.authUser.id,
      pid: program.id,
      sid: String(body.sessionId),
      did: String(body.deviceId),
      dur: program.duration_seconds,
    });

    return NextResponse.json(
      {
        playbackUrl: signed.playbackUrl,
        tokenSigned: signed.tokenSigned,
        expiresAt: signed.expiresAt,
        watchSessionToken,
        heartbeatIntervalSec: 30,
        watchType: access.watchType,
        isCountedForPayout: access.isCountedForPayout,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return safeJsonError(500, "再生URLの生成に失敗しました", error);
  }
}
