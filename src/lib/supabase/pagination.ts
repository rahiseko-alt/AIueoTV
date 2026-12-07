import type { SupabaseClient } from "@supabase/supabase-js";

export interface WatchSummaryResult {
  validSecByProgram: Record<string, number>;
  freeSecByProgram: Record<string, number>;
  secByViewer: Record<string, number>;
  validSecByPlayer: Record<string, number>;
  freeSecByPlayer: Record<string, number>;
}

const PAGE_SIZE = 1000;
const MAX_PAGES = 500; // Safety ceiling: up to 500,000 rows per month

/**
 * Fetch monthly watch totals using DB-side SQL aggregation RPCs first,
 * falling back to paginated range queries (1000 rows per page) if RPCs are not yet migrated.
 * Fail-closed rule: ONLY rows with `is_counted_for_payout === true` count toward payout.
 */
export async function fetchMonthlyWatchSummaryWithFallback(
  supabase: SupabaseClient,
  billingMonth: string
): Promise<WatchSummaryResult> {
  const validSecByProgram: Record<string, number> = {};
  const freeSecByProgram: Record<string, number> = {};
  const secByViewer: Record<string, number> = {};
  const validSecByPlayer: Record<string, number> = {};
  const freeSecByPlayer: Record<string, number> = {};

  // 1. Prefer paginated SQL RPC aggregation (eliminates 1,000-row truncation on programs, viewers, and players)
  try {
    const fetchAllRpcPages = async <T>(rpcName: string): Promise<T[] | null> => {
      const collected: T[] = [];
      for (let page = 0; page < MAX_PAGES; page += 1) {
        const res = await supabase.rpc(rpcName, {
          p_billing_month: billingMonth,
          p_limit: PAGE_SIZE,
          p_offset: page * PAGE_SIZE,
        });
        if (res.error) {
          if (page === 0) return null;
          throw new Error(`${rpcName} RPC failed: ${res.error.message}`);
        }
        const rows = (Array.isArray(res.data) ? res.data : []) as T[];
        collected.push(...rows);
        if (rows.length < PAGE_SIZE) break;
      }
      return collected;
    };

    const [progRows, viewerRows, playerRows] = await Promise.all([
      fetchAllRpcPages<{
        program_id?: string;
        valid_seconds?: number | string;
        free_seconds?: number | string;
      }>("get_monthly_program_watch_summary"),
      fetchAllRpcPages<{
        viewer_id?: string;
        total_seconds?: number | string;
      }>("get_monthly_viewer_watch_summary"),
      fetchAllRpcPages<{
        player_id?: string;
        valid_seconds?: number | string;
        free_seconds?: number | string;
      }>("get_monthly_player_watch_summary"),
    ]);

    if (progRows !== null && viewerRows !== null && playerRows !== null) {
      for (const row of progRows) {
        if (!row.program_id) continue;
        validSecByProgram[row.program_id] = Number(row.valid_seconds || 0);
        freeSecByProgram[row.program_id] = Number(row.free_seconds || 0);
      }

      for (const row of viewerRows) {
        if (!row.viewer_id) continue;
        secByViewer[row.viewer_id] = Number(row.total_seconds || 0);
      }

      for (const row of playerRows) {
        if (!row.player_id) continue;
        validSecByPlayer[row.player_id] = Number(row.valid_seconds || 0);
        freeSecByPlayer[row.player_id] = Number(row.free_seconds || 0);
      }

      return {
        validSecByProgram,
        freeSecByProgram,
        secByViewer,
        validSecByPlayer,
        freeSecByPlayer,
      };
    }
  } catch {
    // Fall back to paginated scan when RPC functions are not deployed yet
  }

  // 2. Paginated scan fallback (eliminates Supabase 1,000-row silent truncation)
  let includePayoutColumn = true;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const from = page * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;

    let rawData: unknown[] | null = null;
    let queryError: { message: string } | null = null;

    if (includePayoutColumn) {
      const res = await supabase
        .from("watch_logs")
        .select("program_id, viewer_id, player_id, watched_seconds, is_counted_for_payout")
        .eq("billing_month", billingMonth)
        .order("id", { ascending: true })
        .range(from, to);

      if (res.error && page === 0) {
        // Un-migrated schema without is_counted_for_payout column: retry and fail-closed
        includePayoutColumn = false;
        const legacy = await supabase
          .from("watch_logs")
          .select("program_id, viewer_id, player_id, watched_seconds")
          .eq("billing_month", billingMonth)
          .order("id", { ascending: true })
          .range(from, to);
        rawData = legacy.data as unknown[] | null;
        queryError = legacy.error;
      } else {
        rawData = res.data as unknown[] | null;
        queryError = res.error;
      }
    } else {
      const legacy = await supabase
        .from("watch_logs")
        .select("program_id, viewer_id, player_id, watched_seconds")
        .eq("billing_month", billingMonth)
        .order("id", { ascending: true })
        .range(from, to);
      rawData = legacy.data as unknown[] | null;
      queryError = legacy.error;
    }

    if (queryError) {
      throw new Error(`watch_logs query failed: ${queryError.message}`);
    }

    const rows = (rawData || []) as Array<{
      program_id: string;
      viewer_id: string;
      player_id: string;
      watched_seconds: number;
      is_counted_for_payout?: boolean | null;
    }>;

    for (const row of rows) {
      const sec = Math.max(0, Number(row.watched_seconds || 0));
      if (sec === 0) continue;

      if (row.viewer_id) {
        secByViewer[row.viewer_id] = (secByViewer[row.viewer_id] || 0) + sec;
      }

      // Fail-closed: only explicit boolean true is counted for payout
      if (row.is_counted_for_payout === true) {
        if (row.program_id) {
          validSecByProgram[row.program_id] = (validSecByProgram[row.program_id] || 0) + sec;
        }
        if (row.player_id) {
          validSecByPlayer[row.player_id] = (validSecByPlayer[row.player_id] || 0) + sec;
        }
      } else {
        if (row.program_id) {
          freeSecByProgram[row.program_id] = (freeSecByProgram[row.program_id] || 0) + sec;
        }
        if (row.player_id) {
          freeSecByPlayer[row.player_id] = (freeSecByPlayer[row.player_id] || 0) + sec;
        }
      }
    }

    if (rows.length < PAGE_SIZE) {
      break;
    }
  }

  return {
    validSecByProgram,
    freeSecByProgram,
    secByViewer,
    validSecByPlayer,
    freeSecByPlayer,
  };
}

