/**
 * Direct orders: an agreed offer paid straight to the seller, in rupees (the seller's UPI ID, or its own Razorpay or
 * Cashfree account) or, for an overseas buyer, through the seller's own international collection account. Proteus
 * records the order, shows the buyer exactly what to pay and to whom, and keeps an audit trail of who said what; it never
 * receives, holds or moves the money.
 *
 * A payment request is "paid" only when the seller confirms it (after checking its bank or UPI app) or a gateway
 * webhook with a valid signature says the exact amount was paid. A buyer's reported UTR only marks it "reported".
 *
 * USDC offers are untouched: they are accepted with both signatures and funded into escrow as before (quotes.ts).
 */
import { filterBySearch, formatInr, formatUsd, reviveLocalPrice, usdcToInr, type FxRate } from "@proteus/domain";
import { HttpError } from "../../lib/http";
import { id, publicId as newPublicId } from "../../lib/ids";
import type { PaymentDeps } from "./deps";
import { DRIVERS } from "./gateways";
import { acceptedMethods, paymentsOf, type AcceptedMethods, type GatewayProvider } from "./methods";
import { credsOf, isProvider, loadOrg } from "./settings";
import type { EventRow, OrderRow, OrgRow, RequestRow } from "./store";
import { newPaymentReference, parseBuyerReference, upiLink } from "./upi";
import { PAID_VIA } from "../seller-api-rules";

export type OrderCurrency = "INR" | "USD";
export interface Actor {
  kind: "buyer" | "seller" | "api" | "gateway" | "system";
  /** A user id, an API key id or the gateway's name. */
  ref?: string | null;
}
export interface BuyerDetails {
  name: string;
  email?: string;
  phone?: string;
  company?: string;
}
interface Summary {
  product: string;
  tier: string;
  units: string;
  unitLabel: string;
}

/** "₹45,000" or "$485.55". Amounts are paise for INR and cents for USD. */
export function formatMinor(currency: string, amount: bigint): string {
  return currency === "INR" ? formatInr(amount) : formatUsd(amount * 10_000n);
}

/* ---------------------------------------------------------------- input */

export function parseCurrency(v: unknown): OrderCurrency {
  if (v === "INR" || v === "USD") return v;
  throw new HttpError(400, "currency must be INR (pay in rupees) or USD (pay from abroad)");
}

/** The buyer's name and how the seller reaches them. Name required; email or phone optional (a gateway may need one). */
export function parseBuyer(v: unknown): BuyerDetails {
  const b = (v ?? {}) as Record<string, unknown>;
  const s = (x: unknown) => (typeof x === "string" ? x.trim().replace(/\s+/g, " ") : "");
  const name = s(b.name);
  if (name.length < 2 || name.length > 80 || /[<>]/.test(name)) throw new HttpError(400, "Enter your name (2 to 80 characters) so the seller knows whose payment it is.");
  const out: BuyerDetails = { name };
  const email = s(b.email);
  if (email) {
    if (!/^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i.test(email)) throw new HttpError(400, "Enter a valid email address, or leave it empty.");
    out.email = email.toLowerCase();
  }
  const phone = s(b.phone).replace(/[\s()-]/g, "");
  if (phone) {
    if (!/^\+?\d{10,15}$/.test(phone)) throw new HttpError(400, "Enter a phone number with 10 to 15 digits (a + and country code is fine), or leave it empty.");
    out.phone = phone;
  }
  const company = s(b.company);
  if (company) {
    if (company.length > 100 || /[<>]/.test(company)) throw new HttpError(400, "Keep the company name under 100 characters.");
    out.company = company;
  }
  return out;
}

/**
 * What the buyer pays for an offer in `currency`, in minor units. Rupees: the offer's signed rupee total when it has
 * one, otherwise its USDC converted at the seller's rate and rounded to the rupee. Dollars: the USDC total rounded up
 * to the cent (1 USDC is 1 USD).
 */
export function orderTotal(currency: OrderCurrency, publicTerms: Record<string, unknown>, fx: FxRate | undefined): { total: bigint; usdcTotal: bigint; rate: FxRate | null } {
  const usdcTotal = BigInt(String(publicTerms.prepaidTotal ?? "0"));
  if (usdcTotal <= 0n) throw new HttpError(409, "This offer has no amount to pay.");
  if (currency === "USD") return { total: (usdcTotal + 9_999n) / 10_000n, usdcTotal, rate: null };
  const local = reviveLocalPrice(publicTerms.localPrice);
  if (local) return { total: local.stated ? local.total : ((local.total + 50n) / 100n) * 100n, usdcTotal, rate: local.rate };
  if (!fx) throw new HttpError(409, "The seller has not set a rupee rate yet, so this offer cannot be paid in rupees. Ask the seller.");
  const paise = usdcToInr(usdcTotal, fx);
  return { total: ((paise + 50n) / 100n) * 100n, usdcTotal, rate: fx };
}

