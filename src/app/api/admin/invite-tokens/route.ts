import { NextResponse } from "next/server";
import { recordAdminAuditLog, requireAdmin, safeJsonError } from "@/lib/auth/guard";
import { generateFreeInviteToken } from "@/lib/security/freeInviteToken";
import { checkDistributedRateLimit, hashClientIpSalted } from "@/lib/security/rateLimit";
import { sanitizeDisplayText } from "@/lib/security/urlValidator";
import { isUuid } from "@/lib/supabase/mappers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  try {
    const { data, error } = await ctx.supabase
      .from("free_invite_tokens")
      .select(
        "id, token_prefix, created_by_user_id, label, max_uses, used_count, expires_at, revoked_at, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) {
      return safeJsonError(500, "無料招待トークン一覧の取得に失敗しました", error);
    }

    return NextResponse.json(
      { tokens: data || [] },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return safeJsonError(500, "無料招待トークン一覧の取得中にエラーが発生しました", error);
  }
}

export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const rl = await checkDistributedRateLimit(
    ctx.supabase,
    `admin-invite-token:${ctx.authUser.id}`,
    20,
    3600_000
  );
  if (!rl.allowed) {
    const res = safeJsonError(
      429,
      "招待トークンの発行上限に達しました。しばらく待ってから再試行してください。",
      undefined,
      { retryAfterSec: rl.retryAfterSec }
    );
    res.headers.set("Retry-After", String(rl.retryAfterSec));
    return res;
  }

  let body: { label?: unknown; maxUses?: unknown; expiresInDays?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }

  const label =
    body.label !== undefined && body.label !== null && body.label !== ""
      ? sanitizeDisplayText(body.label, 80) || ""
      : "";

  const maxUsesRaw =
    typeof body.maxUses === "number"
      ? body.maxUses
      : typeof body.maxUses === "string" && body.maxUses.trim() !== ""
        ? Number(body.maxUses)
        : 1;
  if (!Number.isInteger(maxUsesRaw) || maxUsesRaw < 1 || maxUsesRaw > 1000) {
    return safeJsonError(400, "利用回数上限（maxUses）は1〜1000の整数で指定してください");
  }

  const expiresDaysRaw =
    typeof body.expiresInDays === "number"
      ? body.expiresInDays
      : typeof body.expiresInDays === "string" && body.expiresInDays.trim() !== ""
        ? Number(body.expiresInDays)
        : 14;
  if (!Number.isInteger(expiresDaysRaw) || expiresDaysRaw < 1 || expiresDaysRaw > 90) {
    return safeJsonError(400, "有効期限（expiresInDays）は1〜90日の整数で指定してください");
  }

  const generated = generateFreeInviteToken();
  const expiresAt = new Date(Date.now() + expiresDaysRaw * 24 * 60 * 60 * 1000).toISOString();

  try {
    const { data, error } = await ctx.supabase
      .from("free_invite_tokens")
      .insert({
        token_hash: generated.tokenHash,
        token_prefix: generated.tokenPrefix,
        created_by_user_id: ctx.authUser.id,
        label,
        max_uses: maxUsesRaw,
        used_count: 0,
        expires_at: expiresAt,
      })
      .select(
        "id, token_prefix, created_by_user_id, label, max_uses, used_count, expires_at, revoked_at, created_at"
      )
      .single();

    if (error || !data) {
      return safeJsonError(500, "無料招待トークンの発行に失敗しました", error);
    }

    const audit = await recordAdminAuditLog(ctx.supabase, {
      actorUserId: ctx.authUser.id,
      action: "free_invite_token.create",
      targetType: "free_invite_token",
      targetId: String(data.id),
      afterData: {
        token_prefix: generated.tokenPrefix,
        label,
        max_uses: maxUsesRaw,
        expires_at: expiresAt,
      },
      ipHash: hashClientIpSalted(request),
      strict: true,
    });

    if (!audit.ok && process.env.NODE_ENV === "production") {
      await ctx.supabase.from("free_invite_tokens").delete().eq("id", data.id);
      return safeJsonError(500, "監査ログの記録に失敗したためトークン発行を取り消しました");
    }

    const inviteUrl = `https://aiueotv.vercel.app/?freeToken=${encodeURIComponent(generated.rawToken)}`;

    return NextResponse.json(
      {
        token: data,
        rawToken: generated.rawToken,
        inviteUrl,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return safeJsonError(500, "無料招待トークンの発行中にエラーが発生しました", error);
  }
}

export async function PATCH(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  let body: { id?: unknown; revoke?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return safeJsonError(400, "不正なリクエスト形式です");
  }

  if (!isUuid(body?.id)) {
    return safeJsonError(400, "トークンIDが不正です");
  }
  if (body.revoke !== true) {
    return safeJsonError(400, "失効操作（revoke: true）のみ対応しています");
  }

  try {
    const nowIso = new Date().toISOString();
    const { data, error } = await ctx.supabase
      .from("free_invite_tokens")
      .update({ revoked_at: nowIso })
      .eq("id", body.id)
      .is("revoked_at", null)
      .select(
        "id, token_prefix, created_by_user_id, label, max_uses, used_count, expires_at, revoked_at, created_at"
      )
      .maybeSingle();

    if (error) {
      return safeJsonError(500, "トークンの失効処理に失敗しました", error);
    }
    if (!data) {
      return safeJsonError(404, "対象の有効なトークンが見つかりません");
    }

    await recordAdminAuditLog(ctx.supabase, {
      actorUserId: ctx.authUser.id,
      action: "free_invite_token.revoke",
      targetType: "free_invite_token",
      targetId: String(data.id),
      afterData: { revoked_at: nowIso, token_prefix: data.token_prefix },
      ipHash: hashClientIpSalted(request),
      strict: true,
    });

    return NextResponse.json(
      { token: data },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return safeJsonError(500, "トークンの失効処理中にエラーが発生しました", error);
  }
}
