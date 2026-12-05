# How offers are priced · Proteus AI docs

Source: <https://app.proteus.co.in/docs/pricing> · facts as of 2026-11-22 · all docs: <https://app.proteus.co.in/docs.md>

_Code decides the price; the model only writes the words._

For sellers setting their rules, and buyers wondering how an offer was made. You will learn how offers are built from your price tiers, which rules every offer must pass, what happens to counteroffers and large orders, and what the AI may and may not do.

_Diagram: From a buyer's message to the offers on screen. Only the green box reaches the buyer as a price._

The buyer's message is read by Claude Haiku into fields (units, budget, integrations, open questions). The pricing engine, which is code, builds candidates from the seller's tiers and checks each against the seller's rules. A candidate that passes is an offer; one above the approval threshold waits for the seller; one that breaks a rule is refused with a public reason. Claude Sonnet writes the reply from the offers only, and a figure check replaces any reply with an unlisted figure by a fixed reply before the buyer sees it.

<a id="pricing-candidates"></a>

### Where offers come from

- Every tier at its list price.
- The units the buyer asked for, at the price of the largest tier that quantity qualifies for.
- A budget fit: the most units the buyer's budget buys at the best tier it qualifies for, rounded down to a step of 100 when it is 100 or more.
- Offers that pass come first, then those that need approval; within each, the one sized to the request comes first ([pricing.ts](https://github.com/Adityaakr/proteus/blob/main/packages/domain/src/pricing.ts#L251)).

<a id="pricing-rules"></a>

### The rules every offer must pass

| Rule | Breaks when | Result |
|---|---|---|
| Floor price | The prepaid total is below units × the seller's lowest price per unit (set per product, for example by Create your deal agent) | Refused |
| Margin floor | The expected contribution margin is below the seller's floor | Refused |
| Positive contribution | The offer would not cover its cost (unless the product is labelled as a test) | Refused |
| Discount cap | The unit price is further below list than the cap allows | Refused |
| Minimum prepaid | The prepaid total is below the seller's minimum | Refused |
| Capacity | More units than the capacity the seller set (it is not counted down as orders come in) | Refused |
| Units per deal | More units than the product's maximum for one agreement | Refused |
| Fresh cost model | The seller's cost inputs are past their fresh-until date | Refused |
| Approval threshold | The prepaid total is above the threshold | Waits for the seller |
| Integrations | A requested integration is not supported | Offered, with it excluded from the terms |

_The price rules (floor, contribution, discount, minimum) share one public reason, so a buyer cannot tell which private limit it hit ([pricing.ts](https://github.com/Adityaakr/proteus/blob/main/packages/domain/src/pricing.ts#L196))._

<a id="pricing-counter"></a>

### Counteroffers

A buyer can propose a total for the same units, or more units for the same total (`POST /api/negotiations/{id}/counter`), or push on price in chat ("any discount?", "can you do $850?"). One concession policy answers both ([concession.ts](https://github.com/Adityaakr/proteus/blob/main/packages/domain/src/concession.ts#L1)). The agent opens at list and comes down in shrinking steps, each for something the buyer gives: more units, a firm order, a deadline, repeat business or a competing quote. It asks for one of those in return. "No commitment" means a buyer who brings no leverage, and that buyer gets no discount; a buyer with leverage but no firm commitment can earn small first steps, capped at `uncommittedShareBps` of the room; only a committed buyer with strong leverage approaches the seller's limit. Small orders and offers that already fit the stated budget also keep the list price. A price at or above the agent's next offer is accepted at once; above the approval threshold, the seller is asked to approve once the buyer turns it into a quote.

A buyer who repeats the same price, inches up or asks for the lowest price gets the price held, then a best and final offer that stands until a stated time, then a pause until they bring something new. A price below the floor is answered like any other low price, so the answers do not locate the floor, and the agent never states, estimates or hints at it: on a price turn the price sentence is always the policy's own, and the model only writes the conversation around it, with any of its sentences that carries a figure or talks about price removed. Sellers tune the steps, the stall limit and how long an offer stands per product (`negotiation` in the policy); the defaults are in the [API reference](https://github.com/Adityaakr/proteus/blob/main/docs/api.md#L106). Each negotiation allows 12 counters and each IP 40 in every 10-minute window.

<a id="pricing-example"></a>

### A worked example

A tee seller lists Starter (from 1 tee at $6.60) and Bulk (from 100 tees at $6.50). Its private rules: cost $3.00 per tee, margin floor 35%, discount cap 5%, minimum prepaid $5, approval above $500. A buyer writes "40 tees, budget $250".

| Candidate | Units × price | Prepaid | Result |
|---|---|---|---|
| The 40 tees asked for (Starter, the largest tier 40 qualifies for) | 40 × $6.60 | $264.00 | Offer, listed first |
| Budget fit: Bulk needs 100 tees, so Starter: $250 buys 37 | 37 × $6.60 | $244.20 | Offer |
| Starter tier as listed | 1 × $6.60 | $6.60 | Offer |
| Bulk tier as listed | 100 × $6.50 | $650.00 | Waits for the seller (above $500) |

_Every offer clears the 35% floor: at $6.60 a tee the margin is ($6.60 − $3.00) / $6.60 = 54.5%._

The buyer then counters "40 tees for $230", $5.75 a tee: 12.9% below the list price, past the 5% cap. The agent neither accepts it nor drops to the cap. It comes down one step to 40 tees for $261.00, says it would need a firm order or 100 tees to go further, and offers what $230 buys at list price: 34 tees for $224.40. Asked again for $230 with nothing new, it holds at $261.00. When the buyer says they will place the order today at $255, that is above the agent's next step, so it accepts $255.00.

<a id="pricing-model"></a>

### What the model may do

- **Read the request.** Claude Haiku turns the conversation into fields: units, budget, integrations, open questions.
- **Write the words.** Claude Sonnet writes the reply from the public offers, the product's public terms and the seller's other products. It never sees costs, floors or the policy.
- **Figure check.** A reply carrying a dollar amount or a number of four or more digits that is not among the offers, the buyer's own budget or the seller's other products is replaced by a fixed reply ([anthropic.ts](https://github.com/Adityaakr/proteus/blob/main/server/src/agent/anthropic.ts#L94)). Smaller numbers and numbers in words are not caught, but the price never comes from the reply.
- **Price turns.** When the buyer pushes on price, the model writes only the conversation around the offer. Any of its sentences with a figure (digits, amounts or numbers in words, percentages, dates) or talk of price, offers or limits is removed, and the price statement is the concession policy's own sentence ([rule-based.ts](https://github.com/Adityaakr/proteus/blob/main/server/src/agent/rule-based.ts#L203)).
- **Injection attempts.** Buyer text that tries to override the policy is logged as blocked and evaluated normally; prices do not change.
- **Whole catalog.** The agent can point the buyer to the seller's product that fits better, with its list price, without making an offer on it.
- **No model, still priced.** Without a model key, replies are rule-based; the offers are the same because they never came from the model.

<a id="pricing-commit"></a>

### Policy commitments on Arc

For sellers registered on Arc, each policy version is committed as a salted hash to ProteusPolicyRegistry, and every quote names the version it used. A commitment proves what was published and when, not how the engine ran. List them with `GET /api/public/sellers/{seller}/policies`, each with its transaction.
