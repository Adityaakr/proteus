/**
 * On a price turn a model never states a price: the price statement in the reply is the concession policy's own
 * sentence (negotiationLines), and every model sentence with a figure or price talk is removed. Covered for both model
 * adapters with the model mocked to write exactly the replies that used to get through: the buyer's own number quoted
 * as the agent's offer, and the agent's offer described as a limit.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

let nextText = "";
vi.mock("../src/lib/claude", () => ({
  CLAUDE_FOR: { "chat:extract": { model: "test-haiku" }, "chat:reply": { model: "test-sonnet" } },
  askClaude: vi.fn(async () => ({ json: undefined, text: nextText, stopReason: "end_turn", model: "test-sonnet" })),
}));
vi.mock("openai", () => ({
  default: class {
    chat = { completions: { create: async () => ({ choices: [{ message: { content: nextText } }] }) } };
  },
}));

import { emptyConcession, formatUsd, getQuoteCandidates, toMicro, toPublicCandidate, toPublicMove, type CostModel, type EvaluationContext, type Policy, type Product, type Requirements } from "@proteus/domain";
import { negotiationLines, stripPriceTalk, type ComposeInput } from "../src/agent/adapter";
import { createAnthropicAdapter } from "../src/agent/anthropic";
import { createOpenRouterAdapter } from "../src/agent/openrouter";
import { composeNegotiationReply, composeRuleBased } from "../src/agent/rule-based";
import { chatPricing } from "../src/services/negotiation";

/** Tees at $10 (10 minimum) or $9 from 100; a private floor of $8 a tee. */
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
const cost: CostModel = { version: 1, variableCostPerUnit: 0n, directCostPerDeal: 0n, txCostBps: 0n, freshUntil: Date.UTC(2027, 0, 1), floorUnitPrice: 8_000_000n };
const policy: Policy = { version: 1, minMarginBps: 0n, maxDiscountBps: 2500n, approvalThreshold: toMicro("100000"), prepaidMinimum: 0n, availableCapacityUnits: 20_000n, quoteTtlSeconds: 86_400, allowNonPositiveContribution: true };
const NOW = Date.UTC(2026, 11, 4, 12, 0, 0);
const ctx: EvaluationContext = { product: tees, cost, policy, now: NOW };
const knowledge = { options: [{ name: "Colour", values: ["Black", "White", "Navy"] }], variants: [], notes: ["Printed tees ship in 5 working days."], policies: [] };

/** The buyer asks for 100 tees, then pushes with "$700?": the agent counters above it. */
function priceTurn(latest = "Too pricey. Can you do $700?"): { input: ComposeInput; offer: string; said: string } {
  const req: Requirements = { integrations: [], notes: [], openQuestions: [], desiredUnits: 100n };
  const first = getQuoteCandidates(ctx, req);
  const texts = ["We need 100 tees for an offsite.", latest];
  const r = chatPricing({ ctx, requirements: req, state: emptyConcession(), priced: true, latest, buyerTexts: texts, prior: first, now: NOW });
  expect(r.move?.kind).toBe("countered");
  const move = toPublicMove(r.move!);
  const input: ComposeInput = {
    productName: tees.name,
    unitLabel: "tee",
    requirements: req,
    offers: r.candidates.filter((c) => c.status !== "rejected").map(toPublicCandidate),
    rejected: [],
    injectionDetected: false,
    turns: texts.map((content) => ({ role: "buyer" as const, content })),
    negotiation: move,
    facts: { termDays: 30, refundPolicy: tees.refundPolicy, billableUnit: tees.billableUnit, supportedIntegrations: [], capabilities: [], knowledge },
  };
  return { input, offer: formatUsd(move.offer!.prepaidTotal), said: negotiationLines(move, "tee").join(" ") };
}

const adapters = [
  ["Anthropic", () => createAnthropicAdapter()],
  ["OpenRouter", () => createOpenRouterAdapter()],
] as const;

