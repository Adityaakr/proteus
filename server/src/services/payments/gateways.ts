/**
 * The seller's own payment gateway account: Razorpay or Cashfree. Payment links are created with the seller's keys on
 * the seller's account, so the seller is the merchant, the buyer pays the seller (UPI, card, netbanking) and the money
 * settles to the seller's bank. Proteus never receives it. The gateway tells us a link was paid by a webhook the seller
 * points at its Proteus webhook URL; the signature is checked before anything changes.
 *
 * Credentials arrive here already opened from the seller's sealed row and are never logged. Every network call takes a
 * `fetch` so tests run without the network (and without placing a payment).
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { fromPaise, toPaise } from "@proteus/domain";
import { HttpError } from "../../lib/http";
import type { GatewayProvider } from "./methods";

export type GatewayMode = "test" | "live";
export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<{ status: number; json(): Promise<unknown> }>;

export interface GatewayCreds {
  provider: GatewayProvider;
  mode: GatewayMode;
  /** Razorpay key id (rzp_test_… / rzp_live_…) or Cashfree app id. */
  keyId: string;
  /** Razorpay key secret or Cashfree secret key. */
  secret: string;
  /** Razorpay webhook secret (set by the seller on its Razorpay webhook). Cashfree signs with the secret key. */
  webhookSecret?: string | null;
}

export interface LinkInput {
  /** Our payment reference; Razorpay's reference_id, Cashfree's link_id. */
  reference: string;
  /** Paise (INR). */
  amount: bigint;
  description: string;
  buyer: { name?: string; email?: string; phone?: string };
  /** Where the gateway sends the buyer after paying: the Proteus pay page. */
  returnUrl: string;
  /** Our payment request id, kept in the gateway's notes. */
  requestId: string;
}

export interface GatewayLink {
  linkId: string;
  url: string;
}

/** A verified "this link was paid" event. */
export interface PaidEvent {
  /** Unique per gateway event, so a retried webhook is applied once. */
  eventId: string;
  linkId: string;
  reference: string | null;
  /** Paise. */
  amountPaid: bigint;
  currency: string;
  paymentId: string | null;
}

const TIMEOUT_MS = 10_000;

async function call(f: FetchLike, url: string, init: { method: string; headers: Record<string, string>; body?: unknown }): Promise<{ status: number; body: Record<string, unknown> }> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const r = await f(url, { method: init.method, headers: { accept: "application/json", ...(init.body !== undefined ? { "content-type": "application/json" } : {}), ...init.headers }, body: init.body !== undefined ? JSON.stringify(init.body) : undefined, signal: ctl.signal });
    const body = ((await r.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
    return { status: r.status, body };
  } catch (e) {
    throw new HttpError(502, (e as Error).name === "AbortError" ? "The payment gateway did not answer in time. Try again." : "Could not reach the payment gateway. Try again.");
  } finally {
    clearTimeout(timer);
  }
}

const safeEqual = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const header = (h: Record<string, string | undefined>, name: string) => h[name] ?? h[name.toLowerCase()] ?? Object.entries(h).find(([k]) => k.toLowerCase() === name.toLowerCase())?.[1];
/** The gateway's own error text, trimmed, never the credentials (they are not in a response body). */
const gatewayError = (b: Record<string, unknown>) => {
  const e = b.error as { description?: unknown } | undefined;
  const msg = typeof e?.description === "string" ? e.description : typeof b.message === "string" ? b.message : "";
  return msg.slice(0, 160);
};

/* ---------------------------------------------------------------- Razorpay */

