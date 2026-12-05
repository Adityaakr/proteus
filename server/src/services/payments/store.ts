/**
 * Storage for direct payments (rupees and international): the seller's payment settings and gateways, direct orders,
 * payment requests and their audit trail. One interface with two implementations: Postgres (dbPaymentStore) and
 * memory (memoryPaymentStore, for tests), like the seller API key store.
 */
import { and, desc, eq, inArray } from "drizzle-orm";
import { db, schema } from "../../db";
import type { OrgPayments } from "../../db/schema";
import { openJsonOr, openText, sealJson, sealText } from "../../lib/vault";

export type OrgRow = Pick<typeof schema.orgs.$inferSelect, "id" | "slug" | "name" | "brand" | "payments" | "payeeAddress" | "ownerAddress" | "currency" | "ownerUserId">;
export type GatewayRow = typeof schema.paymentGateways.$inferSelect;
export type OrderRow = typeof schema.directOrders.$inferSelect;
export type RequestRow = typeof schema.paymentRequests.$inferSelect;
export type EventRow = typeof schema.paymentEvents.$inferSelect;
export interface QuoteRow {
  id: string;
  orgId: string;
  negotiationId: string;
  productId: string;
  status: string;
  expiresAt: Date;
  publicTerms: Record<string, unknown>;
}

export interface PaymentStore {
  org(orgId: string): Promise<OrgRow | undefined>;
  setOrgPayments(orgId: string, payments: OrgPayments, wallet?: { payeeAddress: string; ownerAddress?: string }): Promise<void>;
  gateways(orgId: string): Promise<GatewayRow[]>;
  gatewayByToken(token: string): Promise<GatewayRow | undefined>;
  /** Insert or replace the seller's connection to one provider. */
  saveGateway(row: GatewayRow): Promise<void>;
  deleteGateway(orgId: string, provider: string): Promise<void>;
  quote(quoteId: string): Promise<QuoteRow | undefined>;
  /** Whether the buyer already accepted this quote for USDC (a deal exists). */
  quoteHasDeal(quoteId: string): Promise<boolean>;
  orderByQuote(quoteId: string): Promise<OrderRow | undefined>;
  orderByPublicId(publicId: string): Promise<OrderRow | undefined>;
  order(orgId: string, orderId: string): Promise<OrderRow | undefined>;
  orders(orgId: string, limit: number): Promise<OrderRow[]>;
  /** Writes the order, its first payment request and the first audit entry, and closes the negotiation, together. */
  createOrder(order: OrderRow, request: RequestRow, event: EventRow): Promise<void>;
  updateOrder(orderId: string, patch: Partial<OrderRow>): Promise<void>;
  requests(orderId: string): Promise<RequestRow[]>;
  requestByLink(provider: string, linkId: string): Promise<RequestRow | undefined>;
  insertRequest(row: RequestRow): Promise<void>;
  /** Applies `patch` only while the request is in one of `from`; false when it was not (someone else moved it first). */
  updateRequest(requestId: string, from: string[], patch: Partial<RequestRow>): Promise<boolean>;
  /** Appends to the audit trail; false when `dedupeKey` was already recorded (a retried gateway webhook). */
  addEvent(row: EventRow): Promise<boolean>;
  events(orderId: string): Promise<EventRow[]>;
}

/** Sealing for values a seller's data key protects: gateway secrets, buyer contact details, buyer payment references. */
export interface Sealer {
  text(orgId: string, plain: string): Promise<string>;
  openText(orgId: string, stored: string): Promise<string>;
  json(orgId: string, value: unknown): Promise<unknown>;
  openJson<T>(orgId: string, stored: unknown, fallback: T): Promise<T>;
}

export const vaultSealer: Sealer = {
  text: sealText,
  openText,
  json: sealJson,
  openJson: openJsonOr,
};

/* ---------------------------------------------------------------- Postgres */

const ORG_FIELDS = { id: schema.orgs.id, slug: schema.orgs.slug, name: schema.orgs.name, brand: schema.orgs.brand, payments: schema.orgs.payments, payeeAddress: schema.orgs.payeeAddress, ownerAddress: schema.orgs.ownerAddress, currency: schema.orgs.currency, ownerUserId: schema.orgs.ownerUserId };

