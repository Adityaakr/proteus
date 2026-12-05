/**
 * Paying a seller directly: UPI requests to the seller's own UPI ID, the seller's own Razorpay or Cashfree account
 * (signed webhooks), overseas payments through the seller's own link, and USDC left exactly as it was for sellers from
 * before payment methods existed. Everything runs on the memory store with a fake fetch: no database, no gateway, and
 * no payment is ever placed.
 */
import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { FxRate } from "@proteus/domain";
import type { OrgPayments } from "../src/db/schema";
import { HttpError } from "../src/lib/http";
import type { PaymentDeps } from "../src/services/payments/deps";
import { cashfree, razorpay, type FetchLike, type GatewayCreds } from "../src/services/payments/gateways";
import { acceptedMethods, applyPaymentsPatch, defaultPayments, paymentsOf, parseUpiVpa } from "../src/services/payments/methods";
import { applyGatewayWebhook, buyerOrderView, cancelDirectOrderForUsdc, cancelOrder, confirmPayment, createDirectOrder, firstAmount, gatewayCheckout, rejectReport, reportPayment, requestBalance, sellerOrderView, sellerOrders } from "../src/services/payments/orders";
import { connectGateway, paymentSettingsView, savePaymentSettings } from "../src/services/payments/settings";
import { memoryPaymentStore, memorySealer, type OrgRow, type QuoteRow } from "../src/services/payments/store";
import { newPaymentReference, parseBuyerReference, parseUpiLink, upiLink } from "../src/services/payments/upi";
import { parseConfirmBody, parseNewProduct } from "../src/services/seller-api-rules";

const RATE: FxRate = { currency: "INR", perUsd: "92.68", asOf: "2026-11-20", kind: "fixed", source: "Seller's fixed rate" };
const UPI: OrgPayments = { region: "IN", inr: { enabled: true, upiVpa: "shoonya@okhdfcbank", upiName: "Shoonya Prints", advancePct: 100 }, usdc: { enabled: false }, international: { enabled: false } };

const org = (over: Partial<OrgRow> = {}): OrgRow => ({ id: "org_1", slug: "shoonya", name: "Shoonya Prints", brand: {}, payments: UPI, payeeAddress: null, ownerAddress: null, currency: { display: "INR", rate: { mode: "fixed", perUsd: "92.68", asOf: "2026-11-20" } }, ownerUserId: "usr_1", ...over });
const quote = (over: Partial<QuoteRow> = {}): QuoteRow => ({
  id: "q_1",
  orgId: "org_1",
  negotiationId: "neg_1",
  productId: "prd_1",
  status: "draft",
  expiresAt: new Date(Date.now() + 3600_000),
  publicTerms: { product: "Custom tees", tier: "Bulk", units: "70", unitLabel: "tee", prepaidTotal: "485550000", localPrice: { currency: "INR", unitPrice: "642.86", total: "45000.00", stated: true, rate: RATE } },
  ...over,
});

function setup(o: { org?: Partial<OrgRow>; quote?: Partial<QuoteRow>; network?: "testnet" | "mainnet"; fetch?: FetchLike; wallet?: string } = {}) {
  const notified: { event: string; key: string; payload: Record<string, unknown> }[] = [];
  const calls: { url: string; method: string; headers: Record<string, string>; body: unknown }[] = [];
  const store = memoryPaymentStore({ orgs: [org(o.org)], quotes: [quote(o.quote)], negotiations: [{ id: "neg_1", status: "open" }] });
  const fakeFetch: FetchLike = async (url, init) => {
    calls.push({ url, method: init.method, headers: init.headers, body: init.body ? JSON.parse(init.body) : undefined });
    if (o.fetch) return o.fetch(url, init);
    if (url.includes("razorpay.com") && init.method === "POST") return { status: 200, json: async () => ({ id: "plink_1", short_url: "https://rzp.io/i/abc" }) };
    if (url.includes("cashfree.com") && init.method === "POST") return { status: 200, json: async () => ({ link_id: JSON.parse(init.body!).link_id, link_url: "https://payments.cashfree.com/links/abc" }) };
    return { status: url.includes("cashfree.com") ? 404 : 200, json: async () => ({}) };
  };
  const deps: PaymentDeps = {
    store,
    sealer: memorySealer,
    notify: async (_orgId, event, key, payload) => void notified.push({ event, key, payload }),
    fetch: fakeFetch,
    now: () => new Date(),
    origin: "https://app.example",
    network: o.network ?? "testnet",
    escrow: true,
    fx: async () => RATE,
    primaryWallet: async () => o.wallet,
  };
  return { deps, store, notified, calls };
}

