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

function extractSubscriptionId(obj: Record<string, unknown>, eventType: string): string | null {
  if (eventType.startsWith("customer.subscription.") && typeof obj.id === "string" && obj.id) {
    return obj.id;
  }
  if (typeof obj.subscription === "string" && obj.subscription) {
    return obj.subscription;
  }
  // Stripe API 2025+ moves invoice.subscription under parent.subscription_details.subscription
  const parent = obj.parent as Record<string, unknown> | undefined;
  const subDetails = parent?.subscription_details as Record<string, unknown> | undefined;
  if (typeof subDetails?.subscription === "string" && subDetails.subscription) {
    return subDetails.subscription;
  }
  return null;
}

function extractInvoiceBillingMonth(
  obj: Record<string, unknown>,
  fallbackEventCreated?: unknown
): string {
  const lines = obj.lines as { data?: Array<{ period?: { start?: unknown } }> } | undefined;
  const firstLineStart = lines?.data?.[0]?.period?.start;
  if (typeof firstLineStart === "number" && Number.isFinite(firstLineStart) && firstLineStart > 0) {
    return billingMonthFromUnix(firstLineStart);
  }
  if (typeof obj.period_start === "number" && Number.isFinite(obj.period_start) && obj.period_start > 0) {
    return billingMonthFromUnix(obj.period_start);
  }
  return billingMonthFromUnix(fallbackEventCreated);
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

  const parent = obj.parent as Record<string, unknown> | undefined;
  const parentSubDetails = parent?.subscription_details as Record<string, unknown> | undefined;
  const parentSubMeta = parentSubDetails?.metadata as Record<string, unknown> | undefined;
  const parentSubMetaUid = typeof parentSubMeta?.user_id === "string" ? parentSubMeta.user_id : "";
  if (isUuid(parentSubMetaUid)) return parentSubMetaUid;

  const customerId = typeof obj.customer === "string" ? obj.customer : "";
  if (customerId) {
    const { data, error } = await supabase
      .from("profiles")
      .select("id")
      .eq("stripe_customer_id", customerId)
      .maybeSingle();
    if (error) {
      throw new Error(`profile lookup by stripe_customer_id failed: ${error.message}`);
    }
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
    const userId = await resolveUserIdFromStripeObject(supabase, obj);
    const eventCreated =
      typeof event.created === "number" && Number.isFinite(event.created)
        ? Math.floor(event.created)
        : 0;
    const customerId = typeof obj.customer === "string" ? obj.customer : null;
    const subscriptionId = extractSubscriptionId(obj, eventType);

    let invoiceId: string | null = null;
    let chargeId: string | null = null;
    let amountJpy = 0;
    let cumulativeRefundedJpy = 0;
    let isFullRefund = false;
    let subscriptionStatus: string | null = null;
    let billingMonth = billingMonthFromUnix(eventCreated);

    if (eventType === "checkout.session.completed") {
      const paymentStatus = typeof obj.payment_status === "string" ? obj.payment_status : "";
      amountJpy = Math.max(0, Math.round(Number(obj.amount_total || 0)));
      subscriptionStatus = paymentStatus === "paid" && amountJpy > 0 ? "active" : null;
    } else if (eventType === "invoice.paid") {
      invoiceId = typeof obj.id === "string" ? obj.id : null;
      chargeId = typeof obj.charge === "string" ? obj.charge : null;
      amountJpy = Math.max(0, Math.round(Number(obj.amount_paid || 0)));
      billingMonth = extractInvoiceBillingMonth(obj, eventCreated);
    } else if (eventType === "invoice.payment_failed") {
      invoiceId = typeof obj.id === "string" ? obj.id : null;
      chargeId = typeof obj.charge === "string" ? obj.charge : null;
      amountJpy = Math.max(0, Math.round(Number(obj.amount_due || 0)));
      billingMonth = extractInvoiceBillingMonth(obj, eventCreated);
    } else if (eventType === "charge.refunded") {
      chargeId = typeof obj.id === "string" ? obj.id : null;
      invoiceId = typeof obj.invoice === "string" ? obj.invoice : null;
      const amountTotal = Math.max(0, Math.round(Number(obj.amount || 0)));
      cumulativeRefundedJpy = Math.max(0, Math.round(Number(obj.amount_refunded || 0)));
      amountJpy = amountTotal;
      isFullRefund =
        obj.refunded === true || (amountTotal > 0 && cumulativeRefundedJpy >= amountTotal);
    } else if (eventType === "charge.dispute.created") {
      chargeId = typeof obj.charge === "string" ? obj.charge : null;
      amountJpy = Math.max(0, Math.round(Number(obj.amount || 0)));
      isFullRefund = true;
    } else if (
      eventType === "customer.subscription.deleted" ||
      eventType === "customer.subscription.updated"
    ) {
      subscriptionStatus = typeof obj.status === "string" ? obj.status : null;
    }

    // Execute idempotency check, payment recording, partial refund delta calculation,
    // and profile state update inside a SINGLE PostgreSQL transaction.
    // On any DB failure, the transaction rolls back completely and returns 500 so Stripe retries safely.
    const { data: rpcData, error: rpcErr } = await supabase.rpc(
      "process_stripe_webhook_event",
      {
        p_event_id: eventId,
        p_event_type: eventType,
        p_event_created: eventCreated,
        p_user_id: userId,
        p_customer_id: customerId,
        p_subscription_id: subscriptionId,
        p_invoice_id: invoiceId,
        p_charge_id: chargeId,
        p_amount_jpy: amountJpy,
        p_cumulative_refunded_jpy: cumulativeRefundedJpy,
        p_is_full_refund: isFullRefund,
        p_subscription_status: subscriptionStatus,
        p_billing_month: billingMonth,
      }
    );

    if (rpcErr) {
      return safeJsonError(500, "Webhookイベントの原子処理に失敗しました", rpcErr);
    }

    const result =
      rpcData && typeof rpcData === "object"
        ? (rpcData as {
            status?: string;
            reason?: string;
            refundDeltaJpy?: number;
            adjustmentRecorded?: boolean;
          })
        : {};

    if (result.status === "duplicate") {
      return NextResponse.json({ received: true, duplicate: true });
    }
    if (result.status === "ignored") {
      return NextResponse.json({
        received: true,
        ignored: result.reason || eventType,
      });
    }

    return NextResponse.json({
      received: true,
      status: result.status || "ok",
      ...(typeof result.refundDeltaJpy === "number"
        ? { refundDeltaJpy: result.refundDeltaJpy }
        : {}),
      ...(typeof result.adjustmentRecorded === "boolean"
        ? { adjustmentRecorded: result.adjustmentRecorded }
        : {}),
    });
  } catch (error) {
    return safeJsonError(500, "Webhook処理中にエラーが発生しました", error);
  }
}
