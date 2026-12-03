import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { getCurrentBillingMonthJst, isUuid } from "@/lib/supabase/mappers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const monthParam = new URL(request.url).searchParams.get("month");
  const billingMonth =
    monthParam && /^\d{4}-\d{2}$/.test(monthParam)
      ? monthParam
      : getCurrentBillingMonthJst();

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json(
      { billingMonth, byProgram: {}, byViewer: {}, byPlayer: {} },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  const { data, error } = await supabase
    .from("watch_logs")
    .select("program_id, viewer_id, player_id, watched_seconds")
    .eq("billing_month", billingMonth);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const secByProgram: Record<string, number> = {};
  const secByViewer: Record<string, number> = {};
  const secByPlayer: Record<string, number> = {};

  for (const row of data || []) {
    const sec = row.watched_seconds || 0;
    secByProgram[row.program_id] = (secByProgram[row.program_id] || 0) + sec;
    secByViewer[row.viewer_id] = (secByViewer[row.viewer_id] || 0) + sec;
    secByPlayer[row.player_id] = (secByPlayer[row.player_id] || 0) + sec;
  }

  const toMinutesMap = (src: Record<string, number>) => {
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(src)) {
      out[k] = Math.round(v / 60);
    }
    return out;
  };

  return NextResponse.json(
    {
      billingMonth,
      byProgram: toMinutesMap(secByProgram),
      byViewer: toMinutesMap(secByViewer),
      byPlayer: toMinutesMap(secByPlayer),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: Request) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json({ persisted: false, reason: "non-uuid-or-unconfigured" });
  }

  try {
    const body = (await request.json()) as {
      programId?: string;
      viewerId?: string;
      watchedSeconds?: number;
    };

    if (!isUuid(body.programId) || !isUuid(body.viewerId)) {
      return NextResponse.json({ persisted: false, reason: "non-uuid-or-unconfigured" });
    }

    const rawSeconds = Number(body.watchedSeconds ?? 60);
    const watchedSeconds = Math.min(3600, Math.max(1, Math.round(rawSeconds || 60)));

    const { data: programRow, error: progErr } = await supabase
      .from("programs")
      .select("player_id")
      .eq("id", body.programId)
      .maybeSingle();

    if (progErr || !programRow?.player_id) {
      return NextResponse.json({ persisted: false, reason: "program-not-found" });
    }

    const { error: insertErr } = await supabase.from("watch_logs").insert({
      viewer_id: body.viewerId,
      program_id: body.programId,
      player_id: programRow.player_id,
      watched_seconds: watchedSeconds,
      billing_month: getCurrentBillingMonthJst(),
    });

    if (insertErr) {
      return NextResponse.json({ error: insertErr.message }, { status: 500 });
    }

    return NextResponse.json({ persisted: true });
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 500 }
    );
  }
}
