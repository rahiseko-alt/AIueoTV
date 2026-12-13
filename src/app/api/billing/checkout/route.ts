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
    const { data: billingRow, error: billingErr } = await ctx.supabase
      .from("profiles")
      .select("stripe_customer_id")
      .eq("id", ctx.authUser.id)
      .maybeSingle();

    if (billingErr) {
      return safeJsonError(500, "会員契約情報の確認に失敗しました", billingErr);
    }

    const existingCustomerId =
      typeof billingRow?.stripe_customer_id === "string" && billingRow.stripe_customer_id.trim()
        ? billingRow.stripe_customer_id.trim()
        : null;

    const currentPriceId = process.env.STRIPE_PRICE_ID?.trim() || "";

    // Atomically reserve a per-user checkout slot FIRST (serialized via pg_advisory_xact_lock)
    // so live subscription checks and session creation execute inside the same exclusive slot.
    const reserveSlot = async () => {
      const { data, error } = await ctx.supabase.rpc("reserve_stripe_checkout_slot", {
        p_user_id: ctx.authUser.id,
        p_price_id: currentPriceId,
        p_lock_seconds: 60,
      });
      if (error || !data || typeof data !== "object") {
        throw new Error(error?.message || "checkout slot reservation failed");
      }
      return data as {
        status?: string;
        recovered?: boolean;
        sessionId?: string;
        checkoutUrl?: string;
        priceId?: string;
        reservationId?: string;
        idempotencyKey?: string;
      };
    };

    let slot = await reserveSlot();

    if (slot.status === "in_progress") {
      return safeJsonError(
        409,
        "現在決済画面を準備中です。数秒お待ちいただいてから再度お試しください。"
      );
    }

    if (slot.status === "existing_open" && slot.sessionId) {
      const liveSession = await retrieveStripeCheckoutSession(String(slot.sessionId));
      if (!liveSession.ok) {
        if (liveSession.status === 404) {
          await ctx.supabase.rpc("release_stripe_checkout_slot", {
            p_user_id: ctx.authUser.id,
            p_expected_session_id: String(slot.sessionId),
          });
          slot = await reserveSlot();
          if (slot.status === "in_progress") {
            return safeJsonError(
              409,
              "現在決済画面を準備中です。数秒お待ちいただいてから再度お試しください。"
            );
          }
        } else {
          // Fail-closed: never discard a potentially active Checkout Session on Stripe 5xx/network error
          return safeJsonError(
            502,
            "既存の決済セッション状態を確認できませんでした。時間をおいて再度お試しください。"
          );
        }
      } else if (liveSession.status === "complete") {
        return safeJsonError(
          409,
          "決済手続きが完了済みです。契約反映まで数秒お待ちください。"
        );
      } else if (
        liveSession.status === "open" &&
        liveSession.url &&
        slot.priceId === currentPriceId
      ) {
        return NextResponse.json(
          {
            checkoutUrl: liveSession.url,
            sessionId: liveSession.id,
            reused: true,
          },
          { headers: { "Cache-Control": "no-store" } }
        );
      } else {
        if (liveSession.status === "open") {
          const expired = await expireStripeCheckoutSession(liveSession.id);
          if (!expired) {
            return safeJsonError(
              502,
              "古い決済セッションの失効処理に失敗しました。時間をおいて再度お試しください。"
            );
          }
        }
        await ctx.supabase.rpc("release_stripe_checkout_slot", {
          p_user_id: ctx.authUser.id,
          p_expected_session_id: String(slot.sessionId),
        });
        slot = await reserveSlot();
        if (slot.status === "in_progress") {
          return safeJsonError(
            409,
            "現在決済画面を準備中です。数秒お待ちいただいてから再度お試しください。"
          );
        }
      }
    }

    if (slot.status !== "reserved" || !slot.reservationId || !slot.idempotencyKey) {
      return safeJsonError(
        409,
        "決済セッションの予約に失敗しました。ページを再読み込みして再度お試しください。"
      );
    }

    // Live check against Stripe INSIDE the exclusive reservation slot (eliminates check-to-reserve race)
    if (existingCustomerId) {
      const activeCheck = await hasActiveStripeSubscription(existingCustomerId);
      if (!activeCheck.ok) {
        await ctx.supabase.rpc("release_stripe_checkout_slot", {
          p_user_id: ctx.authUser.id,
          p_expected_session_id: slot.reservationId,
        });
        return safeJsonError(activeCheck.status, activeCheck.message);
      }
      if (activeCheck.hasActive) {
        await ctx.supabase.rpc("release_stripe_checkout_slot", {
          p_user_id: ctx.authUser.id,
          p_expected_session_id: slot.reservationId,
        });
        const msg =
          activeCheck.blockingStatus === "past_due" || activeCheck.blockingStatus === "unpaid"
            ? "現在お支払い失敗中のご契約があります。契約管理ポータルからお支払い方法を更新してください。"
            : "すでにStripe上で有効または手続き中のサブスクリプション契約が存在します。契約管理画面をご確認ください。";
        return safeJsonError(409, msg);
      }
    }

    const origin = getTrustedSiteOrigin();
    const session = await createStripeCheckoutSession({
      userId: ctx.authUser.id,
      email: ctx.authUser.email || ctx.profile.email || "",
      stripeCustomerId: existingCustomerId,
      successUrl: `${origin}/account?billing=success`,
      cancelUrl: `${origin}/account?billing=canceled`,
      idempotencyKey: slot.idempotencyKey,
    });

    if (!session.ok) {
      // 4-1: Only release the pending slot on explicit 4xx rejection.
      // On 5xx / timeout / unknown network failure, KEEP the pending row & idempotency_key
      // so the next retry recovers the exact Stripe session with the SAME Idempotency-Key.
      if (session.status >= 400 && session.status < 500) {
        await ctx.supabase.rpc("release_stripe_checkout_slot", {
          p_user_id: ctx.authUser.id,
          p_expected_session_id: slot.reservationId,
        });
      }
      return safeJsonError(session.status, session.message);
    }

    // Persist the finalized open Checkout Session atomically.
    // On DB failure, immediately expire the Stripe session and refuse to return the URL.
    const { data: finData, error: finErr } = await ctx.supabase.rpc(
      "finalize_stripe_checkout_slot",
      {
        p_user_id: ctx.authUser.id,
        p_reservation_id: slot.reservationId,
        p_session_id: session.sessionId,
        p_checkout_url: session.url,
        p_price_id: session.priceId,
        p_expires_at: session.expiresAtIso,
      }
    );

    const finStatus =
      finData && typeof finData === "object"
        ? (finData as { status?: string }).status
        : null;

    if (finErr || finStatus !== "ok") {
      let expired = false;
      try {
        expired = await expireStripeCheckoutSession(session.sessionId);
      } catch {
        expired = false;
      }
      if (expired) {
        await ctx.supabase.rpc("release_stripe_checkout_slot", {
          p_user_id: ctx.authUser.id,
          p_expected_session_id: slot.reservationId,
        });
      } else {
        console.error(
          `[Billing Checkout] Failed to expire orphaned Stripe session ${session.sessionId} after DB finalize failure; keeping pending slot ${slot.reservationId} locked for idempotent recovery.`
        );
      }
      return safeJsonError(
        500,
        "決済セッションの保存に失敗したため処理を中断しました。時間をおいて再度お試しください。",
        finErr
      );
    }

    return NextResponse.json(
      { checkoutUrl: session.url, sessionId: session.sessionId, reused: Boolean(slot.recovered) },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return safeJsonError(500, "決済画面の起動中にエラーが発生しました", error);
  }
}
