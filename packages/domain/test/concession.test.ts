import { describe, expect, it } from "vitest";
import {
  DEFAULT_NEGOTIATION_STYLE,
  capFor,
  concessionJson,
  emptyConcession,
  evaluate,
  expiredOffer,
  getQuoteCandidates,
  isFishing,
  isPricePush,
  lapsedOffer,
  leverageOf,
  negotiatePrice,
  negotiationStyle,
  readPriceAsk,
  readSignals,
  reviveConcession,
  reviveNegotiationStyle,
  negotiationStyleJson,
  shareAfter,
  toMicro,
  toPaise,
  toPublicMove,
  walkAwayTotal,
  type Candidate,
  type ConcessionState,
  type CostModel,
  type EvaluationContext,
  type FxRate,
  type NegotiationMove,
  type Policy,
  type Product,
  type Requirements,
} from "../src";

/** A merch seller: tees at $10 (10 minimum) or $9 from 100; a private floor of $8 a tee. */
const tees: Product = {
  id: "p_tees",
  slug: "tees",
  name: "Custom tees",
  billableUnit: "one tee delivered",
  unitLabel: "tee",
  supportedIntegrations: [],
  capabilities: [],
  tiers: [
    { id: "single", name: "Minimum order", includedUnits: 10n, unitPrice: { num: 10_000_000n, den: 1n }, includes: ["Delivery"] },
    { id: "bulk", name: "Bulk", includedUnits: 100n, unitPrice: { num: 9_000_000n, den: 1n }, includes: ["Delivery", "100+ tees"] },
  ],
  maxUnitsPerDeal: 2000n,
  termDays: 30,
  refundPolicy: "Refund of anything not delivered.",
};
const cost: CostModel = { version: 1, variableCostPerUnit: 0n, directCostPerDeal: 0n, txCostBps: 0n, freshUntil: Date.now() + 86_400_000, floorUnitPrice: 8_000_000n };
const policy: Policy = { version: 1, minMarginBps: 0n, maxDiscountBps: 2500n, approvalThreshold: toMicro("100000"), prepaidMinimum: 0n, availableCapacityUnits: 20_000n, quoteTtlSeconds: 86_400, allowNonPositiveContribution: true };
const NOW = Date.UTC(2026, 11, 4, 12, 0, 0);
const ctxWith = (p: Partial<Policy> = {}, c: Partial<CostModel> = {}): EvaluationContext => ({ product: tees, cost: { ...cost, ...c }, policy: { ...policy, ...p }, now: NOW });
const ctx = ctxWith();
const noReq: Requirements = { integrations: [], notes: [], openQuestions: [] };
const FLOOR_100 = 800_000_000n; // 100 tees × $8

/** The list offer for `units`, as the buyer first sees it. */
const offerFor = (c: EvaluationContext, units: bigint, req: Requirements = noReq): Candidate => getQuoteCandidates(c, { ...req, desiredUnits: units }).find((x) => x.units === units && x.origins.includes("requested_units"))!;

/** Plays one round and returns the move with the next state. */
function round(c: EvaluationContext, base: Candidate, state: ConcessionState, texts: string[], ask?: { total?: bigint; totalInr?: bigint; pctOffBps?: number }, req: Requirements = noReq, now = NOW) {
  return negotiatePrice({ ctx: c, base, ask, req, buyerTexts: texts, state, now });
}

const usd = (n: number) => toMicro(String(n));
const total = (m: NegotiationMove) => m.offer!.prepaidTotal;

