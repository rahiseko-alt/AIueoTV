import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { safeJsonError } from "@/lib/auth/guard";
import {
  fetchStripeChargeById,
  verifyStripeWebhookSignature,
} from "@/lib/stripe/server";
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

function extractStringOrNestedId(val: unknown): string | null {
  if (typeof val === "string" && val.trim()) return val.trim();
  if (val && typeof val === "object") {
    const nestedId = (val as { id?: unknown }).id;
    if (typeof nestedId === "string" && nestedId.trim()) return nestedId.trim();
  }
  return null;
}

function extractSubscriptionId(obj: Record<string, unknown>, eventType: string): string | null {
  if (eventType.startsWith("customer.subscription.") && typeof obj.id === "string" && obj.id) {
    return obj.id;
  }
  const direct = extractStringOrNestedId(obj.subscription);
  if (direct) return direct;
  // Stripe API 2025+ moves invoice.subscription under parent.subscription_details.subscription
  const parent = obj.parent as Record<string, unknown> | undefined;
  const subDetails = parent?.subscription_details as Record<string, unknown> | undefined;
  const parentSub = extractStringOrNestedId(subDetails?.subscription);
  if (parentSub) return parentSub;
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

async function lookupUserIdByCustomerId(
  supabase: SupabaseClient,
  customerId: string
): Promise<string | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id")
    .eq("stripe_customer_id", customerId)
    .maybeSingle();
  if (error) {
    throw new Error(`profile lookup by stripe_customer_id failed: ${error.message}`);
  }
  return data?.id && isUuid(data.id) ? data.id : null;
}

async function lookupUserIdByChargeId(
  supabase: SupabaseClient,
  chargeId: string
): Promise<string | null> {
  const { data, error } = await supabase
    .from("payment_transactions")
    .select("user_id")
    .eq("provider_charge_id", chargeId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    throw new Error(`payment_transactions lookup by provider_charge_id failed: ${error.message}`);
  }
  return data?.user_id && isUuid(data.user_id) ? data.user_id : null;
}

async function lookupUserIdByInvoiceId(
  supabase: SupabaseClient,
  invoiceId: string
): Promise<string | null> {
  const { data, error } = await supabase
    .from("payment_transactions")
    .select("user_id")
    .eq("provider_invoice_id", invoiceId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    throw new Error(`payment_transactions lookup by provider_invoice_id failed: ${error.message}`);
  }
  return data?.user_id && isUuid(data.user_id) ? data.user_id : null;
}

async function lookupUserIdByPaymentIntentId(
  supabase: SupabaseClient,
  paymentIntentId: string
): Promise<string | null> {
  const { data, error } = await supabase
    .from("payment_transactions")
    .select("user_id")
    .eq("provider_payment_intent_id", paymentIntentId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    throw new Error(`payment_transactions lookup by provider_payment_intent_id failed: ${error.message}`);
  }
  return data?.user_id && isUuid(data.user_id) ? data.user_id : null;
}

function extractPaymentIntentId(obj: Record<string, unknown>): string | null {
  const direct = extractStringOrNestedId(obj.payment_intent);
  if (direct) return direct;
  // Stripe API 2025-03-31 (Basil)+ moves invoice payment references under payments.data[].payment
  const payments = obj.payments as { data?: Array<{ payment?: Record<string, unknown> }> } | undefined;
  const firstPayment = payments?.data?.[0]?.payment;
  if (firstPayment) {
    const basilPi = extractStringOrNestedId(firstPayment.payment_intent);
    if (basilPi) return basilPi;
  }
  return null;
}

function extractInvoiceChargeId(obj: Record<string, unknown>): string | null {
  const direct = extractStringOrNestedId(obj.charge);
  if (direct) return direct;
  const payments = obj.payments as { data?: Array<{ payment?: Record<string, unknown> }> } | undefined;
  const firstPayment = payments?.data?.[0]?.payment;
  if (firstPayment) {
    const basilCharge = extractStringOrNestedId(firstPayment.charge);
    if (basilCharge) return basilCharge;
  }
  return null;
}

