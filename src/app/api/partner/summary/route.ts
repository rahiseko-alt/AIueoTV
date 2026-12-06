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
      .select("id, display_name, joined_at")
      .eq("referred_by_user_id", authUser.id)
      .eq("subscription_status", "active")
      .eq("billing_source", "stripe")
      .order("joined_at", { ascending: false });

    if (error) {
      return safeJsonError(500, "紹介実績の取得に失敗しました", error);
    }

    const invitees = (data || []).map((row) => ({
      id: String(row.id),
      name: (row.display_name as string | null) || "メンバー",
      joinedDate: String(row.joined_at || "").slice(0, 10),
    }));

    const activeCount = invitees.length;
    const monthlyScheduledRevenue = activeCount * 200;

    return NextResponse.json(
      {
        referralCode: profile.referral_code ?? null,
        activeCount,
        monthlyScheduledRevenue,
        invitees,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return safeJsonError(500, "紹介実績の取得に失敗しました", error);
  }
}
