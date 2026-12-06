import { NextResponse } from "next/server";
import { requireAuth, safeJsonError } from "@/lib/auth/guard";
import { checkDistributedRateLimit, withUserLock } from "@/lib/security/rateLimit";
import { sanitizeDisplayText } from "@/lib/security/urlValidator";
import { isUuid } from "@/lib/supabase/mappers";
import { getSupabaseAdminClient, isDemoFallbackAllowed } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isMissingDeletedAtError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (error.message || "").toLowerCase().includes("deleted_at");
}

type PublishedProgramRow = { is_published: boolean; deleted_at?: string | null };

async function loadProgramVisibility(
  supabase: NonNullable<ReturnType<typeof getSupabaseAdminClient>>,
  programId: string
): Promise<{ program: PublishedProgramRow | null; error: unknown }> {
  const progRes = await supabase
    .from("programs")
    .select("is_published, deleted_at")
    .eq("id", programId)
    .maybeSingle();

  if (progRes.error && isMissingDeletedAtError(progRes.error)) {
    const legacyProg = await supabase
      .from("programs")
      .select("is_published")
      .eq("id", programId)
      .maybeSingle();
    return {
      program: (legacyProg.data as PublishedProgramRow | null) ?? null,
      error: legacyProg.error,
    };
  }
  return {
    program: (progRes.data as PublishedProgramRow | null) ?? null,
    error: progRes.error,
  };
}

export async function GET(request: Request) {
  const programId = new URL(request.url).searchParams.get("programId");
  if (!isUuid(programId)) {
    return safeJsonError(400, "番組IDが不正です");
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    if (!isDemoFallbackAllowed()) {
      return safeJsonError(503, "コメントサービスが利用できません");
    }
    return NextResponse.json(
      { comments: [] },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const { program, error: progErr } = await loadProgramVisibility(supabase, programId);
    if (progErr) {
      return safeJsonError(500, "番組情報の確認に失敗しました", progErr);
    }

    if (
      !program ||
      program.is_published !== true ||
      (program.deleted_at !== undefined && program.deleted_at !== null)
    ) {
      return safeJsonError(404, "番組が見つかりません");
    }

    const { data, error } = await supabase
      .from("comments")
      .select("id, body, created_at, user_id")
      .eq("program_id", programId)
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) {
      return safeJsonError(500, "コメントの取得に失敗しました", error);
    }

    const rows = data || [];
    const userIds = Array.from(new Set(rows.map((c) => c.user_id).filter(Boolean)));
    const nameByUserId = new Map<string, string>();

    if (userIds.length > 0) {
      const { data: profiles, error: profErr } = await supabase
        .from("profiles")
        .select("id, display_name")
        .in("id", userIds);
      if (profErr) {
        console.warn("[Comments GET] Failed to load profile names:", profErr.message);
      } else {
        for (const p of profiles || []) {
          nameByUserId.set(p.id, p.display_name || "視聴者");
        }
      }
    }

    const comments = rows.map((c) => ({
      id: c.id,
      body: c.body,
      created_at: c.created_at,
      authorName: nameByUserId.get(c.user_id) || "視聴者",
    }));

    return NextResponse.json(
      { comments },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return safeJsonError(500, "コメントの取得中にエラーが発生しました", error);
  }
}

export async function POST(request: Request) {
  const auth = await requireAuth(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const rl = await checkDistributedRateLimit(
    ctx.supabase,
    `comment:${ctx.authUser.id}`,
    6,
    60_000
  );
  if (!rl.allowed) {
    const res = safeJsonError(
      429,
      "コメントの投稿回数が上限に達しました。少し待ってから再度お試しください。",
      undefined,
      { retryAfterSec: rl.retryAfterSec }
    );
    res.headers.set("Retry-After", String(rl.retryAfterSec));
    return res;
  }

  let body: {
    programId?: unknown;
    body?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return safeJsonError(400, "不正なリクエスト形式です");
  }

  if (!body || typeof body !== "object") {
    return safeJsonError(400, "コメントデータが不足しています");
  }

  if (!isUuid(body.programId)) {
    return safeJsonError(400, "番組IDが不正です");
  }
  const programId = body.programId;

  const text = sanitizeDisplayText(body.body, 500);
  if (!text) {
    return safeJsonError(400, "コメントは1〜500文字で入力してください");
  }

  try {
    const { program, error: progErr } = await loadProgramVisibility(ctx.supabase, programId);
    if (progErr) {
      return safeJsonError(500, "番組情報の確認に失敗しました", progErr);
    }

    if (
      !program ||
      program.is_published !== true ||
      (program.deleted_at !== undefined && program.deleted_at !== null)
    ) {
      return safeJsonError(404, "番組が見つかりません");
    }

    return await withUserLock(ctx.authUser.id, async () => {
      const fifteenSecAgoIso = new Date(Date.now() - 15_000).toISOString();
      const { data: dupRows, error: dupErr } = await ctx.supabase
        .from("comments")
        .select("id")
        .eq("user_id", ctx.authUser.id)
        .eq("program_id", programId)
        .eq("body", text)
        .gte("created_at", fifteenSecAgoIso)
        .limit(1);

      if (dupErr) {
        return safeJsonError(500, "コメントの確認に失敗しました", dupErr);
      }

      if (dupRows && dupRows.length > 0) {
        const res = safeJsonError(
          429,
          "同じ内容のコメントを連続して投稿することはできません",
          undefined,
          { retryAfterSec: 15 }
        );
        res.headers.set("Retry-After", "15");
        return res;
      }

      const { data, error } = await ctx.supabase
        .from("comments")
        .insert({
          program_id: programId,
          user_id: ctx.authUser.id,
          body: text,
        })
        .select("id, body, created_at, user_id")
        .single();

      if (error || !data) {
        return safeJsonError(500, "コメントの投稿に失敗しました", error);
      }

      const authorName = ctx.profile.display_name || "視聴者";

      return NextResponse.json(
        {
          persisted: true,
          comment: { ...data, authorName },
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    });
  } catch (error) {
    return safeJsonError(500, "コメントの投稿中にエラーが発生しました", error);
  }
}
