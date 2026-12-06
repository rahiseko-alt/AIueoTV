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

  // 1. Prefer SQL RPC aggregation (no 1,000-row truncation and minimal payload)
  try {
    const [progRpc, viewerRpc, playerRpc] = await Promise.all([
      supabase.rpc("get_monthly_program_watch_summary", {
        p_billing_month: billingMonth,
      }),
      supabase.rpc("get_monthly_viewer_watch_summary", {
        p_billing_month: billingMonth,
      }),
      supabase.rpc("get_monthly_player_watch_summary", {
        p_billing_month: billingMonth,
      }),
    ]);

    if (
      !progRpc.error &&
      !viewerRpc.error &&
      !playerRpc.error &&
      Array.isArray(progRpc.data) &&
      Array.isArray(viewerRpc.data) &&
      Array.isArray(playerRpc.data)
    ) {
      for (const row of progRpc.data as Array<{
        program_id?: string;
        valid_seconds?: number | string;
        free_seconds?: number | string;
      }>) {
        if (!row.program_id) continue;
        validSecByProgram[row.program_id] = Number(row.valid_seconds || 0);
        freeSecByProgram[row.program_id] = Number(row.free_seconds || 0);
      }

      for (const row of viewerRpc.data as Array<{
        viewer_id?: string;
        total_seconds?: number | string;
      }>) {
        if (!row.viewer_id) continue;
        secByViewer[row.viewer_id] = Number(row.total_seconds || 0);
      }

      for (const row of playerRpc.data as Array<{
        player_id?: string;
        valid_seconds?: number | string;
        free_seconds?: number | string;
      }>) {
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