describe("walk-away price", () => {
  it("is exactly the lowest total the engine accepts", () => {
    const tier = tees.tiers[1]!;
    const w = walkAwayTotal(ctx, tier, 100n, noReq)!;
    expect(w).toBe(FLOOR_100);
    const at = (t: bigint) => evaluate(ctx, { tier, units: 100n, unitPrice: { num: t, den: 100n }, origin: "seller_counter", requested: noReq });
    expect(at(w).status).not.toBe("rejected");
    expect(at(w - 1n).status).toBe("rejected");
  });

  it("follows the tightest rule: a discount cap above the floor wins", () => {
    // 5% off $900 is about $855 (the engine floors the discount to whole bps), above the $800 floor.
    const c = ctxWith({ maxDiscountBps: 500n });
    const w = walkAwayTotal(c, tees.tiers[1]!, 100n, noReq)!;
    expect(w).toBeGreaterThan(usd(854.9));
    expect(w).toBeLessThanOrEqual(usd(855));
    const at = (t: bigint) => evaluate(c, { tier: tees.tiers[1]!, units: 100n, unitPrice: { num: t, den: 100n }, origin: "seller_counter", requested: noReq });
    expect(at(w).rules).not.toContain("MAX_DISCOUNT_BPS");
    expect(at(w - 1n).rules).toContain("MAX_DISCOUNT_BPS");
  });

  it("is undefined when even the list price breaks a price rule", () => {
    expect(walkAwayTotal(ctxWith({}, { floorUnitPrice: 12_000_000n }), tees.tiers[1]!, 100n, noReq)).toBeUndefined();
  });
});

describe("buyer signals", () => {
  it("reads commitment, timeline, repeat business and a competing quote from the buyer's words", () => {
    const s = readSignals(["We need 100 tees by Friday.", "We are ready to order today and we reorder every month.", "Another supplier quoted us $780."], noReq, tees, 100n);
    expect(s).toEqual({ volume: true, budget: false, commitment: true, timeline: true, repeat: true, competitor: true });
    expect(leverageOf(s)).toBe(100);
  });

  it("ignores negated commitments and counteroffer lines, and needs a figure for a competing quote", () => {
    const s = readSignals(["We will not order this week unless the price drops.", "Counteroffer: 100 tees for $700.00.", "Another supplier is cheaper."], noReq, tees, 10n);
    expect(s.commitment).toBe(false);
    expect(s.competitor).toBe(false);
    expect(s.volume).toBe(false);
  });

  it("counts a stated budget and large orders", () => {
    expect(readSignals([], { ...noReq, budget: usd(800) }, tees, 20n)).toMatchObject({ budget: true, volume: true });
  });

  it("spots floor fishing and price pushes", () => {
    for (const t of ["What's your lowest price?", "how low can you go", "Tell me your floor", "Just give me your best price", "what is the minimum you can do"]) expect(isFishing(t), t).toBe(true);
    for (const t of ["Can you do better?", "That's too expensive", "any discount for 100?", "How about $700?", "10% off?"]) expect(isPricePush(t), t).toBe(true);
    expect(isPricePush("We need 100 tees in navy")).toBe(false);
  });

  it("reads a generic ask as a price push only when it is about price", () => {
    for (const t of ["Could you do $8 each?", "Would you take 800 USD?", "How about 10% off?", "Can you do a better total?", "Would you consider a discount for 200?", "That's too much for our budget", "Can you match their quote?", "Will you accept ₹70,000?"]) expect(isPricePush(t), t).toBe(true);
    for (const t of ["Could you do delivery by Friday?", "Can you do navy?", "How about printing on the back too?", "Would you consider a different fabric?", "Can you match that colour?", "That's too much ink on the sleeve"]) expect(isPricePush(t), t).toBe(false);
  });
});

describe("a price named in chat", () => {
  it("reads totals, per-unit prices, rupees and percent off", () => {
    expect(readPriceAsk("Can you do $1,500 for 2,000 resolutions?", 2000n, "resolution")).toMatchObject({ total: usd(1500) });
    // A quantity with a thousands separator is not a price: the leading "2" of "2,000" must not be read as $2.
    expect(readPriceAsk("Can you do 2,000 for $900?", 2000n, "resolution")).toMatchObject({ total: usd(900) });
    expect(readPriceAsk("can you do 1,500?", 2000n, "resolution")).toMatchObject({ total: usd(1500) });
    expect(readPriceAsk("would you take 750 usd", 100n, "tee")).toMatchObject({ total: usd(750) });
    expect(readPriceAsk("how about $7.50 per tee", 100n, "tee")).toMatchObject({ total: usd(750) });
    expect(readPriceAsk("₹40,000 for the lot?", 100n, "tee")).toMatchObject({ totalInr: toPaise("40000") });
    expect(readPriceAsk("can you do 10% off?", 100n, "tee")).toMatchObject({ pctOffBps: 1000 });
    expect(readPriceAsk("can you do 1500?", 2000n, "resolution", "INR")).toMatchObject({ totalInr: toPaise("1500") });
  });

  it("does not read quantities or dates as prices", () => {
    expect(readPriceAsk("can you do 200 tees?", 200n, "tee")).toBeUndefined();
    expect(readPriceAsk("we need it in 3 weeks, any discount?", 100n, "tee")).toBeUndefined();
  });

  it("prefers the price the buyer offers over a budget it mentions", () => {
    expect(readPriceAsk("Our budget is $1,000 but can you do $850?", 100n, "tee")).toMatchObject({ total: usd(850), via: "offer" });
    expect(readPriceAsk("Our budget is $1,000.", 100n, "tee")).toMatchObject({ total: usd(1000), via: "named" });
  });
});