/**
 * Paginated viewer watch seconds fetcher for a single viewer in a billing month.
 */
export async function fetchViewerWatchSecondsWithFallback(
  supabase: SupabaseClient,
  viewerId: string,
  billingMonth: string
): Promise<number> {
  let totalSeconds = 0;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const from = page * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;

    const { data, error } = await supabase
      .from("watch_logs")
      .select("watched_seconds")
      .eq("viewer_id", viewerId)
      .eq("billing_month", billingMonth)
      .order("id", { ascending: true })
      .range(from, to);

    if (error) {
      throw new Error(`viewer watch_logs query failed: ${error.message}`);
    }

    const rows = (data || []) as Array<{ watched_seconds?: number | null }>;
    for (const row of rows) {
      totalSeconds += Math.max(0, Number(row.watched_seconds || 0));
    }

    if (rows.length < PAGE_SIZE) {
      break;
    }
  }

  return totalSeconds;
}

/**
 * Paginated per-program watch seconds for a single viewer in a billing month.
 */
export async function fetchViewerMonthlyProgramSeconds(
  supabase: SupabaseClient,
  viewerId: string,
  billingMonth: string
): Promise<Array<{ program_id: string; player_id: string; watched_seconds: number }>> {
  const allRows: Array<{ program_id: string; player_id: string; watched_seconds: number }> = [];

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const from = page * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;

    const { data, error } = await supabase
      .from("watch_logs")
      .select("program_id, player_id, watched_seconds")
      .eq("viewer_id", viewerId)
      .eq("billing_month", billingMonth)
      .order("id", { ascending: true })
      .range(from, to);

    if (error) {
      throw new Error(`viewer program watch_logs query failed: ${error.message}`);
    }

    const rows = (data || []) as Array<{
      program_id: string;
      player_id: string;
      watched_seconds: number;
    }>;
    allRows.push(...rows);

    if (rows.length < PAGE_SIZE) {
      break;
    }
  }

  return allRows;
}

export interface MonthlyNetPaymentsResult {
  netByUser: Record<string, number>;
  paidTransactionsCount: number;
  totalPaidJpy: number;
  totalRefundedJpy: number;
}

function isRpcMissingError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  if (err.code === "42883" || err.code === "PGRST202") return true;
  const msg = (err.message || "").toLowerCase();
  return msg.includes("could not find the function") || msg.includes("does not exist");
}

/**
 * Fetch all profiles with 1,000-row pagination (eliminates PostgREST 1,000-row truncation).
 * Fail-closed: throws on any DB error.
 */
