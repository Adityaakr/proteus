/**
 * Negotiations in the store. A priced turn is stored whole or not at all: the agent's decision (and the offer and deadline it shows) together with
 * the candidates and concession state that make that offer quotable. If the negotiation update fails, the buyer never
 * sees a decision whose offer the negotiation does not hold. The database here keeps a transaction's writes only when
 * the whole transaction succeeds, as Postgres does. And an agreed price is quotable exactly as long as the agent said:
 * a buyer who takes a lapsed offer's price again can check out at it, and a lapsed offer is refused as expired.
 */
import { getTableColumns, is, Column, type Table } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({ rows: new Map<unknown, Record<string, unknown>[]>(), failNegotiationUpdate: 0 }));

vi.mock("../src/db", async () => {
  const schema = await vi.importActual<typeof import("../src/db/schema")>("../src/db/schema");
  const rowsOf = (t: unknown) => store.rows.get(t) ?? store.rows.set(t, []).get(t)!;
  const keyOf = (t: Table, c: Column) => Object.entries(getTableColumns(t)).find(([, x]) => x === c)?.[0];
  const pick = (t: Table, fields?: Record<string, unknown>) =>
    rowsOf(t).map((r) => (fields ? Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, is(f, Column) ? r[keyOf(t, f) ?? ""] ?? null : "0"])) : { ...r }));
  const withDefaults = (t: Table, row: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(getTableColumns(t)).map(([k, c]) => [k, row[k] ?? (c.notNull && c.dataType === "date" ? new Date() : c.columnType === "PgBigInt64" && c.hasDefault ? 0n : typeof c.default === "object" && c.default && !Array.isArray(c.default) ? null : c.default ?? null)]));
  const chain = (result: () => unknown) => {
    const q: Record<string, unknown> = {};
    for (const m of ["where", "orderBy", "limit", "groupBy", "leftJoin", "innerJoin", "onConflictDoNothing", "returning"]) q[m] = () => q;
    q.then = (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => Promise.resolve().then(result).then(ok, bad);
    return q;
  };
  /** `run` applies a write now (outside a transaction) or stages it until the transaction commits. */
  const writer = (run: (apply: () => void) => void) => ({
    select: (fields?: Record<string, unknown>) => ({ from: (t: Table) => chain(() => pick(t, fields)) }),
    insert: (t: Table) => ({ values: (v: Record<string, unknown>) => chain(() => (run(() => rowsOf(t).push(withDefaults(t, v))), [])) }),
    update: (t: Table) => ({
      set: (v: Record<string, unknown>) =>
        chain(() => {
          if (t === schema.negotiations && store.failNegotiationUpdate > 0) {
            store.failNegotiationUpdate--;
            throw new Error("database unavailable");
          }
          run(() => {
            for (const r of rowsOf(t)) Object.assign(r, v);
          });
          return [];
        }),
    }),
  });
  const db = {
    ...writer((apply) => apply()),
    transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
      const staged: (() => void)[] = [];
      const out = await fn(writer((apply) => staged.push(apply)));
      for (const apply of staged) apply();
      return out;
    },
  };
  return { db, schema, sql: {} };
});
vi.mock("../src/agent", async () => {
  const real = await vi.importActual<typeof import("../src/agent")>("../src/agent");
  const { ruleBasedAdapter } = await vi.importActual<typeof import("../src/agent/rule-based")>("../src/agent/rule-based");
  return { ...real, getAgentAdapter: () => ruleBasedAdapter };
});
vi.mock("../src/services/notify", async () => ({ ...(await vi.importActual<typeof import("../src/services/notify")>("../src/services/notify")), enqueue: async () => {} }));

const { schema } = await import("../src/db");
const { addBuyerMessage, counter, startNegotiation } = await import("../src/services/negotiation");
const { createQuote } = await import("../src/services/quotes");

const now = new Date();
const base = { orgId: "org_1", productId: "prd_1", createdAt: now };
const tier = (id: string, units: number, price: number) => ({ id, name: id, includedUnits: String(units), unitPrice: { num: String(price * 1_000_000), den: "1" }, includes: ["Print"] });
const address = `0x${"11".repeat(20)}`;

function seed() {
  store.rows.clear();
  store.failNegotiationUpdate = 0;
  store.rows.set(schema.orgs, [{ id: "org_1", slug: "acme", name: "Acme", label: "sandbox", brand: {}, sellerSignerAddress: address, payeeAddress: address, ownerAddress: address, dataKeyEnc: null, agentId: null, currency: null, embedDomains: null, createdAt: now }]);
  store.rows.set(schema.products, [{ id: "prd_1", orgId: "org_1", slug: "tote", public: { id: "prd_1", slug: "tote", name: "Canvas tote", billableUnit: "One printed tote delivered", unitLabel: "tote", capabilities: ["Print"], supportedIntegrations: [], tiers: [tier("starter", 10, 10), tier("bulk", 100, 9)], maxUnitsPerDeal: "2000", termDays: 30, refundPolicy: "Unused balance is refunded.", summary: "Printed totes" }, starters: [], adapter: "http", upstream: null, payPerCallPrice: null, active: true, createdAt: now }]);
  store.rows.set(schema.costModels, [{ ...base, id: "cost_1", version: 1, variableCostPerUnit: 0n, directCostPerDeal: 0n, txCostBps: 0, freshUntil: new Date(Date.now() + 30 * 86_400_000), floorUnitPrice: 8_000_000n, floorUnitPriceInr: null }]);
  store.rows.set(schema.policies, [{ ...base, id: "pol_1", version: 1, minMarginBps: 0, maxDiscountBps: 2500, approvalThreshold: 100_000_000_000n, prepaidMinimum: 0n, availableCapacityUnits: 20_000n, quoteTtlSeconds: 86_400, allowNonPositiveContribution: true, salt: null, policyCommit: null, commitTx: null, negotiation: null }]);
}

