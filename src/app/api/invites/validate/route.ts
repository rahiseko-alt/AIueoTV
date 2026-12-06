import { NextResponse } from "next/server";
import { safeJsonError } from "@/lib/auth/guard";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { hashFreeInviteToken } from "@/lib/security/freeInviteToken";
import { checkDistributedRateLimit, getClientIp } from "@/lib/security/rateLimit";
import { normalizeReferralCode } from "@/lib/security/urlValidator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const supabase = getSupabaseAdminClient();
  const rl = await checkDistributedRateLimit(
    supabase,
    `invite:${getClientIp(request)}`,
    30,
    60_000
  );
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: "リクエスト回数が上限に達しました。しばらく待ってから再試行してください",
        valid: false,
        validFreeInvite: false,
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(rl.retryAfterSec),
          "Cache-Control": "no-store",
        },
      }
    );
  }

  const { searchParams } = new URL(request.url);
  const rawCode = searchParams.get("code");
  const rawFreeToken = searchParams.get("freeToken");
  const normalizedCode = normalizeReferralCode(rawCode);
  const freeTokenHash = hashFreeInviteToken(rawFreeToken);

  if (!normalizedCode && !freeTokenHash) {
    return NextResponse.json(
      { valid: false, validFreeInvite: false },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!supabase) {
    return safeJsonError(503, "紹介コード検証サービスが利用できません", undefined, {
      valid: false,
      validFreeInvite: false,
    });
  }

  try {
    let valid = false;
    if (normalizedCode) {
      const codeVariants = Array.from(
        new Set([
          normalizedCode,
          normalizedCode.toLowerCase(),
          normalizedCode.toUpperCase(),
        ])
      );

      const { data: candidates, error } = await supabase
        .from("profiles")
        .select("is_referrer, is_admin, referral_code")
        .in("referral_code", codeVariants)
        .limit(5);

      if (error) {
        return safeJsonError(500, "紹介コードの検証に失敗しました", error, {
          valid: false,
          validFreeInvite: false,
        });
      }

      const matched =
        candidates?.find((c) => c.referral_code === normalizedCode) ||
        candidates?.find(
          (c) => (c.referral_code || "").toLowerCase() === normalizedCode.toLowerCase()
        ) ||
        null;

      valid = Boolean(
        matched && (matched.is_referrer === true || matched.is_admin === true)
      );
    }

    // Dedicated free-invite token verification ONLY (legacy ?code=...&invite=free is rejected)
    let validFreeInvite = false;
    if (freeTokenHash) {
      const { data: tok, error: tokErr } = await supabase
        .from("free_invite_tokens")
        .select("id, max_uses, used_count, expires_at, revoked_at")
        .eq("token_hash", freeTokenHash)
        .maybeSingle();

      if (!tokErr && tok) {
        const nowMs = Date.now();
        const expiresMs = tok.expires_at ? Date.parse(tok.expires_at) : 0;
        const notRevoked = tok.revoked_at === null || tok.revoked_at === undefined;
        const notExpired = Number.isFinite(expiresMs) && expiresMs > nowMs;
        const hasRemaining = Number(tok.used_count || 0) < Number(tok.max_uses || 0);
        validFreeInvite = notRevoked && notExpired && hasRemaining;
      }
    }

    return NextResponse.json(
      { valid, validFreeInvite },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return safeJsonError(500, "紹介コードの検証に失敗しました", error, {
      valid: false,
      validFreeInvite: false,
    });
  }
}
