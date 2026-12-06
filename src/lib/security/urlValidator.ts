function getConfiguredBunnyCdnHost(): string | null {
  const raw = process.env.BUNNY_STREAM_CDN_HOSTNAME?.trim();
  if (!raw) return null;
  const cleaned = raw.replace(/^https?:\/\//i, "").replace(/\/+$/, "").toLowerCase();
  if (!cleaned || cleaned.includes("/") || cleaned.includes(" ")) return null;
  return cleaned;
}

function parseSafeHttpsUrl(rawUrl: unknown): URL | null {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    if (!parsed.hostname) return null;
    return parsed;
  } catch {
    return null;
  }
}

function isAllowedBunnyHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host.endsWith(".b-cdn.net") && host.length > ".b-cdn.net".length) {
    return true;
  }
  const configured = getConfiguredBunnyCdnHost();
  return Boolean(configured && host === configured);
}

export function isAllowedVideoUrl(rawUrl: unknown): boolean {
  const parsed = parseSafeHttpsUrl(rawUrl);
  if (!parsed) return false;

  const host = parsed.hostname.toLowerCase();
  if (host === "iframe.mediadelivery.net") {
    return /^\/(embed|play)\/[A-Za-z0-9_-]+\/[A-Za-z0-9-]+$/.test(parsed.pathname);
  }
  if (isAllowedBunnyHost(host)) {
    return true;
  }
  if (host === "commondatastorage.googleapis.com") {
    return parsed.pathname.startsWith("/gtv-videos-bucket/");
  }
  return false;
}

export function isAllowedThumbnailUrl(rawUrl: unknown): boolean {
  const parsed = parseSafeHttpsUrl(rawUrl);
  if (!parsed) return false;

  const host = parsed.hostname.toLowerCase();
  if (
    host.endsWith(".public.blob.vercel-storage.com") &&
    host.length > ".public.blob.vercel-storage.com".length
  ) {
    return true;
  }
  if (isAllowedBunnyHost(host)) {
    return true;
  }
  if (host === "images.unsplash.com") {
    return true;
  }
  return false;
}

/**
 * Strip ASCII control characters and enforce exact length limits (never silently truncate).
 */
export function sanitizeDisplayText(input: unknown, maxLen: number): string | null {
  if (typeof input !== "string") return null;
  const cleaned = input.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "").trim();
  if (cleaned.length === 0 || cleaned.length > maxLen) {
    return null;
  }
  return cleaned;
}

/**
 * Validate referral code strictly to prevent SQL wildcard (`%`, `_` used in ILIKE) injection.
 */
export function normalizeReferralCode(code: unknown): string | null {
  if (typeof code !== "string") return null;
  const trimmed = code.trim();
  if (!/^[A-Za-z0-9_-]{3,40}$/.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export function isValidClientIdentifier(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{6,80}$/.test(value);
}
