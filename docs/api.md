# Proteus AI API (v0)

Base path `/api`. JSON in and out. Money crosses the wire as **strings of integer micro-USDC** (`"1440000000"` = $1,440) unless a field name ends in `Usd`, in which case it is a decimal string for display. Units are integer strings. Addresses and hashes are hex strings.

Every response carries `network: "testnet" | "sandbox" | "illustrative"` where a label applies. Buyer-facing responses NEVER include seller cost, margin or rule ids; those appear only under `/api/app/*`.

## Auth

- Buyer routes: no account. The buyer's wallet address is attached when they sign terms. Negotiation and deal routes are keyed by unguessable ids.
- Seller routes (`/api/app/*`): cookie session. `POST /api/app/session/sandbox` creates a session for the visibly labeled sandbox seller (no credentials; this is the judge path). `POST /api/app/session/siwe` (nonce + signature from the configured `OWNER_ADDRESS`) is the real owner path.
- Service execution: `Authorization: Bearer <dealApiKey>` issued once at provisioning.

## Public

```
GET  /api/health
  -> { ok, network, chainId, escrowAddress, usdcAddress, agentAdapter: "rule-based"|"anthropic", relayer: "circle"|"viem"|"none" }

GET  /api/public/sellers/:sellerSlug
  -> { slug, name, label: "sandbox"|"live", currency: SellerCurrency, products: [PublicProduct] }

GET  /api/public/sellers/:sellerSlug/products/:productSlug
  -> PublicProduct
```

`PublicProduct = { slug, name, billableUnit, unitLabel, capabilities[], supportedIntegrations[], tiers: [{ id, name, includedUnits, unitPriceUsd, prepaidTotalUsd, prepaidTotal (micro), includes[], inr: { unitPrice, prepaidTotal, stated } | null }], currency: { display, rate: FxRate | null }, termDays, refundPolicy, starters: string[] }`

### Currency: USD or INR (2026-11-23)

Escrow, signed terms and settlement are always USDC (1 USDC = 1 USD). Rupees are a way to state and read prices; nothing is paid in rupees.

