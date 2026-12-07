import crypto from "crypto";

const STRIPE_API_BASE = "https://api.stripe.com/v1";
const STRIPE_API_VERSION = "2025-02-24.acacia";
const WEBHOOK_TOLERANCE_SEC = 300;

export interface VerifiedStripeWebhookResult {
  valid: boolean;
  reason?: string;
  timestamp?: number;
}

/**
 * Verify Stripe-Signature header per official Stripe webhook HMAC-SHA256 specification
 * with constant-time comparison and 5-minute replay tolerance.
 */
export function verifyStripeWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  webhookSecret: string,
  nowSec: number = Math.floor(Date.now() / 1000)
): VerifiedStripeWebhookResult {
  if (!signatureHeader || !webhookSecret) {
    return { valid: false, reason: "missing-signature-or-secret" };
  }

  let timestamp: number | null = null;
  const v1Signatures: string[] = [];

  for (const part of signatureHeader.split(",")) {
    const eqIdx = part.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key === "t") {
      const parsed = Number(val);
      if (Number.isInteger(parsed) && parsed > 0) {
        timestamp = parsed;
      }
    } else if (key === "v1" && /^[0-9a-fA-F]{64}$/.test(val)) {
      v1Signatures.push(val.toLowerCase());
    }
  }

  if (timestamp === null || v1Signatures.length === 0) {
    return { valid: false, reason: "malformed-signature-header" };
  }

  if (Math.abs(nowSec - timestamp) > WEBHOOK_TOLERANCE_SEC) {
    return { valid: false, reason: "timestamp-outside-tolerance", timestamp };
  }

  const signedPayload = `${timestamp}.${rawBody}`;
  const expectedHex = crypto
    .createHmac("sha256", webhookSecret)
    .update(signedPayload, "utf8")
    .digest("hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");

  for (const candidateHex of v1Signatures) {
    const candidateBuf = Buffer.from(candidateHex, "hex");
    if (
      candidateBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(candidateBuf, expectedBuf)
    ) {
      return { valid: true, timestamp };
    }
  }

  return { valid: false, reason: "signature-mismatch", timestamp };
}

export function isStripeCheckoutConfigured(): boolean {
  return Boolean(
    process.env.STRIPE_SECRET_KEY?.trim() && process.env.STRIPE_PRICE_ID?.trim()
  );
}

const BLOCKING_SUBSCRIPTION_STATUSES = new Set([
  "active",
  "past_due",
  "unpaid",
  "trialing",
  "incomplete",
]);

export async function hasActiveStripeSubscription(
  stripeCustomerId: string
): Promise<
  | { ok: true; hasActive: boolean; blockingStatus: string | null }
  | { ok: false; status: number; message: string }
> {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) {
    return {
      ok: false,
      status: 503,
      message: "Stripe決済がまだ設定されていません",
    };
  }

  const query = new URLSearchParams({
    customer: stripeCustomerId,
    status: "all",
    limit: "20",
  });
  const res = await fetch(`${STRIPE_API_BASE}/subscriptions?${query.toString()}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Stripe-Version": STRIPE_API_VERSION,
    },
    cache: "no-store",
  });

  if (!res.ok) {
    return {
      ok: false,
      status: 502,
      message: "Stripe契約状態の確認に失敗しました",
    };
  }

  const data = (await res.json()) as { data?: Array<{ id?: string; status?: string }> };
  const blocking = (Array.isArray(data.data) ? data.data : []).find(
    (sub) => typeof sub.status === "string" && BLOCKING_SUBSCRIPTION_STATUSES.has(sub.status)
  );
  return {
    ok: true,
    hasActive: Boolean(blocking),
    blockingStatus: blocking?.status ?? null,
  };
}

export async function createStripeCheckoutSession(params: {
  userId: string;
  email: string;
  stripeCustomerId?: string | null;
  successUrl: string;
  cancelUrl: string;
  idempotencyKey?: string | null;
}): Promise<
  | { ok: true; sessionId: string; url: string; expiresAtIso: string; priceId: string }
  | { ok: false; status: number; message: string }
> {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  const priceId = process.env.STRIPE_PRICE_ID?.trim();
  if (!secretKey || !priceId) {
    return {
      ok: false,
      status: 503,
      message: "Stripe決済がまだ設定されていません（環境変数未構成）",
    };
  }

  const form = new URLSearchParams();
  form.set("mode", "subscription");
  form.set("line_items[0][price]", priceId);
  form.set("line_items[0][quantity]", "1");
  form.set("success_url", params.successUrl);
  form.set("cancel_url", params.cancelUrl);
  form.set("client_reference_id", params.userId);
  form.set("metadata[user_id]", params.userId);
  form.set("subscription_data[metadata][user_id]", params.userId);

  if (params.stripeCustomerId) {
    form.set("customer", params.stripeCustomerId);
  } else if (params.email) {
    form.set("customer_email", params.email);
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${secretKey}`,
    "Content-Type": "application/x-www-form-urlencoded",
    "Stripe-Version": STRIPE_API_VERSION,
  };
  if (params.idempotencyKey && params.idempotencyKey.trim()) {
    headers["Idempotency-Key"] = params.idempotencyKey.trim();
  }

  const res = await fetch(`${STRIPE_API_BASE}/checkout/sessions`, {
    method: "POST",
    headers,
    body: form.toString(),
    cache: "no-store",
  });

  if (!res.ok) {
    return {
      ok: false,
      status: 502,
      message: "Stripeチェックアウトセッションの作成に失敗しました",
    };
  }

  const data = (await res.json()) as { id?: string; url?: string; expires_at?: number };
  if (!data.id || !data.url) {
    return {
      ok: false,
      status: 502,
      message: "StripeチェックアウトURLの取得に失敗しました",
    };
  }

  const expiresAtIso =
    typeof data.expires_at === "number" && Number.isFinite(data.expires_at) && data.expires_at > 0
      ? new Date(data.expires_at * 1000).toISOString()
      : new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  return { ok: true, sessionId: data.id, url: data.url, expiresAtIso, priceId };
}