export const razorpay = {
  base: "https://api.razorpay.com/v1",

  /** "test" for rzp_test_ keys, "live" for rzp_live_, null for anything else. */
  modeOfKey(keyId: string): GatewayMode | null {
    const m = /^rzp_(test|live)_[A-Za-z0-9]{8,40}$/.exec(keyId.trim());
    return m ? (m[1] as GatewayMode) : null;
  },

  auth(c: GatewayCreds) {
    return { authorization: `Basic ${Buffer.from(`${c.keyId}:${c.secret}`).toString("base64")}` };
  },

  /** Checks the keys with a read (lists at most one payment link). Throws 400 when Razorpay refuses them. */
  async check(c: GatewayCreds, f: FetchLike): Promise<void> {
    const r = await call(f, `${this.base}/payment_links?count=1`, { method: "GET", headers: this.auth(c) });
    if (r.status === 401) throw new HttpError(400, "Razorpay did not accept this key id and secret. Copy them again from Razorpay Dashboard, Account & Settings, API Keys.");
    if (r.status >= 400) throw new HttpError(400, `Razorpay refused the check (HTTP ${r.status}${gatewayError(r.body) ? `: ${gatewayError(r.body)}` : ""}).`);
  },

  /** A payment link on the seller's Razorpay account for exactly this amount, with our reference. */
  async createLink(c: GatewayCreds, input: LinkInput, f: FetchLike): Promise<GatewayLink> {
    const customer: Record<string, string> = {};
    if (input.buyer.name) customer.name = input.buyer.name.slice(0, 100);
    if (input.buyer.email) customer.email = input.buyer.email;
    if (input.buyer.phone) customer.contact = input.buyer.phone;
    const body = {
      amount: Number(input.amount),
      currency: "INR",
      accept_partial: false,
      reference_id: input.reference,
      description: input.description.slice(0, 255),
      ...(Object.keys(customer).length ? { customer } : {}),
      notify: { sms: false, email: false },
      reminder_enable: false,
      callback_url: input.returnUrl,
      callback_method: "get",
      notes: { proteus_request: input.requestId },
    };
    const r = await call(f, `${this.base}/payment_links`, { method: "POST", headers: this.auth(c), body });
    const id = r.body.id;
    const url = r.body.short_url;
    if (r.status >= 400 || typeof id !== "string" || typeof url !== "string") throw new HttpError(502, `Razorpay did not create the payment link${gatewayError(r.body) ? `: ${gatewayError(r.body)}` : "."}`);
    return { linkId: id, url };
  },

  /** X-Razorpay-Signature: hex HMAC-SHA256 of the raw body with the webhook secret the seller set in Razorpay. */
  verifyWebhook(rawBody: string, headers: Record<string, string | undefined>, c: GatewayCreds): boolean {
    const sig = header(headers, "x-razorpay-signature");
    if (!sig || !c.webhookSecret) return false;
    return safeEqual(sig, createHmac("sha256", c.webhookSecret).update(rawBody).digest("hex"));
  },

  /** A payment_link.paid event, or null for any other event. */
  parsePaid(body: unknown, headers: Record<string, string | undefined>): PaidEvent | null {
    const b = (body ?? {}) as { event?: unknown; payload?: { payment_link?: { entity?: Record<string, unknown> }; payment?: { entity?: Record<string, unknown> } } };
    if (b.event !== "payment_link.paid") return null;
    const link = b.payload?.payment_link?.entity ?? {};
    const pay = b.payload?.payment?.entity ?? {};
    if (typeof link.id !== "string" || link.status !== "paid") return null;
    const amount = typeof link.amount_paid === "number" ? link.amount_paid : typeof pay.amount === "number" ? pay.amount : NaN;
    if (!Number.isSafeInteger(amount) || amount <= 0) return null;
    const paymentId = typeof pay.id === "string" ? pay.id : null;
    return { eventId: `razorpay:${header(headers, "x-razorpay-event-id") ?? `${link.id}:${paymentId ?? "paid"}`}`, linkId: link.id, reference: typeof link.reference_id === "string" ? link.reference_id : null, amountPaid: BigInt(amount), currency: String(link.currency ?? pay.currency ?? ""), paymentId };
  },
};

/* ---------------------------------------------------------------- Cashfree */

const CASHFREE_VERSION = "2023-08-01";

