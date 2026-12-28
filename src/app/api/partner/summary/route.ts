import { NextResponse } from "next/server";
import { requireReferrerOrAdmin, safeJsonError } from "@/lib/auth/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireReferrerOrAdmin(request);
  if (!auth.ok) return auth.response;

  const { supabase, authUser, profile } = auth.ctx;

  try {
    const { data, error } = await supabase
      .from("profiles")
      .select(
        "id, display_name, joined_at, subscription_status, billing_source, free_access_type, free_access_expires_at"
      )
      .eq("referred_by_user_id", authUser.id)
      .order("joined_at", { ascending: false });

    if (error) {
      return safeJsonError(500, "紹介実績の取得に失敗しました", error);
    }

    const nowMs = Date.now();
    const invitees = (data || []).map((row) => {
      const isPaidActive =
        row.subscription_status === "active" && row.billing_source === "stripe";
      const freeExpMs =
        typeof row.free_access_expires_at === "string"
          ? Date.parse(row.free_access_expires_at)
          : NaN;
      const isTrialOrFreeActive =
        !isPaidActive &&
        (row.free_access_type === "unlimited" ||
          (row.free_access_type === "two_weeks" &&
            Number.isFinite(freeExpMs) &&
            freeExpMs > nowMs) ||
          row.subscription_status === "active");

      const status: "paid" | "trial" | "inactive" = isPaidActive
        ? "paid"
        : isTrialOrFreeActive
          ? "trial"
          : "inactive";

      return {
        id: String(row.id),
        name: (row.display_name as string | null) || "メンバー",
        joinedDate: String(row.joined_at || "").slice(0, 10),
        status,
      };
    });

    const activeCount = invitees.filter((inv) => inv.status === "paid").length;
    const monthlyScheduledRevenue = activeCount * 200;

    return NextResponse.json(
      {
        referralCode: profile.referral_code ?? null,
        activeCount,
        totalCount: invitees.length,
        monthlyScheduledRevenue,
        invitees,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return safeJsonError(500, "紹介実績の取得に失敗しました", error);
  }
}