export const dbPaymentStore: PaymentStore = {
  async org(orgId) {
    const [o] = await db.select(ORG_FIELDS).from(schema.orgs).where(eq(schema.orgs.id, orgId));
    return o;
  },
  async setOrgPayments(orgId, payments, wallet) {
    await db.update(schema.orgs).set({ payments, ...(wallet ? { payeeAddress: wallet.payeeAddress, ...(wallet.ownerAddress ? { ownerAddress: wallet.ownerAddress } : {}) } : {}) }).where(eq(schema.orgs.id, orgId));
  },
  async gateways(orgId) {
    return db.select().from(schema.paymentGateways).where(eq(schema.paymentGateways.orgId, orgId));
  },
  async gatewayByToken(token) {
    const [g] = await db.select().from(schema.paymentGateways).where(eq(schema.paymentGateways.webhookToken, token));
    return g;
  },
  async saveGateway(row) {
    const { id: _id, orgId: _org, provider: _p, createdAt: _c, ...set } = row;
    await db.insert(schema.paymentGateways).values(row).onConflictDoUpdate({ target: [schema.paymentGateways.orgId, schema.paymentGateways.provider], set });
  },
  async deleteGateway(orgId, provider) {
    await db.delete(schema.paymentGateways).where(and(eq(schema.paymentGateways.orgId, orgId), eq(schema.paymentGateways.provider, provider)));
  },
  async quote(quoteId) {
    const [q] = await db.select({ id: schema.quotes.id, orgId: schema.quotes.orgId, negotiationId: schema.quotes.negotiationId, productId: schema.quotes.productId, status: schema.quotes.status, expiresAt: schema.quotes.expiresAt, publicTerms: schema.quotes.publicTerms }).from(schema.quotes).where(eq(schema.quotes.id, quoteId));
    return q ? { ...q, publicTerms: (q.publicTerms ?? {}) as Record<string, unknown> } : undefined;
  },
  async quoteHasDeal(quoteId) {
    const [d] = await db.select({ id: schema.deals.id }).from(schema.deals).where(eq(schema.deals.quoteId, quoteId));
    return Boolean(d);
  },
  async orderByQuote(quoteId) {
    const [o] = await db.select().from(schema.directOrders).where(eq(schema.directOrders.quoteId, quoteId));
    return o;
  },
  async orderByPublicId(publicId) {
    const [o] = await db.select().from(schema.directOrders).where(eq(schema.directOrders.publicId, publicId));
    return o;
  },
  async order(orgId, orderId) {
    const [o] = await db.select().from(schema.directOrders).where(and(eq(schema.directOrders.orgId, orgId), eq(schema.directOrders.id, orderId)));
    return o;
  },
  async orders(orgId, limit) {
    return db.select().from(schema.directOrders).where(eq(schema.directOrders.orgId, orgId)).orderBy(desc(schema.directOrders.createdAt)).limit(limit);
  },
  async createOrder(order, request, event) {
    await db.transaction(async (tx) => {
      await tx.insert(schema.directOrders).values(order);
      await tx.insert(schema.paymentRequests).values(request);
      await tx.insert(schema.paymentEvents).values(event);
      await tx.update(schema.negotiations).set({ status: "accepted", updatedAt: new Date() }).where(eq(schema.negotiations.id, order.negotiationId));
    });
  },
  async updateOrder(orderId, patch) {
    await db.update(schema.directOrders).set({ ...patch, updatedAt: new Date() }).where(eq(schema.directOrders.id, orderId));
  },
  async requests(orderId) {
    return db.select().from(schema.paymentRequests).where(eq(schema.paymentRequests.orderId, orderId)).orderBy(schema.paymentRequests.seq);
  },
  async requestByLink(provider, linkId) {
    const [r] = await db.select().from(schema.paymentRequests).where(and(eq(schema.paymentRequests.gatewayProvider, provider), eq(schema.paymentRequests.gatewayLinkId, linkId)));
    return r;
  },
  async insertRequest(row) {
    await db.insert(schema.paymentRequests).values(row);
  },
  async updateRequest(requestId, from, patch) {
    const rows = await db.update(schema.paymentRequests).set({ ...patch, updatedAt: new Date() }).where(and(eq(schema.paymentRequests.id, requestId), inArray(schema.paymentRequests.status, from))).returning({ id: schema.paymentRequests.id });
    return rows.length > 0;
  },
  async addEvent(row) {
    const rows = await db.insert(schema.paymentEvents).values(row).onConflictDoNothing().returning({ id: schema.paymentEvents.id });
    return rows.length > 0;
  },
  async events(orderId) {
    return db.select().from(schema.paymentEvents).where(eq(schema.paymentEvents.orderId, orderId)).orderBy(schema.paymentEvents.createdAt);
  },
};

/* ---------------------------------------------------------------- memory (tests) */

export interface MemoryPaymentData {
  orgs: OrgRow[];
  quotes: QuoteRow[];
  deals: { quoteId: string }[];
  negotiations: { id: string; status: string }[];
  gateways: GatewayRow[];
  orders: OrderRow[];
  requests: RequestRow[];
  events: EventRow[];
}

