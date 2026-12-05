import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import {
  appStatusToDb,
  getCurrentBillingMonthJst,
  isUuid,
  mapProfileRowToUserAccount,
  ProfileRow,
} from "@/lib/supabase/mappers";
import type { SubscriptionStatus } from "@/lib/rbac";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json(
      { accounts: [], source: "mock" },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .order("joined_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const billingMonth = getCurrentBillingMonthJst();
  const { data: watchRows } = await supabase
    .from("watch_logs")
    .select("viewer_id, watched_seconds")
    .eq("billing_month", billingMonth);

  const watchSecondsByViewer = new Map<string, number>();
  for (const w of watchRows || []) {
    watchSecondsByViewer.set(
      w.viewer_id,
      (watchSecondsByViewer.get(w.viewer_id) || 0) + (w.watched_seconds || 0)
    );
  }

  const accounts = ((data || []) as ProfileRow[]).map((row) => {
    const account = mapProfileRowToUserAccount(row);
    const totalSec = watchSecondsByViewer.get(row.id) || 0;
    account.monthlyWatchMinutes = Math.round(totalSec / 60);
    return account;
  });
  return NextResponse.json(
    { accounts, source: "supabase" },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function PATCH(request: Request) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json({ updated: false, source: "mock" });
  }

  try {
    const body = (await request.json()) as {
      userId?: string;
      name?: string;
      isPlayer?: boolean;
      isReferrer?: boolean;
      isAdmin?: boolean;
      subscriptionStatus?: SubscriptionStatus;
      bankStatus?: "登録済" | "未登録";
    };

    if (!isUuid(body.userId)) {
      return NextResponse.json({ updated: false, reason: "non-uuid" });
    }

    const updates: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (typeof body.name === "string" && body.name.trim().length > 0) {
      updates.display_name = body.name.trim().slice(0, 60);
    }
    if (typeof body.isPlayer === "boolean") updates.is_player = body.isPlayer;
    if (typeof body.isReferrer === "boolean") updates.is_referrer = body.isReferrer;
    if (typeof body.isAdmin === "boolean") updates.is_admin = body.isAdmin;
    if (body.subscriptionStatus) {
      updates.subscription_status = appStatusToDb(body.subscriptionStatus);
    }
    if (body.bankStatus === "登録済" || body.bankStatus === "未登録") {
      updates.bank_status = body.bankStatus === "登録済" ? "registered" : "unregistered";
    }

    const { data, error } = await supabase
      .from("profiles")
      .update(updates)
      .eq("id", body.userId)
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const account = mapProfileRowToUserAccount(data as ProfileRow);
    const billingMonth = getCurrentBillingMonthJst();
    const { data: watchRows } = await supabase
      .from("watch_logs")
      .select("watched_seconds")
      .eq("viewer_id", body.userId)
      .eq("billing_month", billingMonth);
    const totalSec = (watchRows || []).reduce((acc, w) => acc + (w.watched_seconds || 0), 0);
    account.monthlyWatchMinutes = Math.round(totalSec / 60);

    return NextResponse.json({
      updated: true,
      account,
    });
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 500 }
    );
  }
}