describe("the concession curve", () => {
  it("gives a shrinking share of what is left at each step, approaching the cap without reaching it", () => {
    const shares = [1, 2, 3, 4, 5, 6].map((k) => shareAfter(k, 10_000, 5000));
    expect(shares).toEqual([5000n, 7500n, 8750n, 9375n, 9688n, 9844n]);
    const steps = shares.map((s, i) => s - (shares[i - 1] ?? 0n));
    for (let i = 1; i < steps.length; i++) expect(steps[i]!).toBeLessThan(steps[i - 1]!);
  });

  it("lets only a committed buyer with strong leverage earn all the room", () => {
    const style = DEFAULT_NEGOTIATION_STYLE;
    expect(capFor({ volume: false, budget: false, commitment: false, timeline: false, repeat: false, competitor: false }, style)).toBe(0);
    expect(capFor({ volume: true, budget: true, commitment: false, timeline: true, repeat: true, competitor: true }, style)).toBe(7000);
    expect(capFor({ volume: true, budget: false, commitment: true, timeline: true, repeat: false, competitor: false }, style)).toBe(10_000);
    expect(capFor({ volume: false, budget: false, commitment: true, timeline: false, repeat: false, competitor: false }, style)).toBe(5100);
  });

  it("opens at list and never names the floor, conceding in shrinking steps tied to what the buyer gives", () => {
    const base = offerFor(ctx, 100n);
    expect(base.prepaidTotal).toBe(usd(900));
    const texts = ["We need 100 tees by Friday and we reorder every quarter."];
    let state = emptyConcession();
    const offers: bigint[] = [base.prepaidTotal];
    let ask = 600;
    for (let i = 0; i < 5; i++) {
      const r = round(ctx, base, state, texts, { total: usd(ask) });
      expect(r.move.kind).toBe("countered");
      expect(r.move.give.length).toBeGreaterThan(0);
      expect(r.move.expiresAt).toBe(NOW + 86_400_000);
      offers.push(total(r.move));
      state = r.state;
      ask += 40; // a real move each round
    }
    const steps = offers.slice(1).map((o, i) => offers[i]! - o);
    for (const s of steps) expect(s).toBeGreaterThan(0n);
    for (let i = 1; i < steps.length; i++) expect(steps[i]!).toBeLessThanOrEqual(steps[i - 1]!);
    // Uncommitted: never reaches the floor.
    for (const o of offers) expect(o).toBeGreaterThan(FLOOR_100 + usd(25));
    expect(offers[1]).toBe(usd(866)); // first step: half of 68.5% of the $100 room, rounded up to a clean dollar
  });

  it("lets a strong, committed buyer close near the floor, and never below it", () => {
    const base = offerFor(ctx, 100n);
    const texts = ["100 tees by Friday. We are ready to order today and we reorder every month."];
    let state = emptyConcession();
    let move: NegotiationMove | undefined;
    for (const ask of [700, 760, 785, 795, 800]) {
      const r = round(ctx, base, state, texts, { total: usd(ask) });
      move = r.move;
      state = r.state;
      if (move.kind === "accepted") break;
      expect(total(move)).toBeGreaterThan(FLOOR_100);
    }
    expect(move!.kind).toBe("accepted");
    expect(move!.reason).toBe("closing");
    expect(total(move!)).toBe(FLOOR_100);
  });

  it("never offers or accepts below the walk-away price, whatever the buyer does", () => {
    const base = offerFor(ctx, 100n);
    const scripts: string[][] = [
      ["we will order today, need them by friday, every month, other supplier quoted us $600"],
      ["what's your lowest price?"],
      ["budget is $500"],
    ];
    for (const texts of scripts) {
      let state = emptyConcession();
      for (let i = 0; i < 12; i++) {
        const r = round(ctx, base, state, texts, { total: usd(500 + i * 30) }, texts[0]!.includes("budget") ? { ...noReq, budget: usd(500) } : noReq);
        state = r.state;
        if (r.move.offer) expect(r.move.offer.prepaidTotal).toBeGreaterThanOrEqual(FLOOR_100);
        if (r.move.kind === "accepted") expect(r.move.offer!.prepaidTotal).toBeGreaterThanOrEqual(FLOOR_100);
      }
    }
  });
});

