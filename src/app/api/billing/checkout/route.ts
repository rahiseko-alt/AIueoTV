import { NextResponse } from "next/server";
import { requireAuth, safeJsonError } from "@/lib/auth/guard";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";
import {
  createStripeCheckoutSession,
  hasActiveStripeSubscription,
  isStripeCheckoutConfigured,
} from "@/lib/stripe/server";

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
    `billing-checkout:${ctx.authUser.id}`,
    10,
    600_000
  );
  if (!rl.allowed) {
    const res = safeJsonError(
      429,
      "決済画面の起動回数が上限に達しました。しばらく待ってから再試行してください。",
      undefined,
      { retryAfterSec: rl.retryAfterSec }
    );
    res.headers.set("Retry-After", String(rl.retryAfterSec));
    return res;
  }

  if (
    ctx.profile.subscription_status === "active" &&
    ctx.profile.billing_source === "stripe"
  ) {
    return safeJsonError(409, "すでにStripe見放題プランをご契約中です");
  }

  if (!isStripeCheckoutConfigured()) {
    return safeJsonError(
      503,
      "現在オンライン決済（Stripe）の接続設定中です。しばらくお待ちください。",
      undefined,
      { reason: "stripe-not-configured" }
    );
  }

  try {
    const { data: billingRow } = await ctx.supabase
      .from("profiles")
      .select("stripe_customer_id")
      .eq("id", ctx.authUser.id)
      .maybeSingle();

    const existingCustomerId =
      typeof billingRow?.stripe_customer_id === "string" && billingRow.stripe_customer_id.trim()
        ? billingRow.stripe_customer_id.trim()
        : null;

    // Live check against Stripe to prevent duplicate subscriptions when local webhook sync is pending
    if (existingCustomerId) {
      const activeCheck = await hasActiveStripeSubscription(existingCustomerId);
      if (!activeCheck.ok) {
        return safeJsonError(activeCheck.status, activeCheck.message);
      }
      if (activeCheck.hasActive) {
        return safeJsonError(
          409,
          "すでにStripe上で有効なサブスクリプション契約が存在します。契約管理画面をご確認ください。"
        );
      }
    }

    const origin = getTrustedSiteOrigin();
    const session = await createStripeCheckoutSession({
      userId: ctx.authUser.id,
      email: ctx.authUser.email || ctx.profile.email || "",
      stripeCustomerId: existingCustomerId,
      successUrl: `${origin}/account?billing=success`,
      cancelUrl: `${origin}/account?billing=canceled`,
    });

    if (!session.ok) {
      return safeJsonError(session.status, session.message);
    }

    return NextResponse.json(
      { checkoutUrl: session.url, sessionId: session.sessionId },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return safeJsonError(500, "決済画面の起動中にエラーが発生しました", error);
  }
}
