import type { UserAccount } from "@/lib/rbac";
import type { ProgramItem } from "@/data/platformData";
import { isUuid } from "@/lib/supabase/mappers";

export interface ReferrerPayoutRow {
  id: string;
  name: string;
  type: "プレイヤー兼任" | "紹介専用" | "運営・その他紹介";
  activeCount: number;
  churnedCount: number;
  grossMonthlyPayout: number;
  adjustmentJpy: number;
  monthlyPayout: number;
  unrecoveredShortfallJpy: number;
  bankStatus: "登録済" | "未登録";
}

export interface PlayerPayoutRow {
  id: string;
  name: string;
  programCount: number;
  watchSeconds: number;
  watchMinutes: number;
  freeWatchSeconds: number;
  freeWatchMinutes: number;
  sharePct: string;
  grossWatchPayout: number;
  adjustmentJpy: number;
  watchPayout: number;
  unrecoveredShortfallJpy: number;
  selfRefPayout: number;
  totalPayout: number;
  payoutHold: boolean;
  bankStatus: "登録済" | "未登録";
}

export interface PlayerWatchSecondsMapEntry {
  validSeconds: number;
  freeSeconds: number;
}

export interface PayoutAdjustmentRecord {
  id: string;
  original_billing_month: string;
  adjustment_billing_month?: string;
  user_id: string;
  target_recipient_id?: string | null;
  target_recipient_type?: "player" | "referrer" | string | null;
  direction?: "debit" | "credit" | string;
  reason: string;
  amount_jpy: number;
  status: string;
}

export interface ClosedSnapshotBreakdownLike {
  playerPayoutRows?: Array<{
    id?: string;
    watchSeconds?: number;
    watchPayout?: number;
  }>;
}

export interface RecipientAdjustmentSummary {
  playerDeltas: Record<string, number>;
  referrerDeltas: Record<string, number>;
  operatorDelta: number;
  appliedAdjustmentIds: string[];
}

export interface UnrecoveredAdjustmentShortfall {
  recipientId: string;
  recipientType: "player" | "referrer";
  shortfallJpy: number;
}

export interface CalculateLedgerOptions {
  includeDemo?: boolean;
  /**
   * When false (default in production/UUID mode), ONLY Stripe-verified paid accounts
   * (or accounts in verifiedPaidUserIds) generate revenue, player pool, and referrer payouts.
   * Manual comp/test accounts are strictly excluded from actual payout calculations.
   */
  includeManualForSimulation?: boolean;
  /**
   * Optional authoritative set of user IDs with confirmed `paid` rows in `payment_transactions`
   * for the target billing month.
   */
  verifiedPaidUserIds?: Set<string>;
  /**
   * Authoritative per-user net payment amounts in JPY (`max(0, sum(paid) - sum(refunded))`)
   * for the target billing month.
   * When provided (non-simulation mode), eligibility is determined strictly by net paid amount > 0
   * regardless of whether the user later canceled in a subsequent month, and pools are computed
   * from actual net revenue (60% player / 20% referrer / 20% operator, or 60%/40% direct).
   */
  netPaidAmountByUser?: Record<string, number>;
  /**
   * Optional authoritative per-player watch seconds aggregated directly from monthly `watch_logs`
   * (includes soft-deleted and unpublished programs so mid-month deletion never erases earnings).
   */
  watchSecondsByPlayer?: Record<string, PlayerWatchSecondsMapEntry>;
  /**
   * Optional set of player IDs flagged by anomaly detection to hold before settlement.
   */
  anomalyHoldPlayerIds?: Set<string>;
  /**
   * Optional per-recipient adjustments from post-close refunds / chargebacks / chargeback wins
   * to offset against this month's payouts.
   */
  recipientAdjustments?: RecipientAdjustmentSummary;
}