export async function retrieveStripeCheckoutSession(sessionId: string): Promise<
  | { ok: true; id: string; status: string; url: string | null; expiresAtIso: string | null }
  | { ok: false; status: number }
> {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  const normalized = sessionId.trim();
  if (!secretKey || !normalized) {
    return { ok: false, status: 503 };
  }

  const res = await fetch(
    `${STRIPE_API_BASE}/checkout/sessions/${encodeURIComponent(normalized)}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Stripe-Version": STRIPE_API_VERSION,
      },
      cache: "no-store",
    }
  );

  if (!res.ok) {
    return { ok: false, status: res.status };
  }

  const data = (await res.json()) as {
    id?: string;
    status?: string;
    url?: string | null;
    expires_at?: number;
  };
  return {
    ok: true,
    id: typeof data.id === "string" ? data.id : normalized,
    status: typeof data.status === "string" ? data.status : "unknown",
    url: typeof data.url === "string" ? data.url : null,
    expiresAtIso:
      typeof data.expires_at === "number" && Number.isFinite(data.expires_at)
        ? new Date(data.expires_at * 1000).toISOString()
        : null,
  };
}

export async function expireStripeCheckoutSession(sessionId: string): Promise<boolean> {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  const normalized = sessionId.trim();
  if (!secretKey || !normalized) return false;

  const res = await fetch(
    `${STRIPE_API_BASE}/checkout/sessions/${encodeURIComponent(normalized)}/expire`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Stripe-Version": STRIPE_API_VERSION,
      },
      cache: "no-store",
    }
  );
  return res.ok;
}

export async function createStripeBillingPortalSession(params: {
  stripeCustomerId: string;
  returnUrl: string;
}): Promise<
  | { ok: true; url: string }
  | { ok: false; status: number; message: string }
> {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) {
    return {
      ok: false,
      status: 503,
      message: "Stripe決済がまだ設定されていません",
    };
  }

  const form = new URLSearchParams();
  form.set("customer", params.stripeCustomerId);
  form.set("return_url", params.returnUrl);

  const res = await fetch(`${STRIPE_API_BASE}/billing_portal/sessions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "Stripe-Version": STRIPE_API_VERSION,
    },
    body: form.toString(),
    cache: "no-store",
  });

  if (!res.ok) {
    return {
      ok: false,
      status: 502,
      message: "Stripe契約管理ポータルの起動に失敗しました",
    };
  }

  const data = (await res.json()) as { url?: string };
  if (!data.url) {
    return {
      ok: false,
      status: 502,
      message: "Stripe契約管理URLの取得に失敗しました",
    };
  }

  return { ok: true, url: data.url };
}

export interface StripeChargeLookup {
  id: string;
  customer: string | null;
  invoice: string | null;
  metadataUserId: string | null;
}

/**
 * Retrieve a Stripe Charge object by ID as a fallback when a charge.dispute.*
 * webhook cannot be mapped solely from local payment_transactions.provider_charge_id.
 */
export async function fetchStripeChargeById(
  chargeId: string
): Promise<StripeChargeLookup | null> {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  const normalized = chargeId.trim();
  if (!secretKey || !normalized) {
    return null;
  }

  const res = await fetch(`${STRIPE_API_BASE}/charges/${encodeURIComponent(normalized)}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Stripe-Version": STRIPE_API_VERSION,
    },
    cache: "no-store",
  });

  if (!res.ok) {
    return null;
  }

  const data = (await res.json()) as {
    id?: string;
    customer?: string | { id?: string } | null;
    invoice?: string | { id?: string } | null;
    metadata?: Record<string, unknown>;
  };

  const customer =
    typeof data.customer === "string"
      ? data.customer
      : typeof data.customer?.id === "string"
        ? data.customer.id
        : null;
  const invoice =
    typeof data.invoice === "string"
      ? data.invoice
      : typeof data.invoice?.id === "string"
        ? data.invoice.id
        : null;
  const metadataUserId =
    typeof data.metadata?.user_id === "string" ? data.metadata.user_id : null;

  return {
    id: typeof data.id === "string" ? data.id : normalized,
    customer,
    invoice,
    metadataUserId,
  };
}