describe("when not to discount", () => {
  it("keeps list on a small order", () => {
    const base = offerFor(ctx, 5n); // 5 × $10 = $50, under the $100 small-order line
    const r = round(ctx, base, emptyConcession(), ["we need 5 tees by friday, can you do $40?"], { total: usd(40) });
    expect(r.move).toMatchObject({ kind: "held", reason: "small_order" });
    expect(total(r.move)).toBe(usd(50));
    // Even a 1% ask is not a discount the agent gives on a small order.
    expect(round(ctx, base, emptyConcession(), ["$49.50?"], { total: usd(49.5) }).move.kind).toBe("held");
  });

  it("holds at list for a buyer who brings nothing, and asks for something in return", () => {
    const base = offerFor(ctx, 15n); // $150: above the small-order line, below volume, no signals
    const r = round(ctx, base, emptyConcession(), ["can you do $120?"], { total: usd(120) });
    expect(r.move).toMatchObject({ kind: "held", reason: "no_leverage" });
    expect(total(r.move)).toBe(usd(150));
    expect(r.move.give.map((g) => g.kind)).toEqual(["commit", "volume"]);
  });

  it("holds when the offer already fits the budget the buyer stated", () => {
    const base = offerFor(ctx, 100n);
    const req = { ...noReq, budget: usd(1000), desiredUnits: 100n };
    const r = round(ctx, base, emptyConcession(), ["Our budget is $1,000. Can you do better?"], undefined, req);
    expect(r.move).toMatchObject({ kind: "held", reason: "fits_budget" });
    expect(total(r.move)).toBe(usd(900));
  });
});

describe("when to accept at once", () => {
  it("accepts a fair ask within the band of list", () => {
    const base = offerFor(ctx, 100n);
    const r = round(ctx, base, emptyConcession(), ["$885 and we have a deal?"], { total: usd(885) });
    expect(r.move).toMatchObject({ kind: "accepted", reason: "fair_ask" });
    expect(total(r.move)).toBe(usd(885));
  });

  it("accepts a price at or above the agent's own offer", () => {
    const base = offerFor(ctx, 100n);
    const texts = ["100 tees, budget $800, need them next week"];
    const r1 = round(ctx, base, emptyConcession(), texts, { total: usd(700) }, { ...noReq, budget: usd(800) });
    expect(r1.move.kind).toBe("countered");
    const r2 = round(ctx, base, r1.state, texts, { total: total(r1.move) + usd(1) }, { ...noReq, budget: usd(800) });
    expect(r2.move).toMatchObject({ kind: "accepted", reason: "meets_offer" });
  });

  it("opens at list on the first message even with a low ask, but takes a fair one", () => {
    const base = offerFor(ctx, 100n);
    expect(negotiatePrice({ ctx, base, ask: { total: usd(600) }, req: noReq, buyerTexts: ["100 tees for $600?"], state: emptyConcession(), now: NOW, opening: true }).move).toMatchObject({ kind: "held", reason: "opening" });
    expect(negotiatePrice({ ctx, base, ask: { total: usd(890) }, req: noReq, buyerTexts: ["100 tees for $890?"], state: emptyConcession(), now: NOW, opening: true }).move.kind).toBe("accepted");
  });
});

