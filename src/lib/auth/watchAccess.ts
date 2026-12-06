export interface WatchAccessProfileLike {
  subscription_status?: string | null;
  billing_source?: string | null;
  free_access_type?: string | null;
  free_access_expires_at?: string | null;
  count_free_watch_for_payout?: boolean | null;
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