const status = async (p: Promise<unknown>) => {
  try {
    await p;
    return 200;
  } catch (e) {
    if (e instanceof HttpError) return e.status;
    throw e;
  }
};

/* ---------------------------------------------------------------- pure pieces */

describe("UPI payment requests", () => {
  it("builds a upi://pay link with the seller's UPI ID, the exact amount and the reference prefilled", () => {
    const link = upiLink({ vpa: "shoonya@okhdfcbank", name: "Shoonya Prints & Co", amount: 4_500_050n, reference: "PRT-7K3M9QX2", note: "Custom tees" });
    expect(link.startsWith("upi://pay?pa=shoonya%40okhdfcbank&pn=Shoonya%20Prints%20%26%20Co&am=45000.50&cu=INR&")).toBe(true);
    expect(parseUpiLink(link)).toEqual({ pa: "shoonya@okhdfcbank", pn: "Shoonya Prints & Co", am: "45000.50", cu: "INR", tn: "PRT-7K3M9QX2 Custom tees", tr: "PRT-7K3M9QX2" });
    expect(() => upiLink({ vpa: "a@b", name: "x", amount: 0n, reference: "PRT-1" })).toThrow(HttpError);
  });

  it("checks UPI IDs and payment references, and makes unambiguous references", () => {
    expect(parseUpiVpa(" Shoonya.Prints@OKHDFCBANK ")).toBe("shoonya.prints@okhdfcbank");
    for (const bad of ["shoonya", "@okhdfc", "a@1bank", "sh oonya@ybl", ""]) expect(() => parseUpiVpa(bad), bad).toThrow(HttpError);
    expect(parseBuyerReference(" 4123 4567 8901 ")).toBe("412345678901");
    expect(() => parseBuyerReference("12")).toThrow(HttpError);
    expect(() => parseBuyerReference("<script>")).toThrow(HttpError);
    for (let i = 0; i < 50; i++) expect(newPaymentReference()).toMatch(/^PRT-[A-HJ-NP-Z2-9]{8}$/);
  });

  it("splits an advance and rounds it up, never above the total", () => {
    expect(firstAmount(4_500_000n, 100)).toEqual({ amount: 4_500_000n, kind: "full" });
    expect(firstAmount(4_500_001n, 30)).toEqual({ amount: 1_350_001n, kind: "advance" });
  });
});

describe("payment methods", () => {
  it("a seller from before payment methods existed takes USDC only, exactly as before", () => {
    const legacy = { payments: null, payeeAddress: "0x1111111111111111111111111111111111111111" };
    expect(paymentsOf(legacy)).toMatchObject({ inr: { enabled: false }, usdc: { enabled: true }, international: { enabled: false } });
    expect(acceptedMethods(legacy, [], true)).toMatchObject({ inr: false, usdc: true, international: false, usdcReason: null });
  });

  it("an Indian business takes rupees by default, payable once a UPI ID or gateway is set; USDC needs a payout wallet", () => {
    const fresh = { payments: defaultPayments("IN"), payeeAddress: null };
    expect(acceptedMethods(fresh, [], true)).toMatchObject({ inr: false, usdc: false });
    expect(acceptedMethods(fresh, ["razorpay"], true)).toMatchObject({ inr: true, upi: false, gateways: ["razorpay"] });
    expect(acceptedMethods({ payments: UPI, payeeAddress: null }, [], true)).toMatchObject({ inr: true, upi: true, usdc: false });
    const both = { payments: { ...UPI, usdc: { enabled: true } }, payeeAddress: null };
    expect(acceptedMethods(both, [], true).usdcReason).toMatch(/not finished setting up USDC/);
    expect(acceptedMethods(defaultPayments("GLOBAL") && { payments: defaultPayments("GLOBAL"), payeeAddress: "0x1" }, [], true)).toMatchObject({ usdc: true, inr: false });
  });

  it("refuses settings that leave buyers nowhere to pay", () => {
    expect(() => applyPaymentsPatch(defaultPayments("IN"), { inr: { enabled: true } }, { gateways: [] })).toThrow(/UPI ID, or connect Razorpay/);
    expect(() => applyPaymentsPatch(UPI, { inr: { enabled: false } }, { gateways: [] })).toThrow(/at least one way/);
    expect(() => applyPaymentsPatch(UPI, { international: { enabled: true } }, { gateways: [] })).toThrow(/link or the instructions/);
    expect(() => applyPaymentsPatch(UPI, { international: { enabled: true, url: "http://pay.example" } }, { gateways: [] })).toThrow(/https/);
    expect(applyPaymentsPatch(UPI, { international: { enabled: true, provider: "skydo", url: "https://pay.skydo.com/shoonya" }, inr: { advancePct: 30 } }, { gateways: [] })).toMatchObject({ inr: { advancePct: 30 }, international: { enabled: true, provider: "skydo", url: "https://pay.skydo.com/shoonya" } });
  });
});