/** The first amount asked: the whole order, or the seller's advance percent of it (rounded up). */
export function firstAmount(total: bigint, advancePct: number): { amount: bigint; kind: "full" | "advance" } {
  if (advancePct >= 100) return { amount: total, kind: "full" };
  const amount = (total * BigInt(advancePct) + 99n) / 100n;
  return amount >= total ? { amount: total, kind: "full" } : { amount, kind: "advance" };
}

/* ---------------------------------------------------------------- helpers */

const live = (r: RequestRow) => r.status !== "cancelled";
/** What the buyer paid toward the order, in the order's currency. A payment in another currency is never added to it. */
const paidSum = (o: Pick<OrderRow, "currency">, reqs: RequestRow[]) => reqs.filter((r) => r.status === "paid" && r.currency === o.currency).reduce((s, r) => s + r.amount, 0n);
const actorRef = (a: Actor) => (a.ref ? `${a.kind}:${a.ref}` : a.kind);

async function methodsFor(deps: PaymentDeps, org: OrgRow): Promise<AcceptedMethods> {
  const gws = await deps.store.gateways(org.id);
  return acceptedMethods(org, gws.map((g) => g.provider as GatewayProvider), deps.escrow);
}

function event(deps: PaymentDeps, o: Pick<OrderRow, "id" | "orgId">, actor: Actor, name: string, data: Record<string, unknown> | null, requestId?: string | null, dedupeKey?: string | null): EventRow {
  return { id: id("pev"), orgId: o.orgId, orderId: o.id, requestId: requestId ?? null, actor: actor.kind, actorRef: actor.ref ?? null, event: name, data, dedupeKey: dedupeKey ?? null, createdAt: deps.now() };
}

function newRequest(deps: PaymentDeps, o: Pick<OrderRow, "id" | "orgId">, seq: number, kind: string, currency: string, amount: bigint): RequestRow {
  const now = deps.now();
  return { id: id("preq"), orgId: o.orgId, orderId: o.id, seq, kind, currency, amount, reference: newPaymentReference(), status: "open", buyerRef: null, paidVia: null, gatewayProvider: null, gatewayLinkId: null, gatewayLinkUrl: null, gatewayPaymentId: null, confirmedBy: null, paidAt: null, createdAt: now, updatedAt: now };
}

/** Sets the order's status from its payments: paid in full, part paid or awaiting payment. A cancelled order stays so. */
async function settleStatus(deps: PaymentDeps, o: OrderRow): Promise<string> {
  if (o.status === "cancelled") return o.status;
  const paid = paidSum(o, await deps.store.requests(o.id));
  const status = paid >= o.total ? "paid" : paid > 0n ? "part_paid" : "awaiting_payment";
  if (status !== o.status) await deps.store.updateOrder(o.id, { status });
  return status;
}

const sellerLink = (deps: PaymentDeps, o: Pick<OrderRow, "id">) => `${deps.origin}/app/sell/orders/${o.id}`;
export const payPageOf = (deps: Pick<PaymentDeps, "origin">, o: Pick<OrderRow, "publicId">) => `${deps.origin}/pay/${o.publicId}`;

function notifyPayload(deps: PaymentDeps, o: OrderRow, extra: Record<string, unknown> = {}) {
  const s = o.summary as Summary;
  return { orderId: o.id, order: o.publicId, quoteId: o.quoteId, product: s.product, tier: s.tier, units: s.units, currency: o.currency, total: o.total.toString(), amountText: formatMinor(o.currency, o.total), link: sellerLink(deps, o), ...extra };
}

/* ---------------------------------------------------------------- the buyer's side */

/**
 * The buyer may still pay an order another way (the other currency, or USDC) only while nothing on it was reported or
 * paid and no gateway checkout was opened: a gateway link stays payable, so the same offer could be paid twice.
 */
