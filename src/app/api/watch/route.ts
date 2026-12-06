import { NextResponse } from "next/server";
import {
  evaluateWatchAccess,
  requireAdmin,
  requireAuth,
  safeJsonError,
  verifyActiveUserSession,
} from "@/lib/auth/guard";
import { withUserLock } from "@/lib/security/rateLimit";
import { verifyWatchSessionToken } from "@/lib/security/watchToken";
import { getCurrentBillingMonthJst, isUuid } from "@/lib/supabase/mappers";
import { fetchMonthlyWatchSummaryWithFallback } from "@/lib/supabase/pagination";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LOG_PAGE_SIZE = 1000;
const MAX_24H_PAGES = 10;
const lastSeqByJti = new Map<string, number>();

function isMissingDeletedAtError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (error.message || "").toLowerCase().includes("deleted_at");
}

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

  try {
    // 0. Atomic PostgreSQL RPC (locks viewer profile + verifies watch_sessions (jti, seq) + caps + inserts)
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
        return NextResponse.json(
          {
            persisted: true,
            creditedSeconds: Number(rpcRes.creditedSeconds || 0),
            watchType: rpcRes.watchType || "free",
            isCountedForPayout: Boolean(rpcRes.isCountedForPayout),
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

    if (process.env.NODE_ENV === "production") {
      return safeJsonError(
        503,
        "視聴計測のデータベース関数が利用できないため記録を停止しました",
        rpcErr,
        { reason: "watch-rpc-unavailable" }
      );
    }

    type WatchProgramRow = {
      id: string;
      player_id: string;
      duration_seconds: number;
      is_published: boolean;
      deleted_at?: string | null;
    };

    const loadProgram = async (): Promise<{
      program: WatchProgramRow | null;
      error: unknown;
    }> => {
      const progWithDeleted = await ctx.supabase
        .from("programs")
        .select("id, player_id, duration_seconds, is_published, deleted_at")
        .eq("id", programId)
        .maybeSingle();

      if (progWithDeleted.error && isMissingDeletedAtError(progWithDeleted.error)) {
        const legacyProg = await ctx.supabase
          .from("programs")
          .select("id, player_id, duration_seconds, is_published")
          .eq("id", programId)
          .maybeSingle();
        return {
          program: (legacyProg.data as WatchProgramRow | null) ?? null,
          error: legacyProg.error,
        };
      }
      return {
        program: (progWithDeleted.data as WatchProgramRow | null) ?? null,
        error: progWithDeleted.error,
      };
    };

    const { program, error: progErr } = await loadProgram();
    if (progErr) {
      return safeJsonError(500, "番組情報の取得に失敗しました", progErr);
    }

    if (
      !program ||
      program.is_published !== true ||
      (program.deleted_at !== undefined && program.deleted_at !== null)
    ) {
      return safeJsonError(404, "番組が見つかりません");
    }

    const activeProgram = program;

    return await withUserLock(ctx.authUser.id, async () => {
      const prevSeq = lastSeqByJti.get(tokenPayload.jti) ?? 0;
      if (seq <= prevSeq) {
        return safeJsonError(409, "送信済みの視聴シーケンスです", undefined, {
          reason: "replay-seq",
        });
      }

      const nowMs = Date.now();
      const since24hIso = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();

      // 1. Fetch latest log and 24h logs for this viewer
      const { data: latestRows, error: latestErr } = await ctx.supabase
        .from("watch_logs")
        .select("recorded_at")
        .eq("viewer_id", ctx.authUser.id)
        .order("recorded_at", { ascending: false })
        .limit(1);

      if (latestErr) {
        return safeJsonError(500, "視聴履歴の確認に失敗しました", latestErr);
      }

      const prevLog = latestRows && latestRows.length > 0 ? latestRows[0] : null;

      let program24hSeconds = 0;
      let totalValid24hSeconds = 0;

      for (let page = 0; page < MAX_24H_PAGES; page += 1) {
        const from = page * LOG_PAGE_SIZE;
        const to = from + LOG_PAGE_SIZE - 1;
        const { data: logs24h, error: logs24hErr } = await ctx.supabase
          .from("watch_logs")
          .select("program_id, watched_seconds, is_counted_for_payout")
          .eq("viewer_id", ctx.authUser.id)
          .gte("recorded_at", since24hIso)
          .order("id", { ascending: true })
          .range(from, to);

        if (logs24hErr) {
          return safeJsonError(500, "24時間視聴履歴の確認に失敗しました", logs24hErr);
        }

        const rows = (logs24h || []) as Array<{
          program_id: string;
          watched_seconds: number;
          is_counted_for_payout?: boolean | null;
        }>;

        for (const row of rows) {
          const sec = Math.max(0, Number(row.watched_seconds || 0));
          if (row.program_id === activeProgram.id) {
            program24hSeconds += sec;
          }
          if (row.is_counted_for_payout === true) {
            totalValid24hSeconds += sec;
          }
        }

        if (rows.length < LOG_PAGE_SIZE) {
          break;
        }
      }

      // 2. Rate & elapsed time verification
      const elapsedSinceStart = nowMs / 1000 - tokenPayload.iat;
      let elapsedSinceLast = Infinity;

      if (elapsedSinceStart < 15) {
        const retryAfterSec = Math.max(1, Math.ceil(15 - elapsedSinceStart));
        const res = safeJsonError(
          429,
          "初回視聴ログの送信が早すぎます",
          undefined,
          { reason: "watch-too-short", retryAfterSec }
        );
        res.headers.set("Retry-After", String(retryAfterSec));
        return res;
      }

      if (prevLog) {
        const prevMs = Date.parse(String(prevLog.recorded_at || ""));
        if (!Number.isFinite(prevMs)) {
          return safeJsonError(500, "視聴履歴の時刻形式が不正です");
        }
        elapsedSinceLast = (nowMs - prevMs) / 1000;
        if (elapsedSinceLast < 25) {
          const retryAfterSec = Math.max(1, Math.ceil(25 - elapsedSinceLast));
          const res = safeJsonError(
            429,
            "視聴ログの送信間隔が短すぎます",
            undefined,
            { reason: "heartbeat-too-frequent", retryAfterSec }
          );
          res.headers.set("Retry-After", String(retryAfterSec));
          return res;
        }
      }

      // 3. Per-heartbeat credit cap
      const claimed = rawPlayedRounded;
      const effectiveElapsed = Math.min(elapsedSinceLast, elapsedSinceStart);
      const maxElapsed = Math.min(65, Math.floor(effectiveElapsed) + 1);
      const creditedSeconds = Math.min(claimed, maxElapsed);

      if (!Number.isFinite(creditedSeconds) || creditedSeconds < 1) {
        return safeJsonError(400, "有効な視聴秒数が不足しています");
      }

      // 4. Payout eligibility checks (fail-closed)
      let watchType: "paid" | "free" | "self" = access.watchType;
      let isCountedForPayout = access.isCountedForPayout;

      if (activeProgram.player_id === ctx.authUser.id) {
        watchType = "self";
        isCountedForPayout = false;
      } else {
        const programCapSec = Math.max((activeProgram.duration_seconds || 60) * 2, 600);
        const dailyValidCapSec = 8 * 3600;
        if (
          program24hSeconds + creditedSeconds > programCapSec ||
          totalValid24hSeconds + creditedSeconds > dailyValidCapSec
        ) {
          isCountedForPayout = false;
        }
      }

      // 5. Explicit insert (NEVER omit watch_type or is_counted_for_payout)
      let { error: insertErr } = await ctx.supabase.from("watch_logs").insert({
        viewer_id: ctx.authUser.id,
        program_id: activeProgram.id,
        player_id: activeProgram.player_id,
        watched_seconds: creditedSeconds,
        watch_type: watchType,
        is_counted_for_payout: isCountedForPayout,
        billing_month: billingMonth,
      });

      if (insertErr && watchType === "self") {
        const msg = (insertErr.message || "").toLowerCase();
        const isSelfCheckViolation =
          insertErr.code === "23514" || msg.includes("watch_type") || msg.includes("check");
        if (isSelfCheckViolation) {
          watchType = "free";
          isCountedForPayout = false;
          const retry = await ctx.supabase.from("watch_logs").insert({
            viewer_id: ctx.authUser.id,
            program_id: activeProgram.id,
            player_id: activeProgram.player_id,
            watched_seconds: creditedSeconds,
            watch_type: "free",
            is_counted_for_payout: false,
            billing_month: billingMonth,
          });
          insertErr = retry.error;
        }
      }

      if (insertErr) {
        return safeJsonError(500, "視聴ログの保存に失敗しました", insertErr);
      }

      if (lastSeqByJti.size >= 10_000) {
        const firstKey = lastSeqByJti.keys().next().value;
        if (firstKey) lastSeqByJti.delete(firstKey);
      }
      lastSeqByJti.set(tokenPayload.jti, seq);

      return NextResponse.json(
        {
          persisted: true,
          creditedSeconds,
          watchType,
          isCountedForPayout,
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    });
  } catch (error) {
    return safeJsonError(500, "視聴ログの記録中にエラーが発生しました", error);
  }
}
