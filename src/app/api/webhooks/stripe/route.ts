import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { safeJsonError } from "@/lib/auth/guard";
import { verifyStripeWebhookSignature } from "@/lib/stripe/server";
import { getCurrentBillingMonthJst, isUuid } from "@/lib/supabase/mappers";
import { getSupabaseAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface StripeEventPayload {
  id?: string;
  type?: string;
  created?: number;
  data?: {
    object?: Record<string, unknown>;
  };
}

function billingMonthFromUnix(unixSec?: unknown): string {
  if (typeof unixSec === "number" && Number.isFinite(unixSec) && unixSec > 0) {
    const jstMs = unixSec * 1000 + 9 * 60 * 60 * 1000;
    const d = new Date(jstMs);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    return `${y}-${m}`;
  }
  return getCurrentBillingMonthJst();
}

async function resolveUserIdFromStripeObject(
  supabase: SupabaseClient,
  obj: Record<string, unknown>
): Promise<string | null> {
  const clientRef = typeof obj.client_reference_id === "string" ? obj.client_reference_id : "";
  if (isUuid(clientRef)) return clientRef;

  const meta = obj.metadata as Record<string, unknown> | undefined;
  const metaUid = typeof meta?.user_id === "string" ? meta.user_id : "";
  if (isUuid(metaUid)) return metaUid;

  const subDetails = obj.subscription_details as Record<string, unknown> | undefined;
  const subMeta = subDetails?.metadata as Record<string, unknown> | undefined;
  const subMetaUid = typeof subMeta?.user_id === "string" ? subMeta.user_id : "";
  if (isUuid(subMetaUid)) return subMetaUid;

  const customerId = typeof obj.customer === "string" ? obj.customer : "";
  if (customerId) {
    const { data } = await supabase
      .from("profiles")
      .select("id")
      .eq("stripe_customer_id", customerId)
      .maybeSingle();
    if (data?.id && isUuid(data.id)) return data.id;
  }

  return null;
}

export async function POST(request: Request) {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!webhookSecret) {
    return safeJsonError(503, "Stripe Webhook が設定されていません");
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return safeJsonError(503, "データベースが利用できません");
  }

  const rawBody = await request.text();
  const sigHeader = request.headers.get("stripe-signature");

  const sigCheck = verifyStripeWebhookSignature(rawBody, sigHeader, webhookSecret);
  if (!sigCheck.valid) {
    return safeJsonError(400, "Webhook署名が無効です", undefined, {
      reason: sigCheck.reason,
    });
  }

  let event: StripeEventPayload;
  try {
    event = JSON.parse(rawBody) as StripeEventPayload;
  } catch {
    return safeJsonError(400, "Webhook JSON形式が不正です");
  }

  const eventId = typeof event.id === "string" ? event.id.trim() : "";
  const eventType = typeof event.type === "string" ? event.type.trim() : "";
  const obj = event.data?.object;
  if (!eventId || !eventType || !obj || typeof obj !== "object") {
    return safeJsonError(400, "Webhookイベント構造が不正です");
  }

  try {
    // 1. Full-event idempotency guard (covers checkout/subscription events as well as invoices)
    const { data: existingEvent } = await supabase
      .from("stripe_webhook_events")
      .select("event_id")
      .eq("event_id", eventId)
      .maybeSingle();

    if (existingEvent) {
      return NextResponse.json({ received: true, duplicate: true });
    }

    const { data: existingTx } = await supabase
      .from("payment_transactions")
      .select("id")
      .eq("provider_event_id", eventId)
      .maybeSingle();

    if (existingTx) {
      return NextResponse.json({ received: true, duplicate: true });
    }

    const { error: eventInsErr } = await supabase.from("stripe_webhook_events").insert({
      event_id: eventId,
      event_type: eventType,
      event_created: typeof event.created === "number" ? Math.floor(event.created) : 0,
    });
    if (eventInsErr && eventInsErr.code === "23505") {
      return NextResponse.json({ received: true, duplicate: true });
    }

    const userId = await resolveUserIdFromStripeObject(supabase, obj);

    if (eventType === "checkout.session.completed") {
      if (userId) {
        const customerId = typeof obj.customer === "string" ? obj.customer : null;
        const subscriptionId = typeof obj.subscription === "string" ? obj.subscription : null;
        const paymentStatus = typeof obj.payment_status === "string" ? obj.payment_status : "";
        const amountTotal = Math.max(0, Math.round(Number(obj.amount_total || 0)));
        const updates: Record<string, unknown> = {};
        if (customerId) updates.stripe_customer_id = customerId;
        if (subscriptionId) updates.stripe_subscription_id = subscriptionId;
        if (paymentStatus === "paid" && amountTotal > 0) {
          updates.subscription_status = "active";
          updates.billing_source = "stripe";
        }
        if (Object.keys(updates).length > 0) {
          await supabase.from("profiles").update(updates).eq("id", userId);
        }
      }
      return NextResponse.json({ received: true });
    }

    if (eventType === "invoice.paid") {
      if (userId) {
        const amountPaid = Math.max(0, Math.round(Number(obj.amount_paid || 0)));
        if (amountPaid <= 0) {
          return NextResponse.json({ received: true, ignored: "zero-amount-invoice" });
        }
        const invoiceId = typeof obj.id === "string" ? obj.id : null;
        const customerId = typeof obj.customer === "string" ? obj.customer : null;
        const subscriptionId = typeof obj.subscription === "string" ? obj.subscription : null;
        const billingMonth = billingMonthFromUnix(event.created);

        const { error: txErr } = await supabase.from("payment_transactions").insert({
          user_id: userId,
          provider: "stripe",
          provider_event_id: eventId,
          provider_invoice_id: invoiceId,
          amount_jpy: amountPaid,
          status: "paid",
          billing_month: billingMonth,
        });

        if (txErr && txErr.code !== "23505") {
          return safeJsonError(500, "決済レコードの保存に失敗しました", txErr);
        }

        const profileUpdate: Record<string, unknown> = {
          subscription_status: "active",
          billing_source: "stripe",
        };
        if (customerId) profileUpdate.stripe_customer_id = customerId;
        if (subscriptionId) profileUpdate.stripe_subscription_id = subscriptionId;

        await supabase.from("profiles").update(profileUpdate).eq("id", userId);
      }
      return NextResponse.json({ received: true });
    }

    if (eventType === "invoice.payment_failed") {
      if (userId) {
        const amountDue = Math.max(0, Math.round(Number(obj.amount_due || 0)));
        const invoiceId = typeof obj.id === "string" ? obj.id : null;
        await supabase.from("payment_transactions").insert({
          user_id: userId,
          provider: "stripe",
          provider_event_id: eventId,
          provider_invoice_id: invoiceId,
          amount_jpy: amountDue,
          status: "failed",
          billing_month: billingMonthFromUnix(event.created),
        });
      }
      return NextResponse.json({ received: true });
    }

    if (eventType === "charge.refunded") {
      if (userId) {
        const amountTotal = Math.max(0, Math.round(Number(obj.amount || 0)));
        const amountRefunded = Math.max(0, Math.round(Number(obj.amount_refunded || 0)));
        const isFullRefund =
          obj.refunded === true || (amountTotal > 0 && amountRefunded >= amountTotal);
        const invoiceId = typeof obj.invoice === "string" ? obj.invoice : null;

        // Attribute refund to the original invoice's billing_month when available (handles cross-month refunds)
        let targetBillingMonth = billingMonthFromUnix(event.created);
        if (invoiceId) {
          const { data: origTx } = await supabase
            .from("payment_transactions")
            .select("billing_month")
            .eq("provider_invoice_id", invoiceId)
            .eq("status", "paid")
            .maybeSingle();
          if (origTx?.billing_month && typeof origTx.billing_month === "string") {
            targetBillingMonth = origTx.billing_month;
          }
        }

        await supabase.from("payment_transactions").insert({
          user_id: userId,
          provider: "stripe",
          provider_event_id: eventId,
          provider_invoice_id: invoiceId,
          amount_jpy: amountRefunded,
          status: "refunded",
          billing_month: targetBillingMonth,
        });

        // Full refund revokes active paid subscription status immediately
        if (isFullRefund) {
          await supabase
            .from("profiles")
            .update({ subscription_status: "canceled" })
            .eq("id", userId)
            .eq("billing_source", "stripe");
        }
      }
      return NextResponse.json({ received: true });
    }

    if (
      eventType === "customer.subscription.deleted" ||
      eventType === "customer.subscription.updated"
    ) {
      if (userId) {
        const subStatus = typeof obj.status === "string" ? obj.status : "";
        if (
          eventType === "customer.subscription.deleted" ||
          ["canceled", "unpaid", "incomplete_expired"].includes(subStatus)
        ) {
          await supabase
            .from("profiles")
            .update({ subscription_status: "canceled" })
            .eq("id", userId)
            .eq("billing_source", "stripe");
        } else if (subStatus === "active") {
          await supabase
            .from("profiles")
            .update({ subscription_status: "active", billing_source: "stripe" })
            .eq("id", userId);
        }
      }
      return NextResponse.json({ received: true });
    }

    return NextResponse.json({ received: true, ignored: eventType });
  } catch (error) {
    return safeJsonError(500, "Webhook処理中にエラーが発生しました", error);
  }
}
