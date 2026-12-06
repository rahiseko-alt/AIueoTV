import { NextResponse } from "next/server";
import { requireAuth, safeJsonError } from "@/lib/auth/guard";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";
import { createStripeBillingPortalSession } from "@/lib/stripe/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function getTrustedSiteOrigin(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured && /^https?:\/\/[A-Za-z0-9.-]+(?::\d+)?$/.test(configured)) {
    return configured.replace(/\/+$/, "");
  }
  return "https://aiueotv.vercel.app";
}

export async function POST(request: Request) {
  const auth = await requireAuth(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const rl = await checkDistributedRateLimit(
    ctx.supabase,
    `billing-portal:${ctx.authUser.id}`,
    10,
    600_000
  );
  if (!rl.allowed) {
    const res = safeJsonError(
      429,
      "ポータル起動回数が上限に達しました。しばらく待ってから再試行してください。",
      undefined,
      { retryAfterSec: rl.retryAfterSec }
    );
    res.headers.set("Retry-After", String(rl.retryAfterSec));
    return res;
  }

  try {
    const { data: billingRow, error: fetchErr } = await ctx.supabase
      .from("profiles")
      .select("stripe_customer_id")
      .eq("id", ctx.authUser.id)
      .maybeSingle();

    if (fetchErr) {
      return safeJsonError(500, "契約情報の確認に失敗しました", fetchErr);
    }

    const customerId =
      typeof billingRow?.stripe_customer_id === "string"
        ? billingRow.stripe_customer_id.trim()
        : "";
    if (!customerId) {
      return safeJsonError(
        400,
        "Stripeの契約情報が見つかりません（手動契約の方は運営へお問い合わせください）"
      );
    }

    const origin = getTrustedSiteOrigin();
    const portal = await createStripeBillingPortalSession({
      stripeCustomerId: customerId,
      returnUrl: `${origin}/account`,
    });

    if (!portal.ok) {
      return safeJsonError(portal.status, portal.message);
    }

    return NextResponse.json(
      { portalUrl: portal.url },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return safeJsonError(500, "契約管理ポータルの起動に失敗しました", error);
  }
}