function assertBuyerCanSwitch(reqs: RequestRow[]) {
  if (reqs.some((r) => r.status === "reported" || r.status === "paid")) throw new HttpError(409, "A payment on this offer was already reported or confirmed to the seller, so it cannot be paid another way.");
  if (reqs.some((r) => r.gatewayLinkId)) throw new HttpError(409, "You already started paying this offer on the seller's payment page, so it cannot be paid another way. Finish that payment, or ask the seller to cancel the order.");
}

/** The buyer pays an offer in USDC instead: its direct order, if any, is cancelled, unless the buyer already started paying it. */
export async function cancelDirectOrderForUsdc(deps: PaymentDeps, orgId: string, quoteId: string) {
  const direct = await deps.store.orderByQuote(quoteId);
  if (!direct || direct.status === "cancelled") return;
  assertBuyerCanSwitch(await deps.store.requests(direct.id));
  await cancelOrder(deps, orgId, direct.id, { kind: "system" }, { reason: "The buyer chose to pay in USDC instead." });
}

/** What a quote's page offers besides USDC: the methods the seller takes and the direct order already made, if any. */
export async function quotePaymentOptions(deps: PaymentDeps, orgId: string, quoteId: string) {
  const org = await loadOrg(deps, orgId);
  const methods = await methodsFor(deps, org);
  const order = await deps.store.orderByQuote(quoteId);
  return { methods, region: paymentsOf(org).region, order: order && order.status !== "cancelled" ? { id: order.publicId, currency: order.currency, status: order.status } : null };
}

/**
 * The buyer chooses to pay the seller directly for an agreed offer. Makes the order and its first payment request
 * (the whole amount, or the seller's advance), or returns the existing one. The buyer may switch between rupees and
 * dollars until a payment is reported or a gateway checkout link has been opened.
 */
export async function createDirectOrder(deps: PaymentDeps, quoteId: string, body: { currency?: unknown; buyer?: unknown }) {
  const q = await deps.store.quote(quoteId);
  if (!q) throw new HttpError(404, "offer not found");
  const currency = parseCurrency(body?.currency);
  const buyer = parseBuyer(body?.buyer);
  const existing = await deps.store.orderByQuote(quoteId);
  if (existing?.status === "cancelled") throw new HttpError(409, "The seller cancelled this order. Ask the seller's agent for a fresh offer.");
  if (existing && existing.currency === currency) return buyerOrderView(deps, existing.publicId);
  if (!existing) {
    if (q.status === "approval_required") throw new HttpError(409, "This offer is waiting for the seller's approval. You can pay once the seller approves it.");
    if (q.status === "declined") throw new HttpError(409, "The seller declined this offer. Ask the seller's agent for another one.");
    if (q.expiresAt.getTime() < deps.now().getTime() && q.status !== "accepted") throw new HttpError(409, "This offer has expired. Ask the seller's agent for a fresh offer.");
    if (await deps.store.quoteHasDeal(quoteId)) throw new HttpError(409, "This offer was already accepted for payment in USDC.");
  }
  const org = await loadOrg(deps, q.orgId);
  const methods = await methodsFor(deps, org);
  if (currency === "INR" && !methods.inr) throw new HttpError(409, "This seller does not take rupee payments yet.");
  if (currency === "USD" && !methods.international) throw new HttpError(409, "This seller has not set up payments from abroad yet.");
  const { total, usdcTotal, rate } = orderTotal(currency, q.publicTerms, currency === "INR" ? await deps.fx(org) : undefined);
  const pct = currency === "INR" ? paymentsOf(org).inr.advancePct ?? 100 : 100;
  const first = firstAmount(total, pct);
  const sealedBuyer = await deps.sealer.json(org.id, buyer);
  const now = deps.now();

  if (existing) {
    const reqs = await deps.store.requests(existing.id);
    assertBuyerCanSwitch(reqs);
    for (const r of reqs.filter((x) => x.status === "open")) await deps.store.updateRequest(r.id, ["open"], { status: "cancelled" });
    const seq = Math.max(0, ...reqs.map((r) => r.seq)) + 1;
    const req = newRequest(deps, existing, seq, first.kind, currency, first.amount);
    await deps.store.insertRequest(req);
    await deps.store.updateOrder(existing.id, { currency, total, rate, buyer: sealedBuyer, status: "awaiting_payment" });
    await deps.store.addEvent(event(deps, existing, { kind: "buyer" }, "currency_changed", { from: existing.currency, to: currency, total: total.toString(), amount: first.amount.toString() }, req.id));
    return buyerOrderView(deps, existing.publicId);
  }

  const pt = q.publicTerms;
  const summary: Summary = { product: String(pt.product ?? ""), tier: String(pt.tier ?? ""), units: String(pt.units ?? ""), unitLabel: String(pt.unitLabel ?? "") };
  const order: OrderRow = { id: id("ord"), publicId: newPublicId("pay"), orgId: org.id, quoteId, negotiationId: q.negotiationId, productId: q.productId, currency, total, usdcTotal, rate, buyer: sealedBuyer, summary, status: "awaiting_payment", createdAt: now, updatedAt: now };
  const req = newRequest(deps, order, 1, first.kind, currency, first.amount);
  try {
    await deps.store.createOrder(order, req, event(deps, order, { kind: "buyer" }, "order_created", { currency, total: total.toString(), amount: first.amount.toString(), kind: first.kind }, req.id));
  } catch (e) {
    // Two tabs at once: the other one made the order first. Answer with that order.
    const again = await deps.store.orderByQuote(quoteId);
    if (again) return buyerOrderView(deps, again.publicId);
    throw e;
  }
  await deps.notify(org.id, "order_created", `order_created:${order.id}`, notifyPayload(deps, order, { firstAmount: first.amount.toString(), firstAmountText: formatMinor(currency, first.amount), method: currency === "INR" ? "inr" : "international" }));
  return buyerOrderView(deps, order.publicId);
}

