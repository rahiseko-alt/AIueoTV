import { NextResponse } from "next/server";
import { requireAuth, safeJsonError } from "@/lib/auth/guard";
import { checkDistributedRateLimit } from "@/lib/security/rateLimit";
import {
  createStripeCheckoutSession,
  expireStripeCheckoutSession,
  hasActiveStripeSubscription,
  isStripeCheckoutConfigured,
  retrieveStripeCheckoutSession,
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
    ctx.profile.billing_source === "stripe" &&
    ctx.profile.subscription_status === "active"
  ) {
    return safeJsonError(409, "すでにStripe見放題プランをご契約中です");
  }

  if (
    ctx.profile.billing_source === "stripe" &&
    ctx.profile.subscription_status === "past_due"
  ) {
    return safeJsonError(
      409,
      "現在お支払い失敗中のご契約があります。二重課金を防ぐため、新規申し込みではなく契約管理ポータルからお支払い方法を更新してください。"
    );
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
    const [{ data: billingRow }, { data: openSessionRow, error: openSessionErr }] =
      await Promise.all([
        ctx.supabase
          .from("profiles")
          .select("stripe_customer_id")
          .eq("id", ctx.authUser.id)
          .maybeSingle(),
        ctx.supabase
          .from("stripe_checkout_sessions")
          .select("session_id, checkout_url, price_id, expires_at")
          .eq("user_id", ctx.authUser.id)
          .maybeSingle(),
      ]);

    const existingCustomerId =
      typeof billingRow?.stripe_customer_id === "string" && billingRow.stripe_customer_id.trim()
        ? billingRow.stripe_customer_id.trim()
        : null;

    // Live check against Stripe to prevent duplicate subscriptions (including past_due/unpaid/incomplete)
    if (existingCustomerId) {
      const activeCheck = await hasActiveStripeSubscription(existingCustomerId);
      if (!activeCheck.ok) {
        return safeJsonError(activeCheck.status, activeCheck.message);
      }
      if (activeCheck.hasActive) {
        const msg =
          activeCheck.blockingStatus === "past_due" || activeCheck.blockingStatus === "unpaid"
            ? "現在お支払い失敗中のご契約があります。契約管理ポータルからお支払い方法を更新してください。"
            : "すでにStripe上で有効または手続き中のサブスクリプション契約が存在します。契約管理画面をご確認ください。";
        return safeJsonError(409, msg);
      }
    }

    const currentPriceId = process.env.STRIPE_PRICE_ID?.trim() || "";

    // Enforce at most ONE open Checkout Session per user across any time window
    if (!openSessionErr && openSessionRow?.session_id) {
      const liveSession = await retrieveStripeCheckoutSession(String(openSessionRow.session_id));
      if (liveSession.ok) {
        if (liveSession.status === "complete") {
          return safeJsonError(
            409,
            "決済手続きが完了済みです。契約反映まで数秒お待ちください。"
          );
        }
        if (
          liveSession.status === "open" &&
          liveSession.url &&
          openSessionRow.price_id === currentPriceId
        ) {
          return NextResponse.json(
            {
              checkoutUrl: liveSession.url,
              sessionId: liveSession.id,
              reused: true,
            },
            { headers: { "Cache-Control": "no-store" } }
          );
        }
        if (liveSession.status === "open") {
          await expireStripeCheckoutSession(liveSession.id);
        }
      }
      await ctx.supabase
        .from("stripe_checkout_sessions")
        .delete()
        .eq("user_id", ctx.authUser.id);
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

    // Persist the single active open Checkout Session for this user
    await ctx.supabase.from("stripe_checkout_sessions").upsert(
      {
        user_id: ctx.authUser.id,
        session_id: session.sessionId,
        checkout_url: session.url,
        price_id: session.priceId,
        expires_at: session.expiresAtIso,
      },
      { onConflict: "user_id" }
    );

    return NextResponse.json(
      { checkoutUrl: session.url, sessionId: session.sessionId, reused: false },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return safeJsonError(500, "決済画面の起動中にエラーが発生しました", error);
  }
}
