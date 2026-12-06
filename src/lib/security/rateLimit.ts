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

const ephemeralProductionIpSalt = crypto.randomBytes(32).toString("hex");
let warnedMissingRateLimitSecret = false;

export function hashClientIpSalted(request: Request): string {
  const rawIp = getClientIp(request);
  const configuredSecret =
    process.env.RATE_LIMIT_SECRET?.trim() ||
    process.env.WATCH_TOKEN_SECRET?.trim();

  let secret: string;
  if (configuredSecret) {
    secret = configuredSecret;
  } else if (process.env.NODE_ENV !== "production") {
    secret = "aiueotv-dev-ip-salt";
  } else {
    if (!warnedMissingRateLimitSecret) {
      warnedMissingRateLimitSecret = true;
      console.error(
        "[Security] RATE_LIMIT_SECRET and WATCH_TOKEN_SECRET are missing in production; using ephemeral per-instance IP salt."
      );
    }
    secret = ephemeralProductionIpSalt;
  }

  return crypto
    .createHmac("sha256", secret)
    .update(rawIp)
    .digest("hex")
    .slice(0, 16);
}

type RpcCapableSupabase = {
  rpc: (
    fn: string,
    args?: Record<string, unknown>
  ) => PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>;
};

/**
 * Distributed rate limiter backed by PostgreSQL RPC `check_distributed_rate_limit`.
 * Falls back to in-memory limiter only when RPC is unavailable in non-production
 * (or when failClosed is false), ensuring consistent multi-instance enforcement on Vercel.
 */
export async function checkDistributedRateLimit(
  supabase: RpcCapableSupabase | null | undefined,
  key: string,
  limit: number,
  windowMs: number,
  options?: { failClosedInProduction?: boolean }
): Promise<{ allowed: boolean; retryAfterSec: number; remaining: number; distributed: boolean }> {
  const windowSec = Math.max(1, Math.ceil(windowMs / 1000));
  const isProd = process.env.NODE_ENV === "production";

  if (supabase) {
    try {
      const { data, error } = await supabase.rpc("check_distributed_rate_limit", {
        p_key: key,
        p_limit: limit,
        p_window_sec: windowSec,
      });

      if (!error && data && typeof data === "object") {
        const res = data as {
          allowed?: boolean;
          retryAfterSec?: number;
          remaining?: number;
        };
        if (typeof res.allowed === "boolean") {
          return {
            allowed: res.allowed,
            retryAfterSec: Number(res.retryAfterSec || 0),
            remaining: Number(res.remaining || 0),
            distributed: true,
          };
        }
      }

      if (error) {
        console.warn("[RateLimit] Distributed RPC failed:", error.message || error.code);
        if (isProd && options?.failClosedInProduction) {
          return { allowed: false, retryAfterSec: 30, remaining: 0, distributed: false };
        }
      }
    } catch (err) {
      console.warn("[RateLimit] Distributed RPC exception:", err);
      if (isProd && options?.failClosedInProduction) {
        return { allowed: false, retryAfterSec: 30, remaining: 0, distributed: false };
      }
    }
  } else if (isProd && options?.failClosedInProduction) {
    return { allowed: false, retryAfterSec: 30, remaining: 0, distributed: false };
  }

  const local = checkRateLimit(key, limit, windowMs);
  return { ...local, distributed: false };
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
