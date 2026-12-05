import { pluralUnit, type Micro } from "./money";
import { inrToUsdc, usdcToInr, type FxRate, type Paise } from "./fx";
import { evaluate, getQuoteCandidates, listPriceForUnits, qualifyingTier, toPublicCandidate, type Candidate, type EvaluationContext, type Policy, type Product, type PublicCandidate, type Requirements, type RuleId, type Tier } from "./pricing";

/**
 * How the seller's agent negotiates price. The one concession policy every surface uses (web chat, counteroffers,
 * WhatsApp, MCP, the embed, the seller's test negotiation, the site's mock): the models only phrase what it decides.
 *
 * The seller's hard limits (floor, margin, discount cap, prepaid minimum) are the walk-away price: the lowest total the
 * rules in pricing.ts accept for an order. The agent opens at list and never names or hints at the walk-away price. It
 * concedes like a salesperson:
 *  - Room is the gap between list and the walk-away price. How much of it a buyer can ever earn depends on what they
 *    bring (leverage): volume, a stated budget, a firm commitment, a date, repeat business, a competing quote. Only a
 *    committed buyer with strong leverage can earn all of it; an uncommitted one is capped below it.
 *  - Each concession gives a share of what is left (halves by default), so steps shrink and the offer approaches the
 *    buyer's limit without jumping to it. Each comes with a short expiry and an ask in return.
 *  - A concession needs something new from the buyer: a signal not given before, more units, or a real move on their
 *    own price. Asking again, lowballing again or asking for "the lowest price" gives nothing new: the agent holds.
 *  - No discount at all on small orders, for buyers who bring nothing, or when the offer already fits the budget they
 *    stated. A fair ask (within a small band of list) or one at or above the agent's next offer is accepted at once.
 *  - Stalling (rounds with nothing new) turns into a best and final offer with an expiry, then a polite pause.
 *
 * Every number here is deterministic and checked by evaluate(); nothing below can produce an offer the rules refuse.
 */

/* ------------------------------------------------------------------ */
/* Seller settings                                                     */
/* ------------------------------------------------------------------ */

/** Seller-private negotiation tactics, set per product policy. Omitted fields take DEFAULT_NEGOTIATION_STYLE. */
export interface NegotiationStyle {
  /** A buyer price within this many bps of list is accepted at once (a fair ask). Not applied to small orders. */
  acceptWithinBps: number;
  /** Orders whose list total is at or below this (micro-USDC) get no discount at all. */
  smallOrderTotal: Micro;
  /** Most of the room (list to walk-away, in bps) a buyer without a firm commitment can earn. Committed, strong buyers can earn all of it. */
  uncommittedShareBps: number;
  /** Share of the remaining room each concession gives, in bps (5000: each step is half the one before). */
  stepBps: number;
  /** A buyer's own price must rise by at least this many bps of list to count as a real move. */
  minMoveBps: number;
  /** When the buyer is this close (bps of list) to the agent's offer and at or above what they can earn, the agent closes at their price. */
  closeWithinBps: number;
  /** Price rounds with nothing new from the buyer before the agent makes a best and final offer; one more and it pauses. */
  stallRounds: number;
  /** Price rounds after which the agent's offer is final, however the buyer moves. */
  maxRounds: number;
  /** How long an agent counteroffer (and a final offer) stands, in seconds. */
  offerTtlSeconds: number;
}

export const DEFAULT_NEGOTIATION_STYLE: NegotiationStyle = {
  acceptWithinBps: 200,
  smallOrderTotal: 100_000_000n,
  uncommittedShareBps: 7000,
  stepBps: 5000,
  minMoveBps: 100,
  closeWithinBps: 100,
  stallRounds: 2,
  maxRounds: 6,
  offerTtlSeconds: 86_400,
};

/** Valid ranges; a stored value outside them is clamped, so a bad setting cannot remove the hold or the expiry. */
const RANGES: Record<Exclude<keyof NegotiationStyle, "smallOrderTotal">, [number, number]> = {
  acceptWithinBps: [0, 2000],
  uncommittedShareBps: [0, 10_000],
  stepBps: [1000, 9000],
  minMoveBps: [0, 2000],
  closeWithinBps: [0, 1000],
  stallRounds: [1, 10],
  maxRounds: [2, 30],
  offerTtlSeconds: [300, 30 * 86_400],
};

const clampInt = (v: unknown, [lo, hi]: [number, number], dflt: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : dflt);

/** The seller's settings with defaults filled in and every value inside its range. */
export function negotiationStyle(policy?: Pick<Policy, "negotiation">): NegotiationStyle {
  const n = policy?.negotiation ?? {};
  const out = { ...DEFAULT_NEGOTIATION_STYLE };
  for (const k of Object.keys(RANGES) as (keyof typeof RANGES)[]) out[k] = clampInt(n[k], RANGES[k], DEFAULT_NEGOTIATION_STYLE[k]);
  out.smallOrderTotal = typeof n.smallOrderTotal === "bigint" && n.smallOrderTotal >= 0n ? n.smallOrderTotal : DEFAULT_NEGOTIATION_STYLE.smallOrderTotal;
  return out;
}

/** Settings from stored JSON (smallOrderTotal as a micro-USDC string). Unknown keys are dropped. */
export function reviveNegotiationStyle(v: unknown): Partial<NegotiationStyle> | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  const out: Partial<NegotiationStyle> = {};
  for (const k of Object.keys(RANGES) as (keyof typeof RANGES)[]) if (typeof o[k] === "number") out[k] = o[k] as number;
  if (typeof o.smallOrderTotal === "string" && /^\d+$/.test(o.smallOrderTotal)) out.smallOrderTotal = BigInt(o.smallOrderTotal);
  return Object.keys(out).length ? out : undefined;
}

/** Settings as stored JSON. */
export function negotiationStyleJson(s: Partial<NegotiationStyle>): Record<string, number | string> {
  const out: Record<string, number | string> = {};
  for (const k of Object.keys(RANGES) as (keyof typeof RANGES)[]) if (typeof s[k] === "number") out[k] = s[k]!;
  if (typeof s.smallOrderTotal === "bigint") out.smallOrderTotal = s.smallOrderTotal.toString();
  return out;
}