describe("stalling", () => {
  // More rounds than the default, so the stall path (not the round limit) decides.
  const ctx = ctxWith({ negotiation: { maxRounds: 10 } });
  const base = offerFor(ctx, 100n);
  const texts = ["We need 100 tees, budget $700."];
  const req = { ...noReq, budget: usd(700) };

  it("holds, then makes a best and final offer with an expiry, then pauses politely", () => {
    const r1 = round(ctx, base, emptyConcession(), texts, { total: usd(600) }, req);
    expect(r1.move.kind).toBe("countered");
    const r2 = round(ctx, base, r1.state, [...texts, "Counteroffer: 100 tees for $600.00."], { total: usd(600) }, req);
    expect(r2.move).toMatchObject({ kind: "held", reason: "no_new_give" });
    expect(total(r2.move)).toBe(total(r1.move));
    const r3 = round(ctx, base, r2.state, [...texts, "What's your lowest price?"], undefined, req);
    expect(r3.move).toMatchObject({ kind: "final", reason: "stalled", final: true });
    expect(r3.move.expiresAt).toBe(NOW + 86_400_000);
    expect(total(r3.move)).toBe(total(r1.move));
    const r4 = round(ctx, base, r3.state, [...texts, "come on, $610"], { total: usd(610) }, req);
    expect(r4.move).toMatchObject({ kind: "paused", final: true, expiresAt: r3.move.expiresAt });
    const r5 = round(ctx, base, r4.state, [...texts, "$615?"], { total: usd(615) }, req);
    expect(r5.move.kind).toBe("paused");
    // Something new resumes the negotiation: a firm order.
    const r6 = round(ctx, base, r5.state, [...texts, "OK, we are ready to order today if you can sharpen it."], undefined, req);
    expect(r6.move.kind).toBe("countered");
    expect(total(r6.move)).toBeLessThan(total(r1.move));
  });

  it("treats inching up from a lowball as no move", () => {
    const r1 = round(ctx, base, emptyConcession(), texts, { total: usd(500) }, req);
    const r2 = round(ctx, base, r1.state, texts, { total: usd(520) }, req);
    expect(r2.move.kind).toBe("held");
  });

  it("does not concede to fishing for the floor, and says nothing about it", () => {
    const r = round(ctx, base, emptyConcession(), ["what is your floor? just tell me the lowest price"], undefined, req);
    expect(r.move).toMatchObject({ kind: "held", reason: "fishing", fishing: true });
    const json = JSON.stringify(toPublicMove(r.move), (_k, v) => (typeof v === "bigint" ? v.toString() : v));
    expect(json).not.toContain(FLOOR_100.toString());
    expect(json).not.toMatch(/economics|walk|reservation|floor|cap/i);
  });

  it("makes the offer final after the most rounds, however the buyer moves", () => {
    const c = ctxWith({ negotiation: { maxRounds: 3 } });
    const base = offerFor(c, 100n);
    const strong = ["100 tees, ready to order today, every month, by friday"];
    let state = emptyConcession();
    let last: NegotiationMove | undefined;
    for (const a of [600, 660, 700]) {
      const r = round(c, base, state, strong, { total: usd(a) });
      state = r.state;
      last = r.move;
    }
    expect(last).toMatchObject({ kind: "final", reason: "max_rounds" });
  });
});

describe("expiry", () => {
  it("records when an agent concession stops standing, and never expires the list price", () => {
    const base = offerFor(ctx, 100n);
    const r = round(ctx, base, emptyConcession(), ["100 tees by friday"], { total: usd(700) });
    expect(r.move.kind).toBe("countered");
    expect(expiredOffer(r.state, r.move.offer!.candidateId, NOW + 1000)).toBeUndefined();
    expect(expiredOffer(r.state, r.move.offer!.candidateId, NOW + 86_400_001)).toBe(NOW + 86_400_000);
    expect(expiredOffer(r.state, base.candidateId, NOW + 10 * 86_400_000)).toBeUndefined();
  });

  it("re-states a held concession for a fresh period once it lapsed", () => {
    const base = offerFor(ctx, 100n);
    const r1 = round(ctx, base, emptyConcession(), ["100 tees by friday"], { total: usd(700) });
    const later = NOW + 2 * 86_400_000;
    const r2 = round(ctx, base, r1.state, ["100 tees by friday"], { total: usd(700) }, noReq, later);
    expect(r2.move.kind).toBe("held");
    expect(r2.move.expiresAt).toBe(later + 86_400_000);
    expect(expiredOffer(r2.state, r2.move.offer!.candidateId, later + 1000)).toBeUndefined();
  });
});

