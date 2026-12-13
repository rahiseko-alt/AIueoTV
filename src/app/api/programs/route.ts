import { NextResponse } from "next/server";
import type { ProgramItem } from "@/data/platformData";
import {
  checkAdminMfa,
  recordAdminAuditLog,
  requirePlayerOrAdmin,
  safeJsonError,
} from "@/lib/auth/guard";
import { extractBunnyEmbedInfo, fetchBunnyVideoMetadata } from "@/lib/bunny/verifyVideo";
import { checkDistributedRateLimit, hashClientIpSalted } from "@/lib/security/rateLimit";
import {
  isAllowedThumbnailUrl,
  isAllowedVideoUrl,
  sanitizeDisplayText,
} from "@/lib/security/urlValidator";
import {
  getCurrentBillingMonthJst,
  isUuid,
  mapProgramRowToProgramItem,
  ProgramRow,
} from "@/lib/supabase/mappers";
import { fetchMonthlyWatchSummaryWithFallback } from "@/lib/supabase/pagination";
import { getSupabaseAdminClient, isDemoFallbackAllowed } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isMissingDeletedAtError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (error.message || "").toLowerCase().includes("deleted_at");
}

export async function GET() {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    if (!isDemoFallbackAllowed()) {
      return safeJsonError(503, "番組データベースが利用できません");
    }
    return NextResponse.json(
      { programs: [], source: "mock" },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    let progRes = await supabase
      .from("programs")
      .select("*")
      .eq("is_published", true)
      .is("deleted_at", null)
      .order("created_at", { ascending: false });

    if (progRes.error && isMissingDeletedAtError(progRes.error)) {
      progRes = await supabase
        .from("programs")
        .select("*")
        .eq("is_published", true)
        .order("created_at", { ascending: false });
    }

    if (progRes.error) {
      return safeJsonError(500, "番組一覧の取得に失敗しました", progRes.error);
    }

    const rows = (progRes.data || []) as ProgramRow[];
    let programs: ProgramItem[] = [];

    if (rows.length > 0) {
      const playerIds = Array.from(new Set(rows.map((r) => r.player_id).filter(Boolean)));
      const playerNameById = new Map<string, string>();

      const billingMonth = getCurrentBillingMonthJst();
      const [profilesRes, watchSummary] = await Promise.all([
        playerIds.length > 0
          ? supabase.from("profiles").select("id, display_name").in("id", playerIds)
          : Promise.resolve({ data: [], error: null }),
        fetchMonthlyWatchSummaryWithFallback(supabase, billingMonth),
      ]);

      if (profilesRes.error) {
        console.warn("[Programs GET] Failed to load player display names:", profilesRes.error.message);
      } else {
        for (const p of (profilesRes.data || []) as Array<{ id: string; display_name?: string | null }>) {
          playerNameById.set(p.id, p.display_name || "プレイヤー");
        }
      }

      programs = rows.map((row) => {
        const validWatchSeconds = watchSummary.validSecByProgram[row.id] || 0;
        const freeWatchSeconds = watchSummary.freeSecByProgram[row.id] || 0;
        const totalWatchMinutes = Math.round(validWatchSeconds / 60);
        const freeWatchMinutes = Math.round(freeWatchSeconds / 60);

        return mapProgramRowToProgramItem(
          { ...row, video_url: "" },
          playerNameById.get(row.player_id) || "プレイヤー",
          totalWatchMinutes,
          freeWatchMinutes,
          validWatchSeconds,
          freeWatchSeconds
        );
      });
    }

    return NextResponse.json(
      { programs, source: "supabase" },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return safeJsonError(500, "番組一覧の取得中にエラーが発生しました", error);
  }
}

interface CreateProgramPayload {
  title?: unknown;
  videoUrl?: unknown;
  thumbnailUrl?: unknown;
  durationSeconds?: unknown;
  durationMinutes?: unknown;
  playerId?: unknown;
}

export async function POST(request: Request) {
  const auth = await requirePlayerOrAdmin(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const rl = await checkDistributedRateLimit(
    ctx.supabase,
    `prog-create:${ctx.authUser.id}`,
    10,
    3600_000
  );
  if (!rl.allowed) {
    const res = safeJsonError(
      429,
      "番組登録の上限に達しました。しばらく待ってから再度お試しください。",
      undefined,
      { retryAfterSec: rl.retryAfterSec }
    );
    res.headers.set("Retry-After", String(rl.retryAfterSec));
    return res;
  }

  let payload: CreateProgramPayload;
  try {
    payload = (await request.json()) as CreateProgramPayload;
  } catch {
    return safeJsonError(400, "不正なリクエスト形式です");
  }

  if (!payload || typeof payload !== "object") {
    return safeJsonError(400, "番組データが不足しています");
  }

  const title = sanitizeDisplayText(payload.title, 120);
  if (!title) {
    return safeJsonError(400, "タイトルは1〜120文字で入力してください");
  }

  if (!isAllowedVideoUrl(payload.videoUrl)) {
    return safeJsonError(400, "許可されていない動画URLです");
  }
  const videoUrl = String(payload.videoUrl).trim();

  let thumbnailUrl: string | null = null;
  if (
    payload.thumbnailUrl !== undefined &&
    payload.thumbnailUrl !== null &&
    payload.thumbnailUrl !== ""
  ) {
    if (!isAllowedThumbnailUrl(payload.thumbnailUrl)) {
      return safeJsonError(400, "許可されていないサムネイルURLです");
    }
    thumbnailUrl = String(payload.thumbnailUrl).trim();
  }

  let durationSeconds: number | null = null;
  if (typeof payload.durationSeconds === "number") {
    if (
      Number.isInteger(payload.durationSeconds) &&
      payload.durationSeconds >= 1 &&
      payload.durationSeconds <= 14400
    ) {
      durationSeconds = payload.durationSeconds;
    }
  } else if (payload.durationSeconds === undefined && typeof payload.durationMinutes === "number") {
    const converted = Math.round(payload.durationMinutes * 60);
    if (
      Number.isFinite(payload.durationMinutes) &&
      Number.isInteger(converted) &&
      converted >= 1 &&
      converted <= 14400
    ) {
      durationSeconds = converted;
    }
  }

  if (durationSeconds === null) {
    return safeJsonError(400, "再生時間（durationSeconds）は1〜14400の整数で指定してください");
  }

  const isProxyRegistration =
    isUuid(payload.playerId) && payload.playerId !== ctx.authUser.id;
  if (isProxyRegistration) {
    if (ctx.profile.is_admin !== true) {
      return safeJsonError(403, "他プレイヤーの代理番組登録には運営管理者権限が必要です");
    }
    const mfaResponse = checkAdminMfa(ctx);
    if (mfaResponse) return mfaResponse;
  }

  // Server-side Bunny Stream video ownership & authoritative duration verification
  const bunnyInfo = extractBunnyEmbedInfo(videoUrl);
  const bunnyConfigured = Boolean(
    process.env.BUNNY_STREAM_API_KEY?.trim() && process.env.BUNNY_STREAM_LIBRARY_ID?.trim()
  );

  if (!bunnyConfigured && process.env.NODE_ENV === "production") {
    return safeJsonError(
      503,
      "動画配信サーバー（Bunny Stream）の検証設定が未構成のため登録を停止しました",
      undefined,
      { reason: "bunny-verification-unavailable" }
    );
  }

  if (bunnyConfigured) {
    if (!bunnyInfo) {
      return safeJsonError(
        400,
        "Bunny Stream の正規エンベッドURLのみ登録できます"
      );
    }

    // 1. Verify video uploader ownership (admins may register on behalf of players with MFA AAL2)
    const { data: uploadRec, error: uploadRecErr } = await ctx.supabase
      .from("bunny_video_uploads")
      .select("video_id, uploader_user_id")
      .eq("video_id", bunnyInfo.videoId)
      .maybeSingle();

    if (uploadRecErr) {
      return safeJsonError(500, "動画所有権の確認に失敗しました", uploadRecErr);
    }
    const isOwnUpload = Boolean(uploadRec && uploadRec.uploader_user_id === ctx.authUser.id);
    if (!isOwnUpload) {
      if (ctx.profile.is_admin !== true) {
        return safeJsonError(
          403,
          "ご自身でアップロードした動画のみ番組として登録できます"
        );
      }
      const mfaResponse = checkAdminMfa(ctx);
      if (mfaResponse) return mfaResponse;
    }

    // 2. Fetch authoritative metadata (existence, status, and duration) from Bunny Stream API
    const meta = await fetchBunnyVideoMetadata(bunnyInfo.libraryId, bunnyInfo.videoId);
    if (!meta.ok) {
      if (meta.reason === "not_found") {
        return safeJsonError(400, "指定された動画が配信サーバーに見つかりません");
      }
      if (meta.reason === "invalid_status") {
        return safeJsonError(400, "アップロードまたは変換に失敗した動画は登録できません");
      }
      return safeJsonError(502, "動画メタデータの検証に失敗しました");
    }

    // Override client-reported duration with authoritative Bunny Stream length when available;
    // while still encoding (lengthSeconds === 0), clamp provisional duration to 600s max
    // so attackers cannot declare 14400s on a 5-second clip to inflate watch caps.
    if (meta.metadata.lengthSeconds > 0) {
      durationSeconds = meta.metadata.lengthSeconds;
    } else {
      durationSeconds = Math.min(durationSeconds, 600);
    }
  }

  const targetPlayerId =
    ctx.profile.is_admin === true && isUuid(payload.playerId)
      ? payload.playerId
      : ctx.authUser.id;

  let playerName = ctx.profile.display_name || "プレイヤー";
  if (targetPlayerId !== ctx.authUser.id) {
    const { data: targetProfile, error: targetErr } = await ctx.supabase
      .from("profiles")
      .select("id, display_name")
      .eq("id", targetPlayerId)
      .maybeSingle();
    if (targetErr) {
      return safeJsonError(500, "対象プレイヤーの取得に失敗しました", targetErr);
    }
    if (!targetProfile) {
      return safeJsonError(400, "指定されたプレイヤーが存在しません");
    }
    playerName = targetProfile.display_name || "プレイヤー";
  }

  try {
    const { data: insertedRow, error: insertErr } = await ctx.supabase
      .from("programs")
      .insert({
        player_id: targetPlayerId,
        title,
        video_url: videoUrl,
        thumbnail_url: thumbnailUrl,
        duration_seconds: durationSeconds,
        is_published: true,
      })
      .select("*")
      .single();

    if (insertErr || !insertedRow) {
      return safeJsonError(500, "番組の登録に失敗しました", insertErr);
    }

    const row = insertedRow as ProgramRow;

    await recordAdminAuditLog(ctx.supabase, {
      actorUserId: ctx.authUser.id,
      action: "program.create",
      targetType: "program",
      targetId: row.id,
      afterData: {
        player_id: targetPlayerId,
        title,
        duration_seconds: durationSeconds,
        is_published: true,
      },
      ipHash: hashClientIpSalted(request),
    });

    const program = mapProgramRowToProgramItem(
      { ...row, video_url: "" },
      playerName,
      0,
      0,
      0,
      0
    );

    return NextResponse.json(
      {
        program,
        persisted: true,
        source: "supabase",
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return safeJsonError(500, "番組登録中にエラーが発生しました", error);
  }
}

export async function DELETE(request: Request) {
  const auth = await requirePlayerOrAdmin(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const id = new URL(request.url).searchParams.get("id");
  if (!isUuid(id)) {
    return safeJsonError(400, "番組IDが不正です");
  }

  try {
    const { data: program, error: fetchErr } = await ctx.supabase
      .from("programs")
      .select("id, player_id, title, is_published")
      .eq("id", id)
      .maybeSingle();

    if (fetchErr) {
      return safeJsonError(500, "番組の取得に失敗しました", fetchErr);
    }

    if (!program) {
      return safeJsonError(404, "番組が見つかりません");
    }

    if (program.player_id !== ctx.authUser.id) {
      if (ctx.profile.is_admin !== true) {
        return safeJsonError(403, "この番組を削除する権限がありません");
      }
      const mfaResponse = checkAdminMfa(ctx);
      if (mfaResponse) return mfaResponse;
    }

    const deletedAt = new Date().toISOString();
    let { error: updateErr } = await ctx.supabase
      .from("programs")
      .update({
        is_published: false,
        deleted_at: deletedAt,
      })
      .eq("id", id);

    if (updateErr && isMissingDeletedAtError(updateErr)) {
      const legacyUpdate = await ctx.supabase
        .from("programs")
        .update({ is_published: false })
        .eq("id", id);
      updateErr = legacyUpdate.error;
    }

    if (updateErr) {
      return safeJsonError(500, "番組の削除に失敗しました", updateErr);
    }

    await recordAdminAuditLog(ctx.supabase, {
      actorUserId: ctx.authUser.id,
      action: "program.soft_delete",
      targetType: "program",
      targetId: id,
      beforeData: {
        player_id: program.player_id,
        title: program.title,
        is_published: program.is_published,
      },
      afterData: {
        is_published: false,
        deleted_at: deletedAt,
      },
      ipHash: hashClientIpSalted(request),
    });

    return NextResponse.json(
      { deletedId: id, persisted: true },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return safeJsonError(500, "番組削除中にエラーが発生しました", error);
  }
}
