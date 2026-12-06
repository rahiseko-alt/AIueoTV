import crypto from "crypto";

export interface WatchSessionTokenPayload {
  v: 1;
  jti: string;
  uid: string;
  pid: string;
  sid: string;
  did: string;
  iat: number;
  exp: number;
  dur: number;
}

function getWatchTokenSecret(): string | null {
  const explicit = process.env.WATCH_TOKEN_SECRET?.trim();
  if (explicit) return explicit;
  if (process.env.NODE_ENV !== "production") {
    return "aiueotv-dev-watch-secret";
  }
  return null;
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function base64UrlDecode(input: string): Buffer | null {
  if (!/^[A-Za-z0-9_-]+$/.test(input)) return null;
  const padded = input + "=".repeat((4 - (input.length % 4)) % 4);
  const b64 = padded.replace(/-/g, "+").replace(/_/g, "/");
  try {
    return Buffer.from(b64, "base64");
  } catch {
    return null;
  }
}

function signPayload(encodedPayload: string, secret: string): string {
  const sig = crypto
    .createHmac("sha256", secret)
    .update(encodedPayload)
    .digest();
  return base64UrlEncode(sig);
}

export function issueWatchSessionToken(params: {
  uid: string;
  pid: string;
  sid: string;
  did: string;
  dur: number;
  nowSec?: number;
}): string {
  const secret = getWatchTokenSecret();
  if (!secret) {
    throw new Error("Watch token secret is not configured");
  }

  const nowSec =
    typeof params.nowSec === "number" ? Math.floor(params.nowSec) : Math.floor(Date.now() / 1000);
  const safeDur = Math.max(60, Math.min(86400, Math.round(params.dur || 60)));

  const payload: WatchSessionTokenPayload = {
    v: 1,
    jti: crypto.randomBytes(12).toString("hex"),
    uid: params.uid,
    pid: params.pid,
    sid: params.sid,
    did: params.did,
    iat: nowSec,
    exp: nowSec + Math.max(safeDur * 3, 14400),
    dur: safeDur,
  };

  const encoded = base64UrlEncode(JSON.stringify(payload));
  const sig = signPayload(encoded, secret);
  return `${encoded}.${sig}`;
}

export function verifyWatchSessionToken(
  token: unknown,
  expected: {
    uid: string;
    pid: string;
    sid: string;
    did: string;
  },
  nowSec: number = Math.floor(Date.now() / 1000)
):
  | { valid: true; payload: WatchSessionTokenPayload }
  | { valid: false; reason: string } {
  if (typeof token !== "string" || !token) {
    return { valid: false, reason: "missing-token" };
  }
  const secret = getWatchTokenSecret();
  if (!secret) {
    return { valid: false, reason: "secret-unavailable" };
  }

  const parts = token.split(".");
  if (parts.length !== 2) {
    return { valid: false, reason: "malformed-token" };
  }

  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) {
    return { valid: false, reason: "malformed-token" };
  }

  const expectedSig = signPayload(encoded, secret);
  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return { valid: false, reason: "invalid-signature" };
  }

  const decodedBuf = base64UrlDecode(encoded);
  if (!decodedBuf) {
    return { valid: false, reason: "malformed-payload" };
  }

  let parsed: WatchSessionTokenPayload;
  try {
    parsed = JSON.parse(decodedBuf.toString("utf8")) as WatchSessionTokenPayload;
  } catch {
    return { valid: false, reason: "malformed-payload" };
  }

  if (
    parsed.v !== 1 ||
    !parsed.jti ||
    typeof parsed.iat !== "number" ||
    typeof parsed.exp !== "number" ||
    typeof parsed.dur !== "number"
  ) {
    return { valid: false, reason: "invalid-claims" };
  }

  if (
    parsed.uid !== expected.uid ||
    parsed.pid !== expected.pid ||
    parsed.sid !== expected.sid ||
    parsed.did !== expected.did
  ) {
    return { valid: false, reason: "binding-mismatch" };
  }

  if (parsed.iat > nowSec + 5) {
    return { valid: false, reason: "issued-in-future" };
  }
  if (parsed.exp < nowSec) {
    return { valid: false, reason: "token-expired" };
  }

  return { valid: true, payload: parsed };
}

export function buildSignedBunnyPlaybackUrl(
  rawVideoUrl: string,
  durationSeconds: number,
  nowSec: number = Math.floor(Date.now() / 1000),
  options?: { requireSigned?: boolean }
): {
  playbackUrl: string | null;
  tokenSigned: boolean;
  expiresAt: number | null;
  reason?: string;
} {
  const mustSign = options?.requireSigned ?? process.env.NODE_ENV === "production";

  let parsed: URL;
  try {
    parsed = new URL(rawVideoUrl);
  } catch {
    return {
      playbackUrl: mustSign ? null : rawVideoUrl,
      tokenSigned: false,
      expiresAt: null,
      reason: "invalid-video-url",
    };
  }

  const tokenAuthKey = process.env.BUNNY_STREAM_TOKEN_AUTH_KEY?.trim();
  const embedMatch = /^\/embed\/([^/]+)\/([^/]+)$/.exec(parsed.pathname);

  if (parsed.hostname.toLowerCase() !== "iframe.mediadelivery.net" || !embedMatch) {
    if (mustSign) {
      return {
        playbackUrl: null,
        tokenSigned: false,
        expiresAt: null,
        reason: "unsupported-video-host",
      };
    }
    return {
      playbackUrl: rawVideoUrl,
      tokenSigned: false,
      expiresAt: null,
      reason: "unsupported-video-host",
    };
  }

  if (!tokenAuthKey) {
    if (mustSign) {
      return {
        playbackUrl: null,
        tokenSigned: false,
        expiresAt: null,
        reason: "signing-key-missing",
      };
    }
    return {
      playbackUrl: rawVideoUrl,
      tokenSigned: false,
      expiresAt: null,
      reason: "signing-key-missing",
    };
  }

  const libraryId = embedMatch[1];
  const videoId = embedMatch[2];
  // Tighter TTL: video duration + 15 min buffer (clamped to 15 min .. 4 hours)
  const ttlSec = Math.min(Math.max(Math.round(durationSeconds || 60) + 900, 900), 14400);
  const expires = nowSec + ttlSec;
  const token = crypto
    .createHash("sha256")
    .update(`${tokenAuthKey}${videoId}${expires}`)
    .digest("hex");

  const signedUrl = new URL(
    `https://iframe.mediadelivery.net/embed/${encodeURIComponent(libraryId)}/${encodeURIComponent(videoId)}`
  );
  signedUrl.searchParams.set("token", token);
  signedUrl.searchParams.set("expires", String(expires));
  signedUrl.searchParams.set("autoplay", "true");
  signedUrl.searchParams.set("preload", "true");
  signedUrl.searchParams.set("responsive", "true");

  return {
    playbackUrl: signedUrl.toString(),
    tokenSigned: true,
    expiresAt: expires,
  };
}
