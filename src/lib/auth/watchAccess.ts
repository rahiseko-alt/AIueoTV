export interface WatchAccessProfileLike {
  is_admin?: boolean | null;
  subscription_status?: string | null;
  billing_source?: string | null;
  free_access_type?: string | null;
  free_access_expires_at?: string | null;
  count_free_watch_for_payout?: boolean | null;
}

export const DEFAULT_FREE_MEMBER_MONTHLY_WATCH_LIMIT_MINUTES = 600; // 月10時間

export function getFreeMemberMonthlyWatchLimitSeconds(): number {
  const raw = process.env.FREE_MEMBER_MONTHLY_WATCH_LIMIT_MINUTES?.trim();
  if (raw) {
    const parsed = Number(raw);
    if (Number.isInteger(parsed) && parsed > 0 && parsed <= 44_640) {
      return parsed * 60;
    }
  }
  return DEFAULT_FREE_MEMBER_MONTHLY_WATCH_LIMIT_MINUTES * 60;
}

export function formatFreeMonthlyLimitMessage(limitSeconds: number): string {
  const minutes = Math.max(1, Math.round(limitSeconds / 60));
  const label = minutes % 60 === 0 ? `${minutes / 60}時間` : `${minutes}分`;
  return `今月の無料視聴上限（${label}）に達しました。翌月1日にリセットされます。`;
}

/**
 * Determine whether a user can watch and whether their watch seconds count toward
 * real-money player payouts.
 * ONLY active Stripe-verified subscriptions receive paid payout weight (`watchType: "paid"`).
 * Manual comp / test subscriptions can watch, but do NOT dilute real-money player payouts
 * unless explicitly opted in via `count_free_watch_for_payout`.
 */
export function evaluateWatchAccess(
  profile: WatchAccessProfileLike | null | undefined,
  nowMs: number = Date.now()
): { allowed: boolean; watchType: "paid" | "free"; isCountedForPayout: boolean } {
  if (!profile) {
    return { allowed: false, watchType: "free", isCountedForPayout: false };
  }

  if (profile.subscription_status === "active") {
    if (profile.billing_source === "stripe") {
      return {
        allowed: true,
        watchType: "paid",
        isCountedForPayout: true,
      };
    }
    return {
      allowed: true,
      watchType: "free",
      isCountedForPayout: Boolean(profile.count_free_watch_for_payout),
    };
  }

  if (profile.free_access_type === "unlimited") {
    return {
      allowed: true,
      watchType: "free",
      isCountedForPayout: Boolean(profile.count_free_watch_for_payout),
    };
  }

  if (profile.free_access_type === "two_weeks" && profile.free_access_expires_at) {
    const expMs = Date.parse(profile.free_access_expires_at);
    if (Number.isFinite(expMs) && expMs > nowMs) {
      return {
        allowed: true,
        watchType: "free",
        isCountedForPayout: Boolean(profile.count_free_watch_for_payout),
      };
    }
  }

  return {
    allowed: false,
    watchType: "free",
    isCountedForPayout: false,
  };
}

/**
 * Free members (2-week trial, admin free invite, manual comp/test) are subject to
 * the monthly watch cap. Paid Stripe subscribers and platform admins are exempt.
 */
export function isSubjectToFreeMonthlyWatchLimit(
  profile: WatchAccessProfileLike | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!profile) return true;
  if (profile.is_admin === true) return false;
  const access = evaluateWatchAccess(profile, nowMs);
  return access.watchType !== "paid";
}
