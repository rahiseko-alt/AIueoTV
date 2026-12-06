export interface BunnyEmbedInfo {
  libraryId: string;
  videoId: string;
}

export interface BunnyVideoMetadata {
  videoId: string;
  libraryId: string;
  lengthSeconds: number;
  status: number;
  title?: string;
}

/**
 * Extract Bunny Stream libraryId and videoId from an iframe.mediadelivery.net embed URL.
 */
export function extractBunnyEmbedInfo(videoUrl: string): BunnyEmbedInfo | null {
  let parsed: URL;
  try {
    parsed = new URL(videoUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:") return null;
  if (parsed.hostname.toLowerCase() !== "iframe.mediadelivery.net") return null;

  const match = /^\/embed\/([^/]+)\/([^/]+)$/.exec(parsed.pathname);
  if (!match) return null;

  const libraryId = decodeURIComponent(match[1]);
  const videoId = decodeURIComponent(match[2]);
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(libraryId) || !/^[A-Za-z0-9_-]{4,128}$/.test(videoId)) {
    return null;
  }

  return { libraryId, videoId };
}

/**
 * Fetch authoritative video metadata (length & encode status) from Bunny Stream API.
 * Status codes in Bunny Stream:
 * 0=Created, 1=Uploaded, 2=Processing, 3=Transcoding, 4=Finished, 5=Error, 6=UploadFailed
 */
export async function fetchBunnyVideoMetadata(
  libraryId: string,
  videoId: string
): Promise<
  | { ok: true; metadata: BunnyVideoMetadata }
  | { ok: false; reason: "not_configured" | "not_found" | "upstream_error" | "invalid_status"; statusCode?: number }
> {
  const apiKey = process.env.BUNNY_STREAM_API_KEY?.trim();
  const configuredLibraryId = process.env.BUNNY_STREAM_LIBRARY_ID?.trim();

  if (!apiKey || !configuredLibraryId) {
    return { ok: false, reason: "not_configured" };
  }

  if (libraryId !== configuredLibraryId) {
    return { ok: false, reason: "not_found" };
  }

  try {
    const res = await fetch(
      `https://video.bunnycdn.com/library/${encodeURIComponent(libraryId)}/videos/${encodeURIComponent(videoId)}`,
      {
        method: "GET",
        headers: {
          AccessKey: apiKey,
          Accept: "application/json",
        },
        cache: "no-store",
      }
    );

    if (res.status === 404) {
      return { ok: false, reason: "not_found", statusCode: 404 };
    }
    if (!res.ok) {
      return { ok: false, reason: "upstream_error", statusCode: res.status };
    }

    const data = (await res.json()) as {
      guid?: string;
      length?: number;
      status?: number;
      title?: string;
    };

    const status = typeof data.status === "number" ? data.status : -1;
    // Reject explicitly failed uploads/transcodes (5=Error, 6=UploadFailed)
    if (status === 5 || status === 6) {
      return { ok: false, reason: "invalid_status" };
    }

    const lengthSeconds =
      typeof data.length === "number" && Number.isFinite(data.length) && data.length > 0
        ? Math.min(14400, Math.max(1, Math.round(data.length)))
        : 0;

    return {
      ok: true,
      metadata: {
        videoId: data.guid || videoId,
        libraryId,
        lengthSeconds,
        status,
        title: typeof data.title === "string" ? data.title : undefined,
      },
    };
  } catch {
    return { ok: false, reason: "upstream_error" };
  }
}