/** Buyer-visible audit entries, in words. Payment references stay sealed; the buyer sees only their last 4 characters. */
const BUYER_EVENTS: Record<string, (d: Record<string, unknown>) => string> = {
  order_created: () => "Order placed",
  currency_changed: (d) => `Switched to paying in ${d.to === "INR" ? "rupees" : "dollars"}`,
  payment_reported: (d) => `You reported paying (reference ending ${String(d.refLast4 ?? "")})`,
  report_rejected: (d) => `The seller could not find that payment${d.reason ? `: ${String(d.reason)}` : ""}`,
  payment_confirmed: (d) => `Payment confirmed${d.via ? ` (${String(d.via)})` : ""}`,
  balance_requested: () => "The seller asked for the balance",
  order_cancelled: (d) => `The seller cancelled the order${d.reason ? `: ${String(d.reason)}` : ""}`,
};

/** The pay page: what is owed, to whom, and how to pay it. Public by its unguessable id; no buyer contact details. */
export async function buyerOrderView(deps: PaymentDeps, publicId: string) {
  const o = await deps.store.orderByPublicId(publicId);
  if (!o) throw new HttpError(404, "order not found");
  const org = await loadOrg(deps, o.orgId);
  const methods = await methodsFor(deps, org);
  const p = paymentsOf(org);
  const reqs = (await deps.store.requests(o.id)).filter(live);
  const events = await deps.store.events(o.id);
  const paid = paidSum(o, reqs);
  const summary = o.summary as Summary;
  const brand = (org.brand ?? {}) as { logoUrl?: string; markUrl?: string };
  const open = (r: RequestRow) => o.status !== "cancelled" && (r.status === "open" || r.status === "reported");
  return {
    id: o.publicId,
    quoteId: o.quoteId,
    status: o.status,
    currency: o.currency,
    total: o.total.toString(),
    totalText: formatMinor(o.currency, o.total),
    paid: paid.toString(),
    paidText: formatMinor(o.currency, paid),
    due: (o.total > paid ? o.total - paid : 0n).toString(),
    seller: { name: org.name, slug: org.slug, logoUrl: brand.markUrl ?? brand.logoUrl ?? null },
    summary,
    createdAt: o.createdAt,
    requests: reqs.map((r) => {
      const lastRejection = [...events].reverse().find((e) => e.requestId === r.id && (e.event === "report_rejected" || e.event === "payment_reported"));
      return {
        id: r.id,
        seq: r.seq,
        kind: r.kind,
        amount: r.amount.toString(),
        amountText: formatMinor(r.currency, r.amount),
        reference: r.reference,
        status: r.status,
        paidVia: r.paidVia,
        paidAt: r.paidAt,
        upi: open(r) && r.currency === "INR" && methods.upi ? { link: upiLink({ vpa: p.inr.upiVpa!, name: p.inr.upiName ?? org.name, amount: r.amount, reference: r.reference, note: summary.product }), vpa: p.inr.upiVpa!, name: p.inr.upiName ?? org.name } : null,
        gateways: r.status === "open" && o.status !== "cancelled" && r.currency === "INR" ? methods.gateways : [],
        checkoutUrl: r.status === "open" && o.status !== "cancelled" ? r.gatewayLinkUrl : null,
        rejection: lastRejection?.event === "report_rejected" && r.status === "open" ? String((lastRejection.data as { reason?: unknown } | null)?.reason ?? "") : null,
      };
    }),
    international: o.currency === "USD" && methods.international ? { provider: p.international.provider ?? null, url: p.international.url ?? null, instructions: p.international.instructions ?? null } : null,
    timeline: events.filter((e) => BUYER_EVENTS[e.event]).map((e) => ({ event: e.event, at: e.createdAt, requestId: e.requestId, text: BUYER_EVENTS[e.event]!((e.data ?? {}) as Record<string, unknown>) })),
    note: `You pay ${org.name} directly${o.currency === "INR" ? " in rupees" : ""}. Proteus never receives or holds your money; the seller confirms it received your payment.`,
  };
}

