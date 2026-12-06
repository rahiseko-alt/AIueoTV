import type { UserAccount } from "@/lib/rbac";
import type { ProgramItem } from "@/data/platformData";
import { isUuid } from "@/lib/supabase/mappers";

export interface ReferrerPayoutRow {
  id: string;
  name: string;
  type: "プレイヤー兼任" | "紹介専用" | "運営・その他紹介";
  activeCount: number;
  churnedCount: number;
  monthlyPayout: number;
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
  watchPayout: number;
  selfRefPayout: number;
  totalPayout: number;
  bankStatus: "登録済" | "未登録";
}

export interface PlatformLedgerSummary {
  activeCustomers: UserAccount[];
  stripeVerifiedActiveCount: number;
  manualActiveCount: number;
  referredActiveCount: number;
  directActiveCount: number;
  totalRevenue: number;
  stripeVerifiedRevenue: number;
  totalPlayerPool: number;
  totalReferrerPool: number;
  totalOperatorPool: number;
  totalValidWatchSeconds: number;
  totalValidWatchMinutes: number;
  unallocatedPlayerPool: number;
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

export function calculatePlatformLedger(
  accounts: UserAccount[],
  programs: ProgramItem[],
  options?: { includeDemo?: boolean }
): PlatformLedgerSummary {
  const hasRealUsers = accounts.some((a) => isUuid(a.id));
  const includeDemo = options?.includeDemo ?? !hasRealUsers;

  const eligiblePrograms = filterPayoutEligiblePrograms(programs, { includeDemo });

  const activeCustomers = accounts.filter((a) => a.subscriptionStatus === "継続中");
  const stripeVerifiedActiveCount = activeCustomers.filter(
    (a) => a.billingSource === "stripe"
  ).length;
  const manualActiveCount = activeCustomers.length - stripeVerifiedActiveCount;

  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const referredActiveCount = activeCustomers.filter(
    (c) => c.referredByUserId !== null && accountById.has(c.referredByUserId)
  ).length;
  const directActiveCount = activeCustomers.length - referredActiveCount;

  const totalRevenue = activeCustomers.length * 1000;
  const stripeVerifiedRevenue = stripeVerifiedActiveCount * 1000;
  const totalPlayerPool = activeCustomers.length * 600;
  const totalReferrerPool = referredActiveCount * 200;
  const totalOperatorPool = referredActiveCount * 200 + directActiveCount * 400;

  const referrerPayoutRows: ReferrerPayoutRow[] = accounts
    .map((ref) => {
      const invited = accounts.filter((u) => u.referredByUserId === ref.id);
      const activeCount = invited.filter((u) => u.subscriptionStatus === "継続中").length;
      const churnedCount = invited.filter((u) => u.subscriptionStatus === "解約済").length;
      return { ref, activeCount, churnedCount };
    })
    .filter(({ ref, activeCount, churnedCount }) => ref.isReferrer || activeCount > 0 || churnedCount > 0)
    .map(({ ref, activeCount, churnedCount }) => ({
      id: ref.id,
      name: ref.name,
      type: ref.isPlayer
        ? "プレイヤー兼任"
        : ref.isReferrer
          ? "紹介専用"
          : "運営・その他紹介",
      activeCount,
      churnedCount,
      monthlyPayout: activeCount * 200,
      bankStatus: ref.bankStatus,
    }));

  const referrerPayoutById = new Map(
    referrerPayoutRows.map((r) => [r.id, r.monthlyPayout])
  );

  const playerAccounts = accounts.filter(
    (a) =>
      a.isPlayer ||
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
    const watchSeconds = plPrograms.reduce(
      (acc, p) => acc + getProgramValidWatchSeconds(p),
      0
    );
    const freeWatchSeconds = plPrograms.reduce(
      (acc, p) => acc + getProgramFreeWatchSeconds(p),
      0
    );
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
    totalPlayerPool,
    playerProgramAggs.map((item) => ({
      id: item.pl.id,
      weight: item.watchSeconds,
    }))
  );

  const playerPayoutRows: PlayerPayoutRow[] = playerProgramAggs
    .map(({ pl, plPrograms, watchSeconds, freeWatchSeconds }) => {
      const shareRatio =
        totalValidWatchSeconds > 0 ? watchSeconds / totalValidWatchSeconds : 0;
      const watchPayout = allocatedByPlayer.get(pl.id) || 0;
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
        watchPayout,
        selfRefPayout,
        totalPayout: watchPayout + selfRefPayout,
        bankStatus: pl.bankStatus,
      };
    })
    .sort((a, b) => b.totalPayout - a.totalPayout);

  const allocatedSum = playerPayoutRows.reduce((acc, r) => acc + r.watchPayout, 0);
  const unallocatedPlayerPool = Math.max(0, totalPlayerPool - allocatedSum);

  return {
    activeCustomers,
    stripeVerifiedActiveCount,
    manualActiveCount,
    referredActiveCount,
    directActiveCount,
    totalRevenue,
    stripeVerifiedRevenue,
    totalPlayerPool,
    totalReferrerPool,
    totalOperatorPool,
    totalValidWatchSeconds,
    totalValidWatchMinutes,
    unallocatedPlayerPool,
    eligiblePrograms,
    referrerPayoutRows,
    playerPayoutRows,
  };
}

export function calculateSinglePlayerEconomics(
  player: UserAccount,
  accounts: UserAccount[],
  programs: ProgramItem[],
  options?: { includeDemo?: boolean }
) {
  const ledger = calculatePlatformLedger(accounts, programs, options);
  const playerRow = ledger.playerPayoutRows.find((r) => r.id === player.id);
  const userPrograms = ledger.eligiblePrograms.filter((p) => {
    if (p.playerId === player.id) return true;
    const hasRealUsers = accounts.some((a) => isUuid(a.id));
    const includeDemo = options?.includeDemo ?? !hasRealUsers;
    if (includeDemo && player.playerProfileId && p.playerId === player.playerProfileId) {
      return true;
    }
    return false;
  });

  const invited = accounts.filter((a) => a.referredByUserId === player.id);
  const activeInvitedCount = invited.filter(
    (a) => a.subscriptionStatus === "継続中"
  ).length;
  const monthlyReferrerPayout = activeInvitedCount * 200;

  return {
    userPrograms,
    watchMinutes: playerRow?.watchMinutes ?? 0,
    watchSeconds: playerRow?.watchSeconds ?? 0,
    sharePct: playerRow?.sharePct ?? "0.0",
    watchPayout: playerRow?.watchPayout ?? 0,
    totalPayout: (playerRow?.watchPayout ?? 0) + monthlyReferrerPayout,
  };
}
