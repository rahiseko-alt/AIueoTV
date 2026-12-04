import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { mapProfileRowToUserAccount, ProfileRow } from "@/lib/supabase/mappers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase is not configured" },
      { status: 500 }
    );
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

  const authUser = userData.user;
  let body: { referralCode?: string; displayName?: string } = {};
  try {
    body = (await request.json()) as { referralCode?: string; displayName?: string };
  } catch {
    body = {};
  }

  const fallbackName =
    body.displayName?.trim() ||
    (typeof authUser.user_metadata?.display_name === "string"
      ? authUser.user_metadata.display_name.trim()
      : "") ||
    authUser.email?.split("@")[0] ||
    "ユーザー";

  const generatedRefCode = authUser.id.replace(/-/g, "").slice(0, 8).toUpperCase();

  // Ensure profile exists
  const { data: existingProfile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", authUser.id)
    .maybeSingle();

  let profile = existingProfile as ProfileRow | null;

  if (!profile) {
    const { data: inserted, error: insertError } = await supabase
      .from("profiles")
      .upsert(
        {
          id: authUser.id,
          email: authUser.email || `${authUser.id}@users.aiueo.tv`,
          display_name: fallbackName,
          referral_code: generatedRefCode,
        },
        { onConflict: "id" }
      )
      .select("*")
      .single();

    if (insertError) {
      return NextResponse.json({ error: insertError.message }, { status: 500 });
    }
    profile = inserted as ProfileRow;
  }

  const updates: Record<string, unknown> = {};

  if (body.displayName?.trim() && body.displayName.trim() !== profile.display_name) {
    updates.display_name = body.displayName.trim();
  }

  // Promote first ever registered user as operator admin + player + referrer + active
  const { count: adminCount } = await supabase
    .from("profiles")
    .select("*", { count: "exact", head: true })
    .eq("is_admin", true);

  if ((adminCount ?? 0) === 0 && !profile.is_admin) {
    updates.is_admin = true;
    updates.is_player = true;
    updates.is_referrer = true;
    updates.subscription_status = "active";
  }

  // Lock immutable referred_by_user_id if provided in request or user_metadata and currently unset
  const metaRef =
    typeof authUser.user_metadata?.referred_by_code === "string"
      ? authUser.user_metadata.referred_by_code.trim()
      : "";
  const incomingRef = body.referralCode?.trim() || metaRef;

  if (incomingRef && !profile.referred_by_user_id) {
    const { data: referrer } = await supabase
      .from("profiles")
      .select("id")
      .ilike("referral_code", incomingRef)
      .maybeSingle();

    if (referrer?.id && referrer.id !== profile.id) {
      updates.referred_by_user_id = referrer.id;
    }
  }

  if (Object.keys(updates).length > 0) {
    updates.updated_at = new Date().toISOString();
    const { data: updated, error: updateError } = await supabase
      .from("profiles")
      .update(updates)
      .eq("id", authUser.id)
      .select("*")
      .single();

    if (updateError) {
      return NextResponse.json({ error: updateError.message }, { status: 500 });
    }
    profile = updated as ProfileRow;
  }

  return NextResponse.json({
    account: mapProfileRowToUserAccount(profile),
  });
}
