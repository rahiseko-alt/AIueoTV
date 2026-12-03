import { NextResponse } from "next/server";
import { getSupabaseAdminClient, hasSupabaseServerConfig } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  if (!hasSupabaseServerConfig()) {
    return NextResponse.json(
      { connected: false, error: "Supabase server environment variables are missing" },
      { status: 500 }
    );
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json(
      { connected: false, error: "Failed to create Supabase client" },
      { status: 500 }
    );
  }

  try {
    const [profilesRes, programsRes] = await Promise.all([
      supabase.from("profiles").select("*", { count: "exact", head: true }),
      supabase.from("programs").select("*", { count: "exact", head: true }),
    ]);

    if (profilesRes.error) {
      throw new Error(profilesRes.error.message);
    }
    if (programsRes.error) {
      throw new Error(programsRes.error.message);
    }

    return NextResponse.json(
      {
        connected: true,
        profilesCount: profilesRes.count ?? 0,
        programsCount: programsRes.count ?? 0,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return NextResponse.json(
      { connected: false, error: (error as Error).message },
      { status: 500 }
    );
  }
}