async function requestOf(deps: PaymentDeps, o: OrderRow, requestId: string): Promise<RequestRow> {
  const r = (await deps.store.requests(o.id)).find((x) => x.id === requestId);
  if (!r) throw new HttpError(404, "payment request not found");
  return r;
}

/** The buyer says it paid and gives the reference its app shows (the UPI UTR). The seller still has to confirm it. */
export async function reportPayment(deps: PaymentDeps, publicId: string, requestId: string, body: { reference?: unknown }) {
  const o = await deps.store.orderByPublicId(publicId);
  if (!o) throw new HttpError(404, "order not found");
  if (o.status === "cancelled") throw new HttpError(409, "The seller cancelled this order.");
  const r = await requestOf(deps, o, requestId);
  if (r.status === "paid") throw new HttpError(409, "This payment is already confirmed.");
  if (r.status === "cancelled") throw new HttpError(409, "This payment request was replaced. Reload the page.");
  const ref = parseBuyerReference(body?.reference);
  const moved = await deps.store.updateRequest(r.id, ["open", "reported"], { status: "reported", buyerRef: await deps.sealer.text(o.orgId, ref) });
  if (!moved) throw new HttpError(409, "This payment changed meanwhile. Reload the page.");
  await deps.store.addEvent(event(deps, o, { kind: "buyer" }, "payment_reported", { refLast4: ref.slice(-4) }, r.id));
  await deps.notify(o.orgId, "payment_reported", `payment_reported:${r.id}:${ref.slice(-4)}`, notifyPayload(deps, o, { requestId: r.id, reference: r.reference, amount: r.amount.toString(), amountText: formatMinor(r.currency, r.amount) }));
  return buyerOrderView(deps, publicId);
}

/**
 * Opens a payment link on the seller's own Razorpay or Cashfree account for one payment request (card, UPI,
 * netbanking), and returns its URL. The same link is returned again until it is paid.
 */
export async function gatewayCheckout(deps: PaymentDeps, publicId: string, requestId: string, body: { provider?: unknown; phone?: unknown }) {
  const o = await deps.store.orderByPublicId(publicId);
  if (!o) throw new HttpError(404, "order not found");
  if (o.status === "cancelled") throw new HttpError(409, "The seller cancelled this order.");
  const r = await requestOf(deps, o, requestId);
  if (r.status !== "open") throw new HttpError(409, r.status === "paid" ? "This payment is already confirmed." : r.status === "reported" ? "You already reported paying this. Wait for the seller to confirm it." : "This payment request was replaced. Reload the page.");
  if (r.currency !== "INR") throw new HttpError(409, "Card and netbanking payments here are in rupees.");
  const provider = String(body?.provider ?? "");
  const org = await loadOrg(deps, o.orgId);
  const methods = await methodsFor(deps, org);
  if (!isProvider(provider) || !methods.gateways.includes(provider)) throw new HttpError(409, "This seller does not take payments through that gateway.");
  if (r.gatewayProvider === provider && r.gatewayLinkUrl) return { url: r.gatewayLinkUrl };
  const g = (await deps.store.gateways(o.orgId)).find((x) => x.provider === provider)!;
  const buyer = await deps.sealer.openJson<BuyerDetails>(o.orgId, o.buyer, { name: "" });
  const phone = body?.phone ? parseBuyer({ name: buyer.name || "Buyer", phone: body.phone }).phone : buyer.phone;
  const summary = o.summary as Summary;
  const link = await DRIVERS[provider].createLink(await credsOf(deps, g), {
    // Unique per attempt: a link whose answer was lost is never re-created under the same id.
    reference: `${r.reference}-${deps.now().getTime().toString(36)}`,
    amount: r.amount,
    description: `${summary.product}: ${summary.units} ${summary.unitLabel} (${r.reference})`,
    buyer: { name: buyer.name || undefined, email: buyer.email, phone },
    returnUrl: payPageOf(deps, o),
    requestId: r.id,
  }, deps.fetch);
  const saved = await deps.store.updateRequest(r.id, ["open"], { gatewayProvider: provider, gatewayLinkId: link.linkId, gatewayLinkUrl: link.url });
  if (!saved) throw new HttpError(409, "This payment changed meanwhile. Reload the page.");
  await deps.store.addEvent(event(deps, o, { kind: "system" }, "gateway_link_created", { provider }, r.id));
  return { url: link.url };
}

