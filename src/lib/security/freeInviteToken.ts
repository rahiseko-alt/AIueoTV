import crypto from "crypto";

export interface GeneratedFreeInviteToken {
  rawToken: string;
  tokenHash: string;
  tokenPrefix: string;
}

/**
 * Normalize and validate a raw free-invite token string.
 * Only accepts URL-safe base64url tokens of length 16..128.
 */
export function normalizeFreeInviteToken(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const trimmed = input.trim();
  if (trimmed.length < 16 || trimmed.length > 128) return null;
  if (!/^[A-Za-z0-9_-]+$/.test(trimmed)) return null;
  return trimmed;
}

/**
 * Hash a validated free-invite token using SHA-256 (hex, 64 chars).
 * Only the hash is stored in the database; raw tokens are never persisted.
 */
export function hashFreeInviteToken(rawToken: unknown): string | null {
  const normalized = normalizeFreeInviteToken(rawToken);
  if (!normalized) return null;
  return crypto.createHash("sha256").update(normalized).digest("hex");
}

/**
 * Generate a cryptographically secure, unguessable free-invite token.
 */
export function generateFreeInviteToken(): GeneratedFreeInviteToken {
  const rawToken = crypto.randomBytes(24).toString("base64url");
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const tokenPrefix = rawToken.slice(0, 8);
  return { rawToken, tokenHash, tokenPrefix };
}
