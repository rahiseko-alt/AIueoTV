import crypto from "crypto";

const rateBuckets = new Map<string, number[]>();
const userLocks = new Map<string, Promise<void>>();
let lastCleanupMs = 0;

function cleanupExpiredBuckets(nowMs: number, maxWindowMs: number): void {
  if (nowMs - lastCleanupMs < 60_000 && rateBuckets.size < 2000) return;
  lastCleanupMs = nowMs;
  const cutoff = nowMs - maxWindowMs;
  for (const [key, timestamps] of rateBuckets.entries()) {
    const kept = timestamps.filter((ts) => ts > cutoff);
    if (kept.length === 0) {
      rateBuckets.delete(key);
    } else {
      rateBuckets.set(key, kept);
    }
  }
}

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  nowMs: number = Date.now()
): { allowed: boolean; retryAfterSec: number; remaining: number } {
  cleanupExpiredBuckets(nowMs, Math.max(windowMs, 60_000));

  const cutoff = nowMs - windowMs;
  const existing = (rateBuckets.get(key) || []).filter((ts) => ts > cutoff);

  if (existing.length >= limit) {
    const oldest = existing[0] ?? nowMs;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
    rateBuckets.set(key, existing);
    return { allowed: false, retryAfterSec, remaining: 0 };
  }

  existing.push(nowMs);
  rateBuckets.set(key, existing);
  return {
    allowed: true,
    retryAfterSec: 0,
    remaining: Math.max(0, limit - existing.length),
  };
}

export function getClientIp(request: Request): string {
  const vercelIp = request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
  if (vercelIp && /^[0-9a-fA-F:.]{3,45}$/.test(vercelIp)) {
    return vercelIp;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp && /^[0-9a-fA-F:.]{3,45}$/.test(realIp)) {
    return realIp;
  }
  const forwarded = request.headers.get("x-forwarded-for") || "";
  const firstHop = forwarded.split(",")[0]?.trim();
  if (firstHop && /^[0-9a-fA-F:.]{3,45}$/.test(firstHop)) {
    return firstHop;
  }
  return "unknown";
}

export function hashClientIpSalted(request: Request): string {
  const rawIp = getClientIp(request);
  const secret =
    process.env.RATE_LIMIT_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    "aiueotv-dev-ip-salt";
  return crypto
    .createHmac("sha256", secret)
    .update(rawIp)
    .digest("hex")
    .slice(0, 16);
}

/**
 * Serialize async operations per userId inside the Node process to prevent TOCTOU races
 * on device cap / watch heartbeat checks.
 */
export async function withUserLock<T>(
  userId: string,
  fn: () => Promise<T>
): Promise<T> {
  const prev = userLocks.get(userId) || Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const chained = prev.then(() => current);
  userLocks.set(userId, chained);

  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (userLocks.get(userId) === chained) {
      userLocks.delete(userId);
    }
  }
}

export function resetRateLimiterForTests(): void {
  rateBuckets.clear();
  userLocks.clear();
}
