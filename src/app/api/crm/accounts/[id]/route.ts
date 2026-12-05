import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { getCurrentBillingMonthJst, isUuid } from "@/lib/supabase/mappers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export interface AccountWatchProgramSummary {
  programId: string;
  programTitle: string;
  playerId: string;
  playerName: string;
  watchedMinutes: number;
}

export interface AccountRecentWatchLog {
  id: number;
  programId: string;
  programTitle: string;
  watchedSeconds: number;
  billingMonth: string;
  recordedAt: string;
}

export interface AccountRecentComment {
  id: number;
  programId: string;
  programTitle: string;
  body: string;
  createdAt: string;
}

export interface AccountActivityResponse {
  billingMonth: string;
  source: "supabase" | "mock";
  watchByProgram: AccountWatchProgramSummary[];
  recentWatchLogs: AccountRecentWatchLog[];
  recentComments: AccountRecentComment[];
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const billingMonth = getCurrentBillingMonthJst();
  const supabase = getSupabaseAdminClient();

  if (!supabase || !isUuid(id)) {
    const empty: AccountActivityResponse = {
      billingMonth,
      source: "mock",
      watchByProgram: [],
      recentWatchLogs: [],
      recentComments: [],
    };
    return NextResponse.json(empty, { headers: { "Cache-Control": "no-store" } });
  }

  try {
    const [monthlyWatchRes, recentWatchRes, commentsRes] = await Promise.all([
      supabase
        .from("watch_logs")
        .select("program_id, player_id, watched_seconds")
        .eq("viewer_id", id)
        .eq("billing_month", billingMonth),
      supabase
        .from("watch_logs")
        .select("id, program_id, watched_seconds, billing_month, recorded_at")
        .eq("viewer_id", id)
        .order("recorded_at", { ascending: false })
        .limit(20),
      supabase
        .from("comments")
        .select("id, program_id, body, created_at")
        .eq("user_id", id)
        .order("created_at", { ascending: false })
        .limit(20),
    ]);

    const monthlyRows = monthlyWatchRes.data || [];
    const recentRows = recentWatchRes.data || [];
    const commentRows = commentsRes.data || [];

    const programIds = Array.from(
      new Set([
        ...monthlyRows.map((r) => r.program_id),
        ...recentRows.map((r) => r.program_id),
        ...commentRows.map((r) => r.program_id),
      ].filter(Boolean))
    );

    const playerIds = Array.from(
      new Set(monthlyRows.map((r) => r.player_id).filter(Boolean))
    );

    const programTitleById = new Map<string, string>();
    const playerNameById = new Map<string, string>();

    if (programIds.length > 0) {
      const { data: progs } = await supabase
        .from("programs")
        .select("id, title")
        .in("id", programIds);
      for (const p of progs || []) {
        programTitleById.set(p.id, p.title);
      }
    }

    if (playerIds.length > 0) {
      const { data: pls } = await supabase
        .from("profiles")
        .select("id, display_name")
        .in("id", playerIds);
      for (const pl of pls || []) {
        playerNameById.set(pl.id, pl.display_name || "プレイヤー");
      }
    }

    const secByProgram = new Map<string, { playerId: string; seconds: number }>();
    for (const row of monthlyRows) {
      const current = secByProgram.get(row.program_id) || {
        playerId: row.player_id,
        seconds: 0,
      };
      current.seconds += row.watched_seconds || 0;
      secByProgram.set(row.program_id, current);
    }

    const watchByProgram: AccountWatchProgramSummary[] = Array.from(secByProgram.entries())
      .map(([programId, info]) => ({
        programId,
        programTitle: programTitleById.get(programId) || "配信番組",
        playerId: info.playerId,
        playerName: playerNameById.get(info.playerId) || "プレイヤー",
        watchedMinutes: Math.max(1, Math.round(info.seconds / 60)),
      }))
      .sort((a, b) => b.watchedMinutes - a.watchedMinutes);

    const recentWatchLogs: AccountRecentWatchLog[] = recentRows.map((row) => ({
      id: row.id,
      programId: row.program_id,
      programTitle: programTitleById.get(row.program_id) || "配信番組",
      watchedSeconds: row.watched_seconds || 0,
      billingMonth: row.billing_month,
      recordedAt: row.recorded_at,
    }));

    const recentComments: AccountRecentComment[] = commentRows.map((row) => ({
      id: row.id,
      programId: row.program_id,
      programTitle: programTitleById.get(row.program_id) || "配信番組",
      body: row.body,
      createdAt: row.created_at,
    }));

    const payload: AccountActivityResponse = {
      billingMonth,
      source: "supabase",
      watchByProgram,
      recentWatchLogs,
      recentComments,
    };

    return NextResponse.json(payload, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 500 }
    );
  }
}