export interface PlatformLedgerSummary {
  /** Accounts included in the revenue & payout pools (Stripe-only unless simulation/demo mode) */
  activeCustomers: UserAccount[];
  /** All accounts currently marked subscriptionStatus === "継続中" (including manual_comp/manual_test) */
  allActiveCount: number;
  stripeVerifiedActiveCount: number;
  manualActiveCount: number;
  isSimulationMode: boolean;
  referredActiveCount: number;
  directActiveCount: number;
  totalRevenue: number;
  stripeVerifiedRevenue: number;
  totalPlayerPool: number;
  totalReferrerPool: number;
  totalOperatorPool: number;
  operatorDeficitJpy: number;
  totalValidWatchSeconds: number;
  totalValidWatchMinutes: number;
  unallocatedPlayerPool: number;
  totalAdjustmentPlayerJpy: number;
  totalAdjustmentReferrerJpy: number;
  totalAdjustmentOperatorJpy: number;
  totalUnrecoveredShortfallJpy: number;
  unrecoveredShortfalls: UnrecoveredAdjustmentShortfall[];
  appliedAdjustmentIds: string[];
  eligiblePrograms: ProgramItem[];
  referrerPayoutRows: ReferrerPayoutRow[];
  playerPayoutRows: PlayerPayoutRow[];
}

export function filterPayoutEligiblePrograms(
  programs: ProgramItem[],
  options?: { includeDemo?: boolean }
): ProgramItem[] {
  if (options?.includeDemo) {
    return programs.filter((p) => !p.isDemo || isUuid(p.id) || options.includeDemo);
  }
  return programs.filter(
    (p) => p.isDemo !== true && isUuid(p.id) && isUuid(p.playerId)
  );
}

export function getProgramValidWatchSeconds(program: ProgramItem): number {
  if (typeof program.validWatchSeconds === "number" && Number.isFinite(program.validWatchSeconds)) {
    return Math.max(0, Math.round(program.validWatchSeconds));
  }
  return Math.max(0, Math.round((program.totalWatchMinutes || 0) * 60));
}

export function getProgramFreeWatchSeconds(program: ProgramItem): number {
  if (typeof program.freeWatchSeconds === "number" && Number.isFinite(program.freeWatchSeconds)) {
    return Math.max(0, Math.round(program.freeWatchSeconds));
  }
  return Math.max(0, Math.round((program.freeWatchMinutes || 0) * 60));
}

/**
 * Largest Remainder Method (Hamilton apportionment) using BigInt arithmetic
 * so sum(allocations) === totalPoolJpy exactly whenever totalWeight > 0.
 */
export function allocatePoolLargestRemainder(
  totalPoolJpy: number,
  weights: Array<{ id: string; weight: number }>
): Map<string, number> {
  const result = new Map<string, number>();
  for (const w of weights) {
    result.set(w.id, 0);
  }

  const pool = Math.max(0, Math.round(totalPoolJpy));
  if (pool === 0 || weights.length === 0) {
    return result;
  }

  const sanitized = weights.map((w) => ({
    id: w.id,
    weight: Math.max(0, Math.round(w.weight)),
  }));
  const totalWeight = sanitized.reduce((acc, item) => acc + BigInt(item.weight), BigInt(0));
  if (totalWeight <= BigInt(0)) {
    return result;
  }

  const poolBig = BigInt(pool);
  const parts = sanitized.map((item) => {
    const wBig = BigInt(item.weight);
    const numerator = poolBig * wBig;
    const base = numerator / totalWeight;
    const remainder = numerator % totalWeight;
    return {
      id: item.id,
      weight: item.weight,
      base: Number(base),
      remainder,
    };
  });

  const baseSum = parts.reduce((acc, p) => acc + p.base, 0);
  let leftover = pool - baseSum;

  const sortedForRemainder = [...parts].sort((a, b) => {
    if (b.remainder > a.remainder) return 1;
    if (b.remainder < a.remainder) return -1;
    if (b.weight !== a.weight) return b.weight - a.weight;
    return a.id.localeCompare(b.id);
  });

  for (const p of parts) {
    result.set(p.id, p.base);
  }

  for (let i = 0; i < sortedForRemainder.length && leftover > 0; i += 1) {
    const target = sortedForRemainder[i];
    if (target.weight <= 0) continue;
    result.set(target.id, (result.get(target.id) || 0) + 1);
    leftover -= 1;
  }

  return result;
}

/**
 * Attribute pending post-close refund / chargeback / chargeback_won adjustments
 * to exact recipients (players by original closed month watch share, referrer by user_id,
 * and operator remainder) so next-month payouts offset them accurately.
 */