const turns = () => store.rows.get(schema.turns) ?? [];
const decisions = () => store.rows.get(schema.decisions) ?? [];
const negotiation = () => (store.rows.get(schema.negotiations) ?? [])[0]!;

describe("a priced turn is stored whole or not at all", () => {
  beforeEach(seed);

  it("stores no counter decision when the negotiation update fails, and stores it once on retry", async () => {
    const neg = await startNegotiation("acme", "tote");
    const quoted = await addBuyerMessage(neg.id, "We need 100 totes for an offsite next month.");
    const main = quoted.offers.find((o) => String(o.units) === "100")!;
    expect(main).toBeDefined();
    const before = { turns: turns().length, decisions: decisions().length, candidates: JSON.stringify(negotiation().candidates), concession: JSON.stringify(negotiation().concession) };

    store.failNegotiationUpdate = 1;
    await expect(counter(neg.id, main.candidateId, { targetTotal: 700_000_000n })).rejects.toThrow("database unavailable");
    // Nothing of the round is visible: no buyer line, no decision turn, no decision log, the same snapshot.
    expect(turns().length).toBe(before.turns);
    expect(decisions().length).toBe(before.decisions);
    expect(JSON.stringify(negotiation().candidates)).toBe(before.candidates);
    expect(JSON.stringify(negotiation().concession)).toBe(before.concession);

    const view = await counter(neg.id, main.candidateId, { targetTotal: 700_000_000n });
    const shown = view.turns.filter((t) => t.kind === "decision");
    expect(shown).toHaveLength(1);
    // The offer the decision shows is one the negotiation holds, so it can be quoted.
    const offer = (shown[0] as unknown as { decision: { offer?: { candidateId: string } } }).decision.offer;
    expect(offer).toBeDefined();
    expect(view.offers.some((o) => o.candidateId === offer!.candidateId)).toBe(true);
  });

  it("stores no agent reply for a chat price round when the negotiation update fails", async () => {
    const neg = await startNegotiation("acme", "tote");
    await addBuyerMessage(neg.id, "We need 100 totes for an offsite next month.");
    const agentTurns = () => turns().filter((t) => t.role === "agent").length;
    const before = { agent: agentTurns(), decisions: decisions().length, concession: JSON.stringify(negotiation().concession) };

    store.failNegotiationUpdate = 1;
    await expect(addBuyerMessage(neg.id, "Too pricey. Can you do $700?")).rejects.toThrow("database unavailable");
    expect(agentTurns()).toBe(before.agent);
    expect(decisions().length).toBe(before.decisions);
    expect(JSON.stringify(negotiation().concession)).toBe(before.concession);
  });
});

describe("quoting a price the agent agreed", () => {
  const DAY = 86_400_000;
  beforeEach(() => {
    seed();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(now);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** 100 totes at $900 list, then "$700?": the agent counters below list. Returns the agent's offer. */
  async function countered() {
    const neg = await startNegotiation("acme", "tote");
    await addBuyerMessage(neg.id, "We need 100 totes for an offsite next month.");
    const view = await addBuyerMessage(neg.id, "Too pricey. Can you do $700?");
    const offer = view.offers.find((o) => String(o.units) === "100" && o.origin === "seller_counter")!;
    expect(offer).toBeDefined();
    expect(offer.prepaidTotalUsd).not.toBe("$900.00");
    return { negId: neg.id, offer };
  }

  it("refuses a lapsed offer as expired, not as unknown, after a neutral turn took it off the table", async () => {
    const { negId, offer } = await countered();
    vi.setSystemTime(now.getTime() + 2 * DAY);
    const view = await addBuyerMessage(negId, "Thanks, let me check with the team.");
    expect(view.offers.some((o) => o.candidateId === offer.candidateId)).toBe(false);
    await expect(createQuote(negId, offer.candidateId)).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/has expired/) });
  });

  it("lets a buyer who comes back and takes the lapsed price check out at it", async () => {
    const { negId, offer } = await countered();
    vi.setSystemTime(now.getTime() + 2 * DAY);
    await expect(createQuote(negId, offer.candidateId)).rejects.toMatchObject({ status: 409 });
    // The buyer counters on the lapsed offer at exactly its price, and the agent agrees.
    const total = BigInt(Math.round(Number(offer.prepaidTotalUsd.replace(/[$,]/g, "")) * 1_000_000));
    const view = await counter(negId, offer.candidateId, { targetTotal: total });
    const decision = (view.turns.filter((t) => t.kind === "decision").at(-1) as unknown as { decision: { decision: string; offer?: { candidateId: string } } }).decision;
    expect(decision.decision).toBe("approved");
    expect(decision.offer?.candidateId).toBe(offer.candidateId);
    const quote = await createQuote(negId, offer.candidateId);
    expect(quote).toBeDefined();
  });

  it("never lets a quote outlive the offer it freezes, nor reuses one after the offer's deadline", async () => {
    const { negId, offer } = await countered();
    const deadline = now.getTime() + DAY; // offerTtlSeconds: 24h from the counter
    vi.setSystemTime(now.getTime() + DAY / 2);
    const quote = (await createQuote(negId, offer.candidateId)) as unknown as { id: string; expiresAt: Date | string };
    // The seller's quote TTL (24h) would run to 36h; the quote stops at the offer's deadline instead.
    expect(new Date(quote.expiresAt).getTime()).toBe(deadline);
    vi.setSystemTime(deadline + 60_000);
    await expect(createQuote(negId, offer.candidateId)).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/has expired/) });
  });
});