/**
 * A payment message from the seller's gateway. Applied only when its signature checks against this seller's
 * connection, it names a link Proteus made, and it paid exactly that amount in rupees; a retried message is applied
 * once. Answers 200 for messages it ignores, so the gateway does not retry them.
 */
export async function applyGatewayWebhook(deps: PaymentDeps, provider: string, token: string, rawBody: string, headers: Record<string, string | undefined>) {
  if (!isProvider(provider)) throw new HttpError(404, "unknown webhook");
  const g = await deps.store.gatewayByToken(token);
  if (!g || g.provider !== provider) throw new HttpError(404, "unknown webhook");
  const driver = DRIVERS[provider];
  if (!driver.verifyWebhook(rawBody, headers, await credsOf(deps, g))) throw new HttpError(401, "signature does not match");
  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    throw new HttpError(400, "body is not JSON");
  }
  const paid = driver.parsePaid(body, headers);
  if (!paid) return { ok: true, applied: false, reason: "not a payment event" };
  const r = await deps.store.requestByLink(provider, paid.linkId);
  if (!r || r.orgId !== g.orgId) return { ok: true, applied: false, reason: "not a Proteus payment link" };
  const o = (await deps.store.order(r.orgId, r.orderId))!;
  const via: Actor = { kind: "gateway", ref: provider };
  if (paid.currency.toUpperCase() !== "INR" || paid.amountPaid !== r.amount) {
    await deps.store.addEvent(event(deps, o, via, "gateway_amount_mismatch", { provider, paid: paid.amountPaid.toString(), currency: paid.currency, expected: r.amount.toString() }, r.id, `${paid.eventId}:mismatch`));
    return { ok: true, applied: false, reason: "amount does not match the request" };
  }
  if (r.status === "paid") return { ok: true, applied: false, reason: "already paid" };
  if (r.currency !== o.currency) {
    await deps.store.addEvent(event(deps, o, via, "gateway_other_currency", { provider, paymentId: paid.paymentId, paid: paid.amountPaid.toString(), currency: r.currency, orderCurrency: o.currency }, r.id, `${paid.eventId}:currency`));
    return { ok: true, applied: false, reason: "the order is now in another currency" };
  }
  if (!(await deps.store.addEvent(event(deps, o, via, "payment_confirmed", { via: provider, paymentId: paid.paymentId, amount: paid.amountPaid.toString() }, r.id, paid.eventId)))) return { ok: true, applied: false, reason: "already applied" };
  // Money arrived on the seller's account even if the order was cancelled meanwhile: record it, so the seller sees it.
  const moved = await deps.store.updateRequest(r.id, ["open", "reported", "cancelled"], { status: "paid", paidVia: provider, gatewayPaymentId: paid.paymentId, confirmedBy: actorRef(via), paidAt: deps.now() });
  if (!moved) return { ok: true, applied: false, reason: "already paid" };
  const status = await settleStatus(deps, o);
  await deps.notify(o.orgId, "payment_confirmed", `payment_confirmed:${r.id}`, notifyPayload(deps, o, { requestId: r.id, amount: r.amount.toString(), amountText: formatMinor(r.currency, r.amount), via: provider, orderStatus: status }));
  return { ok: true, applied: true };
}

/* ---------------------------------------------------------------- the seller's side */