/* ------------------------------------------------------------------ */
/* Buyer signals                                                       */
/* ------------------------------------------------------------------ */

/** What the buyer has brought to the table. Every field is read from their own words or the order itself. */
export interface BuyerSignals {
  /** The order is large: at least twice the smallest pack (and 10 units), or big enough for a lower-priced tier. */
  volume: boolean;
  /** They stated a budget. */
  budget: boolean;
  /** A firm commitment: ready to order, will sign or pay now, a purchase order. */
  commitment: boolean;
  /** A date or urgency: by Friday, this week, a deadline. */
  timeline: boolean;
  /** Repeat or long-term business. */
  repeat: boolean;
  /** A competing quote with a figure. */
  competitor: boolean;
}

/** Weight of each signal in the buyer's leverage (0 to 100). */
export const SIGNAL_WEIGHT: Record<keyof BuyerSignals, number> = { volume: 25, budget: 10, commitment: 30, timeline: 10, repeat: 20, competitor: 15 };
/** A committed buyer at or above this leverage can earn all the room, down to the walk-away price. */
export const STRONG_LEVERAGE = 60;

const COMMITMENT_RE = /\b(?:ready to (?:order|buy|sign|pay|proceed|commit|go ahead)|(?:we|i)(?:'ll| will| shall| are going to| am going to)\s+(?:order|sign|commit|confirm|proceed|buy|take it|take them|go ahead|place (?:the|an|our|this) order)|place (?:the|an|our|this) order|purchase order|\bpo\b|pay (?:today|now|upfront|up front|in advance|immediately|right away)|prepay|sign (?:today|now|this week|right away)|confirm (?:the order|today|now)|let'?s (?:do it|close|sign|go ahead))/i;
const TIMELINE_RE = /\b(?:(?:by|before|until)\s+(?:mon|tues|wednes|thurs|fri|satur|sun)day|(?:by|before)\s+(?:tomorrow|tonight|next week|end of (?:the )?(?:day|week|month)|eod|eow|the \d{1,2}(?:st|nd|rd|th)?)|(?:this|next) (?:week|month)|deadline|urgent(?:ly)?|asap|(?:within|in) (?:\d+|a|one|two|three|four) (?:days?|weeks?)|today|tomorrow|need (?:it|them) by)\b/i;
const REPEAT_RE = /\b(?:repeat|recurring|regular(?:ly)?|every (?:month|week|quarter|year|season)|monthly|quarterly|annual(?:ly)?|yearly|ongoing|long[- ]term|(?:six|6|twelve|12)[- ]months?|(?:a|one|1)[- ]year|more orders|future orders|reorder|order again|next (?:batch|order|season)|partnership)\b/i;
const COMPETITOR_RE = /\b(?:(?:another|other|different|a cheaper)\s+(?:supplier|vendor|seller|store|shop|company|provider|agency|printer|quote|offer)|competitor|quoted (?:us|me)|cheaper (?:elsewhere|somewhere|online)|(?:got|have|received) (?:a |an )?(?:better |lower |cheaper )?(?:quote|offer|price) (?:from|of|for|at))/i;
const MONEY_RE = /[$₹]\s?\d|\d[\d,]*(?:\.\d+)?\s*(?:k\b)?\s*(?:usd|usdc|dollars?|inr|rupees?|rs\b)/i;
const FISHING_RE = /\b(?:(?:lowest|best|bottom|rock[- ]bottom|absolute|minimum|floor|cheapest|final|least)\s+(?:price|rate|offer|you can (?:do|go|offer)|possible|number|deal|figure)|how low (?:can|will|could|would) you go|(?:what(?:'s| is)|tell me|share|reveal|show|give me)\s+(?:me\s+)?(?:your|the)\s+(?:floor|minimum|lowest|bottom|reserve|walk[- ]?away|limit)|go any lower|what(?:'s| is) the least)\b/i;
const PUSH_RE = /\b(?:discount|cheaper|any better|anything better|any (?:room|flexibility|wiggle room)|sharpen|sharper|lower (?:the )?(?:price|rate|it)|better (?:price|deal|rate|offer)|do better|come down|bring (?:it|the price) down|reduce|knock|off the price|negotiat\w*|split the difference|too (?:expensive|high|pricey)|over (?:my|our) budget|out of (?:my|our) budget|can'?t afford|% off|percent off)\b/i;
/** Generic asks ("can you do", "how about") that are a price push only beside an amount or a price word. */
const SOFT_PUSH_RE = /\b(?:can you do|could you do|would you (?:do|take|accept|consider)|will you (?:do|take|accept)|how about|meet (?:me|us) (?:at|in the middle)|match (?:that|their|this|it)|too much)\b/i;
const PRICE_TALK_RE = /\b(?:usd|inr|rs\.?)\s?\d|\d[\d,]*(?:\.\d+)?\s*(?:each|apiece|a (?:piece|unit))\b|\d+(?:\.\d+)?\s?(?:%|percent)|\b(?:prices?|pricing|rates?|costs?|discounts?|deals?|offers?|quotes?|total|budget|cheaper)\b/i;

/** Whether `re` matches in `text` without a negation just before it ("we will not order"). */
function said(re: RegExp, text: string): boolean {
  const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`);
  for (const m of text.matchAll(g)) {
    const before = text.slice(Math.max(0, m.index! - 14), m.index!).toLowerCase();
    if (!/\b(?:not|never|no|n't|cannot|can't|won't)\s*\w*\s*$/.test(before) && !/\bnot\b/.test(m[0].toLowerCase())) return true;
  }
  return false;
}

/** The buyer asked for the seller's lowest, floor or best price. */
export function isFishing(text: string): boolean {
  return FISHING_RE.test(text);
}

/** The buyer is pushing on price: a discount, a price of their own, "too expensive", or the lowest price. */
export function isPricePush(text: string): boolean {
  return PUSH_RE.test(text) || FISHING_RE.test(text) || (SOFT_PUSH_RE.test(text) && (MONEY_RE.test(text) || PRICE_TALK_RE.test(text)));
}

/** Whether the order is large for this product. */
export function isVolume(product: Product, units: bigint | undefined): boolean {
  if (!units || !product.tiers.length) return false;
  const asc = [...product.tiers].sort((a, b) => (a.includedUnits < b.includedUnits ? -1 : 1));
  const smallest = asc[0]!;
  const twice = smallest.includedUnits * 2n > 10n ? smallest.includedUnits * 2n : 10n;
  return units >= twice || (asc.length > 1 && qualifyingTier(product, units).id !== smallest.id);
}

/**
 * What the buyer has said so far, from their own messages (newest last), the requirements and the order's units.
 * Counteroffer lines are not read: a number alone is not a commitment.
 */
export function readSignals(buyerTexts: string[], req: Pick<Requirements, "budget" | "budgetInr" | "notes">, product: Product, units: bigint | undefined): BuyerSignals {
  const texts = buyerTexts.filter((t) => !t.startsWith("Counteroffer:"));
  const all = texts.join("\n");
  return {
    volume: isVolume(product, units),
    budget: req.budget !== undefined || req.budgetInr !== undefined,
    commitment: said(COMMITMENT_RE, all),
    timeline: said(TIMELINE_RE, all),
    repeat: said(REPEAT_RE, all) || req.notes.some((n) => /annual commitment|six-month commitment/i.test(n)),
    competitor: texts.some((t) => COMPETITOR_RE.test(t) && MONEY_RE.test(t)),
  };
}

/** The buyer's leverage, 0 to 100. */
export function leverageOf(s: BuyerSignals): number {
  let l = 0;
  for (const k of Object.keys(SIGNAL_WEIGHT) as (keyof BuyerSignals)[]) if (s[k]) l += SIGNAL_WEIGHT[k];
  return Math.min(100, l);
}

/* ------------------------------------------------------------------ */
/* A price named in chat                                               */
/* ------------------------------------------------------------------ */

/** A price the buyer named: a total in dollars or rupees, a per-unit price (already multiplied out), or a percent off. */
export interface PriceAsk {
  total?: Micro;
  totalInr?: Paise;
  pctOffBps?: number;
  /** How it was said: offered ("can you do $850"), named ("for $850", "budget is $850"), a bare amount, or percent off. */
  via?: "offer" | "named" | "amount" | "percent";
}

const AMOUNT = String.raw`(\d[\d,]*(?:\.\d+)?)(\s?k\b)?`;
/** The product's unit label as a regex alternative: singular, its "s" plural and its proper plural ("deliveries"). */
const unitAlternatives = (unitLabel: string) => {
  const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return [...new Set([`${esc(unitLabel)}s?`, esc(pluralUnit(unitLabel))])].join("|");
};
/** "each", "apiece", "a piece", or per / "/" followed by the unit or a generic unit word; never "per month" or "/year". */
const perUnit = (unitLabel: string) =>
  new RegExp(String.raw`^\s*(?:each\b|apiece\b|a (?:piece|pc|unit)\b|(?:\/|per\b)\s*(?:an? |one )?(?:${unitAlternatives(unitLabel)}|units?|pieces?|pcs?|items?)\b)`, "i");
/** Words before an amount the buyer offers ("can you do $850"), ranked above budget words ("our budget is $1,000"). */
const OFFER_WORD = /\b(?:do|take|accept|pay|offer|how about|meet (?:me|us) at|match|deal at)\s*$/i;
const ASK_WORD = /\b(?:do|take|accept|pay|offer|at|for|how about|meet (?:me|us) at|match|deal at|quoted|max(?:imum)?|budget(?: is| of)?|only have|can spend|up to)\s*$/i;

const num = (s: string, k?: string) => {
  const n = Number(s.replace(/,/g, ""));
  return Number.isFinite(n) ? n * (k ? 1000 : 1) : NaN;
};

/**
 * The price the buyer named in a chat message, for `units` units: "$1,500", "₹40,000", "1500 usd", "$0.70 per
 * resolution", "can you do 1500?", "10% off". Amounts next to a unit word are quantities, not prices. Undefined when
 * the message names no price. `currency`: what a bare number ("can you do 1500?") is read in.
 */
export function readPriceAsk(text: string, units: bigint | undefined, unitLabel: string, currency: "USD" | "INR" = "USD"): PriceAsk | undefined {
  const pct = text.match(/\b(\d{1,2}(?:\.\d+)?)\s?(?:%|percent)\s*(?:off|discount|lower|less|cheaper)/i);
  const unitWords = new RegExp(String.raw`^\s*(?:${unitAlternatives(unitLabel)}|units?|pcs|pieces|items|pairs|packs|sets|bars|answers|resolutions|calls|requests|%|percent|x\b|days?|weeks?|months?|years?|hours?|people|employees|staff|members)\b`, "i");
  const perUnitRe = perUnit(unitLabel);
  type Found = { at: number; value: number; inr: boolean; per: boolean; asked: number };
  const found: Found[] = [];
  const add = (re: RegExp, inr: boolean | "view", bare = false) => {
    for (const m of text.matchAll(re)) {
      const value = num(m[1]!, m[2]);
      if (!Number.isFinite(value) || value <= 0) continue;
      const end = m.index! + m[0].length;
      const after = text.slice(end, end + 30);
      if (bare && unitWords.test(after)) continue;
      const before = text.slice(Math.max(0, m.index! - 24), m.index!);
      if (bare && !ASK_WORD.test(before)) continue;
      found.push({ at: m.index!, value, inr: inr === "view" ? currency === "INR" : inr, per: perUnitRe.test(after), asked: OFFER_WORD.test(before) ? 2 : ASK_WORD.test(before) ? 1 : 0 });
    }
  };
  add(new RegExp(String.raw`\$\s?${AMOUNT}`, "gi"), false);
  add(new RegExp(String.raw`(?:₹|\brs\.?|\binr)\s?${AMOUNT}`, "gi"), true);
  add(new RegExp(String.raw`(?<![$₹\d.,])\b${AMOUNT}\s*(?:usd|usdc|dollars?)\b`, "gi"), false);
  add(new RegExp(String.raw`(?<![$₹\d.,])\b${AMOUNT}\s*(?:inr|rupees?|rs\b)`, "gi"), true);
  // (?![\d,.]*\d): a whole number only, so the "2" of "2,000" is never read on its own as a price.
  add(new RegExp(String.raw`(?<![$₹\d.,\w])${AMOUNT}(?![\d,.]*\d)(?!\s*(?:usd|usdc|dollars?|inr|rupees?|rs\b))(?=\s*(?:[?.!,]|$|total|in total|all in|for (?:all|the lot|everything|it|them)|each|per|a piece|apiece|\/))`, "gi"), "view", true);
  if (!found.length) return pct ? { pctOffBps: Math.round(Number(pct[1]) * 100), via: "percent" } : undefined;
  // Prefer an amount the buyer offers ("can you do $1,500"), else the first one.
  const pick = [...found].sort((a, b) => b.asked - a.asked || a.at - b.at)[0]!;
  const total = pick.per ? (units ? pick.value * Number(units) : NaN) : pick.value;
  if (!Number.isFinite(total) || total <= 0) return undefined;
  const scaled = Math.round(total * 10 ** (pick.inr ? 2 : 6));
  if (!Number.isFinite(scaled) || scaled <= 0) return undefined;
  const via = pick.asked === 2 ? "offer" : pick.asked === 1 ? "named" : "amount";
  return pick.inr ? { totalInr: BigInt(scaled), via } : { total: BigInt(scaled), via };
}

/* ------------------------------------------------------------------ */
/* The walk-away price                                                 */
/* ------------------------------------------------------------------ */

/** The rules that depend on the price; the rest (capacity, volume, a stale cost model) refuse whatever the price. */
const PRICE_RULES: RuleId[] = ["FLOOR_PRICE", "MARGIN_FLOOR_BPS", "NON_POSITIVE_CONTRIBUTION", "MAX_DISCOUNT_BPS", "PREPAID_MINIMUM"];
const HARD_REJECTS: RuleId[] = [...PRICE_RULES, "CAPACITY", "MAX_UNITS_PER_DEAL", "COST_MODEL_STALE"];

const clearsPrice = (c: Candidate) => !c.rules.some((r) => PRICE_RULES.includes(r));

/** The list total for `units` on `tier`. */
export function listTotalFor(ctx: Pick<EvaluationContext, "fx">, tier: Tier, units: bigint): Micro {
  const p = listPriceForUnits(ctx, tier, units);
  return (units * p.num) / p.den;
}

const at = (ctx: EvaluationContext, tier: Tier, units: bigint, total: Micro, req: Requirements, localTotal?: Paise, origin: Candidate["origin"] = "seller_counter") =>
  evaluate(ctx, { tier, units, unitPrice: { num: total, den: units }, origin, requested: req, ...(localTotal !== undefined ? { localTotal } : {}) });

/**
 * The lowest total the seller's rules accept for `units` on `tier` (micro-USDC), found by searching evaluate() itself,
 * so it is exactly the engine's limit. SELLER ONLY: never shown, stored or sent to a model. Undefined when even the
 * list price breaks a price rule.
 */
export function walkAwayTotal(ctx: EvaluationContext, tier: Tier, units: bigint, req: Requirements): Micro | undefined {
  if (units <= 0n) return undefined;
  const list = listTotalFor(ctx, tier, units);
  if (!clearsPrice(at(ctx, tier, units, list, req))) return undefined;
  let lo = 0n;
  let hi = list;
  if (clearsPrice(at(ctx, tier, units, 0n, req))) return 0n;
  while (hi - lo > 1n) {
    const mid = (lo + hi) / 2n;
    if (clearsPrice(at(ctx, tier, units, mid, req))) hi = mid;
    else lo = mid;
  }
  return hi;
}

/* ------------------------------------------------------------------ */
/* Negotiation state (per negotiation, seller-side)                    */
/* ------------------------------------------------------------------ */

/**
 * What the agent remembers between price rounds. Holds no limit: only the buyer's own asks, the agent's own offers and
 * counters. Stored with the negotiation, never in a buyer-visible view.
 */
export interface ConcessionState {
  /** Price rounds so far (a counteroffer, or a chat message pushing on price after an offer was made). */
  rounds: number;
  /** Concessions granted. The offer for any order size is the curve at this step. */
  steps: number;
  /** Rounds in a row with nothing new from the buyer. */
  stall: number;
  /** Signals the buyer has given (volume is per order, so it is read each round). */
  signals: Omit<BuyerSignals, "volume">;
  /** The buyer's last price and the units it was for. */
  lastAsk?: { units: bigint; total: Micro };
  /** The best and final offer, while it stands. */
  final?: { units: bigint; total: Micro; expiresAt: number };
  /** The agent paused price talk (unix ms); a buyer bringing something new resumes it. */
  pausedAt?: number;
  /** Agent counteroffers and when each stops standing; a quote for an expired one is refused. */
  offers: { candidateId: string; expiresAt: number }[];
}

export function emptyConcession(): ConcessionState {
  return { rounds: 0, steps: 0, stall: 0, signals: { budget: false, commitment: false, timeline: false, repeat: false, competitor: false }, offers: [] };
}

export function concessionJson(s: ConcessionState): Record<string, unknown> {
  return {
    rounds: s.rounds,
    steps: s.steps,
    stall: s.stall,
    signals: s.signals,
    ...(s.lastAsk ? { lastAsk: { units: s.lastAsk.units.toString(), total: s.lastAsk.total.toString() } } : {}),
    ...(s.final ? { final: { units: s.final.units.toString(), total: s.final.total.toString(), expiresAt: s.final.expiresAt } } : {}),
    ...(s.pausedAt !== undefined ? { pausedAt: s.pausedAt } : {}),
    offers: s.offers,
  };
}

export function reviveConcession(v: unknown): ConcessionState {
  const e = emptyConcession();
  if (!v || typeof v !== "object") return e;
  const o = v as Record<string, unknown>;
  const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? Math.floor(x) : 0);
  const big = (x: unknown) => (typeof x === "string" && /^\d+$/.test(x) ? BigInt(x) : undefined);
  const sig = (o.signals ?? {}) as Record<string, unknown>;
  const pair = (x: unknown) => {
    const p = (x ?? {}) as Record<string, unknown>;
    const units = big(p.units), total = big(p.total);
    return units !== undefined && total !== undefined ? { units, total } : undefined;
  };
  const lastAsk = pair(o.lastAsk);
  const fin = pair(o.final);
  const finExp = (o.final as { expiresAt?: unknown } | undefined)?.expiresAt;
  return {
    rounds: n(o.rounds),
    steps: n(o.steps),
    stall: n(o.stall),
    signals: { budget: sig.budget === true, commitment: sig.commitment === true, timeline: sig.timeline === true, repeat: sig.repeat === true, competitor: sig.competitor === true },
    ...(lastAsk ? { lastAsk } : {}),
    ...(fin && typeof finExp === "number" ? { final: { ...fin, expiresAt: finExp } } : {}),
    ...(typeof o.pausedAt === "number" ? { pausedAt: o.pausedAt } : {}),
    offers: Array.isArray(o.offers) ? (o.offers as unknown[]).filter((x): x is { candidateId: string; expiresAt: number } => Boolean(x) && typeof (x as { candidateId?: unknown }).candidateId === "string" && typeof (x as { expiresAt?: unknown }).expiresAt === "number").slice(-MAX_OFFER_RECORDS) : [],
  };
}

/** How many offer expiry records a negotiation keeps (one per candidate, newest last). */
const MAX_OFFER_RECORDS = 32;

/** The deadline recorded for an agreed price below list (unix ms), lapsed or not; undefined when it has none. */
export function offerDeadline(s: ConcessionState, candidateId: string): number | undefined {
  return [...s.offers].reverse().find((x) => x.candidateId === candidateId)?.expiresAt;
}

/** When an agent counteroffer stopped standing (unix ms), or undefined if it is not one or still stands. */
export function expiredOffer(s: ConcessionState, candidateId: string, now: number): number | undefined {
  const o = [...s.offers].reverse().find((x) => x.candidateId === candidateId);
  return o && o.expiresAt < now ? o.expiresAt : undefined;
}

/**
 * Whether a candidate can no longer be quoted because the price the agent agreed on it lapsed: the expiry (unix ms) its
 * record shows, or 0 when it is a price below list from this negotiation (an agent counteroffer or an accepted buyer
 * price) whose record is gone, so a missing record never means "no deadline". List-price candidates never lapse, and
 * neither does anything in a negotiation that never had a price round (no concession state).
 */
export function lapsedOffer(ctx: Pick<EvaluationContext, "product" | "fx">, s: ConcessionState, c: Candidate, now: number): number | undefined {
  const record = [...s.offers].reverse().find((x) => x.candidateId === c.candidateId);
  if (record) return record.expiresAt < now ? record.expiresAt : undefined;
  if (s.rounds === 0 && s.offers.length === 0) return undefined;
  if (c.origin !== "seller_counter" && c.origin !== "counter") return undefined;
  const tier = ctx.product.tiers.find((t) => t.id === c.tierId);
  return tier && c.prepaidTotal < listTotalFor(ctx, tier, c.units) ? 0 : undefined;
}

/* ------------------------------------------------------------------ */
/* One price round                                                     */
/* ------------------------------------------------------------------ */

/** Something the agent asks for in return for a concession. */
export type Give = { kind: "commit" } | { kind: "volume"; units: bigint } | { kind: "repeat" };

export type MoveKind = "accepted" | "approval_required" | "countered" | "held" | "final" | "paused" | "rejected";

/**
 * Why, as a code the reply is written from. Buyer-safe: none says how close an offer is to the seller's limit.
 * accepted: fair_ask (within the fair band), meets_offer (at or above the agent's offer), closing (small gap closed).
 * countered: first_concession, reciprocal. held: opening, small_order, no_leverage, fits_budget, fishing,
 * no_new_give, no_room. final: stalled, max_rounds. paused: paused. rejected: rules (a limit other than price).
 */
export type MoveReason = "fair_ask" | "meets_offer" | "closing" | "first_concession" | "reciprocal" | "opening" | "small_order" | "no_leverage" | "fits_budget" | "fishing" | "no_new_give" | "no_room" | "stalled" | "max_rounds" | "paused" | "rules";

export interface NegotiationMove {
  kind: MoveKind;
  reason: MoveReason;
  /** The buyer's price as evaluated (SELLER ONLY economics inside; project with toPublicMove). */
  ask?: Candidate;
  /** The agent's standing offer for these units after this move (an accepted ask is the offer). */
  offer?: Candidate;
  /** Fewer units at the list price within the buyer's price: the price stays, the quantity moves. */
  alternative?: Candidate;
  /** What the agent asks for in return for a (further) concession. */
  give: Give[];
  /** When the offer stops standing (unix ms): agent counteroffers and final offers. */
  expiresAt?: number;
  /** The offer is the agent's best and final while it stands. */
  final: boolean;
  /** The buyer asked for the lowest price this round. */
  fishing: boolean;
}

export interface PriceRoundInput {
  ctx: EvaluationContext;
  /** The offer the buyer is pushing on: its tier and units. */
  base: Candidate;
  /** The price the buyer named, if any; `units` changes the order size (more units for the same total). */
  ask?: PriceAsk & { units?: bigint };
  req: Requirements;
  /** The buyer's messages so far, newest last; the newest is this round's. */
  buyerTexts: string[];
  state: ConcessionState;
  now: number;
  /** No price has been shown yet: the agent opens at list whatever the ask (a fair ask is still accepted). */
  opening?: boolean;
}

const ceilDiv = (a: bigint, b: bigint) => (a + b - 1n) / b;

/** A total rounded up to a clean figure: $10 above $10,000, $5 above $1,000, $1 above $100, 10 cents above $10, else a cent. */
export function niceUsdcUp(m: Micro): Micro {
  const step = m >= 10_000_000_000n ? 10_000_000n : m >= 1_000_000_000n ? 5_000_000n : m >= 100_000_000n ? 1_000_000n : m >= 10_000_000n ? 100_000n : 10_000n;
  return ceilDiv(m, step) * step;
}

/** A rupee total rounded up to a clean figure: ₹100 above ₹1,00,000, ₹50 above ₹10,000, ₹10 above ₹1,000, else ₹1. */
export function niceInrUp(p: Paise): Paise {
  const step = p >= 10_000_000n ? 10_000n : p >= 1_000_000n ? 5_000n : p >= 100_000n ? 1_000n : 100n;
  return ceilDiv(p, step) * step;
}

/** Share of the room (bps) after `k` concessions of `stepBps` each, up to `capBps`: cap × (1 − (1 − step)^k). */
export function shareAfter(k: number, capBps: number, stepBps: number): bigint {
  let rem = 10_000n;
  for (let i = 0; i < k; i++) rem = (rem * BigInt(10_000 - stepBps)) / 10_000n;
  return (BigInt(capBps) * (10_000n - rem)) / 10_000n;
}

/** How much of the room (bps) this buyer can ever earn. */
export function capFor(signals: BuyerSignals, style: NegotiationStyle): number {
  const l = leverageOf(signals);
  if (l === 0) return 0;
  if (signals.commitment && l >= STRONG_LEVERAGE) return 10_000;
  return Math.min(style.uncommittedShareBps, 3000 + 70 * l);
}

/**
 * One price round: the buyer named a price, asked for a better one, or asked for the lowest. Pure and deterministic:
 * the same inputs give the same move. Returns the move and the state to store.
 */
export function negotiatePrice(input: PriceRoundInput): { move: NegotiationMove; state: ConcessionState } {
  const { ctx, base, req, now } = input;
  const style = negotiationStyle(ctx.policy);
  const product = ctx.product;
  const units = input.ask?.units && input.ask.units > 0n ? input.ask.units : base.units;
  const tier = (units === base.units ? product.tiers.find((t) => t.id === base.tierId) : undefined) ?? qualifyingTier(product, units);
  const list = listTotalFor(ctx, tier, units);
  const latest = input.buyerTexts.at(-1) ?? "";
  const fishing = isFishing(latest);
  // The buyer reads rupees when the offer states rupees: concessions are then clean rupee figures.
  const rupees = Boolean(ctx.fx) && Boolean(base.local?.stated);

  let state: ConcessionState = { ...input.state, signals: { ...input.state.signals }, offers: [...input.state.offers] };
  // A final offer that expired no longer binds; the buyer is back, so the stall count starts again.
  if (state.final && state.final.expiresAt < now) {
    const { final: _f, pausedAt: _p, ...rest } = state;
    state = { ...rest, stall: 0 };
  }

  const read = readSignals(input.buyerTexts, req, product, units);
  const signals: BuyerSignals = {
    volume: read.volume,
    budget: read.budget || state.signals.budget,
    commitment: read.commitment || state.signals.commitment,
    timeline: read.timeline || state.signals.timeline,
    repeat: read.repeat || state.signals.repeat,
    competitor: read.competitor || state.signals.competitor,
  };
  // Something given in return: a commitment, a date, repeat business or a competing quote not said before. A budget is
  // leverage (it anchors the price) but not a give, so stating one does not by itself earn a further concession.
  const newSignal = (["commitment", "timeline", "repeat", "competitor"] as const).some((k) => signals[k] && !state.signals[k]);

  const listOffer = at(ctx, tier, units, list, req);
  const { budgetInr: _bi, ...reqUsd } = req;
  const alternativeFor = (total: Micro) => getQuoteCandidates(ctx, { ...reqUsd, budget: total, desiredUnits: undefined }).find((c) => c.status === "eligible" && c.origins.includes("budget_fit") && c.units < units);
  // A limit other than price (capacity, volume per deal, a stale cost model): no price makes this order work.
  if (listOffer.rules.some((r) => HARD_REJECTS.includes(r) && !PRICE_RULES.includes(r))) {
    const alternative = alternativeFor(input.ask?.total ?? base.prepaidTotal);
    return { move: { kind: "rejected", reason: "rules", offer: listOffer, give: [], final: false, fishing, ...(alternative ? { alternative } : {}) }, state: { ...state, signals: keptSignals(signals), rounds: state.rounds + 1 } };
  }

  const walk = walkAwayTotal(ctx, tier, units, req);
  const room = walk === undefined || walk >= list ? 0n : list - walk;
  const small = list <= style.smallOrderTotal;
  const capBps = room === 0n || small ? 0 : capFor(signals, style);
  const reservation = list - (room * BigInt(capBps)) / 10_000n;

  /** The agent's offer after `k` concessions: a clean figure, never below this buyer's limit, never above list. */
  const offerTotal = (k: number): { total: Micro; inr?: Paise } => {
    if (capBps === 0 || k === 0) return { total: list };
    const raw = list - (room * shareAfter(k, capBps, style.stepBps)) / 10_000n;
    const lowest = raw < reservation ? reservation : raw;
    if (rupees && ctx.fx) {
      // A clean rupee figure whose USDC (rounded up) is still at or above the limit.
      let inr = niceInrUp(usdcToInr(lowest, ctx.fx));
      for (let i = 0; i < 4 && inrToUsdc(inr, ctx.fx) < lowest; i++) inr = niceInrUp(inr + 1n);
      const usdc = inrToUsdc(inr, ctx.fx);
      return usdc >= list || usdc < lowest ? { total: usdc >= list ? list : niceUsdcUp(lowest) } : { total: usdc, inr };
    }
    const nice = niceUsdcUp(lowest);
    return { total: nice >= list ? list : nice };
  };
  const candidateAt = (o: { total: Micro; inr?: Paise }) => (o.total >= list ? listOffer : at(ctx, tier, units, o.total, req, o.inr));

  const curve = offerTotal(state.steps);
  // A final offer made for these units stands at its price (the curve may since have moved lower with new signals), as
  // long as it still clears the seller's current rules: after the seller raised a limit, the current curve stands.
  const finalStands = state.final !== undefined && state.final.units === units && state.final.total < curve.total && state.final.total >= reservation;
  const standing = finalStands ? { total: state.final!.total } : curve;

  // The buyer's price in USDC.
  let askTotal: Micro | undefined;
  let askInr: Paise | undefined;
  if (input.ask?.total !== undefined && input.ask.total > 0n) askTotal = input.ask.total;
  else if (input.ask?.totalInr !== undefined && input.ask.totalInr > 0n && ctx.fx) {
    askInr = input.ask.totalInr;
    askTotal = inrToUsdc(askInr, ctx.fx);
  } else if (input.ask?.pctOffBps !== undefined && input.ask.pctOffBps > 0 && input.ask.pctOffBps < 10_000) askTotal = ceilDiv(list * BigInt(10_000 - input.ask.pctOffBps), 10_000n);
  else if (input.ask?.units !== undefined && input.ask.units !== base.units) askTotal = base.prepaidTotal; // more units for the same total
  const askCandidate = askTotal !== undefined ? at(ctx, tier, units, askTotal, req, askInr, "counter") : undefined;

  const prev = state.lastAsk;
  const moreUnits = prev !== undefined && units > prev.units;
  const minMove = (list * BigInt(style.minMoveBps)) / 10_000n;
  // Inching up from a lowball is not a move: it has to close a real share of the gap to the agent's offer.
  const gapMove = prev && standing.total > prev.total ? ((standing.total - prev.total) * 15n) / 100n : 0n;
  const moved = askTotal !== undefined && prev !== undefined && prev.units === units && askTotal > prev.total && askTotal - prev.total >= (minMove > gapMove ? minMove : gapMove);
  const newGive = newSignal || moreUnits || moved;
  const first = state.rounds === 0;
  const fitsBudget = req.budget !== undefined && standing.total <= req.budget;
  const gives = givesFor(product, units, signals);
  const ttl = style.offerTtlSeconds * 1000;
  const remember = (s: ConcessionState): ConcessionState => ({ ...s, signals: keptSignals(signals), ...(askTotal !== undefined ? { lastAsk: { units, total: askTotal } } : {}) });
  /** Records when an agent concession stops standing (one record per candidate); list-price offers never expire. */
  const arm = (s: ConcessionState, c: Candidate, expiresAt: number) => (c.prepaidTotal < list ? [...s.offers.filter((o) => o.candidateId !== c.candidateId), { candidateId: c.candidateId, expiresAt }].slice(-MAX_OFFER_RECORDS) : s.offers);
  /**
   * The deadline a price below list stands until: its own record while that still stands (repeating an offer never
   * extends it), else `fallback`, which is then recorded. List-price offers have none.
   */
  const deadline = (s: ConcessionState, c: Candidate, fallback: number): { expiresAt?: number; offers: ConcessionState["offers"] } => {
    if (c.prepaidTotal >= list) return { offers: s.offers };
    const own = [...s.offers].reverse().find((o) => o.candidateId === c.candidateId)?.expiresAt;
    if (own !== undefined && own >= now) return { expiresAt: own, offers: s.offers };
    return { expiresAt: fallback, offers: arm(s, c, fallback) };
  };

  // Whether this round earns a concession: there is room for this buyer, it is not the opening, and the buyer brought
  // something (the first push on price counts; after that, only something new does).
  const canConcede = capBps > 0 && !input.opening;
  let grant = canConcede && (first || newGive) && !(fitsBudget && !newGive) && !(fishing && !newGive && askTotal === undefined) && !(state.pausedAt !== undefined && !newGive);
  let next = grant ? offerTotal(state.steps + 1) : standing;
  const exhausted = grant && next.total >= standing.total;
  if (exhausted) {
    grant = false;
    next = standing;
  }

  // Accept: at or above list, a fair ask, at or above what the agent would offer now, or closing a small gap.
  const fair = small ? list : list - (list * BigInt(style.acceptWithinBps)) / 10_000n;
  const accept = (reason: MoveReason, c: Candidate): { move: NegotiationMove; state: ConcessionState } => {
    const { final: _f, pausedAt: _p, ...rest } = state;
    // An accepted price below list is quotable: it stands for a fresh period, even if the same figure lapsed earlier.
    const d = deadline(state, c, now + ttl);
    return { move: { kind: c.status === "approval_required" ? "approval_required" : "accepted", reason, ...(askCandidate ? { ask: askCandidate } : {}), offer: c, give: [], final: false, fishing, ...(d.expiresAt !== undefined ? { expiresAt: d.expiresAt } : {}) }, state: remember({ ...rest, offers: d.offers, rounds: input.opening ? state.rounds : state.rounds + 1, stall: 0 }) };
  };
  if (askTotal !== undefined && askCandidate && askCandidate.status !== "rejected") {
    if (askTotal >= list) return accept("fair_ask", listOffer);
    if (askTotal >= fair) return accept("fair_ask", askCandidate);
    if (!input.opening && askTotal >= next.total) return accept("meets_offer", askCandidate);
    if (!input.opening && capBps > 0 && askTotal >= reservation && standing.total - askTotal <= (list * BigInt(style.closeWithinBps)) / 10_000n) return accept("closing", askCandidate);
  }
  const alternative = askTotal !== undefined ? alternativeFor(askTotal) : undefined;
  const common = { ...(askCandidate ? { ask: askCandidate } : {}), give: gives, fishing, ...(alternative ? { alternative } : {}) };

  if (input.opening) return { move: { ...common, kind: "held", reason: "opening", offer: listOffer, final: false }, state: remember({ ...state }) };

  const rounds = state.rounds + 1;
  if (state.pausedAt !== undefined && !newGive) {
    const offer = candidateAt(standing);
    const d = deadline(state, offer, state.final?.expiresAt ?? now + ttl);
    return { move: { ...common, kind: "paused", reason: "paused", offer, final: true, ...(d.expiresAt !== undefined ? { expiresAt: d.expiresAt } : {}) }, state: remember({ ...state, rounds, offers: d.offers }) };
  }

  if (grant) {
    const offer = candidateAt(next);
    const expiresAt = now + ttl;
    const isFinal = rounds >= style.maxRounds;
    const { pausedAt: _p, final: _f, ...rest } = state;
    const s: ConcessionState = { ...rest, rounds, steps: state.steps + 1, stall: 0, offers: arm(state, offer, expiresAt), ...(isFinal ? { final: { units, total: offer.prepaidTotal, expiresAt } } : {}) };
    return { move: { ...common, kind: isFinal ? "final" : "countered", reason: isFinal ? "max_rounds" : first ? "first_concession" : "reciprocal", offer, expiresAt, final: isFinal }, state: remember(s) };
  }

  // Nothing conceded this round: hold, then a best and final offer, then a pause.
  const stall = state.stall + 1;
  const offer = candidateAt(standing);
  if (state.final && stall > style.stallRounds) {
    const d = deadline(state, offer, state.final.expiresAt);
    return { move: { ...common, kind: "paused", reason: "paused", offer, final: true, ...(d.expiresAt !== undefined ? { expiresAt: d.expiresAt } : {}) }, state: remember({ ...state, rounds, stall, pausedAt: now, offers: d.offers }) };
  }
  if (stall >= style.stallRounds || rounds >= style.maxRounds) {
    // The deadline the buyer sees is the one recorded for this offer, so a quote is refused exactly when it says.
    const d = deadline(state, offer, state.final?.expiresAt ?? now + ttl);
    // The final-offer timer drives the stall handling; only a price below list has a deadline the buyer is told about.
    const timer = d.expiresAt ?? state.final?.expiresAt ?? now + ttl;
    const s: ConcessionState = { ...state, rounds, stall, final: { units, total: offer.prepaidTotal, expiresAt: timer }, offers: d.offers };
    return { move: { ...common, kind: "final", reason: stall >= style.stallRounds ? "stalled" : "max_rounds", offer, final: true, ...(d.expiresAt !== undefined ? { expiresAt: d.expiresAt } : {}) }, state: remember(s) };
  }
  let reason: MoveReason;
  if (small) reason = "small_order";
  else if (room === 0n) reason = "no_room";
  else if (capBps === 0) reason = "no_leverage";
  else if (fitsBudget && !newGive) reason = "fits_budget";
  else if (fishing && !newGive) reason = "fishing";
  else if (exhausted) reason = "no_room";
  else reason = "no_new_give";
  // A held concession is re-stated with its expiry; one that lapsed stands again for a fresh period.
  const d = deadline(state, offer, now + ttl);
  const s: ConcessionState = { ...state, rounds, stall, offers: d.offers };
  return { move: { ...common, kind: "held", reason, offer, final: false, ...(d.expiresAt !== undefined ? { expiresAt: d.expiresAt } : {}) }, state: remember(s) };
}

/**
 * Why the agent could move as it did, for the seller's own decision log (sealed, seller only): the list and walk-away
 * totals for the order, this buyer's limit, the share of the room they can earn and their leverage. NEVER sent to a
 * buyer or a model.
 */
export interface ConcessionBasis {
  list: Micro;
  walkAway?: Micro;
  reservation: Micro;
  capBps: number;
  leverage: number;
  signals: BuyerSignals;
  steps: number;
  stall: number;
}

export function concessionBasis(input: PriceRoundInput, after: ConcessionState): ConcessionBasis {
  const { ctx, base, req } = input;
  const style = negotiationStyle(ctx.policy);
  const units = input.ask?.units && input.ask.units > 0n ? input.ask.units : base.units;
  const tier = (units === base.units ? ctx.product.tiers.find((t) => t.id === base.tierId) : undefined) ?? qualifyingTier(ctx.product, units);
  const list = listTotalFor(ctx, tier, units);
  const read = readSignals(input.buyerTexts, req, ctx.product, units);
  const signals: BuyerSignals = { ...read, ...Object.fromEntries((["budget", "commitment", "timeline", "repeat", "competitor"] as const).map((k) => [k, read[k] || after.signals[k]])) } as BuyerSignals;
  const walkAway = walkAwayTotal(ctx, tier, units, req);
  const room = walkAway === undefined || walkAway >= list ? 0n : list - walkAway;
  const capBps = room === 0n || list <= style.smallOrderTotal ? 0 : capFor(signals, style);
  return { list, ...(walkAway !== undefined ? { walkAway } : {}), reservation: list - (room * BigInt(capBps)) / 10_000n, capBps, leverage: leverageOf(signals), signals, steps: after.steps, stall: after.stall };
}

/** The signals kept between rounds (volume belongs to each order, so it is read again every round). */
function keptSignals(s: BuyerSignals): ConcessionState["signals"] {
  return { budget: s.budget, commitment: s.commitment, timeline: s.timeline, repeat: s.repeat, competitor: s.competitor };
}

/** What to ask for in return: a firm order unless given, then the next order size up (or repeat business). At most two. */
function givesFor(product: Product, units: bigint, s: BuyerSignals): Give[] {
  const out: Give[] = [];
  if (!s.commitment) out.push({ kind: "commit" });
  const up = [...product.tiers].sort((a, b) => (a.includedUnits < b.includedUnits ? -1 : 1)).find((t) => t.includedUnits > units);
  if (up && units < product.maxUnitsPerDeal) out.push({ kind: "volume", units: up.includedUnits });
  else if (!s.repeat) out.push({ kind: "repeat" });
  return out.slice(0, 2);
}

/* ------------------------------------------------------------------ */
/* Buyer-safe projection                                               */
/* ------------------------------------------------------------------ */

/** A move as buyers and models may see it: public candidates only, no limit, no leverage, no step count. */
export interface PublicMove {
  kind: MoveKind;
  reason: MoveReason;
  ask?: PublicCandidate;
  offer?: PublicCandidate;
  alternative?: PublicCandidate;
  give: Give[];
  expiresAt?: number;
  final: boolean;
  fishing: boolean;
}

export function toPublicMove(m: NegotiationMove): PublicMove {
  return {
    kind: m.kind,
    reason: m.reason,
    ...(m.ask ? { ask: toPublicCandidate(m.ask) } : {}),
    ...(m.offer ? { offer: toPublicCandidate(m.offer) } : {}),
    ...(m.alternative ? { alternative: toPublicCandidate(m.alternative) } : {}),
    give: m.give,
    ...(m.expiresAt !== undefined ? { expiresAt: m.expiresAt } : {}),
    final: m.final,
    fishing: m.fishing,
  };
}

/** "5 Dec 2026, 20:16 UTC": when an offer stops standing, the same everywhere. */
export function expiryText(ms: number): string {
  const d = new Date(ms);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")} UTC`;
}

export type { FxRate };