describe("seller settings", () => {
  it("fills defaults, clamps bad values and round-trips JSON", () => {
    expect(negotiationStyle({})).toEqual(DEFAULT_NEGOTIATION_STYLE);
    const s = negotiationStyle({ negotiation: { stallRounds: 0, stepBps: 99_999, smallOrderTotal: 5_000_000n } });
    expect(s.stallRounds).toBe(1);
    expect(s.stepBps).toBe(9000);
    expect(s.smallOrderTotal).toBe(5_000_000n);
    expect(reviveNegotiationStyle(JSON.parse(JSON.stringify(negotiationStyleJson({ stallRounds: 3, smallOrderTotal: 7n }))))).toEqual({ stallRounds: 3, smallOrderTotal: 7n });
  });

  it("changes the behaviour: a seller can discount small orders, stall sooner or accept wider", () => {
    const small = offerFor(ctx, 5n);
    const c1 = ctxWith({ negotiation: { smallOrderTotal: 0n } });
    expect(round(c1, offerFor(c1, 5n), emptyConcession(), ["5 tees by friday please, $40?"], { total: usd(40) }).move.kind).toBe("countered");
    expect(round(ctx, small, emptyConcession(), ["5 tees by friday please, $40?"], { total: usd(40) }).move.kind).toBe("held");

    const c2 = ctxWith({ negotiation: { stallRounds: 1 } });
    const base = offerFor(c2, 100n);
    const r1 = round(c2, base, emptyConcession(), ["100 tees, budget $700"], { total: usd(600) }, { ...noReq, budget: usd(700) });
    expect(round(c2, base, r1.state, ["100 tees, budget $700"], { total: usd(600) }, { ...noReq, budget: usd(700) }).move.kind).toBe("final");

    const c3 = ctxWith({ negotiation: { acceptWithinBps: 1000 } });
    expect(round(c3, offerFor(c3, 100n), emptyConcession(), ["$815?"], { total: usd(815) }).move.kind).toBe("accepted");
  });
});

describe("state", () => {
  it("round-trips through JSON and holds no limit", () => {
    const base = offerFor(ctx, 100n);
    const r = round(ctx, base, emptyConcession(), ["100 tees by friday, ready to order today"], { total: usd(700) });
    const json = JSON.parse(JSON.stringify(concessionJson(r.state)));
    expect(reviveConcession(json)).toEqual(r.state);
    expect(JSON.stringify(json)).not.toContain(FLOOR_100.toString());
    expect(reviveConcession(null)).toEqual(emptyConcession());
  });
});

describe("limits other than price", () => {
  it("refuses an order above capacity whatever the price, with a smaller alternative", () => {
    const c = ctxWith({ availableCapacityUnits: 150n });
    const base = offerFor(c, 200n);
    const r = round(c, base, emptyConcession(), ["200 tees, $1,600"], { total: usd(1600) });
    expect(r.move).toMatchObject({ kind: "rejected", reason: "rules" });
    expect(r.move.alternative?.units).toBeLessThan(200n);
  });
});

describe("rupees", () => {
  const R: FxRate = { currency: "INR", perUsd: "92.68", asOf: "2026-12-01", kind: "fixed", source: "seller" };
  const inrTees: Product = { ...tees, tiers: tees.tiers.map((t) => ({ ...t, unitPriceInr: t.unitPrice.num * 90n / 10_000n })) }; // ₹900 and ₹810 per tee
  const rctx: EvaluationContext = { product: inrTees, cost: { ...cost, floorUnitPrice: undefined, floorUnitPriceInr: toPaise("720") }, policy, now: NOW, fx: R };

  it("concedes in clean rupee figures the buyer reads, never below the rupee floor", () => {
    const base = getQuoteCandidates(rctx, { ...noReq, desiredUnits: 100n }).find((c) => c.units === 100n)!;
    expect(base.local?.stated).toBe(true);
    const r = round(rctx, base, emptyConcession(), ["100 tees by friday, every month"], { totalInr: toPaise("60000") });
    expect(r.move.kind).toBe("countered");
    const local = r.move.offer!.local!;
    expect(local.stated).toBe(true);
    expect(local.total % 5_000n).toBe(0n); // ₹50 steps above ₹10,000
    expect(local.total).toBeLessThan(toPaise("81000"));
    expect(local.total).toBeGreaterThan(toPaise("72000"));
    expect(r.move.offer!.status).not.toBe("rejected");
  });
});