- `FxRate = { currency: "INR", perUsd: "92.68", asOf: "YYYY-MM-DD", kind: "fixed"|"reference", source }`: rupees per 1 USD, dated. `fixed` is the seller's own rate; `reference` is the European Central Bank's daily reference rate (via frankfurter.dev, the feed the importer already suggests rates from), refreshed by the server every 6 hours and stored in `fx_rates`, so a restart or an unreachable feed keeps the last published rate with its date.
- `SellerCurrency = { display: "USD"|"INR", mode: "fixed"|"reference"|null, rate: FxRate | null, reference: FxRate | null }`. `display` is what buyers see first; `rate` is what rupee amounts are stated at (the seller's fixed rate, else the reference rate; `null` when neither exists, and then there are no rupees anywhere). `mode` is null when the seller chose no rate.
- A tier's `inr` is the seller's own rupee price when it set one (`stated: true`), else its USDC converted at the rate for display (`stated: false`), else `null`. Decimal strings (`"1050.00"`).
- Rounding: rupees to USDC (a rupee list price, a rupee counter) divide by the rate and round **up** to the cent (to 0.0001 below 1 USDC), so ₹1,050 at ₹92.68/$ is 11.33 USDC and ₹45,000 is 485.55 USDC. A rupee list price converts the offer's rupee total once (50 × ₹900 = ₹45,000, so 485.55 USDC), never a rounded USDC unit price times the units. A rupee budget rounds **down**, and is compared in rupees against a rupee list price. USDC to rupees (display only) rounds to the nearest paisa and is shown to the rupee with "≈".
- Buyers choose: the embed (every mode), the store, product pages, the deal desk and the checkout have a USD/INR switch, default the seller's display currency, remembered per seller in the browser. Amounts read as `₹1,050 (≈ 11.33 USDC)` or `$11.33 (≈ ₹1,050)`.

```
GET  /api/app/currency        -> SellerCurrency
PUT  /api/app/currency        { display: "USD"|"INR", rate: { mode: "fixed", perUsd, asOf } | { mode: "reference" } | null }
  -> SellerCurrency           (400: INR first without a rate, a rate that is not more than 0 or has more than 4 decimals,
                               a missing or future date; 409: the reference rate is unavailable, or the rate is removed
                               while a product has rupee prices or floors; 403 for the shared example seller)
```

## Negotiation (buyer)

```
POST /api/negotiations           { sellerSlug, productSlug, buyerAddress?, currency?: "USD"|"INR" }
  -> Negotiation & { buyerKey }   (returned once; send it as X-Negotiation-Key on every /api/negotiations/:id call,
                                   or be signed in as the owner of buyerAddress; otherwise 403 negotiation_key_required)

GET  /api/negotiations/:id
  -> Negotiation

POST /api/negotiations/:id/messages   { content, currency?: "USD"|"INR" }
  -> Negotiation            (includes the agent's reply turn(s) and any new offers. `currency` is the buyer's choice:
                             the reply quotes in it, "₹45,000 (≈ 485.55 USDC)", and later replies keep it. A budget in
                             rupees ("₹45,000", "Rs 45000", "45,000 INR") is converted at the seller's rate, rounded down.)

POST /api/negotiations/:id/consult    { content, current? }
  -> Negotiation            (store conversations: an open question that names no product. Adds a "consult" turn whose
                             payload `consult` holds { intro, picks: [{ slug, name, unitLabel, reason, fromPrice }],
                             questions, needs }; picks come from the seller's listed products and prices from their
                             tiers. No offers are priced and requirements are unchanged.)

POST /api/negotiations/:id/counter    { candidateId, targetTotal?: micro, targetTotalInr?: "45000", targetUnits?: units, currency? }
  -> Negotiation            (adds a decision turn whose payload `decision` is { decision, reasons, candidate, offer?,
                             alternative?, expiresAt?, final }. decision is the agent's answer from the seller's
                             concession policy (see "Negotiation"): approved (the buyer's price is accepted) |
                             countered (the agent came down to `offer`) | held (the price stays at `offer`) |
                             final (best and final; until expiresAt when below list) | paused (no more price talk
                             until the buyer brings something new) | approval_required | rejected (a limit other
                             than price; `alternative` is what the budget buys at list). A price below the seller's
                             floor is answered like any other low price, never with a refusal that would locate the
                             floor.
                             targetTotalInr is converted at the seller's rate, rounded up to the cent, and kept as the
                             offer's rupee total; 409 when the seller has no rate)

POST /api/negotiations/:id/quotes     { candidateId }
  -> Quote
```

```
Negotiation = {
  id, publicId, sellerSlug, productSlug, status: "open"|"quoted"|"accepted"|"closed",
  requirements: { desiredUnits?, budget?, integrations[], openQuestions[], assumptions[] },
  turns: [{ id, role: "buyer"|"agent"|"system", content, createdAt, kind?: "message"|"offers"|"decision"|"clarify",
            offers?: [Offer], decision?: { decision, reasons[], candidate?: Offer, offer?: Offer, alternative?: Offer,
                                           expiresAt?: iso, final } }],
  offers: [Offer],                      // current eligible + approval_required candidates (public projection)
  // An agent turn with customRequest: { items } answered a request for something the seller does not list (below).
  activity: [{ at, label, state: "done"|"working" }],   // sanitized progress for ReasoningText/AgentActivity on the buyer side
  currency: { buyer: "USD"|"INR", display, rate: FxRate | null },   // buyer: what the agent quotes in
}
Offer = PublicCandidate from @proteus/domain plus { unitPriceUsd, prepaidTotalUsd, overagePriceUsd?,
  local: { currency: "INR", unitPrice: "1050.00", total: "45000.00", stated, rate: FxRate } | null }
```

Each offer fixes its rate: `local.rate` is the dated rate it was priced at, and, for a seller that chose a rate (fixed or reference), a quote copies `local` into the signed public terms as `localPrice`. A seller that never chose one signs no rupee amount; its buyers can still read rupees at the reference rate, marked "≈". For an offer whose price depends on the rate (a rupee list price or a rupee floor), the rate is part of the candidate id: once the rate moves, `POST /quotes` answers 409 "The exchange rate was updated after this offer was made. Ask for a fresh offer at today's rate." A USD-priced offer keeps its rupee figure as a display at the rate it was made with.

```
```

A buyer who asks for a kind of product the seller does not list ("i want caps" at a store with no caps) gets no offers for it. The server checks every kind the message asks for (read by rule, and by the model when one is configured) against every listed product ([`agent/unlisted.ts`](../server/src/agent/unlisted.ts)): a kind counts as listed when a listed product's name ends with that kind (ignoring trailing colour, size or variant words, so "Classic Tee - Black" is a tee) or its unit is that kind. A word only in a product's summary or the middle of its name ("Loop Cap Bottle") does not make the kind listed. When none is listed, the reply says so plainly, names the closest listed products (the same kind, then the same family, such as other apparel) or what the seller lists, and offers to send the seller a custom request. The product's requirements and offers stay as they were. When the buyer's next message answers that offer (a yes, a quantity, a date or contact details, naming no listed product; asking for the item again with nothing more, or asking about a listed product such as "how much for 20 t-shirts?", is not the request), the agent records a `custom_request` decision, keeps the message in the conversation for the seller, and notifies the seller (`custom_request` event, without the buyer's text). A message that also asks for something listed gets that product's offers and a plain note that the rest is not listed, with no custom request offer. On the store's own deal desk before any product is chosen, the same ask gets a recommendation (a `consult` turn) whose intro says the item is not listed, whose picks are the closest listed products, and whose question is the custom request offer; the turn's payload carries `customRequest: { items }` and the buyer's answer is sent to the seller the same way. When the seller lists several products of the kind asked for ("i want caps" at a store with fourteen caps), routing names those products by their names before any product sold per that unit (a "Bucket Hat" sold per cap) and recommends among them; once on one of them, the reply names the others with their smallest list pack so the buyer can choose.

### How the agent negotiates price (2026-12-04)

One concession policy ([`packages/domain/src/concession.ts`](../packages/domain/src/concession.ts)) decides every price
the agent offers, counters or accepts, in every channel: web chat, the embed, the store, WhatsApp, MCP
`proteus_negotiate`, `POST /counter`, the mock site and the seller's test negotiation. The price statement in every
reply is the policy's own sentence; a model only writes the conversation around it (see "The floor stays private").

- **When it runs.** On `POST /counter`, and on a chat message that pushes on price: a price of the buyer's own
  ("can you do $850?"), "any discount?", "too expensive", "what's your lowest price?", or a budget below the standing
  offer. The first time prices are shown the agent opens at list, even when the first message already pushes.
- **How it concedes.** The room is list minus the seller's walk-away (the lowest total every price rule accepts,
  found by search over the engine, never stored or shown). What a buyer can earn depends on their leverage: order
  volume, a stated budget, a firm commitment (order or pay now), a deadline, repeat business and a competing quote.
  A buyer who brings no leverage ("no commitment" in this sense) gets no discount. A buyer with leverage but no firm
  commitment can earn small first steps, capped at `uncommittedShareBps` of the room (scaled by leverage); only a
  committed buyer with strong leverage approaches the walk-away. Each concession gives `stepBps` of what is left, so
  offers come down in shrinking steps and approach the limit without dropping to it. A step is made only for something
  new from the buyer (a commitment, a deadline, repeat business, a competing quote, more units, or a real move on their
  own price); each counter names what the agent wants in return. Offers are rounded up to clean figures.
- **When it does not discount.** Orders whose list total is at or below `smallOrderTotal`; a buyer who brings no leverage
  (no volume, budget, commitment, deadline, repeat business or competing quote), which is what "no commitment" means here;
  an offer that already fits the buyer's stated budget; and a price within `acceptWithinBps` of list, which is simply
  accepted.
- **When it accepts.** The buyer's price is at or above the agent's next offer, or within `closeWithinBps` of the
  standing offer and above this buyer's limit.
- **Stalling.** A round with nothing new (the same lowball, inching up, asking for the lowest price) holds the price.
  After `stallRounds` such rounds the agent makes a best and final offer (below list it stands until `expiresAt`);
  after that it pauses price talk. A commitment, a date or more units resumes it. After `maxRounds` price rounds the
  next offer is final.
- **Expiry.** An agent offer below list, and a buyer price the agent accepts below list, stands for
  `offerTtlSeconds`; the deadline the buyer is shown (also on a best and final or a paused offer for a new quantity) is
  the one recorded, and repeating an offer never extends it. `POST /quotes` on it after that answers 409 "That offer
  stood until 5 Dec 2026, 12:00 UTC and has expired. Ask the agent for a fresh offer.", also when a later turn has
  taken the card off the table. A buyer who comes back and takes the same price again gets it for a fresh period. The
  deadline is checked before any quote setup (an open quote is not reused after it) and again just before the quote is
  stored, and a quote on such a price expires at the price's deadline when that comes before the seller's quote TTL, so
  neither a quote nor its signed terms outlive the offer. A discounted agent price whose record is gone (the
  negotiation keeps the latest 32) counts as expired. List-price offers do not expire this way: a best and final offer
  at list states no deadline. An agent offer priced under rules the seller has since changed is dropped from the table
  in favour of the fresh list option, and a stored best and final offer the current rules no longer allow gives way to
  a price they do.
- **The floor stays private.** Prompts carry only the public offers and the agent's stance, with no figure from the
  negotiation. On a price turn a model never states a price: every sentence it writes that carries a figure (digits,
  amounts or numbers in words, percentages, dates), talks about price, discounts, offers, budgets, limits or moving on
  price, or is not in Latin script is removed, and the price statement is the concession policy's own sentence
  ([`composeNegotiationReply`](../server/src/agent/rule-based.ts)), so neither the buyer's number nor a phrase about a
  limit can reach the buyer as the agent's offer. Answers from the seller's site to other questions in the same message
  ("$850? What colours?") follow it. On other turns a model reply that quotes a figure not in the offers, or talks about
  a floor, a minimum or the lowest price, is replaced by the deterministic reply. A price below the floor is answered like any other low price (countered or held), never with a refusal that
  would locate the floor. The seller's decision log (sealed) records each round with the walk-away, this buyer's limit
  and the leverage behind it.

The negotiation memory is `negotiations.concession` (rounds, concessions given, stall count, the buyer's last price, a
final offer and offer expiries); the seller view returns it as `concession`. Each price round's turns, decision log and
the negotiation's candidates and concession state are written in one transaction, so a decision the buyer sees always
names an offer the negotiation holds.

Per-product settings: `PATCH /api/app/products/:id/policy` with `negotiation` (each field optional; sent fields replace
the stored ones; `null` resets to the defaults). They are tactics within the limits, so they are not part of the policy
commitment.

| Field | Default | Range | Meaning |
| --- | --- | --- | --- |
| `acceptWithinBps` | 200 | 0–2000 | A price within this much of list is accepted at once (not on small orders). |
| `smallOrderTotal` | "100000000" ($100) | micro-USDC | Orders whose list total is at or below this get no discount. |
| `uncommittedShareBps` | 7000 | 0–10000 | Most of the room a buyer without a firm commitment can earn. |
| `stepBps` | 5000 | 1000–9000 | Share of the remaining room each concession gives. |
| `minMoveBps` | 100 | 0–2000 | How far (of list) the buyer's own price must rise to count as a move (also at least 15% of the gap). |
| `closeWithinBps` | 100 | 0–1000 | Accept when the buyer is this close (of list) to the standing offer and above their limit. |
| `stallRounds` | 2 | 1–10 | Rounds with nothing new before a best and final offer. |
| `maxRounds` | 6 | 2–30 | Price rounds before the next offer is final. |
| `offerTtlSeconds` | 86400 | 300–2592000 | How long an agent offer below list stands. |

## Quotes and acceptance

```
GET  /api/quotes/:id
  -> Quote

POST /api/quotes/:id/accept   { buyerAddress, buyerSignature }
  -> Deal
```

```
Quote = {
  id, negotiationId, status: "draft"|"approval_required"|"approved"|"declined"|"accepted"|"expired",
  offer: Offer, expiresAt,
  chainId, escrowAddress, usdcAddress,
  terms: Terms (all bigints as strings),            // the exact EIP-712 message
  typedData: { domain, types, primaryType: "Terms", message },   // ready for wallet signTypedData
  publicTerms: { includes[], billableUnit, integrations[], refundPolicy, termDays, overage?, localPrice? },
  payLine: "You pay 485.55 USDC (₹45,000 at ₹92.68/$, rate fixed for this offer)",   // "You pay 485.55 USDC" without a rupee price
  seller: { slug, display },
  approval?: { id, status, reason, decidedAt? }
}
```

## Deals (buyer)

```
GET  /api/deals/:id
  -> Deal

POST /api/deals/:id/funding-intent   { txHash? }      // buyer submitted createAndFundDeal themselves, or asks the relayer
  -> Deal                                              // relayer path: server submits createAndFundDeal with both sigs

GET  /api/deals/:id/usage
  -> { receipts: [Receipt], cumulativeUnits, cumulativeCharged, settledOnchain, pendingAcceptance?: { typedData, acceptance } }

POST /api/deals/:id/usage-acknowledgments   UsageAckBody (see @proteus/domain)
  -> { settlement: { txHash, status } , deal: Deal }

POST /api/deals/:id/refund-request
  -> { status: "submitted"|"too_early", refundableAt, txHash? }
```

```
Deal = {
  id, publicId, status: "awaiting_funding"|"funding_pending"|"funded"|"active"|"closed"|"disputed",
  chainId, escrowAddress, usdcAddress, dealIdOnchain (uint string), terms, publicTerms,
  signatures: { buyer, seller }, buyerAddress, sellerPayee,
  funding: { txHash?, confirmedAt?, explorerUrl? },
  balances: { deposit, settled, refunded, remaining, source: "chain"|"pending" },
  service: { status: "pending"|"provisioned"|"suspended", endpoint, apiKey?: string /* only on the response that provisions */, docsUrl },
  usage: { units, charged, settled },
  refundableAt, explorer: { escrow, funding?, settlements[] , refund? },
  labels: { network: "testnet", seller: "sandbox"|"live" }
}
Receipt = { requestId, status: "delivered"|"failed"|"handoff", units, chargedCumulative, digest, createdAt, answerPreview }
```

## Service (metered endpoint)

```
POST /api/services/:productSlug/execute     Authorization: Bearer <dealApiKey>
  { requestId, input: { ...the fields the seller defined under "What buyers send" } }
  Text and numbers are JSON values. A file is { name, type, size, dataBase64 }, at most 512 KB per file and 700 KB per request (413 otherwise).
  Products without a request spec accept { question, orderId? }.
  -> { requestId, status: "delivered"|"failed"|"handoff", billable: boolean, units, answer, source: { store, orderId?, fields[] }, receipt: { digest, sellerSignature }, deal: { cumulativeUnits, cumulativeCharged, remaining } }
```
Retrying the same `requestId` returns the original result and never charges twice. Failed or handoff requests are not billable.

## Seller console (`/api/app/*`, session required)

```
POST /api/app/session/sandbox            -> { org: { slug, name, label: "sandbox" } }
GET  /api/app/overview                   -> { quotes, approvalsPending, dealsFunded, fundedValue, earnedSettled, pendingLiability, refunded, usageUnits, labels }
GET  /api/app/products                   -> [ProductWithPrivate]
GET  /api/app/products/:id               -> ProductWithPrivate   // includes cost model + policy + preview test cases
PATCH /api/app/products/:id/policy       PolicyUpdateBody -> ProductWithPrivate (new policy version; `negotiation` settings below)
PATCH /api/app/products/:id/cost         CostUpdateBody   -> ProductWithPrivate (new cost version; existing deals untouched)
POST /api/app/products/:id/preview       { desiredUnits?, budget? } -> { candidates: [Candidate with economics] }
GET  /api/app/negotiations?q=             -> [NegotiationSummary]   // newest 100; with q, the newest 100 matching it (see "List search")
GET  /api/app/negotiations/:id           -> Negotiation + { candidates: [Candidate with economics], decisions: [DecisionLog], agentRuns: [AgentRun] }
GET  /api/app/approvals                  -> [Approval]
POST /api/app/approvals/:id/decision     ApprovalDecisionBody -> Approval
GET  /api/app/deals?q=                    -> [DealSummary]          // newest 200; with q, the newest 200 matching it
GET  /api/app/deals/:id                  -> Deal + { economics, journal: [JournalEntry], chainTxs[] }
POST /api/app/deals/:id/close-term       -> { txHash }
GET  /api/app/finance                    -> { funded, earned, settled, liability, refunded, journal: [JournalEntry], reconciliation: { lastRunAt, discrepancies[] } }
```

`DecisionLog = { id, at, kind: "candidates"|"counter"|"quote"|"approval"|"injection_blocked", ruleIds[], candidateId?, summary, privateBasis: {...economics}, publicExplanation }`
`AgentRun = { id, at, adapter, steps: [{ at, label, state: "done"|"working"|"blocked", detail? }], durationMs }`

List search: `q` on `/api/app/negotiations`, `/api/app/deals`, `/api/me/negotiations` and `/api/me/deals` searches every row the caller owns (up to the newest 5,000), not only the page the list returns without it. Case and accents are ignored and every word must appear in one of the row's fields, in any order. Seller negotiations and deals match the public id, buyer address, status and product name; the buyer's lists match the public id, status, seller name and slug and product name (negotiations also the product slug). A blank `q` is the same as none; a longer one is cut at 100 characters. Seller `NegotiationSummary` and `DealSummary` also carry `productName`. The dashboard filters with the same rule (`filterBySearch` in `@proteus/domain`) as you type.

## Review (public, redacted)

```
GET /api/review                 -> [{ publicId, sellerLabel, productName, status, fundedUsd, settledUsd, refundedUsd, network, createdAt }]
GET /api/review/:publicId       -> { timeline: [{ at, kind: "quote"|"accept"|"fund"|"service"|"usage_accept"|"settle"|"refund", summary, txHash?, explorerUrl? }], termsHash, publicTerms, balances, labels }
```
No buyer PII, no seller cost or policy values, no transcripts.

## v1 additions: accounts, dashboard, pay-per-call (2026-10-16)

Auth: every route below (and every `/api/app/*` route) accepts `Authorization: Bearer <privy access token>`; the server verifies it with Privy and resolves the user. The sandbox cookie session remains only for the credential-free demo seller.

```
GET  /api/me
  -> { userId, email?, wallets: [{ address, type: "embedded"|"external", primary: boolean }], org?: { id, slug, name, label, role: "owner" }, labels: { network: "testnet" } }

GET  /api/me/wallet
  -> { address, usdc: micro, native: wei-string, faucetUrl, chainId, explorerUrl }

GET  /api/me/negotiations?q=   -> [NegotiationSummary]   (negotiations started by this user; newest 100, or the newest 100 matching q)
GET  /api/me/deals?q=          -> [DealSummary]          (deals where buyerAddress is one of the user's wallets; newest 100, or the newest 100 matching q)
GET  /api/me/activity          -> { negotiations, deals, payPerCall: { calls, spent } }

POST /api/orgs                 { name, slug?, brand?, region? } -> org (creates the user's seller org; one per user; issues the org's seller signer; no wallet needed: every org takes USDC and region IN takes rupees too; the owner's primary wallet, now or once linked, becomes the USDC payee)
GET  /api/app/signer           -> { address, scope: "terms+delivery", createdAt, revokedAt? }
POST /api/app/signer/revoke    -> { revokedAt }  (stops future signing; funded deals keep accepting it, stated in the response)
POST /api/app/products         ProductCreateBody -> ProductWithPrivate   (first product publishes cost v1 and policy v1 together)

GET  /api/market               -> [{ sellerSlug, sellerName, sellerLabel, productSlug, name, unitLabel, startingTierUsd, perCallUsd? }]
```

`ProductCreateBody = { name, slug?, unitLabel, billableUnit, capabilities[], supportedIntegrations[], tiers: [{ name, includedUnits, unitPriceUsd, includes[] }], maxUnitsPerDeal, termDays, refundPolicy, cost: { variableCostPerUnitUsd, directCostPerDealUsd, txCostBps }, policy: { minMarginBps, maxDiscountBps, approvalThresholdUsd, prepaidMinimumUsd, availableCapacityUnits, quoteTtlSeconds }, payPerCall?: { priceUsd } }`

Negotiations and quotes started by a logged-in user carry `buyerAddress` = the user's primary wallet; `POST /api/quotes/:id/accept` verifies the signature against a wallet that belongs to the caller.

### Pay per call (x402, Circle facilitator, Arc testnet)

```
POST /api/pay/:sellerSlug/:productSlug/execute   { requestId, input }        (no payment header yet)
  -> 402 { x402Version: 2, accepts: [{ scheme: "exact", network: "eip155:5042002", asset: USDC, payTo, amount: micro, maxTimeoutSeconds: 120, resource, extra: { name: "USDC", version: "2" } }], requestId, nonce }
      nonce = keccak256(payer, requestId, resource, amount) computed server-side once the payer is known (buyer passes `payer` in the body)

POST /api/pay/:sellerSlug/:productSlug/execute   { requestId, input, payment: { signature, authorization: { from, to, value, validAfter, validBefore, nonce } } }
  -> 200 ServiceExecute response plus { payment: { paymentId, settleTxHash?, status: "settled"|"pending" } }
```
Server flow: recompute requirements, check `authorization` equals them exactly, `POST facilitator/verify`, execute the service, `POST facilitator/settle`, store `(payer, requestId)` with state. A retry returns the stored response and never settles twice. Failed or handoff responses are not settled (the authorization simply expires).

Note (2026-10-16): Circle's facilitator requires the seller proof to be signed by the `payTo` key, so pay-per-call `payTo` is the org's server-held collection signer, not the owner's wallet. `POST /api/app/signer/sweep` transfers collected USDC (minus a small gas reserve) to the owner's payee and returns the tx hash. Negotiated deals are unaffected: escrow pays the owner's payee directly.

### Chain reads: `POST /api/rpc` (public, read-only)

Same-origin JSON-RPC relay to Arc testnet for the browser. The web app reads balances, allowances and receipts from `https://rpc.testnet.arc.io` first and falls back to this route when the direct request fails (CORS preflight, bot challenge, corporate proxy). Only read methods are forwarded (`eth_chainId`, `eth_blockNumber`, `eth_getBalance`, `eth_call`, `eth_estimateGas`, `eth_gasPrice`, `eth_feeHistory`, `eth_getTransactionCount`, `eth_getTransaction*`, `eth_getBlockBy*`, `eth_getLogs`, `eth_getCode`, `net_version`); anything else answers `-32601 method not relayed`. Batches of up to 20. Upstream failures answer `502` with a JSON-RPC error. Transactions never pass through here: they are signed and sent by the user's wallet.

### Bring your own endpoint (seller-owned service, adapter `http`)

A seller can back a product with its own HTTPS endpoint instead of the first-party sample store. Set `adapter: "http"` and `upstream: { url, authHeader?, secret? }` when publishing (`POST /api/app/products`). The URL must be `https://` (loopback `http://` is allowed for local development); the secret is AES-256-GCM encrypted at rest and never returned by the API.

For every metered request (prepaid deal or pay-per-call) Proteus AI sends:

```
POST <url>
content-type: application/json
authorization: Bearer <secret>            (or <authHeader>: <secret> when a header name is set)
x-proteus-request-id: <requestId>

{ "requestId": "...", "dealId": "deal_... | null", "orgId": "org_...", "productSlug": "...", "input": { ...the buyer's fields as defined by the seller, files as { name, type, size, dataBase64 } } }
```

The endpoint answers with JSON: `{ "answer": "...", "billable": true | false, "status": "delivered" | "failed" | "handoff" }`. A 2xx with `status: "delivered"` (and `billable` not `false`), or with no `status` and `billable: true`, is one delivered unit and is metered against the deal (or settled through x402 for pay per call). `handoff`, `failed`, any other reply, any non-2xx status, non-JSON bodies and timeouts (20 s) are never charged. Every outcome is stored under its `requestId`: retries with the same id return the stored result, failures included, and a deal whose included units are used up still calls the endpoint but records the request as failed. The buyer-facing contract is in the docs at `/docs/api`. Products on the sample store carry a "Demo seller" label to buyers; endpoint-backed products on a live org do not.

### Seller identity and the seller-centric market (2026-10-16)

- `GET /api/market/sellers`: every seller with published products, live sellers first. Each entry: `{ slug, name, label, brand: { logoUrl?, tagline?, category?, website?, accent? }, stats: { dealsFunded, settled, inEscrow, since }, products: [{ slug, name, summary, category, unitLabel, capabilities, termDays, tiers, startingTierUsd, bestUnitPriceUsd, perCallUsd, service }] }`. Stats are real sums over the deals table (never estimated); demo sellers get the same math and the label says what they are.
- `GET /api/market/categories`: the category ids buyers can filter by.
- `GET /api/public/sellers/:slug` now carries `brand` and `stats`; public products carry `summary`, `category`, `maxUnitsPerDeal`, `payPerCallUsd` and `service` (`seller-endpoint` | `sample-store` | `demo`).
- `POST /api/orgs` accepts `brand`; `PATCH /api/app/org` (owner session) updates `name` and `brand`. Logos: an https URL, a `/assets/...` path, or a PNG/JPEG/WebP/SVG data URL under 96 KB (SVGs with scripts are rejected). Empty strings clear a field.
- Negotiation views carry `sellerName`, `sellerBrand`, `productName`, `productSummary`, `termDays`; `/api/me/negotiations` and `/api/me/deals` carry `sellerBrand`.
- Demo sellers were removed on 2026-10-16 (`pnpm --filter @proteus/server db:remove-demo`). Every listed product runs on its seller's own endpoint (`service: "seller-endpoint"`); `sample-store` remains only for hidden legacy rows.

### Seller console v2 (owner session)

- `GET /api/app/dashboard`: `revenueEarned` (USDC the escrow paid out; never money still held), `fulfilledDeals` (deals whose deposit is fully paid out, including those the contract still lists as funded), `settledDeals` (deals that paid out anything), `activeNegotiations`, `needsAttention` (pending approvals), `marginBps` (revenue-weighted contribution margin over accepted quotes, falling back to all quotes; `marginBasis` says which), `fundsHeld` (deposit minus settled minus refunded on funded, active or disputed deals), `recentDeals[].status` ("settled" once nothing is left in escrow), `attention[]` (pending approvals with buyer, product, tier, units, prepaid total, margin and rule ids).
- `GET /api/app/customers`: one row per buyer wallet with negotiation and deal counts, funded, settled, in escrow, products and first/last activity.
- `GET /api/app/usage`: totals plus the latest 300 service requests with outcome, billed units, cumulative charge, latency and whether the seller receipt is signed.
- `GET /api/app/insights`: a 30-day daily series (negotiations, deals funded, USDC funded, USDC settled from confirmed usage acceptances, requests, billable units) plus conversion and delivery counts. Counts and sums only.

## Deal desk additions (2026-10-22)

All amounts are micro-USDC strings. Seller routes need the owner session.

### Gasless funding (buyer, no transaction)
- `GET /api/deals/:id/permit` returns the EIP-2612 USDC permit to sign: `{ domain: { name, version, chainId, verifyingContract: USDC }, types: { Permit }, primaryType: "Permit", message: { owner, spender: escrow, value: prepaid, nonce, deadline } }`. Check that `owner` is your wallet, `spender` is `deal.escrowAddress`, and `value` equals `terms.prepaid` before signing.
- `POST /api/deals/:id/fund-gasless { deadline, signature }`: the relayer submits `permit` and `createAndFundDeal` in one Multicall3 transaction. 409 if the deal is not awaiting funding, the balance is short, or the simulation reverts. Returns the deal with `status: "funding_pending"` and `funding.txHash`.

### Disputes
- `GET /api/deals/:id/dispute`: the dispute (if any) and the escrow's arbiter.
- `POST /api/deals/:id/dispute { txHash, reason }`: record a dispute that the buyer opened on chain with `openDispute(dealId, keccak256(reason))`. The server checks the DisputeOpened event and the reason hash.

### Pay per call: second x402 option
The 402 body's `accepts` lists `exact` (Circle facilitator, `extra.name = "USDC"`) and, when Gateway supports the network, Circle Gateway batched (`extra.name = "GatewayWalletBatched"`, `extra.verifyingContract` = GatewayWallet). A `gateway` object gives the signing domain, `minValiditySeconds` and `payTo`. To pay with it, deposit USDC into the GatewayWallet once, sign `TransferWithAuthorization` under that domain with `validBefore` at least `minValiditySeconds` ahead and the `nonce` from the 402 body, and send `payment: { scheme: "gateway", signature, authorization }`. The response carries `payment.gatewayTransferId`; there is no per-call transaction hash.

### Seller console
- `POST /api/app/deals/:id/deliveries { units, note?, proofUrl?, requestId }`: record a seller-confirmed delivery batch. It is idempotent per `requestId` and refused beyond the agreement.
- `GET /api/app/export.csv?kind=deals|receipts|journal`: CSV download. Journal columns: Date, Journal No, Account, Debit, Credit, Description, Reference (Arc tx), Explorer.
- `GET /api/app/notifications`, `PUT /api/app/notifications { email?, telegramChatId?, webhookUrl? }` (returns `webhookSecret` once, when a webhook is created), `POST /api/app/notifications/test` (returns `{ ok, errors }`).
- Webhook request: `POST <url>`, JSON `{ id, event, createdAt, data }`. `event` is one of `deal_funded`, `usage_settled`, `refund_issued`, `dispute_opened`, `dispute_resolved`, `approval_required`, `test`. Header `X-Proteus-Signature: t=<unix>,v1=<hex HMAC-SHA256(secret, "<t>.<body>")>`.
- `GET /api/app/embed`, `PUT /api/app/embed { domains: ["https://shop.example"] }`: sites allowed to frame `/embed/:seller`. An empty list allows any site.

## Store, catalog sync and onboarding (2026-10-24)

- `GET /api/public/sellers/:s`: the seller card and its **listed** products only.
- `POST /api/public/sellers/:s/route { message, current? }`: returns `{ mode, productSlug, productName, matched, switched, reason, suggested, exclude? }`. `mode: "product"`: the message names exactly one product (not right after "besides", "instead of", "other than" or "except", which leaves it out of a recommendation instead), and the store deal desk starts or continues that product's negotiation. `mode: "consult"` (`matched: false`): an open question ("suggest me some good merch") or several products named (unless the current product is one of them, which stays on it), so the conversation stays on all products and the client calls `POST /api/negotiations/:id/consult`; `suggested` lists products the message pointed at and `exclude` the ones to leave out. A follow-up that names nothing while on a product stays on it unless it asks for something else ("what else do you have?", "other merch"), even when its words appear in another product's summary ("is it available in any other colour?").
- `GET /api/app/catalog-sync`: returns `{ url, authHeader, hasSecret, enabled, everyMinutes, lastRunAt, lastStatus, lastResult }`.
- `PUT /api/app/catalog-sync { url, authHeader?, secret?, enabled? }`: `url: null` removes the sync. The owner session is required.
- `POST /api/app/catalog-sync/run`: syncs now. Returns `{ at, status, updated: [{ slug, changes }], unchanged, notOnProteus, errors }`.
- Catalog feed: the seller's endpoint answers `GET` with JSON `{ "products": [{ "slug", "available"?, "capacityUnits"?, "costPerUnitUsd"?, "prepaidMinimumUsd"?, "approvalThresholdUsd"?, "maxDiscountPct"?, "minMarginPct"? }] }`.
  - Percentages run from 0 to 90.
  - Only fields that differ are written, each as a new policy or cost version.
  - List prices are not part of the feed.
- `DELETE /api/app/org`: discards a seller account with no history and no ERC-8004 identity (for example, a draft published from the wrong wallet). Otherwise it returns 409.

## Developers: seller API keys, webhooks and the seller API (2026-11-20)

Managed on the dashboard's **Developers** page (`/app/sell/developers`, owner session only; the shared example seller cannot).

- `GET /api/app/developers` → `{ env, network, peer, apiBase, scopes, overlap, keys[] }`. Keys are listed masked (`psk_live_Ab3x••••••••9fQz`) with `createdAt`, `lastUsedAt`, `state` (`active | expiring | expired | revoked`).
- `POST /api/app/developers/keys` `{ name, scopes[] }` → `{ key, secret }`. `secret` is the full key, returned **once**; only its SHA-256 is stored.
- `POST /api/app/developers/keys/{id}/regenerate` `{ overlapHours }` → `{ key, secret, previous }`. `overlapHours` 1 to 72 keeps the old key working until then (default 24); `0` cuts it off immediately.
- `POST /api/app/developers/keys/{id}/revoke` → the key, revoked at once.
- `GET /api/app/developers/webhook` → `{ url, hasSecret, events, deliveries[] }` (the newest 50 deliveries: time, event, HTTP status, latency, error).
- `PUT /api/app/developers/webhook` `{ url | null }` → a first URL also returns its signing `secret` once. `POST …/webhook/secret` regenerates it (returned once). `POST …/webhook/test` sends one signed sample event and logs it.
- Events carry `X-Proteus-Signature: t=<unix>,v1=<hex HMAC-SHA256 of "t.body">`.

Keys are environment-bound: a deployment on Arc testnet issues and accepts only `psk_test_…` keys (testnet data); Arc mainnet only `psk_live_…` keys (mainnet data). A key from the other environment answers 401.

### Seller API (`/api/v1/seller/*`, `Authorization: Bearer psk_…`)

| Method | Path | Permission |
|---|---|---|
| GET | `/v1/seller/me` | any key |
| GET | `/v1/seller/products` | any key |
| PATCH | `/v1/seller/products/{id}/tiers` | `products:write` |
| PATCH | `/v1/seller/products/{id}/floor` | `products:write` |
| PATCH | `/v1/seller/products/{id}/listing` | `products:write` |
| GET | `/v1/seller/deals` | `deals:read` |
| GET | `/v1/seller/deals/{id}` | `deals:read` |
| POST | `/v1/seller/deals/{id}/deliveries` | `deliveries:write` |
| POST | `/v1/seller/deals/{id}/order-updates` | `deliveries:write` |
| GET | `/v1/seller/usage` | `usage:read` |
| GET | `/v1/seller/payments` | `payments:read` |

401: missing, unknown, revoked, expired or wrong-environment key. 403: the key lacks the permission (`details.required` names it). Every call records the key's `lastUsedAt`.

Rupees on the seller API (the seller sets its rate on the dashboard, Settings, Currency; `GET /v1/seller/me` returns it as `currency`):

- `PATCH /v1/seller/products/{id}/tiers`: each tier takes `unitPriceUsd` or `unitPriceInr` (rupees per unit, up to two decimals), not both. A rupee price is kept as given and, whenever it is read, the tier's rupee total is converted once at the seller's current rate (rounded up to the cent), so the rupee price holds when the rate moves. 409 `rate_required` without a rate.
- `PATCH /v1/seller/products/{id}/floor` `{ floorUnitPriceUsd?: string|null, floorUnitPriceInr?: string|null }`: the lowest price per unit; omitted keeps a floor, `null` removes it. A rupee floor is checked exactly against every offer's USDC at the current rate (`FLOOR_PRICE`), so the agent never goes below ₹X when the rate moves; without a rate every offer is refused rather than guessed. Each call is a new cost-model version. 409 `rate_required` for a rupee floor without a rate.
- `GET /v1/seller/products` returns each tier's `inr` and `prepaidTotal`, the product's `currency` and `floor: { floorUnitPriceUsd, floorUnitPriceInr }`.
- The sandbox dry-runs the same with a fixed demo rate of ₹92.68/$ (2026-11-20).

### Seller API sandbox (`/api/v1/sandbox/seller/*`, Arc testnet deployment only)

The same routes as `/api/v1/seller/*`, answered from a fixed demo seller held in memory ([`services/sandbox.ts`](../server/src/services/sandbox.ts)), with a published key: `Authorization: Bearer psk_sandbox_demo_seller_testnet_read_only`. The docs reference and the Developers page call it from their Send buttons (any origin, no cookies).

- Reads return demo records in the real response shapes; `GET /me` lists the read scopes and `sandbox.dryRunScopes`.
- Writes are dry runs: the real endpoint's checks run ([`seller-api-rules.ts`](../server/src/services/seller-api-rules.ts), shared with the real handlers), and the answer is `200 { dryRun: true, persisted: false, status, wouldReturn, wouldHappen[] }`. Nothing is stored, signed, paid or sent; refusals use the real status and message.
- The module imports no database, chain or notification code; the real seller API refuses the sandbox key and the sandbox refuses real keys.

```bash
curl https://app.proteus.co.in/api/v1/seller/deals -H "Authorization: Bearer $PROTEUS_SELLER_KEY"
```

```ts
const r = await fetch("https://app.proteus.co.in/api/v1/seller/deals", { headers: { Authorization: `Bearer ${process.env.PROTEUS_SELLER_KEY}` } });
const { deals } = await r.json();
```

## Create your deal agent: website import (2026-11-22)

Signed-in account (`requireAuth`); a seller org is not needed yet. Code: [`services/importer/`](../server/src/services/importer/), routes in [`routes/builder.ts`](../server/src/routes/builder.ts).

```
POST  /api/builder/imports                { url }             -> BuilderImport (201, status "running"; the read continues in the background)
GET   /api/builder/imports/latest                              -> BuilderImport | null
GET   /api/builder/imports/:id                                 -> BuilderImport (poll while status is "running")
PATCH /api/builder/imports/:id/answers    AnswersPatch         -> BuilderImport
POST  /api/builder/imports/:id/messages   { text }             -> { understood: string[], view: BuilderImport }
POST  /api/builder/imports/:id/floors     { csv }              -> { applied, unmatched[], errors[], view }
POST  /api/builder/imports/:id/test       { productKey?, message?, counterUsd? } -> TestNegotiation (dry run, nothing stored)
POST  /api/builder/imports/:id/publish    { confirm: true }    -> BuilderImport (status "published", published: { orgSlug, products[] })
POST  /api/builder/imports/:id/continue                        -> BuilderImport (status "running"; reads the product pages in result.unread, from where the read stopped)
```

- `BuilderImport`:
  - `{ id, url, status: "running"|"ready"|"failed"|"published", progress[], error, transcript[], org, network, helpers: { model, browser: "local"|"cloud"|"off", firecrawl } }`.
  - Once read: `result` (the scraped catalog: brand, products, policies, hints, sources tried, suggested FX rate, `elsewhere` catalogues on other services, `browser: { engine, pages }` when pages were rendered; `brand.logoUrl` is the site's logo copied as a PNG, JPEG, WebP or script-free SVG data URL under 96 KB, chosen from the header logo image, the JSON-LD Organization logo, the apple-touch-icon, a PNG or SVG icon, then any other page image that says "logo", so a site that refuses hotlinking still shows its logo), `answers` (the seller's own, including private floors), `draft` (`{ included, ready, next[], items[] }`, each item with `check: true` when it was read from page text) and `published`.
  - Each product carries its `source`: `shopify`, `woocommerce`, `json-ld` and `browser` (structured data on a rendered page) are exact; `page-layout`, `firecrawl` and `page-text` were read from what the page shows and are marked for the seller to check.
- Only the account that started an import can read it. Answers are stored encrypted (`catalog_imports.answers_enc`).
- Source chain, first that yields products:
  1. Shopify `/products.json`.
  2. WooCommerce `/wp-json/wc/store/v1/products`.
  3. schema.org Product/Offer JSON-LD on product pages from the sitemap or the homepage's links (`/products/`, `/product-page/` and similar paths).
  4. A real browser ([`importer/browser-source.ts`](../server/src/services/importer/browser-source.ts)), unless `IMPORTER_BROWSER=off`:
     - It opens the homepage, then the most promising pages: menu and shop links, category and collection pages, routes behind shop buttons, and next-page links. It skips account, cart, blog and policy pages.
     - On each page it scrolls, presses "load more", and takes, in order: structured data the rendered page carries; product cards and a product's own page read from the layout (name, price and currency as shown, options); with no prices anywhere, the site's list of product types.
     - When nothing has a price and a model is configured, the model reads the rendered text.
     - Engine: the browser at `BROWSER_CDP_URL`: the browser service in [`browser/`](../browser/service.ts), a separate service with no application secrets, or a provider. In production the API never starts a browser itself; without `BROWSER_CDP_URL` it reads only the exact sources and says no browser is available. In development, headless Chromium on the machine.
  5. Without a working browser: Firecrawl when `FIRECRAWL_API_KEY` is set, then the static page text read by the deployment's model.

  Model output is kept only when the product name, its price and each option value appear in the page text. No source invents a price: a product without one shown stays priceless until the seller sets it.
- Catalogues on another service (DocSend, Google Drive, Dropbox, Notion, Canva, or a linked PDF) are listed in `result.elsewhere` and never opened.
- Limits:
  - robots.txt is honoured.
  - Product pages: the whole catalogue, up to 400 pages, 180 s and 160 MB in one read, and 480 requests per import, with a 400 ms pause between them. Progress counts against every product page the site lists ("Reading product pages (140 of 200)"). When a budget stops the read, `result.unread` is `{ urls[], total, stoppedBy }`, `result.limited` says how many pages were not read, and `POST .../continue` reads the rest with fresh budgets; the products read so far, and the seller's answers about them, stay.
  - Each response is capped at 2 MB, and each request times out after 12 s.
  - https on port 443 only. Private, loopback and link-local addresses are refused inside the socket's DNS lookup, at every redirect ([`lib/net-guard.ts`](../server/src/lib/net-guard.ts)).
  - The browser: at most 24 pages, 150 s, 4,000 requests and 60 MB per import, two browsers per server at once.
    - It does not load images, fonts, media, analytics or other sites' frames. WebSockets and service workers are blocked, and robots.txt applies to every page and data request on the seller's site. It never logs in, fills a form or buys.
    - The browser service, and a local development browser, reach the network only through [`importer/egress-proxy.ts`](../server/src/services/importer/egress-proxy.ts), one proxy and one fresh Chromium per read. The proxy allows CONNECT to port 443 only, resolves the host itself, refuses private, loopback, link-local and `*.internal` (so `*.railway.internal`) addresses, connects to the address it checked, and cuts the read at its byte budget. Loopback is forced through the proxy too. The service accepts a connection only with its `BROWSER_TOKEN`. The API applies the rules above to every request of the remote browser over the DevTools connection.
  - 8 imports per account per hour.
- `AnswersPatch`:
  - `{ businessName?, businessType?, usdRate?, include?: { [productKey]: boolean }, products?/categories?: { [key]: PriceRule }, defaults?: PriceRule & { maxUnitsPerDeal?, approvalThresholdUsd?, termDays? }, floorsSet?, bulkAnswered?, customOrders? }`.
  - `PriceRule = { priceUsd?, floorUsd?, maxDiscountPct?, moq?, bulkMinUnits?, bulkDiscountPct? }`, all decimal strings.
- Publish refuses until every question is answered and each included product has a list price and a floor; at most 400 products per publish (every product one import can keep).
- Publish creates the org when needed (`createOrg`, the signed-in account as owner; its primary wallet, if it has one, as the USDC payee; no wallet is needed) and each product through `createProduct`:
  - Seller-delivered (no endpoint).
  - Tiers at the list price, plus a bulk tier if one was set.
  - Cost model with `floorUnitPrice`.
  - Policy with no margin floor and a discount cap set just wide enough never to refuse a price at or above the floor.
  - Public `knowledge` (variants, options, notes, store policies) that the deal agent answers from. A colour the site gives only as a swatch code (`#273a6b`) is stored and shown as the nearest plain colour name (`navy`); products imported before this are named when read.

`CostUpdateBody` (`PATCH /api/app/products/:id/cost`) also takes `floorUnitPrice` (micro-USDC string, or `null` to remove it) and `floorUnitPriceInr` (rupees per unit, e.g. `"850"`, checked at the seller's current rate; `null` removes it; needs a rate the seller chose). The engine's `FLOOR_PRICE` rule refuses any candidate whose prepaid total is below `units × floorUnitPrice` and gives buyers the shared price reason.

## Signing in without a wallet, and paying the seller directly (2026-12)

Sign-in: `POST /api/auth/privy/session { accessToken, identityToken? }` turns a Privy access token into a Proteus AI session (`{ token, userId, email }`, plus the `proteus_auth` cookie). The identity token, when sent, gives the verified email; accounts are never merged by email. `AUTH_PROVIDER` defaults to `privy`.

How a seller gets paid (`orgs.payments`): `{ region: "IN"|"GLOBAL", inr: { enabled, upiVpa?, upiName?, advancePct? }, usdc: { enabled }, international: { enabled, provider?, url?, instructions? } }`. A seller from before this existed reads as USDC only. Proteus never receives the money for rupee or international payments.

```
GET    /api/app/payments/settings                 -> { payments, configured, accepted, gateways[], payee, escrow, network, gatewayMode }
PUT    /api/app/payments/settings                 { region?, inr?, usdc?, international? } -> settings   (owner; 409 { details: { code: "wallet_required" } } turning USDC on with no wallet)
PUT    /api/app/payments/gateways/:provider       { keyId, secret, webhookSecret? (Razorpay), mode? } -> settings   (razorpay|cashfree; keys checked with the gateway, sealed, never returned; test keys on testnet, live on mainnet)
DELETE /api/app/payments/gateways/:provider       -> settings
GET    /api/app/orders?q=                          -> { orders: [SellerOrderRow] }
GET    /api/app/orders/:id                         -> SellerOrder (buyer details, requests with the buyer's reported reference, audit trail)
POST   /api/app/orders/:id/requests/:rid/confirm   { via?: upi|bank|cash|card|international|other, note? } -> SellerOrder
POST   /api/app/orders/:id/requests/:rid/reject    { reason } -> SellerOrder   (a reported payment the seller cannot find)
POST   /api/app/orders/:id/balance                 -> SellerOrder   (after a paid advance)
POST   /api/app/orders/:id/cancel                  { reason? } -> SellerOrder   (refused once anything is paid)

Public, no sign-in (ids are unguessable; no buyer contact details are returned):
POST   /api/quotes/:id/direct-order               { currency: "INR"|"USD", buyer: { name, phone?, email?, company? } } -> BuyerOrder (201; the same order on retry; switching currency allowed until a payment is reported or a gateway checkout link has been opened)
GET    /api/checkout/:publicId                    -> BuyerOrder (requests with a upi:// link, the seller's gateways, the international link, a timeline)
POST   /api/checkout/:publicId/requests/:rid/reference  { reference } -> BuyerOrder   (the buyer's UTR: marks the request reported, never paid)
POST   /api/checkout/:publicId/requests/:rid/gateway    { provider, phone? } -> { url }   (a payment link on the seller's own Razorpay or Cashfree account)

Gateway webhooks:
POST   /api/payments/webhooks/:provider/:token    raw body; Razorpay X-Razorpay-Signature (hex HMAC-SHA256 of the body with the seller's webhook secret), Cashfree x-webhook-signature (base64 HMAC-SHA256 of timestamp + body with the seller's secret key). A paid event for the exact amount marks the request paid, once.
```

`GET /api/quotes/:id` adds `payments: { methods, region, order, checkoutPath }`; `terms` are only produced when the seller takes USDC. The site's pay pages are `/pay/offer/:quoteId` (choose how to pay) and `/pay/:publicId` (pay an order). Seller API: `POST /v1/seller/products`, `GET /v1/seller/quotes`, `GET /v1/seller/orders(/:id)`, `POST /v1/seller/orders/:id/payments/:requestId/confirm` (scopes `products:write`, `quotes:read`, `orders:read`, `orders:write`); webhook events `order_created`, `payment_reported`, `payment_confirmed`.