export async function sellerOrders(deps: PaymentDeps, orgId: string, opts: { q?: string; limit?: number } = {}) {
  const cap = Math.min(Math.max(opts.limit ?? 100, 1), 200);
  const rows = await deps.store.orders(orgId, opts.q ? 2000 : cap);
  const out = [];
  for (const o of rows) {
    const buyer = await deps.sealer.openJson<BuyerDetails>(orgId, o.buyer, { name: "(unreadable)" });
    const reqs = (await deps.store.requests(o.id)).filter(live);
    const s = o.summary as Summary;
    out.push({ id: o.id, publicId: o.publicId, quoteId: o.quoteId, status: o.status, currency: o.currency, total: o.total.toString(), totalText: formatMinor(o.currency, o.total), paid: paidSum(o, reqs).toString(), buyerName: buyer.name, company: buyer.company ?? null, summary: s, needsAction: reqs.some((r) => r.status === "reported"), references: reqs.map((r) => r.reference), createdAt: o.createdAt, updatedAt: o.updatedAt });
  }
  const found = opts.q ? filterBySearch(out, opts.q, (r) => [r.publicId, r.buyerName, r.company, r.summary.product, r.summary.tier, r.status, ...r.references]) : out;
  return { orders: found.slice(0, cap) };
}

/** One order for its seller: buyer details, each payment request with the buyer's reported reference, the full audit trail. */
export async function sellerOrderView(deps: PaymentDeps, orgId: string, orderId: string) {
  const o = await deps.store.order(orgId, orderId);
  if (!o) throw new HttpError(404, "order not found");
  const buyer = await deps.sealer.openJson<BuyerDetails>(orgId, o.buyer, { name: "(unreadable)" });
  const reqs = await deps.store.requests(o.id);
  const events = await deps.store.events(o.id);
  const paid = paidSum(o, reqs);
  const requests = [];
  for (const r of reqs) {
    requests.push({
      id: r.id,
      seq: r.seq,
      kind: r.kind,
      currency: r.currency,
      amount: r.amount.toString(),
      amountText: formatMinor(r.currency, r.amount),
      reference: r.reference,
      status: r.status,
      buyerReference: r.buyerRef ? await deps.sealer.openText(orgId, r.buyerRef).catch(() => "(unreadable)") : null,
      paidVia: r.paidVia,
      gateway: r.gatewayProvider ? { provider: r.gatewayProvider, linkId: r.gatewayLinkId, paymentId: r.gatewayPaymentId } : null,
      confirmedBy: r.confirmedBy,
      paidAt: r.paidAt,
      createdAt: r.createdAt,
    });
  }
  const balanceDue = o.status === "part_paid" && !reqs.some((r) => r.status === "open" || r.status === "reported") ? o.total - paid : 0n;
  return {
    id: o.id,
    publicId: o.publicId,
    quoteId: o.quoteId,
    negotiationId: o.negotiationId,
    productId: o.productId,
    status: o.status,
    currency: o.currency,
    total: o.total.toString(),
    totalText: formatMinor(o.currency, o.total),
    paid: paid.toString(),
    paidText: formatMinor(o.currency, paid),
    usdcTotal: o.usdcTotal.toString(),
    rate: o.rate,
    summary: o.summary as Summary,
    buyer,
    payPage: payPageOf(deps, o),
    canRequestBalance: balanceDue > 0n,
    balanceDue: balanceDue.toString(),
    requests,
    audit: events.map((e) => ({ id: e.id, at: e.createdAt, actor: e.actor, actorRef: e.actorRef, event: e.event, requestId: e.requestId, data: e.data })),
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
  };
}

async function ownOrder(deps: PaymentDeps, orgId: string, orderId: string): Promise<OrderRow> {
  const o = await deps.store.order(orgId, orderId);
  if (!o) throw new HttpError(404, "order not found");
  return o;
}

const VIA = PAID_VIA;

