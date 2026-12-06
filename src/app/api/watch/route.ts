import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import {
  dbFreeAccessToApp,
  dbStatusToApp,
  getCurrentBillingMonthJst,
  isUuid,
} from "@/lib/supabase/mappers";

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
      {
        billingMonth,
        byProgram: {},
        freeByProgram: {},
        byViewer: {},
        byPlayer: {},
        freeByPlayer: {},
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  let rows: Array<{
    program_id: string;
    viewer_id: string;
    player_id: string;
    watched_seconds: number;
    is_counted_for_payout?: boolean | null;
  }> = [];

  const { data, error } = await supabase
    .from("watch_logs")
    .select("program_id, viewer_id, player_id, watched_seconds, is_counted_for_payout")
    .eq("billing_month", billingMonth);

  if (error) {
    const legacy = await supabase
      .from("watch_logs")
      .select("program_id, viewer_id, player_id, watched_seconds")
      .eq("billing_month", billingMonth);
    if (legacy.error) {
      return NextResponse.json({ error: legacy.error.message }, { status: 500 });
    }
    rows = legacy.data || [];
  } else {
    rows = data || [];
  }

  const validSecByProgram: Record<string, number> = {};
  const freeSecByProgram: Record<string, number> = {};
  const secByViewer: Record<string, number> = {};
  const validSecByPlayer: Record<string, number> = {};
  const freeSecByPlayer: Record<string, number> = {};

  for (const row of rows) {
    const sec = row.watched_seconds || 0;
    secByViewer[row.viewer_id] = (secByViewer[row.viewer_id] || 0) + sec;

    if (row.is_counted_for_payout === false) {
      freeSecByProgram[row.program_id] = (freeSecByProgram[row.program_id] || 0) + sec;
      freeSecByPlayer[row.player_id] = (freeSecByPlayer[row.player_id] || 0) + sec;
    } else {
      validSecByProgram[row.program_id] = (validSecByProgram[row.program_id] || 0) + sec;
      validSecByPlayer[row.player_id] = (validSecByPlayer[row.player_id] || 0) + sec;
    }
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
      byProgram: toMinutesMap(validSecByProgram),
      freeByProgram: toMinutesMap(freeSecByProgram),
      byViewer: toMinutesMap(secByViewer),
      byPlayer: toMinutesMap(validSecByPlayer),
      freeByPlayer: toMinutesMap(freeSecByPlayer),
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

    const [programRes, viewerRes] = await Promise.all([
      supabase
        .from("programs")
        .select("player_id")
        .eq("id", body.programId)
        .maybeSingle(),
      supabase
        .from("profiles")
        .select("subscription_status, free_access_type, free_access_expires_at, count_free_watch_for_payout")
        .eq("id", body.viewerId)
        .maybeSingle(),
    ]);

    if (programRes.error || !programRes.data?.player_id) {
      return NextResponse.json({ persisted: false, reason: "program-not-found" });
    }

    let watchType: "paid" | "free" = "paid";
    let isCountedForPayout = true;

    if (!viewerRes.error && viewerRes.data) {
      const subStatus = dbStatusToApp(viewerRes.data.subscription_status);
      const freeType = dbFreeAccessToApp(viewerRes.data.free_access_type);
      const expMs = viewerRes.data.free_access_expires_at
        ? Date.parse(viewerRes.data.free_access_expires_at)
        : NaN;
      const freeActive =
        freeType === "unlimited" ||
        (freeType === "two_weeks" && Number.isFinite(expMs) && expMs > Date.now());

      if (subStatus === "継続中") {
        watchType = "paid";
        isCountedForPayout = true;
      } else if (freeActive) {
        watchType = "free";
        isCountedForPayout = Boolean(viewerRes.data.count_free_watch_for_payout);
      } else {
        return NextResponse.json(
          { persisted: false, reason: "no-watch-access" },
          { status: 403 }
        );
      }
    }

    const { error: insertErr } = await supabase.from("watch_logs").insert({
      viewer_id: body.viewerId,
      program_id: body.programId,
      player_id: programRes.data.player_id,
      watched_seconds: watchedSeconds,
      watch_type: watchType,
      is_counted_for_payout: isCountedForPayout,
      billing_month: getCurrentBillingMonthJst(),
    });

    if (insertErr) {
      // Fallback for un-migrated schema without watch_type/is_counted_for_payout
      const { error: legacyErr } = await supabase.from("watch_logs").insert({
        viewer_id: body.viewerId,
        program_id: body.programId,
        player_id: programRes.data.player_id,
        watched_seconds: watchedSeconds,
        billing_month: getCurrentBillingMonthJst(),
      });
      if (legacyErr) {
        return NextResponse.json({ error: legacyErr.message }, { status: 500 });
      }
    }

    return NextResponse.json({
      persisted: true,
      watchType,
      isCountedForPayout,
    });
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 500 }
    );
  }
}