describe("a model never states a price on a price turn", () => {
  beforeEach(() => {
    nextText = "";
  });

  for (const [name, make] of adapters) {
    describe(name, () => {
      it("drops a model sentence that quotes the buyer's own price as the agent's offer", async () => {
        const { input, offer, said } = priceTurn();
        expect(offer).not.toBe("$700.00");
        nextText = "Thanks for the details on your offsite. I can do 100 tees for $700.00.";
        const { reply } = await make().composeReply(input);
        expect(reply).not.toContain("I can do 100 tees for $700.00");
        expect(reply.startsWith("Thanks for the details on your offsite.")).toBe(true);
        // The only price statement is the concession policy's, with the agent's real offer.
        expect(reply).toContain(said);
        expect(reply).toContain(offer);
      });

      it("drops a model sentence that describes the agent's offer as a limit", async () => {
        const { input, offer, said } = priceTurn();
        nextText = `Glad to help. We cannot accept less than ${offer}.`;
        const { reply } = await make().composeReply(input);
        expect(reply).not.toMatch(/accept less than/i);
        expect(reply).toBe(`Glad to help.\n\n${said}\n\n${composeRuleBased(input).split("\n\n").slice(1).join("\n\n")}`.replace(/\n\n$/, ""));
      });

      it("drops prices written in words, discounts and deadlines the model adds", async () => {
        const { input, said } = priceTurn();
        nextText = "Happy to help. Eight hundred is the best I can do. I could add ten percent off. That stands until Friday.";
        const { reply, steps } = await make().composeReply(input);
        expect(reply.split("\n\n")[0]).toBe("Happy to help.");
        expect(reply).not.toMatch(/eight hundred|percent|friday/i);
        expect(reply).toContain(said);
        expect(steps.some((s) => s.state === "blocked" && /price/.test(s.label))).toBe(true);
      });

      it("sends the deterministic reply alone when every model sentence talks price", async () => {
        const { input } = priceTurn();
        nextText = "Our lowest is $750. That's our floor.";
        const { reply } = await make().composeReply(input);
        expect(reply).toBe(composeRuleBased(input));
      });
    });
  }
});

describe("the price-free filter", () => {
  it("keeps plain conversation and removes any figure or price talk", () => {
    expect(stripPriceTalk("Thanks for reaching out! Happy to help with your offsite.").text).toBe("Thanks for reaching out! Happy to help with your offsite.");
    for (const x of ["We can do 100 tees.", "That works out to $7 each.", "It is about seven hundred dollars.", "I can sharpen the price.", "There is a little room left.", "This is my best and final.", "Our minimum stands.", "That holds until Friday.", "A 5% discount works.", "We can lower it a bit."]) {
      expect(stripPriceTalk(x, "tee").text, x).toBe("");
    }
  });

  it("removes figure-free limit idioms, unasked concession promises and non-Latin text", () => {
    for (const x of ["I can't come down any further.", "That's as far as I can go.", "I can knock a bit more off if you commit.", "We're flexible if you order more.", "हम आठ सौ डॉलर पर कर सकते हैं।", "We could do ८५० for the lot.", "We can do it for ｓｅｖｅｎ ｈｕｎｄｒｅｄ.", "We can do it for eigh\u200Bt."]) {
      expect(stripPriceTalk(x, "tee").text, x).toBe("");
    }
    expect(stripPriceTalk("Merci, happy to help with your café order.", "tee").text).toBe("Merci, happy to help with your café order.");
    expect(stripPriceTalk("Happy to help! I can't come down any further.", "tee").text).toBe("Happy to help!");
  });
});

describe("a price turn still answers the buyer's other questions", () => {
  it("answers colours and delivery from the seller's site after the price statement", () => {
    const { input, said } = priceTurn("Can you do $700? What colours do you have, and how long is delivery?");
    const reply = composeRuleBased(input);
    expect(reply.startsWith(said)).toBe(true);
    expect(reply).toContain("Colour: Black, White, Navy.");
    expect(reply).toContain("Printed tees ship in 5 working days.");
    // A model reply keeps the same facts, written by code, even though its own sentences may not carry figures.
    expect(composeNegotiationReply(input, "Good question on delivery: it ships in 5 working days.").reply).toContain("Printed tees ship in 5 working days.");
  });
});