/** The seller confirms it received a payment (checked in its bank, UPI app or gateway dashboard). */
export async function confirmPayment(deps: PaymentDeps, orgId: string, orderId: string, requestId: string, actor: Actor, body: { via?: unknown; note?: unknown } = {}) {
  const o = await ownOrder(deps, orgId, orderId);
  const r = await requestOf(deps, o, requestId);
  if (r.status === "paid") return sellerOrderView(deps, orgId, orderId);
  if (r.status === "cancelled" || o.status === "cancelled") throw new HttpError(409, "This payment request was cancelled.");
  const viaIn = body?.via === undefined || body.via === null || body.via === "" ? undefined : String(body.via);
  if (viaIn !== undefined && !(VIA as readonly string[]).includes(viaIn)) throw new HttpError(400, `via must be one of ${VIA.join(", ")}`);
  const via = viaIn ?? (r.currency === "INR" ? "upi" : "international");
  const note = typeof body?.note === "string" ? body.note.trim().slice(0, 300) : "";
  const moved = await deps.store.updateRequest(r.id, ["open", "reported"], { status: "paid", paidVia: via, confirmedBy: actorRef(actor), paidAt: deps.now() });
  if (!moved) return sellerOrderView(deps, orgId, orderId);
  await deps.store.addEvent(event(deps, o, actor, "payment_confirmed", { via, ...(note ? { note } : {}), amount: r.amount.toString() }, r.id));
  const status = await settleStatus(deps, o);
  await deps.notify(orgId, "payment_confirmed", `payment_confirmed:${r.id}`, notifyPayload(deps, o, { requestId: r.id, amount: r.amount.toString(), amountText: formatMinor(r.currency, r.amount), via, orderStatus: status }));
  return sellerOrderView(deps, orgId, orderId);
}

/** The seller could not find a payment the buyer reported: the request opens again and the buyer sees why. */
export async function rejectReport(deps: PaymentDeps, orgId: string, orderId: string, requestId: string, actor: Actor, body: { reason?: unknown } = {}) {
  const o = await ownOrder(deps, orgId, orderId);
  const r = await requestOf(deps, o, requestId);
  if (r.status !== "reported") throw new HttpError(409, "Only a payment the buyer reported can be sent back.");
  const reason = typeof body?.reason === "string" ? body.reason.trim().replace(/\s+/g, " ") : "";
  if (reason.length < 3 || reason.length > 300) throw new HttpError(400, "Tell the buyer why (3 to 300 characters), e.g. no payment with that reference reached the account.");
  const moved = await deps.store.updateRequest(r.id, ["reported"], { status: "open", buyerRef: null });
  if (!moved) throw new HttpError(409, "This payment changed meanwhile. Reload the page.");
  await deps.store.addEvent(event(deps, o, actor, "report_rejected", { reason }, r.id));
  return sellerOrderView(deps, orgId, orderId);
}

/** After the advance is paid, asks the buyer for the rest. The buyer pays it on the same pay page. */
export async function requestBalance(deps: PaymentDeps, orgId: string, orderId: string, actor: Actor) {
  const o = await ownOrder(deps, orgId, orderId);
  if (o.status !== "part_paid") throw new HttpError(409, o.status === "paid" ? "This order is paid in full." : "Ask for the balance once the advance is confirmed.");
  const reqs = await deps.store.requests(o.id);
  if (reqs.some((r) => r.status === "open" || r.status === "reported")) throw new HttpError(409, "A payment request on this order is still open.");
  const due = o.total - paidSum(o, reqs);
  if (due <= 0n) throw new HttpError(409, "Nothing is left to pay on this order.");
  const req = newRequest(deps, o, Math.max(0, ...reqs.map((r) => r.seq)) + 1, "balance", o.currency, due);
  await deps.store.insertRequest(req);
  await deps.store.addEvent(event(deps, o, actor, "balance_requested", { amount: due.toString() }, req.id));
  return sellerOrderView(deps, orgId, orderId);
}

/** Cancels an order nothing has been paid on yet. Once money arrived, the seller settles a refund with the buyer itself. */
export async function cancelOrder(deps: PaymentDeps, orgId: string, orderId: string, actor: Actor, body: { reason?: unknown } = {}) {
  const o = await ownOrder(deps, orgId, orderId);
  if (o.status === "cancelled") return sellerOrderView(deps, orgId, orderId);
  const reqs = await deps.store.requests(o.id);
  if (paidSum(o, reqs) > 0n) throw new HttpError(409, "Part of this order is already paid. Refund the buyer from your own account if needed; the order stays on record.");
  const reason = typeof body?.reason === "string" ? body.reason.trim().replace(/\s+/g, " ").slice(0, 300) : "";
  for (const r of reqs.filter((x) => x.status === "open" || x.status === "reported")) await deps.store.updateRequest(r.id, ["open", "reported"], { status: "cancelled" });
  await deps.store.updateOrder(o.id, { status: "cancelled" });
  await deps.store.addEvent(event(deps, o, actor, "order_cancelled", reason ? { reason } : null));
  return sellerOrderView(deps, orgId, orderId);
}