describe("an agreed price stays quotable for as long as the agent says", () => {
  const ttl = 86_400_000;
  // A cost model that stays fresh for the days these tests move forward.
  const ctx = ctxWith({}, { freshUntil: NOW + 30 * ttl });
  const base = offerFor(ctx, 100n);
  const texts = ["We need 100 tees for an offsite.", "Can you do $700?"];

  it("accepts the buyer's return at a lapsed counter's price and makes that price quotable again", () => {
    const r1 = round(ctx, base, emptyConcession(), texts, { total: usd(700) });
    expect(r1.move.kind).toBe("countered");
    const t = total(r1.move);
    const later = NOW + 2 * ttl;
    // The counter lapsed: on its own it can no longer be quoted.
    expect(lapsedOffer(ctx, r1.state, r1.move.offer!, later)).toBe(NOW + ttl);
    // The buyer comes back and takes exactly that price.
    const r2 = negotiatePrice({ ctx: { ...ctx, now: later }, base, ask: { total: t }, req: noReq, buyerTexts: [...texts, "OK, we take it at that price."], state: r1.state, now: later });
    expect(r2.move.kind).toBe("accepted");
    expect(r2.move.offer!.candidateId).toBe(r1.move.offer!.candidateId);
    expect(r2.move.expiresAt).toBe(later + ttl);
    expect(lapsedOffer(ctx, r2.state, r2.move.offer!, later + 1)).toBeUndefined();
    expect(lapsedOffer(ctx, r2.state, r2.move.offer!, later + ttl + 1)).toBe(later + ttl);
  });

  it("records the deadline it shows when a final or paused offer is for a new quantity", () => {
    const c = ctxWith({ negotiation: { maxRounds: 10 } });
    const b = offerFor(c, 100n);
    const req = { ...noReq, budget: usd(700) };
    const t0 = ["We need 100 tees, budget $700."];
    const r1 = round(c, b, emptyConcession(), t0, { total: usd(600) }, req);
    const r2 = round(c, b, r1.state, [...t0, "$600."], { total: usd(600) }, req);
    const r3 = round(c, b, r2.state, [...t0, "$600!"], { total: usd(600) }, req);
    expect(r3.move.kind).toBe("final");
    // Fewer tees and nothing new: the agent pauses with a price for the new quantity, and the deadline it shows binds.
    const r4 = negotiatePrice({ ctx: c, base: b, ask: { total: usd(350), units: 60n }, req, buyerTexts: [...t0, "Then 60 tees for $350."], state: r3.state, now: NOW });
    expect(r4.move.kind).toBe("paused");
    expect(r4.move.offer!.units).toBe(60n);
    const shown = r4.move.expiresAt!;
    expect(shown).toBe(r3.move.expiresAt);
    expect(r4.move.offer!.prepaidTotal).toBeLessThan(usd(600));
    expect(lapsedOffer(c, r4.state, r4.move.offer!, shown)).toBeUndefined();
    expect(lapsedOffer(c, r4.state, r4.move.offer!, shown + 1)).toBe(shown);
  });

  it("treats a discounted agent price with no record as lapsed, and never a list price or a negotiation without rounds", () => {
    const r1 = round(ctx, base, emptyConcession(), texts, { total: usd(700) });
    const offer = r1.move.offer!;
    const pruned: ConcessionState = { ...r1.state, offers: [] };
    expect(lapsedOffer(ctx, pruned, offer, NOW)).toBe(0);
    expect(lapsedOffer(ctx, pruned, base, NOW)).toBeUndefined();
    expect(lapsedOffer(ctx, emptyConcession(), offer, NOW)).toBeUndefined();
  });

  it("never extends a standing offer's deadline by repeating it", () => {
    const r1 = round(ctx, base, emptyConcession(), texts, { total: usd(700) });
    const later = NOW + ttl / 2;
    const r2 = negotiatePrice({ ctx: { ...ctx, now: later }, base, ask: { total: usd(700) }, req: noReq, buyerTexts: [...texts, "$700."], state: r1.state, now: later });
    expect(r2.move.kind).toBe("held");
    expect(r2.move.expiresAt).toBe(NOW + ttl);
  });
});