export function computeRecipientAdjustmentDeltas(
  adjustments: PayoutAdjustmentRecord[],
  accounts: UserAccount[],
  closedSnapshotsByMonth: Map<string, ClosedSnapshotBreakdownLike>
): RecipientAdjustmentSummary {
  const playerDeltas: Record<string, number> = {};
  const referrerDeltas: Record<string, number> = {};
  let operatorDelta = 0;
  const appliedAdjustmentIds: string[] = [];

  const accountById = new Map(accounts.map((a) => [a.id, a]));

  for (const adj of adjustments) {
    if (adj.status !== "pending") continue;
    const amt = Math.max(0, Math.round(Number(adj.amount_jpy || 0)));
    if (amt <= 0) continue;

    appliedAdjustmentIds.push(adj.id);
    const sign = adj.direction === "credit" ? 1 : -1;

    // Direct recipient-targeted carryover shortfall (carried over from a prior month's clawback)
    if (
      adj.target_recipient_id &&
      (adj.target_recipient_type === "player" || adj.target_recipient_type === "referrer")
    ) {
      if (adj.target_recipient_type === "player") {
        playerDeltas[adj.target_recipient_id] =
          (playerDeltas[adj.target_recipient_id] || 0) + sign * amt;
      } else {
        referrerDeltas[adj.target_recipient_id] =
          (referrerDeltas[adj.target_recipient_id] || 0) + sign * amt;
      }
      continue;
    }

    const payer = accountById.get(adj.user_id);
    const referrerId =
      payer?.referredByUserId && accountById.has(payer.referredByUserId)
        ? payer.referredByUserId
        : null;

    const playerPoolAbs = Math.round(amt * 0.6);
    const referrerAbs = referrerId ? Math.round(amt * 0.2) : 0;
    const operatorAbs = amt - playerPoolAbs - referrerAbs;

    const origBreakdown = closedSnapshotsByMonth.get(adj.original_billing_month);
    const origPlayerRows = Array.isArray(origBreakdown?.playerPayoutRows)
      ? origBreakdown.playerPayoutRows
      : [];
    const weights = origPlayerRows
      .filter((r): r is { id: string; watchSeconds?: number; watchPayout?: number } =>
        typeof r.id === "string" && r.id.length > 0
      )
      .map((r) => ({
        id: r.id,
        weight: Math.max(0, Math.round(Number(r.watchSeconds ?? r.watchPayout ?? 0))),
      }))
      .filter((w) => w.weight > 0);

    if (weights.length > 0 && playerPoolAbs > 0) {
      const alloc = allocatePoolLargestRemainder(playerPoolAbs, weights);
      for (const [playerId, share] of alloc.entries()) {
        if (share > 0) {
          playerDeltas[playerId] = (playerDeltas[playerId] || 0) + sign * share;
        }
      }
    } else {
      // Original month had no player watch allocation (player pool was unallocated/held by operator)
      operatorDelta += sign * playerPoolAbs;
    }

    if (referrerId && referrerAbs > 0) {
      referrerDeltas[referrerId] = (referrerDeltas[referrerId] || 0) + sign * referrerAbs;
    }

    operatorDelta += sign * operatorAbs;
  }

  return {
    playerDeltas,
    referrerDeltas,
    operatorDelta,
    appliedAdjustmentIds,
  };
}