export const cashfree = {
  base(mode: GatewayMode) {
    return mode === "live" ? "https://api.cashfree.com/pg" : "https://sandbox.cashfree.com/pg";
  },

  headers(c: GatewayCreds) {
    return { "x-client-id": c.keyId, "x-client-secret": c.secret, "x-api-version": CASHFREE_VERSION };
  },

  /** Checks the keys by reading a link that does not exist: Cashfree answers 404 for good keys and 401 for bad ones. */
  async check(c: GatewayCreds, f: FetchLike): Promise<void> {
    const r = await call(f, `${this.base(c.mode)}/links/proteus-credential-check`, { method: "GET", headers: this.headers(c) });
    if (r.status === 401 || r.status === 403) throw new HttpError(400, `Cashfree did not accept this app id and secret key for ${c.mode === "live" ? "production" : "the sandbox"}. Copy them again from Cashfree, Developers, API Keys.`);
    if (r.status >= 500) throw new HttpError(400, `Cashfree could not check the keys right now (HTTP ${r.status}). Try again.`);
  },

  /** A payment link on the seller's Cashfree account. Cashfree needs the buyer's phone number. */
  async createLink(c: GatewayCreds, input: LinkInput, f: FetchLike): Promise<GatewayLink> {
    if (!input.buyer.phone) throw new HttpError(400, "Add your phone number to pay by card or netbanking: the seller's payment page asks for it.");
    const body = {
      link_id: input.reference,
      link_amount: Number(fromPaise(input.amount)),
      link_currency: "INR",
      link_purpose: input.description.slice(0, 500),
      customer_details: { customer_phone: input.buyer.phone, ...(input.buyer.name ? { customer_name: input.buyer.name.slice(0, 100) } : {}), ...(input.buyer.email ? { customer_email: input.buyer.email } : {}) },
      link_partial_payments: false,
      link_notify: { send_sms: false, send_email: false },
      link_meta: { return_url: input.returnUrl },
      link_notes: { proteus_request: input.requestId },
    };
    const r = await call(f, `${this.base(c.mode)}/links`, { method: "POST", headers: this.headers(c), body });
    const id = r.body.link_id;
    const url = r.body.link_url;
    if (r.status >= 400 || typeof id !== "string" || typeof url !== "string") throw new HttpError(502, `Cashfree did not create the payment link${gatewayError(r.body) ? `: ${gatewayError(r.body)}` : "."}`);
    return { linkId: id, url };
  },

  /** x-webhook-signature: base64 HMAC-SHA256 of timestamp + raw body, keyed with the secret key. */
  verifyWebhook(rawBody: string, headers: Record<string, string | undefined>, c: GatewayCreds): boolean {
    const sig = header(headers, "x-webhook-signature");
    const ts = header(headers, "x-webhook-timestamp");
    if (!sig || !ts) return false;
    return safeEqual(sig, createHmac("sha256", c.secret).update(ts + rawBody).digest("base64"));
  },

  /** A PAYMENT_LINK_EVENT with link_status PAID, or null. */
  parsePaid(body: unknown, headers: Record<string, string | undefined>): PaidEvent | null {
    const b = (body ?? {}) as { type?: unknown; data?: Record<string, unknown> };
    if (b.type !== "PAYMENT_LINK_EVENT") return null;
    const d = b.data ?? {};
    if (typeof d.link_id !== "string" || d.link_status !== "PAID") return null;
    let amount: bigint;
    try {
      amount = toPaise(String(d.link_amount_paid ?? ""));
    } catch {
      return null;
    }
    if (amount <= 0n) return null;
    const order = d.order as { order_id?: unknown; transaction_id?: unknown } | undefined;
    const paymentId = typeof order?.transaction_id === "string" || typeof order?.transaction_id === "number" ? String(order.transaction_id) : typeof order?.order_id === "string" ? order.order_id : null;
    return { eventId: `cashfree:${d.link_id}:${header(headers, "x-webhook-timestamp") ?? "paid"}`, linkId: d.link_id, reference: d.link_id, amountPaid: amount, currency: String(d.link_currency ?? "INR"), paymentId };
  },
};

export const DRIVERS = { razorpay, cashfree } as const;

/** The mode a Cashfree connection runs in comes from the seller's choice; Razorpay's from its key id. */
export function gatewayMode(provider: GatewayProvider, keyId: string, chosen: unknown): GatewayMode {
  if (provider === "razorpay") {
    const m = razorpay.modeOfKey(keyId);
    if (!m) throw new HttpError(400, "A Razorpay key id starts with rzp_test_ or rzp_live_.");
    return m;
  }
  if (chosen !== "test" && chosen !== "live") throw new HttpError(400, "Choose sandbox (test) or production (live) for your Cashfree keys.");
  return chosen;
}