async function resolveUserIdFromStripeObject(
  supabase: SupabaseClient,
  obj: Record<string, unknown>,
  eventType: string,
  chargeId: string | null,
  invoiceId: string | null,
  paymentIntentId: string | null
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

  // Expanded charge object (if Stripe expanded charge on a dispute event)
  if (obj.charge && typeof obj.charge === "object") {
    const expandedCharge = obj.charge as Record<string, unknown>;
    const expandedMeta = expandedCharge.metadata as Record<string, unknown> | undefined;
    const expandedMetaUid = typeof expandedMeta?.user_id === "string" ? expandedMeta.user_id : "";
    if (isUuid(expandedMetaUid)) return expandedMetaUid;
    const expandedCustomer = extractStringOrNestedId(expandedCharge.customer);
    if (expandedCustomer) {
      const uid = await lookupUserIdByCustomerId(supabase, expandedCustomer);
      if (uid) return uid;
    }
  }

  const customerId = extractStringOrNestedId(obj.customer);
  if (customerId) {
    const uid = await lookupUserIdByCustomerId(supabase, customerId);
    if (uid) return uid;
  }

  // Standard Stripe charge.dispute.* and Basil charge.refunded payloads may omit customer/invoice.
  // Resolve via local payment_transactions (charge_id -> invoice_id -> payment_intent_id).
  if (chargeId) {
    const uid = await lookupUserIdByChargeId(supabase, chargeId);
    if (uid) return uid;
  }

  if (invoiceId) {
    const uid = await lookupUserIdByInvoiceId(supabase, invoiceId);
    if (uid) return uid;
  }

  if (paymentIntentId) {
    const uid = await lookupUserIdByPaymentIntentId(supabase, paymentIntentId);
    if (uid) return uid;
  }

  // Live Stripe Charge API fallback if local payment_transactions didn't have provider_charge_id
  if (chargeId && (eventType.startsWith("charge.dispute.") || eventType === "charge.refunded")) {
    const charge = await fetchStripeChargeById(chargeId);
    if (charge) {
      if (charge.metadataUserId && isUuid(charge.metadataUserId)) {
        return charge.metadataUserId;
      }
      if (charge.invoice) {
        const uid = await lookupUserIdByInvoiceId(supabase, charge.invoice);
        if (uid) return uid;
      }
      if (charge.customer) {
        const uid = await lookupUserIdByCustomerId(supabase, charge.customer);
        if (uid) return uid;
      }
    }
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
    const eventCreated =
      typeof event.created === "number" && Number.isFinite(event.created)
        ? Math.floor(event.created)
        : 0;
    const customerId = extractStringOrNestedId(obj.customer);
    const subscriptionId = extractSubscriptionId(obj, eventType);

    let invoiceId: string | null = null;
    let chargeId: string | null = null;
    let paymentIntentId: string | null = extractPaymentIntentId(obj);
    let disputeId: string | null = null;
    let amountJpy = 0;
    let cumulativeRefundedJpy = 0;
    let isFullRefund = false;
    let subscriptionStatus: string | null = null;
    let disputeStatus: string | null = null;
    let billingMonth = billingMonthFromUnix(eventCreated);

    if (eventType === "checkout.session.completed") {
      const paymentStatus = typeof obj.payment_status === "string" ? obj.payment_status : "";
      amountJpy = Math.max(0, Math.round(Number(obj.amount_total || 0)));
      subscriptionStatus = paymentStatus === "paid" && amountJpy > 0 ? "active" : null;
    } else if (eventType === "invoice.paid") {
      invoiceId = typeof obj.id === "string" ? obj.id : null;
      chargeId = extractInvoiceChargeId(obj);
      paymentIntentId = extractPaymentIntentId(obj);
      amountJpy = Math.max(0, Math.round(Number(obj.amount_paid || 0)));
      billingMonth = extractInvoiceBillingMonth(obj, eventCreated);
    } else if (eventType === "invoice.payment_failed") {
      invoiceId = typeof obj.id === "string" ? obj.id : null;
      chargeId = extractInvoiceChargeId(obj);
      paymentIntentId = extractPaymentIntentId(obj);
      amountJpy = Math.max(0, Math.round(Number(obj.amount_due || 0)));
      billingMonth = extractInvoiceBillingMonth(obj, eventCreated);
    } else if (eventType === "charge.refunded") {
      chargeId = typeof obj.id === "string" ? obj.id : null;
      invoiceId = extractStringOrNestedId(obj.invoice);
      paymentIntentId = extractPaymentIntentId(obj);
      const amountTotal = Math.max(0, Math.round(Number(obj.amount || 0)));
      cumulativeRefundedJpy = Math.max(0, Math.round(Number(obj.amount_refunded || 0)));
      amountJpy = amountTotal;
      isFullRefund =
        obj.refunded === true || (amountTotal > 0 && cumulativeRefundedJpy >= amountTotal);
    } else if (eventType === "charge.dispute.created") {
      disputeId = typeof obj.id === "string" ? obj.id : null;
      chargeId = extractStringOrNestedId(obj.charge);
      paymentIntentId = extractPaymentIntentId(obj);
      amountJpy = Math.max(0, Math.round(Number(obj.amount || 0)));
      disputeStatus = typeof obj.status === "string" ? obj.status : null;
      isFullRefund = true;
    } else if (eventType === "charge.dispute.closed") {
      disputeId = typeof obj.id === "string" ? obj.id : null;
      chargeId = extractStringOrNestedId(obj.charge);
      paymentIntentId = extractPaymentIntentId(obj);
      amountJpy = Math.max(0, Math.round(Number(obj.amount || 0)));
      disputeStatus = typeof obj.status === "string" ? obj.status : null;
    } else if (
      eventType === "customer.subscription.deleted" ||
      eventType === "customer.subscription.updated"
    ) {
      subscriptionStatus = typeof obj.status === "string" ? obj.status : null;
    }

    const userId = await resolveUserIdFromStripeObject(
      supabase,
      obj,
      eventType,
      chargeId,
      invoiceId,
      paymentIntentId
    );

    // Execute idempotency check, payment recording, partial refund delta calculation,
    // dispute state machine, delayed payment adjustments, and profile state update inside
    // a SINGLE PostgreSQL transaction.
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
        p_dispute_status: disputeStatus,
        p_dispute_id: disputeId,
        p_payment_intent_id: paymentIntentId,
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
            retryable?: boolean;
            refundDeltaJpy?: number;
            restoredAmountJpy?: number;
            adjustmentRecorded?: boolean;
          })
        : {};

    if (result.status === "unresolved_user" || result.retryable === true) {
      return safeJsonError(
        500,
        "対象会員を特定できないためStripe再送を要求します",
        undefined,
        { reason: result.reason || "unresolved_user", eventType }
      );
    }

    if (result.status === "duplicate") {
      return NextResponse.json({ received: true, duplicate: true });
    }
    if (result.status === "ignored") {
      return NextResponse.json({
        received: true,
        ignored: result.reason || eventType,
      });
    }

    const knownHandledStatuses = new Set([
      "ok",
      "ignored_stale_event",
      "ignored_mismatched_subscription",
    ]);
    if (!result.status || !knownHandledStatuses.has(result.status)) {
      // N3: Never silently return 200 when the RPC returns an unknown/error status
      return safeJsonError(
        500,
        "Webhookイベントの処理結果が不正です（Stripe再送対象）",
        undefined,
        { status: result.status || "empty", eventType }
      );
    }

    return NextResponse.json({
      received: true,
      status: result.status,
      ...(typeof result.refundDeltaJpy === "number"
        ? { refundDeltaJpy: result.refundDeltaJpy }
        : {}),
      ...(typeof result.restoredAmountJpy === "number"
        ? { restoredAmountJpy: result.restoredAmountJpy }
        : {}),
      ...(typeof result.adjustmentRecorded === "boolean"
        ? { adjustmentRecorded: result.adjustmentRecorded }
        : {}),
    });
  } catch (error) {
    return safeJsonError(500, "Webhook処理中にエラーが発生しました", error);
  }
}
