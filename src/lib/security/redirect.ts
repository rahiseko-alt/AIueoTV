/**
 * Validates an internal redirect target (`next` query param) to prevent
 * open redirects via protocol-relative URLs (`//evil.com`), backslashes
 * (`/\evil.com`), or control-character bypasses (`/%09/evil.com`).
 */
export function sanitizeInternalNextPath(
  raw: string | null | undefined,
  fallback = "/"
): string {
  if (typeof raw !== "string" || raw.length === 0) {
    return fallback;
  }

  // Reject ASCII control characters (including \t / %09, \r, \n, \0) and backslashes
  if (/[\u0000-\u001f\u007f\\]/.test(raw)) {
    return fallback;
  }

  // Must start with a single leading slash and never `//`
  if (!raw.startsWith("/") || raw.startsWith("//")) {
    return fallback;
  }

  try {
    const baseOrigin = "https://aiueotv.local";
    const parsed = new URL(raw, baseOrigin);
    if (parsed.origin !== baseOrigin) {
      return fallback;
    }
    const normalized = `${parsed.pathname}${parsed.search}${parsed.hash}`;
    if (!normalized.startsWith("/") || normalized.startsWith("//")) {
      return fallback;
    }
    return normalized;
  } catch {
    return fallback;
  }
}