export function calculatePlatformLedger(
  accounts: UserAccount[],
  programs: ProgramItem[],
  options?: CalculateLedgerOptions
): PlatformLedgerSummary {
  const hasRealUsers = accounts.some((a) => isUuid(a.id));
  const includeDemo = options?.includeDemo ?? !hasRealUsers;
  const includeManualForSimulation = Boolean(options?.includeManualForSimulation);
  const isSimulationMode = includeDemo || includeManualForSimulation;

  const eligiblePrograms = filterPayoutEligiblePrograms(programs, { includeDemo });

  const allActiveCustomers = accounts.filter((a) => a.subscriptionStatus === "継続中");
  const netPaidMap = options?.netPaidAmountByUser;
  const hasAuthoritativeNetMap = !isSimulationMode && Boolean(netPaidMap);

  const getAuthoritativeNetJpy = (userId: string): number => {
    if (!netPaidMap) return 0;
    const raw = Number(netPaidMap[userId] || 0);
    return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : 0;
  };

  let stripeVerifiedCustomers: UserAccount[];
  if (hasAuthoritativeNetMap) {
    // Decouple historical billing month revenue from current subscriptionStatus:
    // anyone with net paid amount > 0 for the billing month is included even if canceled later.
    stripeVerifiedCustomers = accounts.filter((a) => getAuthoritativeNetJpy(a.id) > 0);
  } else {
    const isStripeVerifiedAccount = (a: UserAccount): boolean => {
      if (options?.verifiedPaidUserIds) {
        return options.verifiedPaidUserIds.has(a.id);
      }
      return a.billingSource === "stripe";
    };
    stripeVerifiedCustomers = allActiveCustomers.filter(isStripeVerifiedAccount);
  }

  const stripeVerifiedActiveCount = stripeVerifiedCustomers.length;
  const manualActiveCount = hasAuthoritativeNetMap
    ? allActiveCustomers.filter((a) => getAuthoritativeNetJpy(a.id) <= 0).length
    : Math.max(0, allActiveCustomers.length - stripeVerifiedActiveCount);

  // Strict separation: real payout pools ONLY count Stripe-verified paid customers
  // unless explicitly running in local demo or manual simulation mode.
  const activeCustomers = isSimulationMode ? allActiveCustomers : stripeVerifiedCustomers;
  const payoutEligibleCustomerIds = new Set(activeCustomers.map((c) => c.id));

  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const referredActiveCount = activeCustomers.filter(
    (c) => c.referredByUserId !== null && accountById.has(c.referredByUserId)
  ).length;
  const directActiveCount = activeCustomers.length - referredActiveCount;

  // Compute gross revenue and pool splits from actual net payment per user (or ¥1,000 in simulation/fallback)
  let totalRevenue = 0;
  let stripeVerifiedRevenue = 0;
  let grossPlayerPool = 0;
  let grossOperatorPool = 0;
  const referrerEarningsById = new Map<string, number>();

  for (const c of activeCustomers) {
    const netJpy = hasAuthoritativeNetMap ? getAuthoritativeNetJpy(c.id) : 1000;
    const hasReferrer = c.referredByUserId !== null && accountById.has(c.referredByUserId);
    const playerShare = Math.round(netJpy * 0.6);
    const referrerShare = hasReferrer ? Math.round(netJpy * 0.2) : 0;
    const operatorShare = netJpy - playerShare - referrerShare;

    totalRevenue += netJpy;
    grossPlayerPool += playerShare;
    grossOperatorPool += operatorShare;

    if (hasReferrer && c.referredByUserId) {
      referrerEarningsById.set(
        c.referredByUserId,
        (referrerEarningsById.get(c.referredByUserId) || 0) + referrerShare
      );
    }
  }

  if (hasAuthoritativeNetMap) {
    stripeVerifiedRevenue = totalRevenue;
  } else {
    stripeVerifiedRevenue = stripeVerifiedActiveCount * 1000;
  }

  const adjSummary = options?.recipientAdjustments;
  const playerDeltas = adjSummary?.playerDeltas ?? {};
  const referrerDeltas = adjSummary?.referrerDeltas ?? {};
  const operatorDelta = adjSummary?.operatorDelta ?? 0;
  const appliedAdjustmentIds = adjSummary?.appliedAdjustmentIds ?? [];

  const unrecoveredShortfalls: UnrecoveredAdjustmentShortfall[] = [];

  const referrerPayoutRows: ReferrerPayoutRow[] = accounts
    .map((ref) => {
      const invited = accounts.filter((u) => u.referredByUserId === ref.id);
      const activeCount = invited.filter((u) => payoutEligibleCustomerIds.has(u.id)).length;
      const churnedCount = invited.filter((u) => u.subscriptionStatus === "解約済").length;
      const grossMonthlyPayout = referrerEarningsById.get(ref.id) || 0;
      const adjustmentJpy = referrerDeltas[ref.id] || 0;
      const rawNet = grossMonthlyPayout + adjustmentJpy;
      const monthlyPayout = Math.max(0, rawNet);
      const unrecoveredShortfallJpy = rawNet < 0 ? Math.abs(rawNet) : 0;
      return {
        ref,
        activeCount,
        churnedCount,
        grossMonthlyPayout,
        adjustmentJpy,
        monthlyPayout,
        unrecoveredShortfallJpy,
      };
    })
    .filter(({ ref, activeCount, churnedCount, grossMonthlyPayout, adjustmentJpy }) =>
      ref.isReferrer ||
      activeCount > 0 ||
      churnedCount > 0 ||
      grossMonthlyPayout > 0 ||
      adjustmentJpy !== 0
    )
    .map(({
      ref,
      activeCount,
      churnedCount,
      grossMonthlyPayout,
      adjustmentJpy,
      monthlyPayout,
      unrecoveredShortfallJpy,
    }) => {
      if (unrecoveredShortfallJpy > 0) {
        unrecoveredShortfalls.push({
          recipientId: ref.id,
          recipientType: "referrer",
          shortfallJpy: unrecoveredShortfallJpy,
        });
      }
      return {
        id: ref.id,
        name: ref.name,
        type: ref.isPlayer
          ? "プレイヤー兼任"
          : ref.isReferrer
            ? "紹介専用"
            : "運営・その他紹介",
        activeCount,
        churnedCount,
        grossMonthlyPayout,
        adjustmentJpy,
        monthlyPayout,
        unrecoveredShortfallJpy,
        bankStatus: ref.bankStatus,
      };
    });

  const referrerPayoutById = new Map(
    referrerPayoutRows.map((r) => [r.id, r.monthlyPayout])
  );

  const directWatchMap = options?.watchSecondsByPlayer;
  const holdSet = options?.anomalyHoldPlayerIds;

  const playerAccounts = accounts.filter(
    (a) =>
      a.isPlayer ||
      (playerDeltas[a.id] || 0) !== 0 ||
      Boolean(
        directWatchMap &&
          directWatchMap[a.id] &&
          (directWatchMap[a.id].validSeconds > 0 || directWatchMap[a.id].freeSeconds > 0)
      ) ||
      eligiblePrograms.some((p) => {
        if (p.playerId === a.id) return true;
        if (includeDemo && a.playerProfileId && p.playerId === a.playerProfileId) {
          return true;
        }
        return false;
      })
  );

  const playerProgramAggs = playerAccounts.map((pl) => {
    // Strictly match by player UUID (or explicit linked playerProfileId in local demo mode ONLY)
    const plPrograms = eligiblePrograms.filter((p) => {
      if (p.playerId === pl.id) return true;
      if (includeDemo && pl.playerProfileId && p.playerId === pl.playerProfileId) {
        return true;
      }
      return false;
    });

    // Prefer direct monthly watch_logs aggregation when provided (includes soft-deleted programs)
    const watchSeconds = directWatchMap
      ? Math.max(0, Math.round(directWatchMap[pl.id]?.validSeconds || 0))
      : plPrograms.reduce((acc, p) => acc + getProgramValidWatchSeconds(p), 0);
    const freeWatchSeconds = directWatchMap
      ? Math.max(0, Math.round(directWatchMap[pl.id]?.freeSeconds || 0))
      : plPrograms.reduce((acc, p) => acc + getProgramFreeWatchSeconds(p), 0);

    return {
      pl,
      plPrograms,
      watchSeconds,
      freeWatchSeconds,
    };
  });

  const totalValidWatchSeconds = playerProgramAggs.reduce(
    (acc, item) => acc + item.watchSeconds,
    0
  );
  const totalValidWatchMinutes = Math.round(totalValidWatchSeconds / 60);

  const allocatedByPlayer = allocatePoolLargestRemainder(
    grossPlayerPool,
    playerProgramAggs.map((item) => ({
      id: item.pl.id,
      weight: item.watchSeconds,
    }))
  );

  const playerPayoutRows: PlayerPayoutRow[] = playerProgramAggs
    .map(({ pl, plPrograms, watchSeconds, freeWatchSeconds }) => {
      const shareRatio =
        totalValidWatchSeconds > 0 ? watchSeconds / totalValidWatchSeconds : 0;
      const grossWatchPayout = allocatedByPlayer.get(pl.id) || 0;
      const adjustmentJpy = playerDeltas[pl.id] || 0;
      const rawNetWatch = grossWatchPayout + adjustmentJpy;
      const watchPayout = Math.max(0, rawNetWatch);
      const unrecoveredShortfallJpy = rawNetWatch < 0 ? Math.abs(rawNetWatch) : 0;
      if (unrecoveredShortfallJpy > 0) {
        unrecoveredShortfalls.push({
          recipientId: pl.id,
          recipientType: "player",
          shortfallJpy: unrecoveredShortfallJpy,
        });
      }
      const selfRefPayout = referrerPayoutById.get(pl.id) || 0;
      return {
        id: pl.id,
        name: pl.name,
        programCount: plPrograms.length,
        watchSeconds,
        watchMinutes: Math.round(watchSeconds / 60),
        freeWatchSeconds,
        freeWatchMinutes: Math.round(freeWatchSeconds / 60),
        sharePct: (shareRatio * 100).toFixed(1),
        grossWatchPayout,
        adjustmentJpy,
        watchPayout,
        unrecoveredShortfallJpy,
        selfRefPayout,
        totalPayout: watchPayout + selfRefPayout,
        payoutHold: Boolean(holdSet?.has(pl.id)),
        bankStatus: pl.bankStatus,
      };
    })
    .sort((a, b) => b.totalPayout - a.totalPayout);

  const grossAllocatedSum = playerPayoutRows.reduce((acc, r) => acc + r.grossWatchPayout, 0);
  const unallocatedPlayerPool = Math.max(0, grossPlayerPool - grossAllocatedSum);

  const totalAdjustmentPlayerJpy = Object.values(playerDeltas).reduce((a, b) => a + b, 0);
  const totalAdjustmentReferrerJpy = Object.values(referrerDeltas).reduce((a, b) => a + b, 0);
  const totalAdjustmentOperatorJpy = operatorDelta;
  const totalUnrecoveredShortfallJpy = unrecoveredShortfalls.reduce(
    (acc, item) => acc + item.shortfallJpy,
    0
  );

  // Net payable pools after applying recipient adjustments.
  // Operator pool preserves signed net balance so deficits from post-close refunds are shown accurately.
  const totalPlayerPool =
    playerPayoutRows.reduce((acc, r) => acc + r.watchPayout, 0) + unallocatedPlayerPool;
  const totalReferrerPool = referrerPayoutRows.reduce((acc, r) => acc + r.monthlyPayout, 0);
  const totalOperatorPool = grossOperatorPool + operatorDelta;
  const operatorDeficitJpy = totalOperatorPool < 0 ? Math.abs(totalOperatorPool) : 0;

  return {
    activeCustomers,
    allActiveCount: allActiveCustomers.length,
    stripeVerifiedActiveCount,
    manualActiveCount,
    isSimulationMode,
    referredActiveCount,
    directActiveCount,
    totalRevenue,
    stripeVerifiedRevenue,
    totalPlayerPool,
    totalReferrerPool,
    totalOperatorPool,
    operatorDeficitJpy,
    totalValidWatchSeconds,
    totalValidWatchMinutes,
    unallocatedPlayerPool,
    totalAdjustmentPlayerJpy,
    totalAdjustmentReferrerJpy,
    totalAdjustmentOperatorJpy,
    totalUnrecoveredShortfallJpy,
    unrecoveredShortfalls,
    appliedAdjustmentIds,
    eligiblePrograms,
    referrerPayoutRows,
    playerPayoutRows,
  };
}

