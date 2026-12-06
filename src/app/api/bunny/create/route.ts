import crypto from "crypto";
import { NextResponse } from "next/server";
import { requirePlayerOrAdmin, safeJsonError } from "@/lib/auth/guard";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";
import { sanitizeDisplayText } from "@/lib/security/urlValidator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = await requirePlayerOrAdmin(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const rl = await checkDistributedRateLimit(
    ctx.supabase,
    `bunny:${ctx.authUser.id}`,
    5,
    600_000
  );
  if (!rl.allowed) {
    const res = safeJsonError(
      429,
      "動画アップロードの初期化回数が上限に達しました。しばらく待ってから再度お試しください。",
      undefined,
      { retryAfterSec: rl.retryAfterSec }
    );
    res.headers.set("Retry-After", String(rl.retryAfterSec));
    return res;
  }

  const libraryId = process.env.BUNNY_STREAM_LIBRARY_ID?.trim();
  const apiKey = process.env.BUNNY_STREAM_API_KEY?.trim();
  const cdnHostname = process.env.BUNNY_STREAM_CDN_HOSTNAME?.trim();

  if (!libraryId || !apiKey || !cdnHostname) {
    return safeJsonError(500, "動画配信サービスが利用できません");
  }

  let body: { title?: unknown };
  try {
    body = (await request.json()) as { title?: unknown };
  } catch {
    return safeJsonError(400, "不正なリクエスト形式です");
  }

  if (!body || typeof body !== "object") {
    return safeJsonError(400, "リクエストデータが不足しています");
  }

  const rawTitle = body.title === undefined ? "Untitled Program" : body.title;
  const title = sanitizeDisplayText(rawTitle, 120);
  if (!title) {
    return safeJsonError(400, "タイトルは1〜120文字で入力してください");
  }

  try {
    // 1. Create video object in Bunny Stream library
    const createRes = await fetch(
      `https://video.bunnycdn.com/library/${encodeURIComponent(libraryId)}/videos`,
      {
        method: "POST",
        headers: {
          AccessKey: apiKey,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ title }),
      }
    );

    if (!createRes.ok) {
      const errText = await createRes.text().catch(() => "");
      return safeJsonError(502, "動画アップロードの初期化に失敗しました", {
        status: createRes.status,
        body: errText,
      });
    }

    const created = (await createRes.json()) as { guid?: string };
    const videoId = created?.guid;
    if (!videoId || typeof videoId !== "string") {
      return safeJsonError(502, "動画アップロードの初期化に失敗しました", created);
    }

    // 2. Record video ownership in Supabase so /api/programs can verify uploader ownership
    const { error: trackErr } = await ctx.supabase
      .from("bunny_video_uploads")
      .upsert(
        {
          video_id: videoId,
          library_id: libraryId,
          uploader_user_id: ctx.authUser.id,
          title,
        },
        { onConflict: "video_id" }
      );
    if (trackErr) {
      console.warn("[BunnyCreate] Failed to record upload ownership:", trackErr.message);
      if (process.env.NODE_ENV === "production") {
        return safeJsonError(
          500,
          "動画所有権の記録に失敗しました。時間をおいて再度お試しください。",
          trackErr
        );
      }
    }

    // 3. Generate SHA-256 signature for direct browser-to-Bunny TUS upload (1-hour expiry)
    const expirationTime = Math.floor(Date.now() / 1000) + 3600;
    const signature = crypto
      .createHash("sha256")
      .update(`${libraryId}${apiKey}${expirationTime}${videoId}`)
      .digest("hex");

    const cleanHost = cdnHostname.replace(/^https?:\/\//i, "").replace(/\/+$/, "");

    return NextResponse.json(
      {
        libraryId,
        videoId,
        expirationTime,
        signature,
        embedUrl: `https://iframe.mediadelivery.net/embed/${encodeURIComponent(libraryId)}/${encodeURIComponent(videoId)}?autoplay=true&preload=true&responsive=true`,
        hlsUrl: `https://${cleanHost}/${encodeURIComponent(videoId)}/playlist.m3u8`,
        thumbnailUrl: `https://${cleanHost}/${encodeURIComponent(videoId)}/thumbnail.jpg`,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return safeJsonError(500, "動画アップロードの初期化中にエラーが発生しました", error);
  }
}
