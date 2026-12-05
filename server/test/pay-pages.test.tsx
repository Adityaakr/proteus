/**
 * The direct-payment pages, rendered from the site's own components with the API's answers seeded: the buyer's offer
 * chooser and pay page (UPI QR and app link with amount and reference, gateway checkout, international link), and the
 * seller's "How you get paid" card and order page. No network, no payment.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../site/src/app/sell/v1", () => ({
  useAuth: () => ({ wallet: null, ensureWallet: async () => "0x1", refetchMe: () => {} }),
  v1: { app: new Proxy({}, { get: () => () => new Promise(() => {}) }) },
}));

const { qk } = await import("../../site/src/app/lib/api");
const { default: PayOrder } = await import("../../site/src/app/pay/PayOrder");
const { default: PayOffer } = await import("../../site/src/app/pay/PayOffer");
const { PaymentsCard } = await import("../../site/src/app/sell/pages/PaymentsCard");
const { default: OrderDetail } = await import("../../site/src/app/seller/pages/OrderDetail");

function render(path: string, route: string, el: React.ReactElement, seed: [readonly unknown[], unknown][]) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  for (const [k, v] of seed) qc.setQueryData(k, v);
  return renderToStaticMarkup(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <Routes><Route path={route} element={el} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const RATE = { currency: "INR", perUsd: "92.68", asOf: "2026-11-20", kind: "fixed", source: "Seller's fixed rate" };
const UPI_LINK = "upi://pay?pa=shoonya%40okhdfcbank&pn=Shoonya%20Prints&am=45000.00&cu=INR&tn=PRT-7K3M9QX2%20Custom%20tees&tr=PRT-7K3M9QX2";
const order = (over: Partial<import("../../site/src/app/lib/types").BuyerOrder> = {}) => ({
  id: "pay_1",
  quoteId: "q_1",
  status: "awaiting_payment",
  currency: "INR",
  total: "4500000",
  totalText: "₹45,000",
  paid: "0",
  paidText: "₹0",
  due: "4500000",
  seller: { name: "Shoonya Prints", slug: "shoonya", logoUrl: null },
  summary: { product: "Custom tees", tier: "Bulk", units: "70", unitLabel: "tee" },
  createdAt: "2026-12-05T10:00:00.000Z",
  requests: [{ id: "preq_1", seq: 1, kind: "full", amount: "4500000", amountText: "₹45,000", reference: "PRT-7K3M9QX2", status: "open", paidVia: null, paidAt: null, upi: { link: UPI_LINK, vpa: "shoonya@okhdfcbank", name: "Shoonya Prints" }, gateways: ["razorpay"], checkoutUrl: null, rejection: null }],
  international: null,
  timeline: [{ event: "order_created", at: "2026-12-05T10:00:00.000Z", requestId: "preq_1", text: "Order placed" }],
  note: "You pay Shoonya Prints directly in rupees. Proteus never receives or holds your money; the seller confirms it received your payment.",
  ...over,
});

describe("the buyer's pay page", () => {
  it("shows the UPI QR code and app link with the amount and reference filled in, the gateway option and the UTR form", () => {
    const html = render("/pay/pay_1", "/pay/:publicId", <PayOrder />, [[qk.payOrder("pay_1"), order()]]);
    expect(html).toContain(`href="${UPI_LINK.replaceAll("&", "&amp;")}"`);
    expect(html).toMatch(/<svg[^>]*aria-label="QR code/);
    expect(html).toContain("PRT-7K3M9QX2");
    expect(html).toContain("shoonya@okhdfcbank");
    expect(html).toContain("Pay by card, UPI or netbanking (Razorpay)");
    expect(html).toContain("12-digit UTR");
    expect(html).toContain("Proteus never receives or holds your money");
  });

  it("an overseas order links the seller's own international account and asks for the reference in the note", () => {
    const html = render("/pay/pay_1", "/pay/:publicId", <PayOrder />, [[qk.payOrder("pay_1"), order({ currency: "USD", totalText: "$485.55", requests: [{ ...order().requests[0]!, amountText: "$485.55", amount: "48555", upi: null, gateways: [] }], international: { provider: "skydo", url: "https://pay.skydo.com/shoonya", instructions: null } })]]);
    expect(html).toContain('href="https://pay.skydo.com/shoonya"');
    expect(html).toContain("Pay $485.55 with Skydo");
    expect(html).not.toContain("upi://");
  });

  it("once paid, says so and offers nothing to pay", () => {
    const html = render("/pay/pay_1", "/pay/:publicId", <PayOrder />, [[qk.payOrder("pay_1"), order({ status: "paid", paid: "4500000", paidText: "₹45,000", requests: [{ ...order().requests[0]!, status: "paid", paidVia: "upi", paidAt: "2026-12-05T11:00:00.000Z", upi: null, gateways: [] }] })]]);
    expect(html).toContain("Paid in full");
    expect(html).not.toContain("upi://");
    expect(html).not.toContain("I&#x27;ve paid");
  });
});

describe("choosing how to pay an offer", () => {
  const quote = (methods: Partial<import("../../site/src/app/lib/types").AcceptedMethods>) => ({
    id: "q_1",
    negotiationId: "neg_1",
    status: "approved",
    offer: { tierName: "Bulk", units: "70", prepaidTotal: "485550000", prepaidTotalUsd: "485.55", unitPriceUsd: "6.94", local: { currency: "INR", unitPrice: "642.86", total: "45000.00", stated: true, rate: RATE } },
    publicTerms: { product: "Custom tees", unitLabel: "tee" },
    seller: { slug: "shoonya", display: "INR" },
    expiresAt: "2026-12-06T10:00:00.000Z",
    payments: { methods: { inr: false, upi: false, gateways: [], usdc: false, usdcReason: null, international: false, ...methods }, region: "IN", order: null, checkoutPath: "/pay/offer/q_1" },
  });

  it("offers rupees, international and USDC as the seller takes them, rupees first", () => {
    const html = render("/pay/offer/q_1", "/pay/offer/:quoteId", <PayOffer />, [[qk.quote("q_1"), quote({ inr: true, upi: true, international: true, usdc: true })]]);
    expect(html).toContain("How would you like to pay?");
    expect(html).toContain("Pay ₹45,000 in rupees");
    expect(html).toContain("Pay $485.55 from outside India");
    expect(html).toContain("Pay $485.55 in USDC");
    expect(html.indexOf("in rupees")).toBeLessThan(html.indexOf("in USDC"));
    expect(html).toContain("Proteus never receives or holds your money");
  });

  it("a seller that takes only USDC goes straight to the USDC checkout, as before", () => {
    const html = render("/pay/offer/q_1", "/pay/offer/:quoteId", <PayOffer />, [[qk.quote("q_1"), quote({ usdc: true })]]);
    expect(html).not.toContain("How would you like to pay?");
  });
});

describe("the seller's side", () => {
  it("How you get paid: UPI ID, gateways with their webhook URL, international and USDC, and no secret anywhere", () => {
    const settings: import("../../site/src/app/lib/types").PaymentSettings = {
      payments: { region: "IN", inr: { enabled: true, upiVpa: "shoonya@okhdfcbank", upiName: "Shoonya Prints", advancePct: 30 }, usdc: { enabled: false }, international: { enabled: false } },
      configured: true,
      accepted: { inr: true, upi: true, gateways: ["cashfree"], usdc: false, usdcReason: "This seller does not take USDC.", international: false },
      gateways: [{ provider: "cashfree", mode: "test", keyId: "…1234", webhookUrl: "https://app.example/api/payments/webhooks/cashfree/whk_abc", webhookSecretSet: true, connectedAt: "2026-12-05T10:00:00.000Z" }],
      payee: null,
      escrow: true,
      network: "testnet",
      gatewayMode: "test",
    };
    const html = render("/app/sell/settings", "/app/sell/settings", <PaymentsCard locked={false} />, [[qk.paymentSettings, settings]]);
    expect(html).toContain("How you get paid");
    expect(html).toContain('value="shoonya@okhdfcbank"');
    expect(html).toContain("Connect Razorpay");
    expect(html).toContain("https://app.example/api/payments/webhooks/cashfree/whk_abc");
    expect(html).toContain("use your test keys");
    expect(html).not.toMatch(/seed phrase|PIN|\bArc\b/);
  });

  it("an order shows the buyer's UTR to confirm, and the audit trail", () => {
    const o: import("../../site/src/app/lib/types").SellerOrder = {
      id: "ord_1", publicId: "pay_1", quoteId: "q_1", negotiationId: "neg_1", productId: "prd_1", status: "awaiting_payment", currency: "INR", total: "4500000", totalText: "₹45,000", paid: "0", paidText: "₹0", usdcTotal: "485550000", rate: RATE,
      summary: { product: "Custom tees", tier: "Bulk", units: "70", unitLabel: "tee" },
      buyer: { name: "Asha Rao", phone: "+919876543210" },
      payPage: "https://app.example/pay/pay_1", canRequestBalance: false, balanceDue: "0",
      requests: [{ id: "preq_1", seq: 1, kind: "full", currency: "INR", amount: "4500000", amountText: "₹45,000", reference: "PRT-7K3M9QX2", status: "reported", buyerReference: "412345678901", paidVia: null, gateway: null, confirmedBy: null, paidAt: null, createdAt: "2026-12-05T10:00:00.000Z" }],
      audit: [
        { id: "pev_1", at: "2026-12-05T10:00:00.000Z", actor: "buyer", actorRef: null, event: "order_created", requestId: "preq_1", data: { currency: "INR", amount: "4500000" } },
        { id: "pev_2", at: "2026-12-05T10:05:00.000Z", actor: "buyer", actorRef: null, event: "payment_reported", requestId: "preq_1", data: { refLast4: "8901" } },
      ],
      createdAt: "2026-12-05T10:00:00.000Z", updatedAt: "2026-12-05T10:05:00.000Z",
    };
    const html = render("/app/sell/orders/ord_1", "/app/sell/orders/:id", <OrderDetail />, [[qk.order("ord_1"), o]]);
    expect(html).toContain("412345678901");
    expect(html).toContain("Confirm ₹45,000 received");
    expect(html).toContain("I can&#x27;t find it");
    expect(html).toContain("Buyer reported paying");
    expect(html).toContain("reference …8901");
    expect(html).toContain("Cancel order");
  });
});