describe("gateway webhook signatures", () => {
  const creds: GatewayCreds = { provider: "razorpay", mode: "test", keyId: "rzp_test_ABCDEFGH1234", secret: "key_secret_1", webhookSecret: "hook_secret_1" };

  it("Razorpay: hex HMAC-SHA256 of the raw body with the seller's webhook secret", () => {
    const raw = JSON.stringify({ event: "payment_link.paid", payload: { payment_link: { entity: { id: "plink_1", status: "paid", amount_paid: 4_500_000, currency: "INR", reference_id: "PRT-1" } }, payment: { entity: { id: "pay_1", amount: 4_500_000, currency: "INR" } } } });
    const sig = createHmac("sha256", "hook_secret_1").update(raw).digest("hex");
    expect(razorpay.verifyWebhook(raw, { "x-razorpay-signature": sig }, creds)).toBe(true);
    expect(razorpay.verifyWebhook(raw.replace("4500000", "4500001"), { "x-razorpay-signature": sig }, creds)).toBe(false);
    expect(razorpay.verifyWebhook(raw, { "x-razorpay-signature": sig }, { ...creds, webhookSecret: "other" })).toBe(false);
    expect(razorpay.verifyWebhook(raw, {}, creds)).toBe(false);
    expect(razorpay.verifyWebhook(raw, { "x-razorpay-signature": sig }, { ...creds, webhookSecret: null })).toBe(false);
    expect(razorpay.parsePaid(JSON.parse(raw), { "x-razorpay-event-id": "evt_1" })).toEqual({ eventId: "razorpay:evt_1", linkId: "plink_1", reference: "PRT-1", amountPaid: 4_500_000n, currency: "INR", paymentId: "pay_1" });
    expect(razorpay.parsePaid({ event: "payment_link.cancelled" }, {})).toBeNull();
    expect(razorpay.modeOfKey("rzp_live_ABCDEFGH1234")).toBe("live");
    expect(razorpay.modeOfKey("sk_live_abc")).toBeNull();
  });

  it("Cashfree: base64 HMAC-SHA256 of timestamp + raw body with the seller's secret key", () => {
    const cf: GatewayCreds = { provider: "cashfree", mode: "test", keyId: "TEST1234", secret: "cf_secret_1" };
    const raw = JSON.stringify({ type: "PAYMENT_LINK_EVENT", data: { link_id: "PRT-1-x", link_status: "PAID", link_amount_paid: 45000, link_currency: "INR", order: { transaction_id: 99 } } });
    const ts = "1733400000";
    const sig = createHmac("sha256", "cf_secret_1").update(ts + raw).digest("base64");
    expect(cashfree.verifyWebhook(raw, { "x-webhook-signature": sig, "x-webhook-timestamp": ts }, cf)).toBe(true);
    expect(cashfree.verifyWebhook(raw, { "x-webhook-signature": sig, "x-webhook-timestamp": "1733400001" }, cf)).toBe(false);
    expect(cashfree.verifyWebhook(raw, { "x-webhook-signature": sig }, cf)).toBe(false);
    expect(cashfree.parsePaid(JSON.parse(raw), { "x-webhook-timestamp": ts })).toMatchObject({ linkId: "PRT-1-x", amountPaid: 4_500_000n, currency: "INR", paymentId: "99" });
  });
});

/* ---------------------------------------------------------------- rupees by UPI */