export async function fetchAllProfilesPaginated<T = Record<string, unknown>>(
  supabase: SupabaseClient
): Promise<T[]> {
  const allRows: T[] = [];

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const from = page * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;

    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .order("id", { ascending: true })
      .range(from, to);

    if (error) {
      throw new Error(`profiles paginated query failed: ${error.message}`);
    }

    const rows = (data || []) as T[];
    allRows.push(...rows);

    if (rows.length < PAGE_SIZE) {
      break;
    }
  }

  return allRows;
}

/**
 * Fetch authoritative per-user net paid amounts (`max(0, sum(paid) - sum(refunded))`)
 * for a billing month.
 * Prefers DB-side SQL aggregation RPC `get_monthly_net_payments_by_user`, falling back
 * to paginated scan ONLY if the RPC function is not yet deployed.
 * Fail-closed: throws on any DB error so payout calculation/close is strictly aborted.
 */
export async function fetchMonthlyNetPaymentsByUser(
  supabase: SupabaseClient,
  billingMonth: string
): Promise<MonthlyNetPaymentsResult> {
  const netByUser: Record<string, number> = {};
  let paidTransactionsCount = 0;
  let totalPaidJpy = 0;
  let totalRefundedJpy = 0;
  let rpcAvailable = true;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const rpcRes = await supabase.rpc("get_monthly_net_payments_by_user", {
      p_billing_month: billingMonth,
      p_limit: PAGE_SIZE,
      p_offset: page * PAGE_SIZE,
    });

    if (rpcRes.error) {
      if (page === 0 && isRpcMissingError(rpcRes.error)) {
        rpcAvailable = false;
        break;
      }
      throw new Error(`get_monthly_net_payments_by_user RPC failed: ${rpcRes.error.message}`);
    }

    const rows = (Array.isArray(rpcRes.data) ? rpcRes.data : []) as Array<{
      user_id?: string;
      paid_jpy?: number | string;
      refunded_jpy?: number | string;
      net_jpy?: number | string;
      paid_tx_count?: number | string;
    }>;

    for (const row of rows) {
      if (typeof row.user_id !== "string" || !row.user_id) continue;
      const paid = Math.max(0, Math.round(Number(row.paid_jpy || 0)));
      const refunded = Math.max(0, Math.round(Number(row.refunded_jpy || 0)));
      const net = Math.max(0, Math.round(Number(row.net_jpy || 0)));
      totalPaidJpy += paid;
      totalRefundedJpy += refunded;
      if (net > 0) {
        netByUser[row.user_id] = net;
      }
      paidTransactionsCount += Math.max(0, Math.round(Number(row.paid_tx_count || 0)));
    }

    if (rows.length < PAGE_SIZE) {
      break;
    }
  }

  if (rpcAvailable) {
    return { netByUser, paidTransactionsCount, totalPaidJpy, totalRefundedJpy };
  }

  // Fallback when RPC is not yet deployed: paginated full scan (no 1,000-row truncation)
  const rawNet = new Map<string, number>();

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const from = page * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;

    const { data, error } = await supabase
      .from("payment_transactions")
      .select("user_id, amount_jpy, status")
      .eq("billing_month", billingMonth)
      .in("status", ["paid", "refunded"])
      .order("id", { ascending: true })
      .range(from, to);

    if (error) {
      throw new Error(`payment_transactions query failed: ${error.message}`);
    }

    const rows = (data || []) as Array<{
      user_id?: string;
      amount_jpy?: number | string;
      status?: string;
    }>;

    for (const t of rows) {
      if (typeof t.user_id !== "string" || !t.user_id) continue;
      const amt = Math.max(0, Math.round(Number(t.amount_jpy || 0)));
      if (t.status === "paid" && amt > 0) {
        paidTransactionsCount += 1;
        totalPaidJpy += amt;
        rawNet.set(t.user_id, (rawNet.get(t.user_id) || 0) + amt);
      } else if (t.status === "refunded" && amt > 0) {
        totalRefundedJpy += amt;
        rawNet.set(t.user_id, (rawNet.get(t.user_id) || 0) - amt);
      }
    }

    if (rows.length < PAGE_SIZE) {
      break;
    }
  }

  for (const [uid, amt] of rawNet.entries()) {
    if (amt > 0) {
      netByUser[uid] = amt;
    }
  }

  return { netByUser, paidTransactionsCount, totalPaidJpy, totalRefundedJpy };
}

export interface MonthlyViewerPlayerWatchRow {
  viewer_id: string;
  player_id: string;
  valid_seconds: number;
}

