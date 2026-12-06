import { NextResponse } from "next/server";
import { safeJsonError } from "@/lib/auth/guard";
import { getSupabaseAdminClient } from "@/lib/supabase/server";
import { checkRateLimit, getClientIp } from "@/lib/security/rateLimit";
import { normalizeReferralCode } from "@/lib/security/urlValidator";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const rl = checkRateLimit(`invite:${getClientIp(request)}`, 30, 60_000);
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
  const inviteMode = searchParams.get("invite")?.trim().toLowerCase() || "";
  const normalizedCode = normalizeReferralCode(rawCode);

  if (!normalizedCode) {
    return NextResponse.json(
      { valid: false, validFreeInvite: false },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return safeJsonError(503, "紹介コード検証サービスが利用できません", undefined, {
      valid: false,
      validFreeInvite: false,
    });
  }

  try {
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

    const valid = Boolean(
      matched && (matched.is_referrer === true || matched.is_admin === true)
    );
    const validFreeInvite = Boolean(
      valid && inviteMode === "free" && matched?.is_admin === true
    );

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