describe("a rupee order paid by UPI", () => {
  it("asks for the offer's rupee total on the seller's UPI ID, takes the buyer's UTR, and is paid only when the seller confirms", async () => {
    const { deps, store, notified } = setup();
    const view = await createDirectOrder(deps, "q_1", { currency: "INR", buyer: { name: "Asha Rao", phone: "+91 98765 43210", email: "Asha@Example.com" } });
    expect(view).toMatchObject({ status: "awaiting_payment", currency: "INR", total: "4500000", totalText: "₹45,000", seller: { name: "Shoonya Prints" }, summary: { product: "Custom tees", units: "70" } });
    const [req] = view.requests;
    expect(req).toMatchObject({ kind: "full", amount: "4500000", status: "open", gateways: [] });
    expect(parseUpiLink(req!.upi!.link)).toMatchObject({ pa: "shoonya@okhdfcbank", pn: "Shoonya Prints", am: "45000.00", cu: "INR", tr: req!.reference });
    // The pay page is public by its id: it never shows the buyer's contact details.
    expect(JSON.stringify(view)).not.toMatch(/98765|asha@example/i);
    // Buyer details are sealed at rest; the negotiation is closed like an accepted USDC deal.
    expect(JSON.stringify(store.data.orders[0]!.buyer)).not.toMatch(/Asha|98765/);
    expect(store.data.negotiations[0]!.status).toBe("accepted");
    expect(notified.map((n) => n.event)).toEqual(["order_created"]);
    expect(notified[0]!.payload).toMatchObject({ currency: "INR", total: "4500000", amountText: "₹45,000", link: `https://app.example/app/sell/orders/${store.data.orders[0]!.id}` });

    // Asking again (another tab, a retry) returns the same order.
    const again = await createDirectOrder(deps, "q_1", { currency: "INR", buyer: { name: "Asha Rao" } });
    expect(again.id).toBe(view.id);
    expect(store.data.orders).toHaveLength(1);

    // The buyer reports the UTR: reported, not paid.
    const reported = await reportPayment(deps, view.id, req!.id, { reference: "4123 4567 8901" });
    expect(reported.requests[0]).toMatchObject({ status: "reported" });
    expect(reported.status).toBe("awaiting_payment");
    expect(store.data.requests[0]!.buyerRef).toMatch(/^sealed:/);
    expect(notified.at(-1)).toMatchObject({ event: "payment_reported" });

    // The seller sees the UTR and confirms it.
    const seller = await sellerOrderView(deps, "org_1", store.data.orders[0]!.id);
    expect(seller.buyer).toEqual({ name: "Asha Rao", phone: "+919876543210", email: "asha@example.com" });
    expect(seller.requests[0]).toMatchObject({ buyerReference: "412345678901", status: "reported" });
    const paid = await confirmPayment(deps, "org_1", seller.id, req!.id, { kind: "seller", ref: "usr_1" });
    expect(paid).toMatchObject({ status: "paid", paidText: "₹45,000" });
    expect(paid.requests[0]).toMatchObject({ status: "paid", paidVia: "upi", confirmedBy: "seller:usr_1" });
    expect(paid.audit.map((e) => [e.actor, e.event])).toEqual([["buyer", "order_created"], ["buyer", "payment_reported"], ["seller", "payment_confirmed"]]);
    expect(notified.at(-1)).toMatchObject({ event: "payment_confirmed", payload: { orderStatus: "paid", via: "upi" } });
    // Confirming twice changes nothing.
    await confirmPayment(deps, "org_1", seller.id, req!.id, { kind: "seller", ref: "usr_1" });
    expect(store.data.events.filter((e) => e.event === "payment_confirmed")).toHaveLength(1);
    expect((await buyerOrderView(deps, view.id)).timeline.map((t) => t.text)).toEqual(["Order placed", "You reported paying (reference ending 8901)", "Payment confirmed (upi)"]);
  });

  it("sends a wrong reference back to the buyer with the seller's reason", async () => {
    const { deps, store } = setup();
    const view = await createDirectOrder(deps, "q_1", { currency: "INR", buyer: { name: "Asha Rao" } });
    const rid = view.requests[0]!.id;
    await reportPayment(deps, view.id, rid, { reference: "412345678901" });
    expect(await status(rejectReport(deps, "org_1", store.data.orders[0]!.id, rid, { kind: "seller" }, { reason: "" }))).toBe(400);
    await rejectReport(deps, "org_1", store.data.orders[0]!.id, rid, { kind: "seller" }, { reason: "No payment with that UTR reached the account" });
    const back = await buyerOrderView(deps, view.id);
    expect(back.requests[0]).toMatchObject({ status: "open", rejection: "No payment with that UTR reached the account" });
    expect(store.data.requests[0]!.buyerRef).toBeNull();
  });

  it("takes an advance first, then the balance the seller asks for", async () => {
    const { deps, store } = setup({ org: { payments: { ...UPI, inr: { ...UPI.inr, advancePct: 30 } } } });
    const view = await createDirectOrder(deps, "q_1", { currency: "INR", buyer: { name: "Asha Rao" } });
    expect(view.requests).toHaveLength(1);
    expect(view.requests[0]).toMatchObject({ kind: "advance", amount: "1350000", amountText: "₹13,500" });
    const orderId = store.data.orders[0]!.id;
    expect(await status(requestBalance(deps, "org_1", orderId, { kind: "seller" }))).toBe(409);
    const part = await confirmPayment(deps, "org_1", orderId, view.requests[0]!.id, { kind: "seller" }, { via: "bank" });
    expect(part).toMatchObject({ status: "part_paid", canRequestBalance: true, balanceDue: "3150000" });
    const asked = await requestBalance(deps, "org_1", orderId, { kind: "seller" });
    expect(asked.requests.map((r) => [r.kind, r.amount, r.status])).toEqual([["advance", "1350000", "paid"], ["balance", "3150000", "open"]]);
    expect((await buyerOrderView(deps, view.id)).requests[1]!.upi).not.toBeNull();
    const done = await confirmPayment(deps, "org_1", orderId, asked.requests[1]!.id, { kind: "api", ref: "key_1" }, parseConfirmBody({ via: "upi" }));
    expect(done).toMatchObject({ status: "paid", paid: "4500000" });
    expect(done.requests[1]!.confirmedBy).toBe("api:key_1");
  });

  it("lets the buyer switch currency until a payment is reported, and the seller cancel an unpaid order", async () => {
    const { deps, store } = setup({ org: { payments: { ...UPI, international: { enabled: true, provider: "skydo", url: "https://pay.skydo.com/shoonya" } } } });
    const inr = await createDirectOrder(deps, "q_1", { currency: "INR", buyer: { name: "Asha Rao" } });
    const usd = await createDirectOrder(deps, "q_1", { currency: "USD", buyer: { name: "Asha Rao" } });
    expect(usd).toMatchObject({ id: inr.id, currency: "USD", total: "48555", totalText: "$485.55", international: { provider: "skydo", url: "https://pay.skydo.com/shoonya" } });
    expect(usd.requests).toHaveLength(1);
    expect(usd.requests[0]).toMatchObject({ upi: null, amount: "48555" });
    await reportPayment(deps, usd.id, usd.requests[0]!.id, { reference: "SKY12345678" });
    expect(await status(createDirectOrder(deps, "q_1", { currency: "INR", buyer: { name: "Asha Rao" } }))).toBe(409);
    const cancelled = await cancelOrder(deps, "org_1", store.data.orders[0]!.id, { kind: "seller" }, { reason: "Out of stock" });
    expect(cancelled.status).toBe("cancelled");
    expect((await buyerOrderView(deps, usd.id)).timeline.at(-1)!.text).toBe("The seller cancelled the order: Out of stock");
    expect(await status(reportPayment(deps, usd.id, usd.requests[0]!.id, { reference: "SKY12345678" }))).toBe(409);
  });

  it("refuses offers that cannot be paid directly", async () => {
    expect(await status(createDirectOrder(setup({ quote: { status: "approval_required" } }).deps, "q_1", { currency: "INR", buyer: { name: "Asha" } }))).toBe(409);
    expect(await status(createDirectOrder(setup({ quote: { expiresAt: new Date(Date.now() - 1000) } }).deps, "q_1", { currency: "INR", buyer: { name: "Asha" } }))).toBe(409);
    expect(await status(createDirectOrder(setup().deps, "q_1", { currency: "USD", buyer: { name: "Asha" } }))).toBe(409);
    expect(await status(createDirectOrder(setup().deps, "q_1", { currency: "INR", buyer: { name: "" } }))).toBe(400);
    expect(await status(createDirectOrder(setup().deps, "q_nope", { currency: "INR", buyer: { name: "Asha" } }))).toBe(404);
    const withDeal = setup();
    withDeal.store.data.deals.push({ quoteId: "q_1" });
    expect(await status(createDirectOrder(withDeal.deps, "q_1", { currency: "INR", buyer: { name: "Asha" } }))).toBe(409);
  });

  it("converts a USDC-only offer to rupees at the seller's rate, rounded to the rupee", async () => {
    const { deps } = setup({ quote: { publicTerms: { product: "Custom tees", tier: "Bulk", units: "70", unitLabel: "tee", prepaidTotal: "485550000" } } });
    const view = await createDirectOrder(deps, "q_1", { currency: "INR", buyer: { name: "Asha Rao" } });
    // 485.55 USDC x 92.68 = ₹45,000.77, asked as ₹45,001.
    expect(view.totalText).toBe("₹45,001");
  });
});

