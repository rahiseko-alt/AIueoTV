import { NextResponse } from "next/server";
import { extractBearerToken, requireAdmin } from "@/lib/auth/guard";
import { getSupabaseAdminClient, hasSupabaseServerConfig } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!hasSupabaseServerConfig()) {
    return NextResponse.json(
      { status: "unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json(
      { status: "unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const [profilesRes, programsRes] = await Promise.all([
      supabase.from("profiles").select("*", { count: "exact", head: true }),
      supabase.from("programs").select("*", { count: "exact", head: true }),
    ]);

    if (profilesRes.error || programsRes.error) {
      console.error("[Health] DB connectivity check failed:", profilesRes.error || programsRes.error);
      return NextResponse.json(
        { status: "unavailable" },
        { status: 503, headers: { "Cache-Control": "no-store" } }
      );
    }

    const token = extractBearerToken(request);
    if (token) {
      const auth = await requireAdmin(request);
      if (auth.ok) {
        return NextResponse.json(
          {
            status: "ok",
            connected: true,
            profilesCount: profilesRes.count ?? 0,
            programsCount: programsRes.count ?? 0,
            bunnyTokenAuthConfigured: Boolean(process.env.BUNNY_STREAM_TOKEN_AUTH_KEY),
            stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
          },
          { headers: { "Cache-Control": "no-store" } }
        );
      }
    }

    return NextResponse.json(
      { status: "ok" },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("[Health] Unexpected error:", error);
    return NextResponse.json(
      { status: "unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}
