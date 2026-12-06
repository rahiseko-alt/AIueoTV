import { NextResponse } from "next/server";
import { requireAuth, safeJsonError } from "@/lib/auth/guard";
import { getCurrentBillingMonthJst } from "@/lib/supabase/mappers";
import { fetchViewerMonthlyProgramSeconds } from "@/lib/supabase/pagination";
import type {
  AccountActivityResponse,
  AccountRecentComment,
  AccountRecentWatchLog,
  AccountWatchProgramSummary,
} from "@/app/api/crm/accounts/[id]/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (!auth.ok) return auth.response;

  const { supabase, authUser } = auth.ctx;
  const userId = authUser.id;
  const monthParam = new URL(request.url).searchParams.get("month");
  const billingMonth =
    monthParam && /^\d{4}-\d{2}$/.test(monthParam)
      ? monthParam
      : getCurrentBillingMonthJst();

  try {
    const [monthlyRows, recentWatchRes, commentsRes] = await Promise.all([
      fetchViewerMonthlyProgramSeconds(supabase, userId, billingMonth),
      supabase
        .from("watch_logs")
        .select("id, program_id, watched_seconds, billing_month, recorded_at")
        .eq("viewer_id", userId)
        .order("recorded_at", { ascending: false })
        .limit(20),
      supabase
        .from("comments")
        .select("id, program_id, body, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(20),
    ]);

    if (recentWatchRes.error) {
      return safeJsonError(500, "視聴履歴の取得に失敗しました", recentWatchRes.error);
    }
    if (commentsRes.error) {
      return safeJsonError(500, "コメント履歴の取得に失敗しました", commentsRes.error);
    }

    const recentRows = recentWatchRes.data || [];
    const commentRows = commentsRes.data || [];

    const programIds = Array.from(
      new Set(
        [
          ...monthlyRows.map((r) => r.program_id),
          ...recentRows.map((r) => r.program_id),
          ...commentRows.map((r) => r.program_id),
        ].filter(Boolean)
      )
    );

    const playerIds = Array.from(
      new Set(monthlyRows.map((r) => r.player_id).filter(Boolean))
    );

    const programTitleById = new Map<string, string>();
    const playerNameById = new Map<string, string>();

    const [programsLookup, playersLookup] = await Promise.all([
      programIds.length > 0
        ? supabase.from("programs").select("id, title").in("id", programIds)
        : Promise.resolve({ data: [], error: null }),
      playerIds.length > 0
        ? supabase.from("profiles").select("id, display_name").in("id", playerIds)
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (!programsLookup.error && programsLookup.data) {
      for (const p of programsLookup.data) {
        programTitleById.set(p.id, p.title);
      }
    }

    if (!playersLookup.error && playersLookup.data) {
      for (const pl of playersLookup.data) {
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
    return safeJsonError(500, "アカウント履歴の取得に失敗しました", error);
  }
}
