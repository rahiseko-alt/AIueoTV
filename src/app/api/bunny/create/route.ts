import crypto from "crypto";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const libraryId = process.env.BUNNY_STREAM_LIBRARY_ID?.trim();
    const apiKey = process.env.BUNNY_STREAM_API_KEY?.trim();
    const cdnHostname = process.env.BUNNY_STREAM_CDN_HOSTNAME?.trim();

    if (!libraryId || !apiKey || !cdnHostname) {
      return NextResponse.json(
        {
          error:
            "Bunny Stream の環境変数（BUNNY_STREAM_LIBRARY_ID / BUNNY_STREAM_API_KEY / BUNNY_STREAM_CDN_HOSTNAME）が未設定です",
        },
        { status: 500 }
      );
    }

    const body = (await request.json()) as { title?: string };
    const title = (body?.title || "Untitled Program").trim();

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
      const errText = await createRes.text();
      return NextResponse.json(
        { error: `Bunny Stream video create failed (${createRes.status}): ${errText}` },
        { status: 502 }
      );
    }

    const created = (await createRes.json()) as { guid: string };
    const videoId = created.guid;

    // 2. Generate SHA-256 signature for direct browser-to-Bunny TUS upload (1-hour expiry)
    const expirationTime = Math.floor(Date.now() / 1000) + 3600;
    const signature = crypto
      .createHash("sha256")
      .update(`${libraryId}${apiKey}${expirationTime}${videoId}`)
      .digest("hex");

    const cleanHost = cdnHostname.replace(/^https?:\/\//, "").replace(/\/+$/, "");

    return NextResponse.json({
      libraryId,
      videoId,
      expirationTime,
      signature,
      embedUrl: `https://iframe.mediadelivery.net/embed/${libraryId}/${videoId}?autoplay=true&preload=true&responsive=true`,
      hlsUrl: `https://${cleanHost}/${videoId}/playlist.m3u8`,
      thumbnailUrl: `https://${cleanHost}/${videoId}/thumbnail.jpg`,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown Bunny Stream error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
