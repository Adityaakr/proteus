/**
 * Paying a seller directly: rupees (UPI or the seller's own Razorpay/Cashfree account) and overseas payments through
 * the seller's own collection account. Proteus never receives the money (services/payments).
 *
 * - Public, no sign-in (a buyer from WhatsApp or a website embed pays without an account): choose to pay an offer
 *   directly, read the pay page, report a payment reference, open the seller's gateway checkout. Quote and order ids
 *   are unguessable; nothing here returns buyer contact details.
 * - Gateway webhooks: POST /payments/webhooks/:provider/:token, checked against the seller's own webhook secret.
 * - Seller (signed in): payment settings, gateway keys, orders and their payment actions.
 */
import { Hono, type Context } from "hono";
import { HttpError, json } from "../lib/http";
import { clientIp, limit } from "../lib/ratelimit";
import { listQuery } from "../services/list-search";
import { dbPaymentDeps, type PaymentDeps } from "../services/payments/deps";
import { applyGatewayWebhook, buyerOrderView, cancelOrder, confirmPayment, createDirectOrder, gatewayCheckout, rejectReport, reportPayment, requestBalance, sellerOrderView, sellerOrders, type Actor } from "../services/payments/orders";
import { connectGateway, disconnectGateway, paymentSettingsView, savePaymentSettings } from "../services/payments/settings";
import { auth } from "./auth";
import { requireSession, session } from "./session";

const ip = (c: Context) => clientIp((n) => c.req.header(n));
const param = (c: Context, name: string) => c.req.param(name) ?? "";
const body = async (c: Context) => ((await c.req.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;

/** The signed-in owner acting on its own seller. The sandbox seller (a shared demo) cannot change payment settings. */
function owner(c: Context): { orgId: string; actor: Actor; userId: string | null } {
  const s = session(c);
  if (s.kind !== "privy") throw new HttpError(403, "sign in as the seller's owner to manage payments");
  const userId = (c.get("auth") as { userId?: string } | undefined)?.userId ?? null;
  return { orgId: s.orgId, actor: { kind: "seller", ref: userId }, userId };
}

export function paymentRoutes(deps: () => PaymentDeps = dbPaymentDeps) {
  const r = new Hono();

  /* ---------------- buyer (public) */

  r.post("/quotes/:id/direct-order", async (c) => {
    limit(`direct-order:${ip(c)}`, 30);
    return json(c, await createDirectOrder(deps(), param(c, "id"), await body(c)), 201);
  });
  r.get("/checkout/:publicId", async (c) => json(c, await buyerOrderView(deps(), param(c, "publicId"))));
  r.post("/checkout/:publicId/requests/:requestId/reference", async (c) => {
    limit(`pay-ref:${ip(c)}`, 20);
    return json(c, await reportPayment(deps(), param(c, "publicId"), param(c, "requestId"), await body(c)));
  });
  r.post("/checkout/:publicId/requests/:requestId/gateway", async (c) => {
    limit(`pay-gateway:${ip(c)}`, 20);
    return json(c, await gatewayCheckout(deps(), param(c, "publicId"), param(c, "requestId"), await body(c)));
  });

  /* ---------------- gateway webhooks */

  r.post("/payments/webhooks/:provider/:token", async (c) => {
    limit(`pay-webhook:${param(c, "token").slice(0, 12)}`, 600);
    const raw = await c.req.text();
    if (raw.length > 256 * 1024) throw new HttpError(413, "body too large");
    return json(c, await applyGatewayWebhook(deps(), param(c, "provider"), param(c, "token"), raw, c.req.header()));
  });

  /* ---------------- seller */

  r.get("/app/payments/settings", requireSession, async (c) => json(c, await paymentSettingsView(deps(), session(c).orgId)));
  r.put("/app/payments/settings", requireSession, async (c) => {
    const o = owner(c);
    return json(c, await savePaymentSettings(deps(), o.orgId, o.userId ?? auth(c).userId, await body(c)));
  });
  r.put("/app/payments/gateways/:provider", requireSession, async (c) => {
    const o = owner(c);
    limit(`pay-connect:${o.orgId}`, 20);
    return json(c, await connectGateway(deps(), o.orgId, param(c, "provider"), await body(c)));
  });
  r.delete("/app/payments/gateways/:provider", requireSession, async (c) => json(c, await disconnectGateway(deps(), owner(c).orgId, param(c, "provider"))));

  r.get("/app/orders", requireSession, async (c) => json(c, await sellerOrders(deps(), session(c).orgId, { q: listQuery(c.req.query("q")) })));
  r.get("/app/orders/:id", requireSession, async (c) => json(c, await sellerOrderView(deps(), session(c).orgId, param(c, "id"))));
  r.post("/app/orders/:id/requests/:requestId/confirm", requireSession, async (c) => {
    const o = owner(c);
    return json(c, await confirmPayment(deps(), o.orgId, param(c, "id"), param(c, "requestId"), o.actor, await body(c)));
  });
  r.post("/app/orders/:id/requests/:requestId/reject", requireSession, async (c) => {
    const o = owner(c);
    return json(c, await rejectReport(deps(), o.orgId, param(c, "id"), param(c, "requestId"), o.actor, await body(c)));
  });
  r.post("/app/orders/:id/balance", requireSession, async (c) => {
    const o = owner(c);
    return json(c, await requestBalance(deps(), o.orgId, param(c, "id"), o.actor));
  });
  r.post("/app/orders/:id/cancel", requireSession, async (c) => {
    const o = owner(c);
    return json(c, await cancelOrder(deps(), o.orgId, param(c, "id"), o.actor, await body(c)));
  });
  return r;
}