export function memoryPaymentStore(seed: Partial<MemoryPaymentData> = {}): PaymentStore & { data: MemoryPaymentData } {
  const data: MemoryPaymentData = { orgs: [], quotes: [], deals: [], negotiations: [], gateways: [], orders: [], requests: [], events: [], ...seed };
  const copy = <T>(v: T | undefined) => (v ? { ...v } : undefined);
  return {
    data,
    async org(orgId) {
      return copy(data.orgs.find((o) => o.id === orgId));
    },
    async setOrgPayments(orgId, payments, wallet) {
      const o = data.orgs.find((x) => x.id === orgId)!;
      o.payments = payments;
      if (wallet) {
        o.payeeAddress = wallet.payeeAddress;
        if (wallet.ownerAddress) o.ownerAddress = wallet.ownerAddress;
      }
    },
    async gateways(orgId) {
      return data.gateways.filter((g) => g.orgId === orgId).map((g) => ({ ...g }));
    },
    async gatewayByToken(token) {
      return copy(data.gateways.find((g) => g.webhookToken === token));
    },
    async saveGateway(row) {
      const i = data.gateways.findIndex((g) => g.orgId === row.orgId && g.provider === row.provider);
      if (i >= 0) data.gateways[i] = { ...row, id: data.gateways[i]!.id, createdAt: data.gateways[i]!.createdAt };
      else data.gateways.push({ ...row });
    },
    async deleteGateway(orgId, provider) {
      data.gateways = data.gateways.filter((g) => !(g.orgId === orgId && g.provider === provider));
    },
    async quote(quoteId) {
      return copy(data.quotes.find((q) => q.id === quoteId));
    },
    async quoteHasDeal(quoteId) {
      return data.deals.some((d) => d.quoteId === quoteId);
    },
    async orderByQuote(quoteId) {
      return copy(data.orders.find((o) => o.quoteId === quoteId));
    },
    async orderByPublicId(publicId) {
      return copy(data.orders.find((o) => o.publicId === publicId));
    },
    async order(orgId, orderId) {
      return copy(data.orders.find((o) => o.orgId === orgId && o.id === orderId));
    },
    async orders(orgId, limit) {
      return data.orders.filter((o) => o.orgId === orgId).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, limit).map((o) => ({ ...o }));
    },
    async createOrder(order, request, event) {
      if (data.orders.some((o) => o.quoteId === order.quoteId)) throw new Error("duplicate key value violates unique constraint direct_orders_quote_id_unique");
      data.orders.push({ ...order });
      data.requests.push({ ...request });
      data.events.push({ ...event });
      const n = data.negotiations.find((x) => x.id === order.negotiationId);
      if (n) n.status = "accepted";
    },
    async updateOrder(orderId, patch) {
      Object.assign(data.orders.find((o) => o.id === orderId)!, patch, { updatedAt: new Date() });
    },
    async requests(orderId) {
      return data.requests.filter((r) => r.orderId === orderId).sort((a, b) => a.seq - b.seq).map((r) => ({ ...r }));
    },
    async requestByLink(provider, linkId) {
      return copy(data.requests.find((r) => r.gatewayProvider === provider && r.gatewayLinkId === linkId));
    },
    async insertRequest(row) {
      data.requests.push({ ...row });
    },
    async updateRequest(requestId, from, patch) {
      const r = data.requests.find((x) => x.id === requestId);
      if (!r || !from.includes(r.status)) return false;
      Object.assign(r, patch, { updatedAt: new Date() });
      return true;
    },
    async addEvent(row) {
      if (row.dedupeKey && data.events.some((e) => e.dedupeKey === row.dedupeKey)) return false;
      data.events.push({ ...row });
      return true;
    },
    async events(orderId) {
      return data.events.filter((e) => e.orderId === orderId).map((e) => ({ ...e }));
    },
  };
}

/** Sealing for tests: reversible, visibly not plaintext, bound to the seller. */
export const memorySealer: Sealer = {
  async text(orgId, plain) {
    return `sealed:${orgId}:${Buffer.from(plain).toString("base64")}`;
  },
  async openText(orgId, stored) {
    const prefix = `sealed:${orgId}:`;
    if (!stored.startsWith(prefix)) throw new Error("sealed for another seller");
    return Buffer.from(stored.slice(prefix.length), "base64").toString("utf8");
  },
  async json(orgId, value) {
    return { $sealed: await memorySealer.text(orgId, JSON.stringify(value)) };
  },
  async openJson<T>(orgId: string, stored: unknown, fallback: T): Promise<T> {
    try {
      return JSON.parse(await memorySealer.openText(orgId, (stored as { $sealed: string }).$sealed)) as T;
    } catch {
      return fallback;
    }
  },
};