/* ---------------------------------------------------------------- the seller's own gateway */

describe("the seller's own Razorpay account", () => {
  async function connected() {
    const s = setup({ org: { payments: { ...UPI, inr: { enabled: true, advancePct: 100 } } } });
    await connectGateway(s.deps, "org_1", "razorpay", { keyId: "rzp_test_ABCDEFGH1234", secret: "key_secret_1", webhookSecret: "hook_secret_1" });
    return s;
  }

  it("keeps the keys sealed, never shows them, and takes only test keys on the test site", async () => {
    const { deps, store, calls } = await connected();
    expect(calls[0]).toMatchObject({ url: "https://api.razorpay.com/v1/payment_links?count=1", method: "GET" });
    const g = store.data.gateways[0]!;
    expect(g.secretEnc).toMatch(/^sealed:org_1:/);
    expect(JSON.stringify(store.data.gateways)).not.toMatch(/key_secret_1|hook_secret_1/);
    const view = await paymentSettingsView(deps, "org_1");
    expect(JSON.stringify(view)).not.toMatch(/key_secret_1|hook_secret_1/);
    expect(view.gateways[0]).toMatchObject({ provider: "razorpay", mode: "test", webhookUrl: `https://app.example/api/payments/webhooks/razorpay/${g.webhookToken}`, webhookSecretSet: true });
    expect(view.accepted).toMatchObject({ inr: true, upi: false, gateways: ["razorpay"] });
    expect(await status(connectGateway(deps, "org_1", "razorpay", { keyId: "rzp_live_ABCDEFGH1234", secret: "key_secret_1", webhookSecret: "hook_secret_1" }))).toBe(400);
    expect(await status(connectGateway(setup({ network: "mainnet" }).deps, "org_1", "razorpay", { keyId: "rzp_test_ABCDEFGH1234", secret: "key_secret_1", webhookSecret: "hook_secret_1" }))).toBe(400);
    expect(await status(connectGateway(setup({ fetch: async () => ({ status: 401, json: async () => ({}) }) }).deps, "org_1", "razorpay", { keyId: "rzp_test_ABCDEFGH1234", secret: "wrong_secret", webhookSecret: "hook_secret_1" }))).toBe(400);
  });

  it("opens a payment link for the exact amount and marks it paid from a signed webhook, once", async () => {
    const { deps, store, calls, notified } = await connected();
    const view = await createDirectOrder(deps, "q_1", { currency: "INR", buyer: { name: "Asha Rao", email: "asha@example.com" } });
    expect(view.requests[0]!.gateways).toEqual(["razorpay"]);
    const { url } = await gatewayCheckout(deps, view.id, view.requests[0]!.id, { provider: "razorpay" });
    expect(url).toBe("https://rzp.io/i/abc");
    const create = calls.at(-1)!;
    expect(create).toMatchObject({ url: "https://api.razorpay.com/v1/payment_links", method: "POST", body: { amount: 4_500_000, currency: "INR", accept_partial: false, customer: { name: "Asha Rao", email: "asha@example.com" }, callback_url: `https://app.example/pay/${view.id}` } });
    expect(create.headers.authorization).toBe(`Basic ${Buffer.from("rzp_test_ABCDEFGH1234:key_secret_1").toString("base64")}`);
    // The same link again until it is paid.
    expect((await gatewayCheckout(deps, view.id, view.requests[0]!.id, { provider: "razorpay" })).url).toBe(url);
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(1);

    const token = store.data.gateways[0]!.webhookToken;
    const send = (amount: number, secret = "hook_secret_1", eventId = "evt_1") => {
      const raw = JSON.stringify({ event: "payment_link.paid", payload: { payment_link: { entity: { id: "plink_1", status: "paid", amount_paid: amount, currency: "INR" } }, payment: { entity: { id: "pay_1", amount, currency: "INR" } } } });
      return applyGatewayWebhook(deps, "razorpay", token, raw, { "x-razorpay-signature": createHmac("sha256", secret).update(raw).digest("hex"), "x-razorpay-event-id": eventId });
    };
    expect(await status(send(4_500_000, "forged"))).toBe(401);
    expect(await status(applyGatewayWebhook(deps, "razorpay", "nope", "{}", {}))).toBe(404);
    expect(await send(4_000_000, "hook_secret_1", "evt_0")).toMatchObject({ applied: false, reason: "amount does not match the request" });
    expect((await buyerOrderView(deps, view.id)).status).toBe("awaiting_payment");
    expect(await send(4_500_000)).toMatchObject({ applied: true });
    expect(await send(4_500_000)).toMatchObject({ applied: false });
    const after = await sellerOrderView(deps, "org_1", store.data.orders[0]!.id);
    expect(after).toMatchObject({ status: "paid" });
    expect(after.requests[0]).toMatchObject({ status: "paid", paidVia: "razorpay", confirmedBy: "gateway:razorpay", gateway: { provider: "razorpay", linkId: "plink_1", paymentId: "pay_1" } });
    expect(notified.filter((n) => n.event === "payment_confirmed")).toHaveLength(1);
    expect(after.audit.map((e) => e.event)).toEqual(["order_created", "gateway_link_created", "gateway_amount_mismatch", "payment_confirmed"]);
  });

  it("keeps the currency once a payment link is open, and never counts a rupee payment toward a dollar order", async () => {
    const s = setup({ org: { payments: { ...UPI, inr: { enabled: true, advancePct: 100 }, international: { enabled: true, provider: "skydo", url: "https://pay.skydo.com/shoonya" } } } });
    await connectGateway(s.deps, "org_1", "razorpay", { keyId: "rzp_test_ABCDEFGH1234", secret: "key_secret_1", webhookSecret: "hook_secret_1" });
    const view = await createDirectOrder(s.deps, "q_1", { currency: "INR", buyer: { name: "Asha Rao" } });
    await gatewayCheckout(s.deps, view.id, view.requests[0]!.id, { provider: "razorpay" });
    expect(await status(createDirectOrder(s.deps, "q_1", { currency: "USD", buyer: { name: "Asha Rao" } }))).toBe(409);
    expect((await buyerOrderView(s.deps, view.id)).currency).toBe("INR");

    // An order switched to dollars before this rule existed, with its rupee link still payable at Razorpay.
    const o = s.store.data.orders[0]!;
    Object.assign(o, { currency: "USD", total: 48_555n });
    Object.assign(s.store.data.requests[0]!, { status: "cancelled" });
    const raw = JSON.stringify({ event: "payment_link.paid", payload: { payment_link: { entity: { id: "plink_1", status: "paid", amount_paid: 4_500_000, currency: "INR" } }, payment: { entity: { id: "pay_1", amount: 4_500_000, currency: "INR" } } } });
    const res = await applyGatewayWebhook(s.deps, "razorpay", s.store.data.gateways[0]!.webhookToken, raw, { "x-razorpay-signature": createHmac("sha256", "hook_secret_1").update(raw).digest("hex"), "x-razorpay-event-id": "evt_9" });
    expect(res).toMatchObject({ applied: false });
    const after = await sellerOrderView(s.deps, "org_1", o.id);
    expect(after).toMatchObject({ status: "awaiting_payment", currency: "USD", paid: "0" });
    expect(after.audit.map((e) => e.event)).toContain("gateway_other_currency");
    expect((await buyerOrderView(s.deps, view.id)).status).toBe("awaiting_payment");

    // A rupee request already marked paid on a dollar order is not added to the dollar total either.
    Object.assign(s.store.data.requests[0]!, { status: "paid" });
    expect(await sellerOrderView(s.deps, "org_1", o.id)).toMatchObject({ paid: "0" });
    expect((await sellerOrders(s.deps, "org_1")).orders[0]).toMatchObject({ paid: "0" });
  });

  it("an offer whose gateway checkout is open cannot be paid in USDC instead; one with no checkout yet can", async () => {
    const s = await connected();
    const view = await createDirectOrder(s.deps, "q_1", { currency: "INR", buyer: { name: "Asha Rao" } });
    await gatewayCheckout(s.deps, view.id, view.requests[0]!.id, { provider: "razorpay" });
    expect(await status(cancelDirectOrderForUsdc(s.deps, "org_1", "q_1"))).toBe(409);
    expect(s.store.data.orders[0]).toMatchObject({ status: "awaiting_payment", currency: "INR" });
    expect(s.store.data.requests[0]).toMatchObject({ status: "open" });

    const fresh = setup();
    await createDirectOrder(fresh.deps, "q_1", { currency: "INR", buyer: { name: "Asha Rao" } });
    await cancelDirectOrderForUsdc(fresh.deps, "org_1", "q_1");
    expect(fresh.store.data.orders[0]).toMatchObject({ status: "cancelled" });
  });

  it("Cashfree links need the buyer's phone and use the sandbox on the test site", async () => {
    const s = setup({ org: { payments: { ...UPI, inr: { enabled: true, advancePct: 100 } } } });
    await connectGateway(s.deps, "org_1", "cashfree", { keyId: "TEST10293847", secret: "cfsk_secret_1", mode: "test" });
    expect(s.calls[0]!.url).toBe("https://sandbox.cashfree.com/pg/links/proteus-credential-check");
    const view = await createDirectOrder(s.deps, "q_1", { currency: "INR", buyer: { name: "Asha Rao" } });
    expect(await status(gatewayCheckout(s.deps, view.id, view.requests[0]!.id, { provider: "cashfree" }))).toBe(400);
    const { url } = await gatewayCheckout(s.deps, view.id, view.requests[0]!.id, { provider: "cashfree", phone: "9876543210" });
    expect(url).toBe("https://payments.cashfree.com/links/abc");
    expect(s.calls.at(-1)).toMatchObject({ url: "https://sandbox.cashfree.com/pg/links", body: { link_amount: 45000, link_currency: "INR", customer_details: { customer_phone: "9876543210" } }, headers: { "x-client-id": "TEST10293847", "x-api-version": "2023-08-01" } });
  });
});