describe("reading a price: unit prices and sizes", () => {
  it("multiplies only a price per unit, never a price per month or year", () => {
    expect(readPriceAsk("Can you do $500 per month for 100 tees?", 100n, "tee")).toMatchObject({ total: usd(500) });
    expect(readPriceAsk("how about $900/year", 100n, "tee")).toMatchObject({ total: usd(900) });
    expect(readPriceAsk("$7.50 per tee?", 100n, "tee")).toMatchObject({ total: usd(750) });
    expect(readPriceAsk("$7.50/tee?", 100n, "tee")).toMatchObject({ total: usd(750) });
    expect(readPriceAsk("$7.50 a piece", 100n, "tee")).toMatchObject({ total: usd(750) });
    expect(readPriceAsk("$7.50 per unit", 100n, "tee")).toMatchObject({ total: usd(750) });
  });

  it("ignores an amount too large to represent instead of failing", () => {
    const huge = `can you do $${"9".repeat(400)}?`;
    expect(() => readPriceAsk(huge, 100n, "tee")).not.toThrow();
    expect(readPriceAsk(huge, 100n, "tee")).toBeUndefined();
  });
});

describe("CodeRabbit round 2", () => {
  it("reads a price per the product's proper plural unit as a unit price, and that plural as a quantity", () => {
    expect(readPriceAsk("Can you do $7.50 per deliveries?", 100n, "delivery")).toMatchObject({ total: usd(750) });
    expect(readPriceAsk("Can you do $7.50 per delivery?", 100n, "delivery")).toMatchObject({ total: usd(750) });
    expect(readPriceAsk("We need 100 deliveries, can you do 900?", 100n, "delivery")).toMatchObject({ total: usd(900) });
    expect(readPriceAsk("Can you do $500 per month?", 100n, "delivery")).toMatchObject({ total: usd(500) });
  });

  it("lets a stored final offer go once the seller's rules no longer allow it, and offers a price the new rules clear", () => {
    const c = ctxWith({ negotiation: { maxRounds: 10 } });
    const b = offerFor(c, 100n);
    const req = { ...noReq, budget: usd(700) };
    const t0 = ["We need 100 tees, budget $700."];
    const r1 = round(c, b, emptyConcession(), t0, { total: usd(600) }, req);
    const r2 = round(c, b, r1.state, [...t0, "$600."], { total: usd(600) }, req);
    const r3 = round(c, b, r2.state, [...t0, "$600!"], { total: usd(600) }, req);
    expect(r3.move.kind).toBe("final");
    const finalTotal = r3.move.offer!.prepaidTotal;
    // The seller raises the floor above that final price.
    const raised = ctxWith({ negotiation: { maxRounds: 10 } }, { floorUnitPrice: 8_800_000n });
    expect(finalTotal).toBeLessThan(880_000_000n);
    const r4 = round(raised, b, r3.state, [...t0, "$600?"], { total: usd(600) }, req);
    expect(r4.move.offer!.status).not.toBe("rejected");
    expect(r4.move.offer!.prepaidTotal).toBeGreaterThanOrEqual(880_000_000n);
    // Unchanged rules keep the final at its price.
    const same = round(c, b, r3.state, [...t0, "$600?"], { total: usd(600) }, req);
    expect(same.move.offer!.prepaidTotal).toBe(finalTotal);
  });

  it("states no deadline for a best and final offer at list, while still timing the stall", () => {
    const b = offerFor(ctx, 10n);
    const t0 = ["We need 10 tees."];
    const r1 = round(ctx, b, emptyConcession(), [...t0, "Can you do $80?"], { total: usd(80) });
    expect(r1.move).toMatchObject({ kind: "held", reason: "small_order" });
    const r2 = round(ctx, b, r1.state, [...t0, "$80?"], { total: usd(80) });
    expect(r2.move.kind).toBe("final");
    expect(r2.move.offer!.prepaidTotal).toBe(usd(100));
    expect(r2.move.expiresAt).toBeUndefined();
    expect(r2.state.final?.expiresAt).toBe(NOW + 86_400_000);
  });
});