/**
 * Fetch grouped (viewer_id, player_id, valid_seconds) rows with pagination
 * so >1,000 viewer-player pairs never silently truncate under PostgREST's default 1,000-row cap.
 * Fail-closed: throws on any DB error.
 */
export async function fetchMonthlyViewerPlayerWatchSummaryPaginated(
  supabase: SupabaseClient,
  billingMonth: string
): Promise<MonthlyViewerPlayerWatchRow[]> {
  const allRows: MonthlyViewerPlayerWatchRow[] = [];
  let rpcAvailable = true;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const rpcRes = await supabase.rpc("get_monthly_viewer_player_watch_summary", {
      p_billing_month: billingMonth,
      p_limit: PAGE_SIZE,
      p_offset: page * PAGE_SIZE,
    });

    if (rpcRes.error) {
      if (page === 0 && isRpcMissingError(rpcRes.error)) {
        rpcAvailable = false;
        break;
      }
      throw new Error(
        `get_monthly_viewer_player_watch_summary RPC failed: ${rpcRes.error.message}`
      );
    }

    const rows = (Array.isArray(rpcRes.data) ? rpcRes.data : []) as Array<{
      viewer_id?: string;
      player_id?: string;
      valid_seconds?: number | string;
    }>;

    for (const r of rows) {
      if (typeof r.viewer_id !== "string" || typeof r.player_id !== "string") continue;
      allRows.push({
        viewer_id: r.viewer_id,
        player_id: r.player_id,
        valid_seconds: Math.max(0, Math.round(Number(r.valid_seconds || 0))),
      });
    }

    if (rows.length < PAGE_SIZE) {
      break;
    }
  }

  if (rpcAvailable) {
    return allRows;
  }

  // Fallback when RPC is not yet deployed: paginated full scan on watch_logs
  const grouped = new Map<string, MonthlyViewerPlayerWatchRow>();
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const from = page * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;
    const { data, error } = await supabase
      .from("watch_logs")
      .select("viewer_id, player_id, watched_seconds")
      .eq("billing_month", billingMonth)
      .eq("is_counted_for_payout", true)
      .order("id", { ascending: true })
      .range(from, to);

    if (error) {
      throw new Error(`watch anomaly fallback query failed: ${error.message}`);
    }

    const rows = (data || []) as Array<{
      viewer_id?: string;
      player_id?: string;
      watched_seconds?: number | string;
    }>;
    for (const r of rows) {
      if (typeof r.viewer_id !== "string" || typeof r.player_id !== "string") continue;
      const key = `${r.viewer_id}:${r.player_id}`;
      const cur = grouped.get(key) || {
        viewer_id: r.viewer_id,
        player_id: r.player_id,
        valid_seconds: 0,
      };
      cur.valid_seconds += Math.max(0, Math.round(Number(r.watched_seconds || 0)));
      grouped.set(key, cur);
    }

    if (rows.length < PAGE_SIZE) {
      break;
    }
  }

  return Array.from(grouped.values());
}

/**
 * Fetch all pending payout_adjustments prior to billingMonth with 1,000-row pagination.
 * Fail-closed: throws on any DB error.
 */
export async function fetchPendingPayoutAdjustmentsPaginated<T = Record<string, unknown>>(
  supabase: SupabaseClient,
  billingMonth: string
): Promise<T[]> {
  const allRows: T[] = [];

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const from = page * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;

    const { data, error } = await supabase
      .from("payout_adjustments")
      .select("*")
      .eq("status", "pending")
      .lt("original_billing_month", billingMonth)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to);

    if (error) {
      throw new Error(`payout_adjustments pending paginated query failed: ${error.message}`);
    }

    const rows = (data || []) as T[];
    allRows.push(...rows);

    if (rows.length < PAGE_SIZE) {
      break;
    }
  }

  return allRows;
}

/**
 * Fetch all payout_adjustments belonging to a specific original_billing_month with pagination.
 */
export async function fetchMonthPayoutAdjustmentsPaginated<T = Record<string, unknown>>(
  supabase: SupabaseClient,
  billingMonth: string
): Promise<T[]> {
  const allRows: T[] = [];

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const from = page * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;

    const { data, error } = await supabase
      .from("payout_adjustments")
      .select("*")
      .eq("original_billing_month", billingMonth)
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, to);

    if (error) {
      throw new Error(`payout_adjustments month paginated query failed: ${error.message}`);
    }

    const rows = (data || []) as T[];
    allRows.push(...rows);

    if (rows.length < PAGE_SIZE) {
      break;
    }
  }

  return allRows;
}
