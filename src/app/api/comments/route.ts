import { NextResponse } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/supabase/mappers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const programId = new URL(request.url).searchParams.get("programId");
  const supabase = getSupabaseAdminClient();

  if (!supabase || !isUuid(programId)) {
    return NextResponse.json(
      { comments: [] },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  const { data, error } = await supabase
    .from("comments")
    .select("id, body, created_at, user_id")
    .eq("program_id", programId)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(
    { comments: data || [] },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: Request) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json({ persisted: false, source: "mock" });
  }

  try {
    const body = (await request.json()) as {
      programId?: string;
      userId?: string;
      body?: string;
    };

    const text = body.body?.trim();
    if (!text) {
      return NextResponse.json({ error: "Empty comment body" }, { status: 400 });
    }

    if (!isUuid(body.programId) || !isUuid(body.userId)) {
      return NextResponse.json({ persisted: false, reason: "non-uuid" });
    }

    const { data, error } = await supabase
      .from("comments")
      .insert({
        program_id: body.programId,
        user_id: body.userId,
        body: text.slice(0, 500),
      })
      .select("id, body, created_at, user_id")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ persisted: true, comment: data });
  } catch (error) {
    return NextResponse.json(
      { error: (error as Error).message },
      { status: 500 }
    );
  }
}