export function calculateSinglePlayerEconomics(
  player: UserAccount,
  accounts: UserAccount[],
  programs: ProgramItem[],
  options?: CalculateLedgerOptions
) {
  const ledger = calculatePlatformLedger(accounts, programs, options);
  const playerRow = ledger.playerPayoutRows.find((r) => r.id === player.id);
  const referrerRow = ledger.referrerPayoutRows.find((r) => r.id === player.id);
  const userPrograms = ledger.eligiblePrograms.filter((p) => {
    if (p.playerId === player.id) return true;
    const hasRealUsers = accounts.some((a) => isUuid(a.id));
    const includeDemo = options?.includeDemo ?? !hasRealUsers;
    if (includeDemo && player.playerProfileId && p.playerId === player.playerProfileId) {
      return true;
    }
    return false;
  });

  const monthlyReferrerPayout = referrerRow?.monthlyPayout ?? 0;

  return {
    userPrograms,
    watchMinutes: playerRow?.watchMinutes ?? 0,
    watchSeconds: playerRow?.watchSeconds ?? 0,
    sharePct: playerRow?.sharePct ?? "0.0",
    watchPayout: playerRow?.watchPayout ?? 0,
    totalPayout: (playerRow?.watchPayout ?? 0) + monthlyReferrerPayout,
  };
}
