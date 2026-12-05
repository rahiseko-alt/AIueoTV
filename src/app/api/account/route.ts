import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import {
  appStatusToDb,
  getCurrentBillingMonthJst,
  mapProfileRowToUserAccount,
  ProfileRow,
} from "@/lib/supabase/mappers";
import type { SubscriptionStatus } from "@/lib/rbac";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: Request) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json({ updated: false, source: "mock" });
  }

  const authHeader = request.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) {
    return NextResponse.json({ error: "Missing bearer token" }, { status: 401 });
  }

  const { data: userData, error: userError } = await supabase.auth.getUser(token);
  if (userError || !userData.user) {
    return NextResponse.json(
      { error: userError?.message || "Invalid auth token" },
      { status: 401 }
    );
  }

  try {
    const body = (await request.json()) as {
      name?: string;
      bankStatus?: "登録済" | "未登録";
      subscriptionStatus?: SubscriptionStatus;
    };

    const updates: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    if (typeof body.name === "string" && body.name.trim().length > 0) {
      updates.display_name = body.name.trim().slice(0, 60);
    }
    if (body.bankStatus === "登録済" || body.bankStatus === "未登録") {
      updates.bank_status = body.bankStatus === "登録済" ? "registered" : "unregistered";
    }
    if (
      body.subscriptionStatus === "継続中" ||
      body.subscriptionStatus === "解約済" ||
      body.subscriptionStatus === "未契約"
    ) {
      updates.subscription_status = appStatusToDb(body.subscriptionStatus);
    }

    const { data, error } = await supabase
      .from("profiles")
      .update(updates)
      .eq("id", userData.user.id)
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
      .eq("viewer_id", userData.user.id)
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