/* ---------------------------------------------------------------- settings and USDC */

describe("payment settings", () => {
  it("turning USDC on uses the owner's wallet, and asks for one when there is none", async () => {
    const none = setup();
    const err = await savePaymentSettings(none.deps, "org_1", "usr_1", { usdc: { enabled: true } }).catch((e: HttpError) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect((err as HttpError).details).toMatchObject({ code: "wallet_required" });
    const withWallet = setup({ wallet: "0xabcabcabcabcabcabcabcabcabcabcabcabcabca" });
    const view = await savePaymentSettings(withWallet.deps, "org_1", "usr_1", { usdc: { enabled: true } });
    expect(view).toMatchObject({ payee: "0xabcabcabcabcabcabcabcabcabcabcabcabcabca", accepted: { usdc: true, inr: true } });
    expect(withWallet.store.data.orgs[0]).toMatchObject({ ownerAddress: "0xabcabcabcabcabcabcabcabcabcabcabcabcabca" });
  });

  it("a new seller with no wallet yet can save a UPI ID and take rupees; only turning USDC on asks for a wallet", async () => {
    // A fresh email sign-up: default settings (USDC on, rupees on without a UPI ID), no payout wallet.
    const s = setup({ org: { payments: defaultPayments("IN") } });
    const view = await savePaymentSettings(s.deps, "org_1", "usr_1", { inr: { upiVpa: "shoonya@okhdfcbank", upiName: "Shoonya Prints" } });
    expect(view).toMatchObject({ payee: null, accepted: { inr: true, upi: true, usdc: false } });
    expect(s.store.data.orgs[0]!.payments).toMatchObject({ inr: { enabled: true, upiVpa: "shoonya@okhdfcbank" } });
    expect(await status(savePaymentSettings(s.deps, "org_1", "usr_1", { usdc: { enabled: true } }))).toBe(409);
  });

  it("a USDC seller from before keeps its USDC deals and is never offered a rupee order", async () => {
    const { deps } = setup({ org: { payments: null, payeeAddress: "0x1111111111111111111111111111111111111111" } });
    expect((await paymentSettingsView(deps, "org_1")).accepted).toMatchObject({ usdc: true, inr: false, international: false });
    expect(await status(createDirectOrder(deps, "q_1", { currency: "INR", buyer: { name: "Asha" } }))).toBe(409);
    expect(await status(createDirectOrder(deps, "q_1", { currency: "USD", buyer: { name: "Asha" } }))).toBe(409);
  });

  it("lists and searches the seller's orders", async () => {
    const { deps } = setup();
    await createDirectOrder(deps, "q_1", { currency: "INR", buyer: { name: "Asha Rao", company: "Demo Events" } });
    expect((await sellerOrders(deps, "org_1")).orders).toMatchObject([{ buyerName: "Asha Rao", company: "Demo Events", totalText: "₹45,000", needsAction: false }]);
    expect((await sellerOrders(deps, "org_1", { q: "demo events" })).orders).toHaveLength(1);
    expect((await sellerOrders(deps, "org_1", { q: "nobody" })).orders).toHaveLength(0);
  });
});

describe("the seller API's new writes", () => {
  it("adds a product priced in rupees at the seller's rate, and needs a rate for rupees", () => {
    const p = parseNewProduct({ name: "Custom oversized tee", unitLabel: "tee", description: "One printed oversized tee", tiers: [{ name: "Single", includedUnits: "1", unitPriceInr: "1050" }] }, RATE);
    expect(p).toMatchObject({ name: "Custom oversized tee", maxUnitsPerDeal: "10000", termDays: 30, maxDiscountBps: 1000, tiers: [{ unitPriceInr: "1050.00" }] });
    expect(() => parseNewProduct({ name: "Tee", unitLabel: "tee", description: "One tee, printed", tiers: [{ name: "Single", includedUnits: "1", unitPriceInr: "1050" }] })).toThrow(/exchange rate/);
    expect(() => parseNewProduct({ name: "Tee", unitLabel: "tee", description: "One tee, printed", tiers: [] }, RATE)).toThrow(/between 1 and 6 tiers/);
    expect(() => parseNewProduct("nope", RATE)).toThrow(/name/);
  });

  it("a confirmation says how the money arrived", () => {
    expect(parseConfirmBody({ via: "upi", note: " seen " })).toEqual({ via: "upi", note: "seen" });
    expect(() => parseConfirmBody({})).toThrow(/via/);
    expect(() => parseConfirmBody({ via: "crypto" })).toThrow(/via/);
  });
});
