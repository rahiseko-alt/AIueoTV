import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { mapProfileRowToUserAccount, ProfileRow } from "@/lib/supabase/mappers";
import { computeTwoWeekExpiryIso } from "@/lib/rbac";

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
  let body: { referralCode?: string; inviteMode?: "standard" | "free"; displayName?: string } = {};
  try {
    body = (await request.json()) as {
      referralCode?: string;
      inviteMode?: "standard" | "free";
      displayName?: string;
    };
  } catch {
    body = {};
  }

  const fallbackName =
    body.displayName?.trim() ||
    (typeof authUser.user_metadata?.display_name === "string"
      ? authUser.user_metadata.display_name.trim()
      : "") ||
    (typeof authUser.user_metadata?.full_name === "string"
      ? authUser.user_metadata.full_name.trim()
      : "") ||
    (typeof authUser.user_metadata?.name === "string"
      ? authUser.user_metadata.name.trim()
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
  let isBrandNewProfile = false;

  if (!profile) {
    isBrandNewProfile = true;
    const defaultExpiry = computeTwoWeekExpiryIso();
    const { data: inserted, error: insertError } = await supabase
      .from("profiles")
      .upsert(
        {
          id: authUser.id,
          email: authUser.email || `${authUser.id}@users.aiueo.tv`,
          display_name: fallbackName,
          referral_code: generatedRefCode,
          free_access_type: "two_weeks",
          free_access_expires_at: defaultExpiry,
          count_free_watch_for_payout: false,
        },
        { onConflict: "id" }
      )
      .select("*")
      .single();

    if (insertError) {
      // Fallback for databases where new free_access_* columns are not yet migrated
      const { data: legacyInserted, error: legacyErr } = await supabase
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
      if (legacyErr) {
        return NextResponse.json({ error: legacyErr.message }, { status: 500 });
      }
      profile = legacyInserted as ProfileRow;
    } else {
      profile = inserted as ProfileRow;
    }
  }

  const updates: Record<string, unknown> = {};

  if (body.displayName?.trim() && body.displayName.trim() !== profile.display_name) {
    updates.display_name = body.displayName.trim();
  }

  // Promote first ever registered user as operator admin + player + referrer + unlimited free access
  const { count: adminCount } = await supabase
    .from("profiles")
    .select("*", { count: "exact", head: true })
    .eq("is_admin", true);

  if ((adminCount ?? 0) === 0 && !profile.is_admin) {
    updates.is_admin = true;
    updates.is_player = true;
    updates.is_referrer = true;
    updates.free_access_type = "unlimited";
    updates.free_access_expires_at = null;
    updates.count_free_watch_for_payout = false;
  }

  // Lock immutable referred_by_user_id if provided in request or user_metadata and currently unset
  const metaRef =
    typeof authUser.user_metadata?.referred_by_code === "string"
      ? authUser.user_metadata.referred_by_code.trim()
      : "";
  const incomingRef = body.referralCode?.trim() || metaRef;

  const metaInviteMode =
    authUser.user_metadata?.invite_mode === "free" ? "free" : "standard";
  const effectiveInviteMode =
    body.inviteMode === "free" || metaInviteMode === "free" ? "free" : "standard";

  if (incomingRef) {
    const { data: referrer } = await supabase
      .from("profiles")
      .select("id, is_admin")
      .ilike("referral_code", incomingRef)
      .maybeSingle();

    if (referrer?.id && referrer.id !== profile.id) {
      if (!profile.referred_by_user_id) {
        updates.referred_by_user_id = referrer.id;
      }
      // 運営専用「無料QR」のサーバー側検証: 紹介元が運営(is_admin)のときのみ無期限無料を自動付与
      if (
        effectiveInviteMode === "free" &&
        referrer.is_admin === true &&
        (isBrandNewProfile || profile.free_access_type !== "unlimited")
      ) {
        updates.free_access_type = "unlimited";
        updates.free_access_expires_at = null;
        updates.count_free_watch_for_payout = false;
      }
    }
  }

  const googleIdentityData = (
    authUser.identities?.find((id) => id.provider === "google") || authUser.identities?.[0]
  )?.identity_data as Record<string, unknown> | undefined;

  const googleAvatarUrl =
    (typeof authUser.user_metadata?.avatar_url === "string" && authUser.user_metadata.avatar_url.trim()) ||
    (typeof authUser.user_metadata?.picture === "string" && authUser.user_metadata.picture.trim()) ||
    (typeof googleIdentityData?.avatar_url === "string" && googleIdentityData.avatar_url.trim()) ||
    (typeof googleIdentityData?.picture === "string" && googleIdentityData.picture.trim()) ||
    null;

  if (googleAvatarUrl && googleAvatarUrl !== profile.avatar_url) {
    updates.avatar_url = googleAvatarUrl;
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
      // Retry without new columns if DB migration hasn't run yet
      const fallbackUpdates = { ...updates };
      delete fallbackUpdates.free_access_type;
      delete fallbackUpdates.free_access_expires_at;
      delete fallbackUpdates.count_free_watch_for_payout;
      delete fallbackUpdates.avatar_url;
      if (Object.keys(fallbackUpdates).length > 1) {
        const { data: legacyUpdated, error: legacyUpdateErr } = await supabase
          .from("profiles")
          .update(fallbackUpdates)
          .eq("id", authUser.id)
          .select("*")
          .single();
        if (legacyUpdateErr) {
          return NextResponse.json({ error: legacyUpdateErr.message }, { status: 500 });
        }
        profile = legacyUpdated as ProfileRow;
      }
    } else {
      profile = updated as ProfileRow;
    }
  }

  const mappedAccount = mapProfileRowToUserAccount(profile);
  if (!mappedAccount.avatarUrl && googleAvatarUrl) {
    mappedAccount.avatarUrl = googleAvatarUrl;
  }

  return NextResponse.json({
    account: mappedAccount,
  });
}
