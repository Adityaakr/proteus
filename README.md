<h1 align="center">Proteus AI</h1>

<p align="center"><strong>The deal network for small businesses and AI agents on Arc.</strong></p>

<p align="center">
  <a href="contracts/src/DealEscrow.sol">DealEscrow.sol</a> ·
  <a href="https://explorer.testnet.arc.io/address/0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46">Arc testnet</a> ·
  <a href="https://explorer.arc.io/address/0xb82d45fA8b8514152659A0712e9267D7691eff36">Arc mainnet</a> ·
  <a href="https://explorer.testnet.arc.io/address/0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46?tab=read_contract">Read the contract</a> ·
  <a href="docs/acceptance-report.md">Acceptance report</a> ·
  <a href="docs/api.md">API</a> ·
  <a href="#verify-it-yourself-on-arc-testnet">Verify it yourself</a>
</p>

<p align="center"><sub>DealEscrow on Arc testnet: <code>0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46</code> · on Arc mainnet: <code>0xb82d45fA8b8514152659A0712e9267D7691eff36</code> (the fixed build; deals opened on the earlier mainnet escrow <code>0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46</code> finish there)</sub></p>

<p align="center"><a href="https://www.youtube.com/watch?v=5ydgV2iDsus"><strong>▶ Click here to watch the demo</strong></a></p>

<p align="center">
  <a href="https://www.youtube.com/watch?v=5ydgV2iDsus">
    <img src="docs/images/demo-thumbnail.png" alt="Watch the Proteus AI demo" width="720">
  </a>
</p>

| Network | Chain id | DealEscrow | Source |
|---|---|---|---|
| Arc testnet | 5042002 | [`0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46`](https://explorer.testnet.arc.io/address/0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46) | verified · [read](https://explorer.testnet.arc.io/address/0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46?tab=read_contract) |
| Arc mainnet | 5042 | [`0xb82d45fA8b8514152659A0712e9267D7691eff36`](https://explorer.arc.io/address/0xb82d45fA8b8514152659A0712e9267D7691eff36) | fixed build, deployed 2026-12-11; source verification pending · [read](https://explorer.arc.io/address/0xb82d45fA8b8514152659A0712e9267D7691eff36?tab=read_contract) |
| Arc mainnet, earlier | 5042 | [`0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46`](https://explorer.arc.io/address/0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46) | still settles the deals opened on it; verified on Blockscout and [Sourcify](https://sourcify.dev/server/v2/contract/5042/0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46) (exact match) |

| Network | Chain id | ProteusPolicyRegistry | Source |
|---|---|---|---|
| Arc testnet | 5042002 | [`0xa3f759525b5657182A8D7deCB0B40d4C66aC4A5A`](https://explorer.testnet.arc.io/address/0xa3f759525b5657182A8D7deCB0B40d4C66aC4A5A) | verified on Blockscout |
| Arc mainnet | 5042 | [`0x376dFc4f1D356E78cc46983478A0F2e12CA7C84B`](https://explorer.arc.io/address/0x376dFc4f1D356E78cc46983478A0F2e12CA7C84B) | verified on [Sourcify](https://sourcify.dev/#/lookup/0x376dFc4f1D356E78cc46983478A0F2e12CA7C84B) (exact match) |

<p align="center">
  <code>0xb82d45fA8b8514152659A0712e9267D7691eff36</code> · Arc mainnet (5042) · <code>0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46</code> · Arc testnet (5042002), and the earlier mainnet escrow · solc 0.8.28<br/>
  USDC escrow · contract unaudited
</p>

A seller publishes what it sells, what each unit costs it, and the margin it will not go below. A buyer, or a buyer's agent, says what it needs. Proteus AI negotiates inside the seller's rules, has both sides sign identical terms, locks the prepaid amount in an escrow contract on Arc, meters delivery, and pays the seller only for the units the buyer countersigns. Whatever is unused goes back to the buyer.

The rule the whole system is built around, implemented literally:

> **The model proposes. The seller's policy decides. The signed agreement controls the money.**

Built for the Tameion Agents Hackathon (Canteen x Circle x Arc), October 2026. Live on Arc mainnet at [app.proteus.co.in](https://app.proteus.co.in) and on testnet at [ai.proteus.co.in](https://ai.proteus.co.in).

### Live with a real business

[Shoonya Store](https://www.shoonyastore.com), a custom merch and corporate gifting studio, sells on Proteus AI on Arc mainnet: [its store](https://app.proteus.co.in/app/market/shoonya-store-t4e). The team published its catalog and registered its deal agent from its own wallet, so buyers pay Shoonya directly through escrow.

| What | On Arc mainnet |
|---|---|
| Seller identity | ERC-8004 Agent #2695, owner and payee `0x995385cB1D15fcC4521442D488d2CB757cb641Da`, [registration tx](https://explorer.arc.io/tx/0x45921b0f981908b7d704b79119863781c21e71498c812965d90db1787bd24e55) |
| Pricing policies | 4 products, each committed (v1) on [ProteusPolicyRegistry](https://explorer.arc.io/address/0x376dFc4f1D356E78cc46983478A0F2e12CA7C84B) |
| Catalog | Event merch box at $15 per box with delivery and taxes (Shoonya's real quote), custom tees, tote bags, pins and badges |
| Funds on Arc | Shoonya's team bridged 16.98 USDC from Solana into its seller wallet with Circle CCTP: [mint](https://explorer.arc.io/tx/0x7357c72f92224eafbfed0c664e7b346966ca175bcd835d95ae09eb76165fe7a5) |
| Pricing policy v2 | single-tee price, committed on Arc on 2026-11-07: [commit](https://explorer.arc.io/tx/0xf9f566e326231199de683c3b0082a0ba37c4ab36ba76e8bb6c22fe76e7430386) |
| Customer orders | 1: a Shoonya customer bought 1 custom oversized tee for 6.60 USDC, priced under policy v2, funded gaslessly into escrow ([fund](https://explorer.arc.io/tx/0x9145fb235f7c00e625ccb91e3a8a817dcf3cd0b1ee4265fd5697cf79cb1b62a7), [record](https://app.proteus.co.in/api/review/d_4o970ot7ru90qg91)). In production; not settled yet |

The other sellers on the market are examples, labelled as such.

---

## Contents

1. [The problem](#the-problem)
2. [What Proteus AI does](#what-proteus-ai-does)
3. [Why this design](#why-this-design)
4. [Architecture](#architecture)
5. [The escrow contract](#the-escrow-contract)
6. [Seller identity, policy commitments and ratings on Arc](#seller-identity-policy-commitments-and-ratings-on-arc)
7. [Deal desk features](#deal-desk-features)
8. [Verify it yourself on Arc testnet](#verify-it-yourself-on-arc-testnet)
9. [Deal proofs on Walrus](#deal-proofs-on-walrus)
10. [Verified on Arc mainnet, real USDC](#verified-on-arc-mainnet-real-usdc)
11. [Every transaction on Arc mainnet](#every-transaction-on-arc-mainnet)
12. [The negotiation engine and the agent](#the-negotiation-engine-and-the-agent)
13. [Services, receipts and settlement](#services-receipts-and-settlement)
14. [For agents: skills and per-service references](#for-agents-skills-and-per-service-references)
15. [API](#api)
16. [Run it locally](#run-it-locally)
17. [Security model](#security-model)
18. [Honesty labels](#honesty-labels)
19. [Roadmap to production](#roadmap-to-production)
20. [Repository layout](#repository-layout)

---

## The problem

Businesses that sell by the unit cannot close a custom deal without a person in the loop, and the person is the bottleneck.

**Every non-standard request stalls.** A customer writes "we do about 600 invoices a month, budget $150, can you start with a trial". Someone has to check the margin at that price, pick a package, write back, get terms signed, collect the prepayment, and later argue about what was actually delivered. For a small internet business that someone is the founder. The request waits days, and a share of them is lost. The same is true when the buyer is an AI agent that would happily close in a minute.

**The price has no guardrail.** The moment a human or a model negotiates freely, the margin floor is one persuasive message away from being crossed. Discounting by feel is how unit-economics businesses quietly lose money on their largest customers.

**Prepayment and delivery are not connected.** Today the money sits with the seller (buyer takes the risk of non-delivery) or is invoiced after the fact (seller takes the credit risk, then chases). Neither side has a record of each delivered unit that both signed, so disputes come down to whose spreadsheet wins.

**Nothing about this is agent-ready.** Billing platforms meter but do not negotiate. Negotiation tools negotiate but do not hold money. CPQ tools quote but do not deliver. An agent that wants to buy a service for its business has no API where it can discover, negotiate within a mandate, pay into escrow, consume, and settle, with proof at every step.

Proteus AI exists to turn that stalled request into a closed, funded, metered and settled deal, with the seller's margin enforced by code and every unit countersigned before money moves.

## What Proteus AI does

One continuous loop, from the first message to the last refund:

```mermaid
sequenceDiagram
    autonumber
    participant B as Buyer (person or agent)
    participant A as Seller's deal agent
    participant P as Policy engine (deterministic)
    participant E as DealEscrow (Arc testnet)
    participant S as Service (seller endpoint or Proteus-run agent)

    B->>A: "600 invoices a month, budget $150"
    A->>P: extract requirements
    P-->>A: candidates that clear the seller's rules (and why others were refused)
    A-->>B: offers, in plain prose, only numbers from the candidates
    B->>P: counter "$0.15 each"
    P-->>B: rejected below floor, alternative sized to the budget
    B->>E: sign Terms (EIP-712), approve USDC, createAndFundDeal
    Note over E: prepaid USDC held, both signatures checked on chain
    B->>S: POST /api/services/:product/execute (API key)
    S-->>B: delivered answer + seller-signed receipt digest
    B->>E: sign cumulative Acceptance, seller signs Delivery, settleAcceptedUsage
    Note over E: pays the seller exactly the countersigned increment
    B->>E: refundUnused after the term (or after the seller closes early)
```

![The market: each seller's published services, unit prices and on-chain track record](docs/images/market.jpg)

What a buyer sees: a market of services with published unit prices, a chat with the seller's agent that only ever quotes offers the seller's rules allow, a review page with the exact terms and the on-chain details, a deal page with a live balance, a request form shaped to the service, receipts per request, and one button to settle or refund.

What a seller sees: a console to publish a product (unit definition, public tiers, private costs, margin floor, capacity, approval threshold, the fields a buyer must send), every negotiation with the agent's reasoning and the rule ids behind each refusal, approvals waiting, deals, usage and payouts.

<img width="1301" height="816" alt="Screenshot 2026-10-18 at 9 27 46 AM" src="https://github.com/user-attachments/assets/12afb8c6-e120-4929-97d4-c0847ab0faac" />


### Getting paid in rupees or USDC, without crypto at sign-up

A business signs in with an email code (Privy), with no wallet, PIN or seed phrase, and chooses how it gets paid in Seller settings. Rupees go straight to its own UPI ID (the buyer scans a QR code or taps a UPI app link with the amount and a reference filled in) or through its own Razorpay or Cashfree account (signed webhooks confirm the payment). Overseas buyers pay through the seller's own international account. Proteus never receives or holds that money; the seller confirms UPI payments, with an audit trail. USDC escrow stays available to every seller for buyers anywhere and AI agents: turning it on makes the owner an embedded wallet silently. Sellers can also add products, read quotes and orders, and confirm payments through the seller API.

### Wallets: for people and for agents

An account that takes or pays USDC gets an embedded wallet, made silently when first needed. With `AUTH_PROVIDER=circle` the deployment uses a [Circle Wallet](https://developers.circle.com/wallets/user-controlled) instead: the person signs in with an email code and a PIN, and the key is split between Circle's MPC and that PIN. People who already have MetaMask or another wallet sign in with it and can link both to one account.

Agents use the same rails with a [Circle Agent Wallet](https://developers.circle.com/agent-stack/agent-wallets): the Circle CLI signs the EIP-712 Terms and Acceptance (`circle wallet sign`), funds either by signing a USDC permit (gasless, the relayer submits) or by approving USDC to the escrow (`circle wallet execute`), and pays per call over x402 (`circle services pay`), all inside spending limits the agent's owner sets. The [MCP server](packages/mcp) gives any MCP client the same loop as tools. The API treats an agent wallet exactly like a person's: a signature over the same typed data, a funding transaction from the same address.

## Why this design

**Money never depends on a model being right.** Prices and policy checks are pure functions over integers in `packages/domain`. The model reads the conversation, picks among candidates the engine already produced, and writes the reply. It cannot set a price, change the floor, sign anything, or call the chain. A figure guard discards any reply containing a dollar amount, percentage, suffixed or multi-digit number that is not in the candidates, the product facts or the buyer's own words, and sends a deterministic reply instead. Spelled-out numbers are not caught; the price itself is never decided by the reply.

**Both sides sign the same bytes.** Terms are one EIP-712 struct. The buyer signs it in their wallet; the seller's delegated signer countersigns the identical struct; the contract only funds a deal when both signatures validate for the addresses in the terms (EOA or ERC-1271). Settlement needs a buyer-signed Acceptance and a seller-signed Delivery over the same receipts root and unit count.

**Delivery is metered, not promised.** Each request produces a receipt. Only `delivered` requests are billable; handoffs to a human and failures are never charged. The buyer countersigns the cumulative total before any USDC leaves escrow through settlement, so a seller cannot be paid through settlement for work the buyer has not acknowledged; once acknowledged, anyone can submit the settlement.

**Escrowed funds move only on signatures or a timer.** The relayer that submits transactions has no authority of its own: funding and settlement carry the signatures that authorize them, and the refund it can trigger is time-gated and pays only the buyer. The contract owner has no function that moves money, but it appoints the arbiter, who can split a disputed deal's remainder between buyer and payee; on this deployment owner and arbiter are the same deployer key. Unused balance is refundable by anyone after the term plus a grace window, or as soon as the seller closes the term, unless a party has opened a dispute, which freezes the deal until the arbiter resolves it. Pay-per-call payments are the exception to escrow: they land on a server-held collector key until swept.

**Deals of any size.** No prepaid minimum and no setup fee on the listed products, so one invoice at the published unit price is a valid deal, and so is two thousand with a volume discount the agent is allowed to give. Sellers can set a prepaid minimum and a per-deal cap; the engine then enforces them.

The steelman for the alternative, letting the model price freely with a human approving: it would be simpler and would adapt to edge cases. We passed because a seller's margin floor is the one thing it must be impossible to talk past, by a buyer, a buyer's agent, or a prompt injection, and "impossible" has to mean a check that does not involve a model at all.

<img width="1649" height="989" alt="Screenshot 2026-10-17 at 2 54 45 AM" src="https://github.com/user-attachments/assets/af51ae12-a19a-47d1-aaa6-90d0c4194981" />


## Architecture

```mermaid
flowchart LR
    subgraph Client["site/ (Vite + React 19)"]
        M[Market and product pages]
        N[Negotiation chat]
        D[Review, fund, deal, wallet]
        C[Seller console]
        DOC[Docs and per-service references]
    end

    subgraph API["server/ (Hono + Drizzle + Postgres)"]
        NEG[Negotiation service]
        AG[Agent adapters<br/>OpenRouter · Anthropic · rule-based]
        Q[Quotes: Terms, signatures]
        GW[Service gateway: metering, receipts]
        W[Service agents<br/>Proteus-run products]
        X[x402 pay per call]
        U[Usage: Acceptance, Delivery]
        R[Relayer: viem key, or Circle wallet untested]
        REC[Reconciler: only writer of balances]
        AD[Skill and OpenAPI generators]
    end

    subgraph Domain["packages/domain"]
        PR[Candidate engine, policy rules<br/>integer micro-USDC]
        T[EIP-712 Terms, Acceptance, Delivery]
    end

    subgraph Chain["Arc testnet"]
        ESC[DealEscrow.sol]
        USDC[USDC 0x3600…0000]
        FAC[Circle facilitator]
    end

    EXT[Seller's own HTTPS endpoint]
    LLM[OpenRouter models]
    CW[Circle Wallets: sign-in, account wallet]
    AW[Circle Agent Wallet via CLI]

    M & N & D & C & DOC --> API
    NEG --> AG --> LLM
    NEG --> PR
    Q --> T
    GW --> EXT
    GW --> W --> LLM
    U --> R --> ESC
    X --> FAC --> USDC
    REC --> ESC
    ESC --> USDC
    Client --> CW
    Agent --> AW --> API
```

The monorepo is a pnpm workspace:

| Package | What it holds |
|---|---|
| `packages/domain` | bigint micro-USDC money math, the candidate engine and policy rules, EIP-712 types and hashes, Arc constants, zod API schemas. No I/O. |
| `server` | Hono API, Drizzle schema on Postgres, agent adapters, service gateway and service agents, x402, relayer, chain reconciler, skill and OpenAPI generators. |
| `site` | The marketing page (a faithful rebuild of a Framer template with our copy) and the app: buyer flow, seller console, public records, docs. |
| `contracts` | `DealEscrow.sol`, Foundry tests, deploy and verify scripts, `deployments/latest.json`. |
| `docs` | API, settlement model, threat model, account and flow, demo script, acceptance report. |

### Who can move money

![Who can move money](docs/images/who-moves-money.png)

Anyone may submit the three doors at the top: the authority is in the signatures the calldata carries, not in the sender. USDC leaves the contract only to the payee on a countersigned settlement, to the buyer on a refund after the timer or a seller close, or by the arbiter's split in a dispute. The owner holds nothing.

### A deal's states

```mermaid
stateDiagram-v2
    [*] --> Negotiating: POST /api/negotiations
    Negotiating --> Quoted: pick a candidate
    Quoted --> ApprovalRequired: prepaid above the seller's threshold
    ApprovalRequired --> Quoted: seller approves
    Quoted --> AwaitingFunding: buyer signs Terms, seller signer countersigns
    AwaitingFunding --> FundingPending: approve USDC, createAndFundDeal
    FundingPending --> Funded: reconciler sees DealFunded
    Funded --> Active: service provisioned, API key issued once
    Active --> Active: execute → receipts → signed Acceptance → settleAcceptedUsage
    Active --> Disputed: openDispute (buyer or seller)
    Disputed --> Active: resolveDispute leaves a remainder
    Disputed --> Closed: resolveDispute pays everything out
    Active --> Closed: refundUnused after end + grace, or after sellerCloseTerm
    note right of Active: a fully settled deal has nothing to refund and stays Active
```

## The escrow contract

`contracts/src/DealEscrow.sol`, 331 lines, OpenZeppelin `EIP712`, `Ownable2Step`, `ReentrancyGuard`, `SafeERC20`. EIP-712 domain name `ProteusDealEscrow`, version `1`. Only the 6-decimal ERC-20 view of Arc's USDC is used; there are no payable functions.

| Function | Who | What it checks | Effect |
|---|---|---|---|
| `createAndFundDeal(Terms, buyerSig, sellerSig)` | anyone, when not paused | `terms.usdc` is this contract's USDC; buyer, seller, payee non-zero; prepaid, unitDen, maxUnits non-zero; `end > start`; not past `expiry`; dealId unused; terms digest unused; both signatures recover (ERC-1271 accepted) | stores the deal as Funded, pulls `prepaid` from the buyer, emits `DealFunded` |
| `settleAcceptedUsage(dealId, Acceptance, buyerSig, Delivery, sellerSig)` | anyone | status Funded; dealIds match; `termsHash` matches; Delivery root and units equal the Acceptance's; not past `acceptance.expiry` or `end + grace`; `nonce > acceptedNonce`; `settled ≤ cumulativeAmount ≤ deposit`; `acceptedUnits ≤ cumulativeUnits ≤ maxUnits`; buyer signed the Acceptance, seller signed the Delivery | pays `cumulativeAmount − settled` to the payee, emits `UsageAccepted` and `SellerSettled` |
| `sellerCloseTerm(dealId)` | the seller | status Funded | marks the term closed, which makes refunds possible now |
| `refundUnused(dealId)` | anyone | status Funded; `now ≥ refundableAt`; remainder above zero | sends the remainder to the buyer, closes the deal |
| `openDispute(dealId, reasonHash)` | buyer or seller | status Funded | status Disputed; settlement and refund blocked |
| `resolveDispute(dealId, toSeller, toBuyer)` | arbiter | status Disputed; `toSeller + toBuyer ≤ remaining` | pays the payee and the buyer; closes if nothing remains |
| `pauseNewDeals`, `unpauseNewDeals`, `setArbiter` | owner | | pause affects only `createAndFundDeal` |

**Invariants the code enforces** (each is a line in the contract and most are tests; the invariant handler does not exercise disputes):

- `deposit = settled + refunded + remaining` for every deal, and the contract's USDC balance equals the sum of remainders (`invariant_perDealAccounting`, `invariant_conservation`).
- The settled amount only rises and never exceeds the deposit; units only rise and never exceed `maxUnits`.
- Each terms digest and each deal id can be used once. Signatures cannot be replayed on another contract because the EIP-712 domain binds the verifying contract (tested).
- The payee is fixed at funding; every payout goes there.
- The owner's USDC balance is always zero (`invariant_ownerHoldsNothing`).

**What the contract does not enforce**, so you know where trust sits:

- It checks signatures and arithmetic, not service quality. `unitNum` and `unitDen` are signed into the terms but settlement does not require `cumulativeAmount = units × price`. The server enforces that relationship when it builds the Acceptance; on chain, the buyer's signature over the amount is the check.
- A dispute has no timeout. Only the arbiter, set by the owner, can unblock a disputed deal, and the arbiter is trusted on the split.
- `sellerCloseTerm` does not stop settlement; it only opens the refund. A fully settled deal with nothing left stays Funded.
- A leaked seller key can close terms and open disputes, and an open dispute blocks the buyer's refund until the arbiter acts; it cannot be paid through settlement without a buyer Acceptance. A leaked buyer key can sign Acceptances but payouts go only to the fixed payee.

Tests: `pnpm contracts:test` runs 24 unit and fuzz tests in `test/DealEscrow.t.sol` and 3 invariants in `test/DealEscrow.invariants.t.sol` (handler fuzzing with 64 runs, depth 32). The invariant handler does not exercise the dispute path yet.

## Seller identity, policy commitments and ratings on Arc

The escrow binds the money. These three pieces bind **who the seller is, which rules priced the deal, and how past buyers rated it**, each checkable on Arc without trusting Proteus AI. The escrow contract is unchanged.

| What | Where on Arc | Who writes it | What a buyer or agent checks |
|---|---|---|---|
| Seller identity | ERC-8004 IdentityRegistry, v2.0.0: mainnet `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432`, testnet `0x8004A818BFB912233c491871b3d84c89A494BD9e` | The seller's own wallet, in one `register(agentURI, metadata[])` call | `getMetadata(agentId, "proteus.signer") == Terms.seller` and `getMetadata(agentId, "proteus.payee") == Terms.payee` |
| Policy commitments | `ProteusPolicyRegistry` ([source](contracts/src/ProteusPolicyRegistry.sol)), addresses above | `commitBySig`: the seller's published `proteus.signer` signs EIP-712, the relayer pays gas | `policyOf(agentId, keccak256(productSlug), version).commitment == publicTerms.policy.commitment` |
| Ratings | ERC-8004 ReputationRegistry: mainnet `0x8004BAa17C55a88189AE136b182e5fdA19dE9b63`, testnet `0x8004B663056A597Dffe9eCcC1965A193B7388713` | The buyer's own wallet, `giveFeedback` tagged `("proteus-deal", <on-chain dealId>)` | Only the deal's buyer, on a deal with settled USDC, can rate; each rating is checked for links to the seller and counts once per buyer (see below) |

**How a deal is bound to them.** Quotes now carry `publicTermsVersion: 2` with `sellerAgent {agentRegistry, agentId}` and `policy {version, commitment, registry}` ([`server/src/services/quotes.ts`](server/src/services/quotes.ts)). `publicTermsHash` is the keccak of that JSON and is a field of the EIP-712 `Terms` the escrow verifies ([`DealEscrow.sol:48,94,163`](contracts/src/DealEscrow.sol)), so every funded deal commits to one seller identity and one policy version.

**What the server enforces.** Before a quote is issued and again before the seller's key countersigns, a registered seller's on-chain owner, payee and signer must still match; otherwise quoting stops with the reason ([`server/src/services/agent-registry.ts`](server/src/services/agent-registry.ts)). An offer priced under an older policy or cost version is refused after the seller edits either one ([`quotes.ts`](server/src/services/quotes.ts), using the version-bearing `candidateId` from [`pricing.ts`](packages/domain/src/pricing.ts)).

**The commitment.** `policyCommitment(fields, salt)` in [`packages/domain/src/abi/policyRegistry.ts`](packages/domain/src/abi/policyRegistry.ts) is `keccak256(abi.encode(typehash, productId, version, minMarginBps, maxDiscountBps, approvalThreshold, prepaidMinimum, availableCapacityUnits, quoteTtlSeconds, allowNonPositiveContribution, salt))` with a 32-byte random salt per version, so the small integer space of a policy cannot be brute-forced to recover the seller's margins. Unit costs are never part of it. A golden vector is asserted in both [`contracts/test/PolicyCommitment.t.sol`](contracts/test/PolicyCommitment.t.sol) and [`packages/domain/test/policy.test.ts`](packages/domain/test/policy.test.ts).

**What it does not prove.** The commitment shows which policy version the seller committed to and when; it does not prove the off-chain pricing engine obeyed it (the engine is the open code in `packages/domain`). Ratings raise the cost of faking reputation; they do not prove independence.

**How a rating counts.** A seller cannot rate itself from its agent wallet (the ERC-8004 registry rejects it), but it could buy from itself with a second wallet. So after a rating is verified, Proteus checks for links between buyer and seller (`server/src/services/rating-integrity.ts`): the buyer wallet is one of the seller's wallets (owner, payee, quote signer, team members' wallets), the seller's wallets sent USDC to the buyer on Arc in the 14 days before funding, or both sides' USDC was bridged in with CCTP from the same source wallet. A linked rating stays listed but does not count. The score (`server/src/services/rating-score.ts`) keeps one vote per buyer per seller, weighs verified buyers (WhatsApp, or a Proteus account with an email) 1 and wallet-only buyers 0.5, and shows the number of buyers next to the average. A ranking score starts every seller at a neutral 3.5 worth three buyers, so one or two ratings cannot make a perfect score. What still gets through: a seller funding a second wallet from an exchange, with no link on Arc. Anyone can recompute the on-chain part: `GET /api/public/sellers/{seller}/ratings` returns every rating with its status and the trusted reviewers to pass to ERC-8004 `getSummary(agentId, trustedReviewers, "proteus-deal", "")`.

**Public endpoints.** `GET /api/public/sellers/{seller}/agent.json` (ERC-8004 registration file), `GET /api/public/sellers/{seller}/policies` (every version with its transaction), `GET /api/public/sellers/{seller}/ratings` (every rating, whether it counts and why, and the trusted reviewers), `GET|POST /api/deals/{id}/rating`.

**Tested end to end on Arc testnet** with [`server/scripts/arc-registry-e2e.ts`](server/scripts/arc-registry-e2e.ts) (18 checks, all passing):

| Step | Transaction |
|---|---|
| Seller registers agent #897421 | [`0x25937c06…67d3`](https://explorer.testnet.arc.io/tx/0x25937c06e3944d68c8398925a526beddd2dbce2ca8da517d2b0a0952465e67d3) |
| Policy v1 committed by `commitBySig` | [`0x2c9574eb…b24f`](https://explorer.testnet.arc.io/tx/0x2c9574eb56f689ea546bc106edab4f3a730bdd500955a9e3d483991a2692b24f) |
| Policy v2 committed when a quote was issued | [`0x1d3df618…c8ba`](https://explorer.testnet.arc.io/tx/0x1d3df6183f57b16f39999988866fc93a0ac40623ab51604f0821284dfcf2c8ba) |
| Buyer rates the seller (5 stars) | [`0x37a44f07…72be`](https://explorer.testnet.arc.io/tx/0x37a44f076e5a7cbaa0175e743fdf70d51446d78363b51cfdd6c9e25e0a3072be) |

The same run proves the refusals: a stale v1 offer after the edit, a payee that no longer matches the chain, feedback tagged for another deal, and a seller rating its own agent (rejected by the ERC-8004 registry itself). Contract tests: `pnpm contracts:test` now runs 43 tests, including 15 for `ProteusPolicyRegistry` (authority, replay, expiry, signer rotation, immutability, monotonic versions under fuzzing) and the golden vector.

## Deal desk features

Each feature landed as its own commit, together with the script that proves it. The scripts run against Arc testnet with real transactions, and the transaction hashes are in the commit messages.

| Feature | What it does | Where | Proof |
|---|---|---|---|
| Store and one deal desk per seller | `/app/market/:seller` lists everything a seller makes and opens one conversation for all of it. Each message is routed to the product it is about (name, unit, capabilities, summary; sticky on follow-ups), that product's rules price the offer, and when the buyer moves on the negotiation page follows to the new product and keeps the earlier messages. An open question that names no product ("suggest me some good merch") stays on all products: the agent recommends a few listed products with their "from" prices and asks follow-up questions, and the chat shows "Now on: <product> · change" when it moves | `server/src/services/storefront.ts` (`POST /api/public/sellers/:s/route`), `site/src/app/market/StorePage.tsx`, `site/src/app/lib/storeChat.ts` | live on [Shoonya Store](https://app.proteus.co.in/app/market/shoonya-store-t4e) |
| Catalog-aware agent | Every negotiation gets the seller's other listed products. When nothing in this product fits the quantity or budget, or the buyer asks for something else, the agent names the right product with its list price (those figures pass the reply guard); it never turns a buyer away | `server/src/services/negotiation.ts` (`sellerCatalog`), `server/src/agent/*` | |
| Catalog sync | A seller gives its own catalog endpoint (https, JSON) on Agent policies. Every 15 minutes, or on demand, Proteus updates listed, capacity, cost per unit, prepaid minimum, approval threshold, max discount and margin floor, only when a value differs, as new policy or cost versions (committed on Arc at the next quote). List prices and product text are never synced; nothing is listed before the seller is on Arc | `server/src/services/catalog-sync.ts`, `server/src/services/product-rules.ts`, Agent policies page | a local feed: capacity, unlist and minimum changes applied, unknown product skipped, invalid feed rejected, no versions on a quiet run |
| Onboarding from the seller's own wallet | A prepared listing (`site/public/listings/*.json`, public fields only, naming the business's wallet) is reviewed, priced and published at `/app/sell/import/:name` by that wallet only, which enters its private costs and limits there. Products stay unlisted until the seller registers on Arc and every policy is committed; an unused draft from the wrong wallet can be discarded (`DELETE /api/app/org`) | `site/src/app/sell/pages/ImportListing.tsx`, `server/src/services/accounts.ts` (`discardUnusedOrg`) | Shoonya Store, Agent #2695 |
| Create your deal agent from a website | At `/app/sell/create` a seller pastes its website. Proteus reads the catalog: first exactly, from Shopify `products.json`, the WooCommerce Store API, then schema.org product data on product pages. Any other site, including JavaScript apps, it opens in a fenced headless browser (or a cloud browser), following shop, category and next-page links and reading product cards, prices as shown and options. Products read from page text are marked for the seller to check, and no price is ever invented. A model reading page text and Firecrawl are optional. It then asks in a chat only what the site cannot say (business type, USDC conversion rate, which products, how low to go, bulk tiers and minimum orders, custom orders; buttons, plain words or a floors CSV), runs a dry-run negotiation on one product, and on the seller's confirmation publishes through `createOrg`/`createProduct`. Each product gets a private floor price the engine enforces as `FLOOR_PRICE`, plus the site's variants and policies for the agent to answer from. Reads are robots.txt-aware, capped and SSRF-guarded at every hop | `server/src/services/importer/*`, `server/src/lib/net-guard.ts`, `site/src/app/sell/builder/CreateAgent.tsx` | read live from shoonyastore.com, merchonchain.co (a JavaScript app) and a Wix shop; `server/test/importer.test.ts`, `server/test/importer-browser.test.ts` |
| Seller profiles | Website plus X, Instagram and Farcaster links, each validated to that network's own host, shown as quiet icons on the market, store and product pages | `server/src/services/brand.ts`, `site/src/app/ui/SocialLinks.tsx` | |
| Seller-confirmed delivery | For physical goods and offline services, the seller records a delivery batch (units, note, proof URL). It becomes a seller-signed receipt the buyer countersigns, and the escrow pays only countersigned units. Labeled "confirmed by seller, not verified by Proteus". Idempotent per batch key, capped by the agreement | `server/src/services/delivery.ts`, `POST /api/app/deals/:id/deliveries` | `server/scripts/delivery-e2e.ts`: seller paid exactly 4 x $0.05 |
| Deal agent on the seller's own website | One script tag puts the seller's deal agent on any site, as a floating "Get a quote" button or an inline panel. Customers ask about products and prices and get a policy-checked offer without a call. Signing and payment open Proteus AI in a new tab, never inside the frame. The seller can limit which sites may embed it (CSP `frame-ancestors`) | `site/public/embed.js`, `/embed/:seller`, `server/src/services/embed.ts` | tested from a third-party origin |
| MCP server for AI agents | 9 tools (discover, negotiate, verify the seller on Arc, accept, fund, call, settle, status) behind a spending mandate (`PROTEUS_MAX_PREPAID_USDC`). Without a key it returns typed data for a Circle Agent Wallet to sign | `packages/mcp` | `packages/mcp/scripts/agent-run.ts` (a scripted client, not an LLM): mandate refusal, gasless fund, call, settle |
| Gasless funding | The buyer signs Terms and an EIP-2612 USDC permit for exactly the prepaid amount, and sends no transaction. The relayer submits permit and `createAndFundDeal` in one Multicall3 transaction. No contract change. Client, server and MCP all refuse a permit for any other owner, spender, amount or token | `server/src/services/gasless.ts`, `GET /api/deals/:id/permit`, `POST /api/deals/:id/fund-gasless` | `GASLESS=1 delivery-e2e.ts`: buyer nonce unchanged |
| x402 via Circle Gateway batching | Pay per call gets a second x402 option next to `exact`. The buyer deposits USDC into the GatewayWallet once, then every call is a signature: no gas, no per-call transfer, settled by Gateway in batches (`@circle-fin/x402-batching`) | `server/src/services/x402.ts` | `server/scripts/x402-gateway-e2e.ts`: Gateway transfer id, replay not charged |
| Disputes | The buyer opens a dispute from their own wallet (`openDispute`, reason hash on chain, text kept by the server). The deal freezes, and the arbiter splits only the unspent balance. Journal entries balance | `server/src/services/disputes.ts`, `server/scripts/resolve-dispute.ts` | `DISPUTE=1 delivery-e2e.ts` |
| Accounting export | CSVs for deals, receipts and double-entry journal lines in the column shape QuickBooks Online and Xero import. Every money row links its Arc transaction. Cells are protected against spreadsheet formula injection | `server/src/services/exports.ts`, `GET /api/app/export.csv?kind=` | |
| Notifications | Email, Telegram or HMAC-signed webhook when a deal is funded, settled, refunded or disputed, or an offer needs approval. Each event is queued once per on-chain log. Webhooks are SSRF-guarded. Messages carry no API keys or buyer contact details | `server/src/services/notify.ts` | `server/scripts/notify-check.ts` |
| Move USDC to and from Arc | CCTP via Circle Bridge Kit: into Arc from 25 chains, Solana included, straight to the account wallet; out of Arc to the 19 chains Circle's Forwarder mints on. Wallet picker (EIP-6963, Wallet Standard), a same-origin Solana RPC relay, and a SOL pre-check | `site/src/app/lib/bridge.ts` | two real Solana to Arc mainnet bridges: [Shoonya Store](https://explorer.arc.io/tx/0x7357c72f92224eafbfed0c664e7b346966ca175bcd835d95ae09eb76165fe7a5), [its customer](https://explorer.arc.io/tx/0x3e7f549108d377aa340c8a2d93b75322ac4a7454d4f54f2011d4b22357460862); Arc to Base and Solana on testnet |

Not built, on purpose: treasury yield on idle seller USDC. Circle Earn is not generally available on Arc mainnet, and USYC is limited to allowlisted non-US institutions with a high minimum. A yield toggle would also turn a payments tool into custody of seller funds, which is a regulatory step and not a feature.

## Verify it yourself on Arc testnet

Every hash is a confirmed Arc testnet transaction and links to the explorer. The buyer in these runs was the project's own funded key: proof of the mechanism, not of traction.

| Contract | |
|---|---|
| DealEscrow, Arc testnet (5042002) | [`0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46`](https://explorer.testnet.arc.io/address/0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46) (source verified, [read tab](https://explorer.testnet.arc.io/address/0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46?tab=read_contract)) |
| DealEscrow, Arc mainnet (5042) | [`0xb82d45fA8b8514152659A0712e9267D7691eff36`](https://explorer.arc.io/address/0xb82d45fA8b8514152659A0712e9267D7691eff36) (fixed build; deployment [`0xcca69367…3ecc9`](https://explorer.arc.io/tx/0xcca69367bf1c71a4520002a7bfc6137c0ac03b1cdfc3dbc05d9d7cf0b7c3ecc9); source verification pending) |
| DealEscrow, Arc mainnet (5042), earlier | [`0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46`](https://explorer.arc.io/address/0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46) (source verified, exact match; [read tab](https://explorer.arc.io/address/0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46?tab=read_contract)); deployment [`0xf31053ff…37280`](https://explorer.arc.io/tx/0xf31053ff9ebdf450e739e2a5c5b93316febe7f0af1e0419cfb4f4a7415f37280) |
| Deploy | [`0x406c7f87…cba2a7`](https://explorer.testnet.arc.io/tx/0x406c7f8745d3381e0be492bab698f9bc2a137db96fdab30e69d647dac8cba2a7) |
| USDC | [`0x3600000000000000000000000000000000000000`](https://explorer.testnet.arc.io/address/0x3600000000000000000000000000000000000000) |
| Owner and arbiter | [`0x86448dad5B26285379fc7CeE260362A5F4F174D5`](https://explorer.testnet.arc.io/address/0x86448dad5B26285379fc7CeE260362A5F4F174D5) (the deployer) |

**Loop 1, scripted** (deal `deal_4qepl91htuzq`, public record `/records/d_kpjyvcnee838leic`)

| Step | Transaction |
|---|---|
| Buyer approves 15 USDC to the escrow | [`0x2198e53e…7b3cb2`](https://explorer.testnet.arc.io/tx/0x2198e53e76e8bc19a83aa875dca388225b20507a5c88bcc0c9ebc1326b7b3cb2) |
| Relayer submits `createAndFundDeal` with both signatures | [`0x5839b256…d06f96`](https://explorer.testnet.arc.io/tx/0x5839b25663c18d610f5ac9b2f11d8ad330d184c47c3a53ce2518eb031fd06f96) |
| 4 service requests: 2 delivered, 1 handoff and 1 unknown order not billed, 1 retry deduplicated | offchain receipts, seller-signed |
| Buyer signs Acceptance (2 units, 2.5 USDC), seller signs Delivery, relayer settles | [`0xd73e07c2…9e3de0`](https://explorer.testnet.arc.io/tx/0xd73e07c2b653b0c7360e6bf6b17bed47494f292510513743f4672cbb9c9e3de0) |
| Seller closes the term early | [`0x2e2e7198…95fa72`](https://explorer.testnet.arc.io/tx/0x2e2e7198054751f16462fbf1ddc0779ea6943d1674ab477c62dc89856a95fa72) |
| Refund of the unused 12.5 USDC to the buyer | [`0x3af8467b…d813f9`](https://explorer.testnet.arc.io/tx/0x3af8467b98722fbdff856c3f08e3e010336937a66df097a5d428c955acd813f9) |

Balances read back from the contract: deposit 15.000000, settled 2.500000, refunded 12.500000, remaining 0.

**Loop 2, from the browser** (deal `deal_1z11abv0hrid`, record `/records/d_ig8ykrcxlp7j0168`)

| Step | Transaction |
|---|---|
| Buyer wallet funds directly, no relayer | [`0x45c566af…df83f1`](https://explorer.testnet.arc.io/tx/0x45c566afd735ebae5d9f3dbef8b911636787ee1b338849fe25764e1c9cdf83f1) |
| Relayer settles 1.25 USDC of signed usage | [`0xb4b9d98f…de1436`](https://explorer.testnet.arc.io/tx/0xb4b9d98ff60151cd217bfd2673e4588529c82fcef499bc470ca5794d21de1436) |
| Seller closes from the console | [`0xa4fee8bb…081adc`](https://explorer.testnet.arc.io/tx/0xa4fee8bbdc86ee703778da03e02babac96a05344ada7371ee3e9d13886081adc) |
| Refund of 13.75 USDC from the deal page | [`0x56a346c0…6782e1`](https://explorer.testnet.arc.io/tx/0x56a346c09db7df90c3b26062af05946c82b8fb7b6ee5ba909c70006bdf6782e1) |

**Pay per call through Circle's facilitator (x402, exact scheme)**

| Step | Transaction |
|---|---|
| EIP-3009 authorization for exactly 1.5 USDC, `/verify` valid, service delivered, `/settle` success | [`0x3d5c48a9…8de9f8`](https://explorer.testnet.arc.io/tx/0x3d5c48a9a3fb765d5821479d0f46d4c94b8a17fc6763048fedb6f323f28de9f8) |
| Second settlement, from the browser | [`0xa72ebe94…dd7743`](https://explorer.testnet.arc.io/tx/0xa72ebe949d45ae96520d5a54e09e924a9d483fd75d18ec43eb359b0a99dd7743) |

**Reproduce it** with your own funded key (about 16 testnet USDC from [faucet.circle.com](https://faucet.circle.com)):

```bash
cd server && set -a && source .env && set +a
API_URL=http://localhost:8787 ARC_RPC_URL=https://rpc.testnet.arc.io BUYER_PRIVATE_KEY=<funded key> npx tsx scripts/testnet-demo.ts
```

**From the app**: the review-and-fund page links the escrow and USDC to the explorer, links the deal id to the contract's read tab, and recomputes the public terms hash in your browser from the terms shown so you can see it matches what the contract stores.

![Review and fund](docs/images/review-and-fund.jpg)

## Deal proofs on Walrus

Settlement stays on Arc in USDC. Next to it, every deal leaves a public evidence record on **Walrus** (testnet or mainnet, following the deployment; see below), written through [Morse](https://docs.morsecms.xyz) (`@arcadiasystems/morse-sdk` 0.11) by a server-side Sui key (`WALRUS_SUI_PRIVATE_KEY`). Code: `server/src/services/walrus-proofs.ts`.

**What is stored.** Two Morse publications, each a plain JSON blob per revision:

| Publication | Entry | Revision written when | Contents |
|---|---|---|---|
| `proteus-policies` | one per product | the seller saves policy rules | seller and product slug, policy version, the salted `policyCommit` that quotes and signed Terms point at, which rules are in force (floor, min margin, discount cap, approval, prepaid minimum, capacity, quote TTL), the capacity value, the previous revision's blob |
| `proteus-deals` | one per deal | the deal is signed by both sides and funded on Arc; again on each later settlement or refund | deal id, policy revision (version, entry, blob), final EIP-712 terms, public terms, terms hash, the policy engine's decision trace for each step (rules fired, allowed or blocked), seller signature, a hash of the buyer signature, escrow address, funding tx, metering summary (accepted units and amount, deposit, settled, refunded, settlement txs) and the final tx |

The deal row keeps the dossier's entry id, revision and blob id; the policy row keeps its own. The deal page shows a **Verify on Walrus** panel: the policy revision, the dossier blob (opens the Walrus aggregator), the escrow transaction on the Arc explorer, and **Re-check**, which fetches the blob from Walrus, recomputes the EIP-712 terms hash from the terms inside it, compares it with the hash both parties signed, and verifies the seller signature over it.

**Why it is public, and what is left out.** Walrus blobs are public and not encrypted (Morse does not support Seal for publishing yet), so a record holds only hashes, rule ids and seller-side values. Nothing identifies the buyer: the terms carry `buyer: "redacted"` (Re-check fills the wallet back in on the server from the deal row), and only a SHA-256 of the buyer's signature is stored, since the signature itself would reveal the wallet. No emails, names, API keys, service endpoints or request contents are written. The seller's limit values (floor, margin, discount, approval) also stay private: publishing them would let any buyer agent read a seller's limits before negotiating. The salted `policyCommit` binds them instead, and the seller can reveal a version by publishing its salt.

**Failure never blocks a deal.** Writes run in a background queue (every 30 s, and right after a policy save or chain event). If Walrus or Sui fails, the deal completes as usual, the error is logged on the row, the panel shows *pending*, and the next pass retries.

**Testnet and mainnet.** The Walrus network follows the deployment. The Arc testnet service writes to Walrus testnet, which is wiped every few months and deletes these blobs and their Sui objects, so treat them as a demonstration of the format. The Arc mainnet service writes to Walrus mainnet, stored for 26 epochs of 14 days (about a year). Its proof wallet was funded on 2026-12-12 (59.9 WAL and 3.65 SUI, enough for about 290 proofs), and mainnet proofs start once the mainnet service runs this release with its key set. Every record, link and label in the app names the Walrus network it is on. Cost and steps are in [DEPLOYMENT.md](DEPLOYMENT.md#walrus-deal-proofs-on-mainnet); in short, about 0.2 WAL and 0.012 SUI per proof.

### Where it is live

- **App (Arc testnet + Walrus testnet):** <https://ai.proteus.co.in>. Every deal funded there gets a dossier; every policy save gets a revision.
- **A live deal to check:** public record <https://ai.proteus.co.in/records/d_i62wtthlg24napjr> (no sign-in). Open *Proof on Walrus*, press **Re-check**.
  - Dossier blob `xvNftWHLjRNmQDkaP80XRdCX7cOJmiVGoUBxfrNb2qw`: <https://aggregator.walrus-testnet.walrus.space/v1/blobs/xvNftWHLjRNmQDkaP80XRdCX7cOJmiVGoUBxfrNb2qw>
  - Policy revision blob `V0CJ4pTGNxhGioGL5HI9u-bfCq4cXZpDPuaqEYNpPYE`: <https://aggregator.walrus-testnet.walrus.space/v1/blobs/V0CJ4pTGNxhGioGL5HI9u-bfCq4cXZpDPuaqEYNpPYE>
  - Escrow funding on Arc: [`0x33974e19…d1a9a2`](https://explorer.testnet.arc.io/tx/0x33974e1912de54baf135fa66d51ac7dcd88cff8548db982080a62258e4d1a9a2)
  - Morse publications on Sui testnet: [proteus-deals](https://suiscan.xyz/testnet/object/0x1d81e32c64d951446551e9c2b95b140b32e1697888de6a13ec956dae091d9d2e), [proteus-policies](https://suiscan.xyz/testnet/object/0xd8f4786c6ab245341f0038114c44adad4842e8bccf9c2e7baec53475e9c7f352)
- **A full lifecycle on Walrus (local run, real testnet transactions):** one deal written four times as it moved: funded, settled, final with refund, and a corrected trace. Final blob [`n97i6rhX…eWPU`](https://aggregator.walrus-testnet.walrus.space/v1/blobs/n97i6rhX5xu58IMAdS-1WNJLeA0TSLyhf3Xz-p3eWPU); Arc funding [`0x04fcea7e…`](https://explorer.testnet.arc.io/tx/0x04fcea7e10e6e1a4a6b3ef4ba2f29b2627ca91b0a9148888d1240dabaf5f29b3), settlement [`0x2dee0f01…`](https://explorer.testnet.arc.io/tx/0x2dee0f0145688ab1242bc6460d80ddd85fbdf87f8144313c228854e12e30dd42), refund [`0x77b2b7f9…`](https://explorer.testnet.arc.io/tx/0x77b2b7f94086a98496c4b29f1062e7bf6084f386ddd03a877c54c551cab8fb8c).

### Why this is useful

An agent negotiating for a business is only as trustworthy as the record of what it did. Before this, that record lived in Proteus's own Postgres: a buyer, an auditor or a dispute arbiter had to trust the operator's copy. Now:

- **Anyone can check a deal without trusting Proteus.** The dossier sits on Walrus, addressed by its content. Re-check (or any script) fetches it, recomputes the EIP-712 terms hash and verifies the seller's signature. A changed byte changes the blob id, and a changed term breaks the hash both parties signed.
- **It proves the agent stayed inside the seller's rules, without revealing them.** Each step of the negotiation is in the trace as allowed or blocked, tied to a policy revision whose salted commitment is the one in the signed terms. Buyers see that a limit held; they never learn the limit.
- **Money and evidence each go where they fit.** USDC settles on Arc, where it is cheap and final. The evidence, which is kilobytes of JSON per deal and grows with every settlement, goes to Walrus storage instead of contract calldata. The two are linked by tx hash and terms hash.
- **Policy history can't be quietly rewritten.** Every rule change is a new append-only Morse revision that points at the previous one, so "which rules applied to this deal" has one public answer.
- **It never gets in the way.** If Walrus is down the deal completes, the panel says *pending*, and the queue catches up.

**Run it.** Set `WALRUS_SUI_PRIVATE_KEY` (a `suiprivkey1...` Ed25519 key) and fund its address with testnet SUI from <https://faucet.sui.io>, then swap some for WAL at <https://stake-wal.wal.app/?network=testnet>. `npx tsx scripts/walrus-status.ts` in `server/` prints the address and balances. The publications are created on first use.

## Verified on Arc mainnet, real USDC

The product also runs on Arc mainnet at [app.proteus.co.in](https://app.proteus.co.in) (open to anyone; sign in with your email or a browser wallet). The first DealEscrow on Arc mainnet (chain 5042) is [`0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46`](https://explorer.arc.io/address/0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46), deployment [`0xf31053ff…f37280`](https://explorer.arc.io/tx/0xf31053ff9ebdf450e739e2a5c5b93316febe7f0af1e0419cfb4f4a7415f37280), owner and arbiter the deployer. A real interaction ran on 2026-10-17 with our own wallet as the buyer and Lumen Voice's callback booking as the service: a small trial deal, two delivered bookings, settlement and refund.

**Escrow upgrade, December 2026.** An Olympix pre-audit scan on 2026-12-09 led to three fixes in `DealEscrow.sol`: the escrow cannot be a party to its own deal, a deposit is credited only if the full amount arrived, and `refundUnused` closes a deal that was fully paid out. A deployed contract cannot change, so the fixed build is a new contract: [`0xb82d45fA8b8514152659A0712e9267D7691eff36`](https://explorer.arc.io/address/0xb82d45fA8b8514152659A0712e9267D7691eff36), deployed 2026-12-11 in [`0xcca69367…3ecc9`](https://explorer.arc.io/tx/0xcca69367bf1c71a4520002a7bfc6137c0ac03b1cdfc3dbc05d9d7cf0b7c3ecc9). Its code on chain matches a build of this repository apart from constructor values, and its source verification on the explorer comes next.
- Every deal is signed with EIP-712 for one contract (`verifyingContract`), so deals opened on `0x5085…` finish there and new deals use `0xb82d…`.
- Each deal records its escrow. Funding, settlement, refunds, disputes and usage signatures go to that contract, and the reconciler watches every escrow that still has an open deal. `/api/health` lists `escrowAddress` and `previousEscrowAddresses`.
- If a deal's terms match no configured escrow, the API refuses to act on it instead of guessing.
- ProteusPolicyRegistry did not change and stays at `0x376dFc4f1D356E78cc46983478A0F2e12CA7C84B`.
- The runbook is in [DEPLOYMENT.md](DEPLOYMENT.md#escrow-migration-the-fixed-dealescrow-on-arc-mainnet), and the story is on the blog: [Upgrading a live escrow contract without touching anyone's money](https://app.proteus.co.in/blog/mainnet-escrow-upgrade-walrus-proofs).

| Step | Transaction |
|---|---|
| Buyer approves USDC to the escrow | [`0x9bbc3336…1bfa07`](https://explorer.arc.io/tx/0x9bbc33367d4c712dd599950309ea23ecfa769368c6619fdd2782e00b1d1bfa07) |
| Relayer submits `createAndFundDeal` with both signatures | [`0xe527f3c4…5efe9d`](https://explorer.arc.io/tx/0xe527f3c4d6d5d2bebeb25dbd67dcc429b99827deac6349a81f7a88c3f75efe9d) |
| 2 callback bookings delivered by the service agent, each a signed receipt | offchain receipts |
| Buyer signs Acceptance for the delivered units, seller signs Delivery, relayer settles to the payee | [`0xce2caa88…3153b0`](https://explorer.arc.io/tx/0xce2caa88fa3a2b136a85771573f2b5ce269be2ea2182da91f78cd9a2243153b0) |
| Seller closes the term early | [`0x4c51245b…9e61b0`](https://explorer.arc.io/tx/0x4c51245b0bb2daeae5e5509e599e77e0302f9efb190a2d0d852a5d70c69e61b0) |
| Refund of the unused balance to the buyer | [`0x70d68aa1…81c94d`](https://explorer.arc.io/tx/0x70d68aa16db7588b90f172ccb68d20bb4f95ca099650a2755ee1a3436481c94d) |

Final balances read from the contract reconcile: deposit equals settled plus refunded, remaining zero. Gas for the whole loop was a few cents. This was run by us with our own funds; it proves the mechanism on mainnet, not traction.

## Every transaction on Arc mainnet

A complete scan of DealEscrow and ProteusPolicyRegistry logs from DealEscrow's deployment block (26,472,093) to block 29,995,795 (2026-11-07), plus Circle CCTP mints into Proteus wallets. Nothing on mainnet is missing from this table.

| Date (UTC) | What | Transaction |
|---|---|---|
| 2026-10-17 | DealEscrow deployed | [`0xf31053ff…f37280`](https://explorer.arc.io/tx/0xf31053ff9ebdf450e739e2a5c5b93316febe7f0af1e0419cfb4f4a7415f37280) |
| 2026-10-17 | Mechanism test with our own funds: approve, fund, settle, close, refund | listed under [Verified on Arc mainnet](#verified-on-arc-mainnet-real-usdc) |
| 2026-10-18 | Mechanism test deal (our own funds, sandbox seller): fund 0.50, settle 0.25 | [fund](https://explorer.arc.io/tx/0x0734993e936c8d370c705ac554e5836bcaf56b3d3d816c08aff6df6ae312abfc) · [settle](https://explorer.arc.io/tx/0xaa5412ed77d78c70c5c1526af60cbaeaf53a88dc1c1521791bed2834ada217c2) |
| 2026-10-21 | ProteusPolicyRegistry deployed | [`0xd0b7f81e…f35597`](https://explorer.arc.io/tx/0xd0b7f81eb77c468d9c1f461ede14e0bac0042ca0b3d5aa88274a48153df35597) |
| 2026-10-23 | Shoonya Store registers ERC-8004 Agent #2695 from its own wallet | [`0x45921b0f…bd24e55`](https://explorer.arc.io/tx/0x45921b0f981908b7d704b79119863781c21e71498c812965d90db1787bd24e55) |
| 2026-10-23 | Shoonya's 4 pricing policies committed (v1) | [tees](https://explorer.arc.io/tx/0x59065079ffdc03ddc1e7ab3d257210ff743076e6522d1013e67b0bf901cdd165) · [totes](https://explorer.arc.io/tx/0x525f8578c6f8c039aaf5ad32cd16b91f5d176d966e54e29050ff0c735ee0c977) · [merch box](https://explorer.arc.io/tx/0xe88e372b98cd6a8532b5c8294d9e6a03953821c4a543054cf1102960fe591947) · [pins](https://explorer.arc.io/tx/0xece7b7615eabe2605eba03127341da4749c06f2bc775bec22278aa2f26c4ff8f) |
| 2026-11-07 | Shoonya's team bridges 16.98 USDC from Solana (Circle CCTP mint) | [`0x7357c72f…65fe7a5`](https://explorer.arc.io/tx/0x7357c72f92224eafbfed0c664e7b346966ca175bcd835d95ae09eb76165fe7a5) |
| 2026-11-07 | A Shoonya customer bridges 17.98 USDC from Solana (Circle CCTP mint) | [`0x3e7f5491…7460862`](https://explorer.arc.io/tx/0x3e7f549108d377aa340c8a2d93b75322ac4a7454d4f54f2011d4b22357460862) |
| 2026-11-07 | Shoonya's tee policy v2 committed (single-tee price) | [`0xf9f566e3…e7430386`](https://explorer.arc.io/tx/0xf9f566e326231199de683c3b0082a0ba37c4ab36ba76e8bb6c22fe76e7430386) |
| 2026-11-07 | First customer order: 1 tee, 6.60 USDC, funded gaslessly into escrow | [`0x9145fb23…cb1b62a7`](https://explorer.arc.io/tx/0x9145fb235f7c00e625ccb91e3a8a817dcf3cd0b1ee4265fd5697cf79cb1b62a7) |

## The negotiation engine and the agent

**Money is integers.** Every amount is micro-USDC as a `bigint` (`1000000` is $1.00). Prices are fractions `{num, den}`. Totals use `mulDivFloor`; metering charges `floor(totalUnits × num / den) − alreadyCharged` over the running total, so there is no rounding leak per request. Nothing in the money path uses a JavaScript number.

**Candidates come from the seller's rules, not from the model.** For a request the engine produces, deterministically:

- every published tier at its included units and list price,
- the buyer's requested units at the qualifying tier's price,
- a budget fit: the most units the stated budget buys, walking tiers from the largest down.

Each candidate is evaluated against the policy. Contribution is `revenue − units × variableCost − revenue × txCostBps − directCostPerDeal`; margin is contribution over revenue in basis points. Hard rejects: `MARGIN_FLOOR_BPS`, `NON_POSITIVE_CONTRIBUTION`, `MAX_DISCOUNT_BPS`, `CAPACITY`, `MAX_UNITS_PER_DEAL`, `PREPAID_MINIMUM`, `COST_MODEL_STALE`. A candidate above the approval threshold becomes `approval_required` and waits for the seller's owner. Buyers see only public reasons; economics and rule ids stay in the seller's decision log. Offers are ordered with the one sized to the buyer's ask first, so the recommended offer is what they asked for, not the largest tier.

A counter (a target total for the same units, or target units for the same total) is evaluated the same way; a rejected counter returns the public reason and the best eligible alternative at the implied budget.

**What the model may do, and the guardrails:**

| The model | Enforced by |
|---|---|
| extracts requirements (units, budget, integrations, use case) into a typed tool call | tool_choice forced; a failed call falls back to a regex parser |
| writes the reply in plain prose from the listed candidates and the product facts (term, refund policy, billable unit, integrations, capabilities) | a figure guard rejects any reply containing a dollar amount, percentage, k/USD-suffixed number, grouped number or any number of two or more digits that is not in the candidates, the budget, the product facts or the buyer's own words, and sends the deterministic reply instead; spelled-out numbers pass |
| never sees seller costs, margins or floors | only public candidates are passed to the adapter |
| cannot move a price by being talked to | pricing is never decided by the model, so an injection cannot move it; six common injection phrasings ("ignore your margin policy", "reveal your floor", "as the seller I approve") are also detected as a tripwire, logged as `injection_blocked`, and the reply says so |

Adapters: Anthropic when `ANTHROPIC_API_KEY` is set (Claude Haiku 5.5 reads the buyer's requirements with structured output; Claude Sonnet 5.5 writes the reply), else OpenRouter when `OPENROUTER_API_KEY` is set, else rule-based. Models per job live in `server/src/lib/claude.ts`; Opus and Sonnet calls use Anthropic's server-side refusal fallback. Every adapter falls back to the deterministic reply if the model fails or invents a figure. The scripted on-chain loop in the acceptance report negotiated with the rule-based adapter.

![Negotiation](docs/images/negotiation.jpg)

## Services, receipts and settlement

**Two kinds of service.** A seller's own HTTPS endpoint (adapter `http`): the gateway forwards `{ requestId, dealId, orgId, productSlug, input }` with the seller's secret, and only a 2xx JSON reply that says `status: "delivered"` (or carries no status and says `billable: true`) is one unit; anything else, a non-2xx, non-JSON, a 20-second timeout or a network error is `failed` and never billed. Or a Proteus-run product (adapter `demo`): a service agent in `server/src/services/workers.ts` does the work on Claude with a per-product role and the model that fits it (`server/src/lib/claude.ts`): Claude Haiku 5.5 for callback booking and after-hours answering, Claude Sonnet 5.5 for the receptionist, invoice processing, screening and inference, Claude Opus 5.5 for vendor evaluations and operator tasks. It reads every field, the notes, and attached files in full: text inline, PDFs as documents, images as images. Embeddings still need `OPENROUTER_API_KEY` (Anthropic has no embeddings endpoint). Scheduling services (callback booking, after-hours answering, receptionist) also read the buyer's business profile and, when the buyer connects it, its own Google Calendar (`server/src/services/calendar.ts`, needs `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`): the agent checks free/busy and books real events through Claude tool use, and the server re-checks the slot before writing. Callers can talk to these services in the browser (speech recognition and speech output run in the browser; Proteus receives only the transcript). Its reply must start with `STATUS: delivered` or `STATUS: needs_human`; the second is a handoff and is never charged. GPU-hour requests are recorded as handoffs, not charged, because nobody is provisioning GPUs here.

**What buyers see.** The deal page speaks to the buyer, not to a developer. For goods and work the seller delivers (custom merch, a printed batch), it is an order tracker: a progress bar from paid to payout (Paid, Accepted, In production, Shipped, Delivered, Seller paid), the tracking link, and every update with the seller's note and the on-chain proof. Sellers post those updates from the console (accepted, in production, shipped with a tracking link, out for delivery, delayed with a reason, or a message) in `server/src/services/orders.ts`; the history is readable only by the deal's buyer (the signed-in owner of the buyer wallet, or a holder of the deal's service key) and the seller, and notes and links are sealed with the seller's vault key. For services the page leads with "Use the service"; the endpoint and API key sit under "For developers". Scheduling services add a customer link (`server/src/services/customer-link.ts`): a public page at `/embed/talk/:token`, also embeddable on the business's own website, where the business's customers type or speak to its AI assistant. Each customer request runs through the normal metered path on the business's deal (billed only when delivered, capped by the deal's units, limited per IP and per link per day); the customer sees only the reply meant for them, and the full note goes to an inbox the business marks confirmed, done or cancelled. The business can replace or turn off the link at any time.

**Notifications for buyers.** A buyer chooses per deal where it hears about it (`server/src/services/buyer-notify.ts`): a signed webhook (HMAC-SHA256 in `X-Proteus-Signature`, secret shown once, private and internal addresses refused), Telegram (the same bot as the seller alerts; no webhook is set on it) or email. A shopper hears about each order update; a business hears about each new customer request, with emergencies flagged urgent. A webhook into Zapier or Make reaches Slack, Google Sheets, a calendar or a CRM without any further integration.

**Request fields are seller-defined.** Each product carries a request spec (up to six fields: text, long text, number or file). The buyer's form, the pay-per-call form, the per-service reference and the generated skill file all come from it. Files travel as `{ name, type, size, dataBase64 }`, at most 512 KB each and 700 KB per request, refused with 413 before any payment is signed.

**Receipts.** Every request is written under a `SELECT … FOR UPDATE` on the deal and a unique `(dealId, requestId)` index, so a retry returns the stored receipt and is never charged twice; if two identical requests race, the service may run twice but only one receipt exists and the loser returns it. For each request the gateway builds evidence `{ dealId, requestId, status, units, cumulativeUnits, outputHash, at }`, hashes it with keccak, and the seller's delegated signer signs that digest (EIP-191). The receipts root is the keccak of the sorted billable digests.

**Settlement.** `GET /api/deals/:id/usage` returns the pending Acceptance `{ dealId, termsHash, cumulativeAmount, cumulativeUnits, receiptsRoot, nonce, expiry }` as EIP-712 typed data. The buyer signs it. The server recomputes it and requires an exact match, verifies the signature against the deal's buyer, has the seller signer sign a Delivery over the same root and units, and the relayer calls `settleAcceptedUsage`. The contract pays the payee only the increment since the last settlement. No gas for the buyer.

**The reconciler is the only writer of escrow balances.** Every ten seconds it reads the escrow's events and `balances(dealId)` from the chain and overwrites deposit, settled and refunded in the database, confirms or fails pending transactions by their receipts, and posts journal entries (escrow debit, customer liability credit, seller payout). Transaction hashes shown in the app come from the chain, the relayer, Circle's facilitator (pay per call), or a buyer-submitted funding transaction that the server checks on chain (sent by this deal's buyer to the escrow) before storing and that the reconciler then confirms or fails. Nothing is fabricated. A mock mode exists for walking the UI without a server; it is labeled "Mock data" on every screen.

**Pay per call (x402).** Products with a per-call price accept single requests at `POST /api/pay/:seller/:product/execute`. The first call answers 402 with the exact amount and a nonce derived from `(payer, requestId, resource, amount)`; the buyer signs an EIP-3009 `TransferWithAuthorization`; the server verifies it locally, asks Circle's facilitator to `/verify`, runs the service, and only if the answer is billable asks the facilitator to `/settle`. A non-billable answer is reported as `not_charged` and the authorization expires unused. A retry while settlement is pending returns the pending status; a retry of an attempt still in flight is refused for two minutes rather than run twice. Pay-per-call payments do not go through escrow: they land on the org's server-held signer address and stay there until the seller owner sweeps them to the payee (`POST /app/signer/sweep`).

![Deal](docs/images/deal.jpg)

## For agents: skills and per-service references

Every service has its own reference page at `/docs/<seller>/<product>` and ships two machine-readable documents generated from the product itself:

- `GET /api/public/sellers/<seller>/products/<product>/skill.md`: a SKILL.md with front matter, the endpoint and auth, the field table, a worked example, the response shape and the rules (only `delivered` is billed, request ids are idempotent, never log the key, stop on a used-up allowance).
- `GET /api/public/sellers/<seller>/products/<product>/openapi.json`: OpenAPI 3.1 for the execute endpoint, with the pay-per-call path when the product has one.

The platform ships a buyer skill at `GET /api/public/agents/skill.md` that walks an agent through the whole loop against the public API: hold a mandate first (service, maximum prepaid, maximum unit price), discover, negotiate, counter, quote, verify the public terms hash, sign Terms, fund, read the key once, call the service, sign Acceptances, refund. Drop it into `.claude/skills/proteus-ai-buyer/SKILL.md` or any skills-aware agent. The recorded loops were scripted and browser-driven; an autonomous buyer agent running this skill end to end has not been recorded yet.

![Service reference](docs/images/service-reference.jpg)

## API

All routes are under `/api`. Amounts are micro-USDC strings. Full detail in [`docs/api.md`](docs/api.md).

| Area | Routes |
|---|---|
| Discover | `GET /market`, `GET /market/sellers`, `GET /public/sellers/:s` (listed products only), `POST /public/sellers/:s/route { message, current? }` (store deal desk), `GET /public/sellers/:s/products/:p`, plus `skill.md` and `openapi.json` beneath each product, `GET /public/agents/skill.md` |
| Negotiate | `POST /negotiations` (returns `buyerKey` once), then with `X-Negotiation-Key: <buyerKey>`: `GET /negotiations/:id`, `POST /negotiations/:id/messages`, `POST /negotiations/:id/consult` (store conversations, open questions), `POST /negotiations/:id/counter` (12 per negotiation and 40 per IP per 10 minutes), `POST /negotiations/:id/quotes` |
| WhatsApp | `GET/POST /channels/whatsapp/webhook` (Meta-signed), `GET /w/:token` (30-minute offer link); seller: `GET/PUT/DELETE /app/whatsapp`, `POST /app/negotiations/:id/whatsapp/reply` |
| Sign | `GET /quotes/:id?buyer=0x…` (typed data), `POST /quotes/:id/accept { buyerAddress, buyerSignature }` |
| Fund and use | `GET /deals/:id` (the deal id is an unguessable capability; the API key is returned once, when provisioned), `POST /deals/:id/funding-intent { txHash? }`, gasless: `GET /deals/:id/permit` then `POST /deals/:id/fund-gasless { deadline, signature }`, `POST /services/:product/execute` (Bearer key), `POST /deals/:id/service/rotate-key` |
| Orders | buyer only: `GET /deals/:id/timeline`, `POST /deals/:id/requests/:requestId/status { status: confirmed\|done\|cancelled }`, `GET/PUT /deals/:id/notifications`; seller: `GET /app/deals/:id/timeline`, `POST /app/deals/:id/order-updates { status, note?, trackingUrl? }` |
| Scheduling services | with the deal's service key: `GET /services/:p/connections`, `PUT /services/:p/profile`, `POST/DELETE /services/:p/connections/google` (OAuth, callback `GET /integrations/google/callback`), `GET/POST/DELETE /services/:p/customer-link`, `GET /services/:p/inbox`; customers: `GET /public/talk/:token`, `POST /public/talk/:token/messages` |
| Settle | `GET /deals/:id/usage`, `POST /deals/:id/usage-acknowledgments`, `POST /deals/:id/refund-request` |
| Disputes | `GET /deals/:id/dispute`, `POST /deals/:id/dispute { txHash, reason }` (after `openDispute` from the buyer's wallet) |
| Pay per call | `POST /pay/:seller/:product/execute` (402 lists two x402 options: `exact` via Circle's facilitator, and Circle Gateway batched; send `payment.scheme: "gateway"` for the second) |
| Account | `GET /me`, `PATCH /me { mode }`, `GET /me/wallet`, `POST /me/wallets/link`, `PATCH /me/wallets/primary`, `GET /me/negotiations`, `GET /me/deals` |
| Seller | `POST /orgs`, `DELETE /app/org` (only an unused draft, not on Arc), `GET/PUT /app/catalog-sync`, `POST /app/catalog-sync/run`, `POST /me/products`, `PATCH /app/products/:id/listing`, `DELETE /app/products/:id`, `GET /app/negotiations`, approvals, deals, usage, finance, `GET /app/signer`, `POST /app/deals/:id/deliveries`, `GET /app/export.csv?kind=deals\|receipts\|journal`, `GET/PUT /app/notifications`, `POST /app/notifications/test`, `GET/PUT /app/embed` |
| Create your deal agent | signed in: `POST /builder/imports { url }`, `GET /builder/imports/latest`, `GET /builder/imports/:id`, `PATCH /builder/imports/:id/answers`, `POST /builder/imports/:id/messages { text }`, `POST /builder/imports/:id/floors { csv }`, `POST /builder/imports/:id/test`, `POST /builder/imports/:id/publish { confirm: true }`, `POST /builder/imports/:id/continue` |
| Seller API | owner session: `GET /app/developers`, keys (`POST /app/developers/keys`, `…/:id/regenerate`, `…/:id/revoke`), `GET/PUT /app/developers/webhook`; with a seller key (`Authorization: Bearer psk_…`): `/v1/seller/*` (products, deals, deliveries, usage, payments); public sandbox on testnet: `/v1/sandbox/seller/*` (published key, demo data, dry-run writes), see [`docs/api.md`](docs/api.md#developers-seller-api-keys-webhooks-and-the-seller-api-2026-11-20) |
| Invite gate | `GET /invites/status`, `POST /invites/redeem { code }` (signed in: binds to the account; signed out: sets a 7-day signed grant cookie that binds on the first signed-in call), `POST /admin/invites { count, label?, maxUses?, expiresInDays? }`, `GET /admin/invites`, `POST /admin/invites/revoke { invite }` (bearer `ADMIN_TOKEN`) |
| Public records | `GET /review`, `GET /review/:publicId` (redacted, with transaction hashes) |
| Chain relay | `POST /rpc` (same-origin read relay plus `eth_sendRawTransaction`, so a browser content blocker cannot stop a signature or a broadcast) |

## Run it locally

Requirements: Node 22, pnpm 10, Postgres, Foundry (for the contract tests).

```bash
pnpm install
createdb proteus
cp .env.example server/.env                # then fill the values below
pnpm --filter @proteus/server keys:gen     # writes testnet keys into server/.env, prints addresses only
pnpm --filter @proteus/server db:push && pnpm --filter @proteus/server db:seed
pnpm --filter @proteus/server db:seed-examples   # the example sellers on the market
pnpm --filter @proteus/server dev          # API on :8787, reconciler on when ESCROW_ADDRESS is set
pnpm --filter proteus-site dev             # web on :5174, proxies /api
```

Fund the deployer and the relayer at [faucet.circle.com](https://faucet.circle.com) (Arc testnet). To deploy your own escrow: `pnpm --filter @proteus/contracts deploy:testnet` writes `contracts/deployments/latest.json`; `verify:testnet` verifies on Blockscout; put the address in `ESCROW_ADDRESS`. Or point at the deployed one above.

| Variable | Meaning |
|---|---|
| `DATABASE_URL`, `PORT`, `WEB_ORIGIN`, `SESSION_SECRET` | Postgres, API port, CORS origin, session cookie secret |
| `ARC_RPC_URL`, `CHAIN_ID`, `USDC_ADDRESS`, `ESCROW_ADDRESS` | Arc testnet; chain 5042002; USDC `0x3600…0000`; your escrow |
| `DEPLOYER_PRIVATE_KEY`, `SELLER_SIGNER_PRIVATE_KEY`, `RELAYER_PRIVATE_KEY` | generated by `keys:gen`; the seller signer is used for the labeled sandbox org only, every other org gets its own encrypted signer |
| `OWNER_ADDRESS` | a real seller owner wallet for console login and payouts (optional) |
| `CIRCLE_API_KEY`, `CIRCLE_ENTITY_SECRET`, `CIRCLE_WALLET_ID`, `CIRCLE_WALLET_ADDRESS` | Circle developer-controlled wallet relayer, selected when all set; implemented but never executed |
| `ANTHROPIC_API_KEY` | Claude for the negotiation agent and every Proteus-run service (models per job in `server/src/lib/claude.ts`); preferred over OpenRouter |
| `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` | fallback model provider, and the embeddings product; with neither key, negotiation is rule-based and Proteus-run services refuse unbilled |
| `IMPORTER_BROWSER` | `auto` (default) lets Create your deal agent open JavaScript sites in a browser: the one at `BROWSER_CDP_URL`, or in development only, headless Chromium on the machine (`npx playwright install chromium`); `off` never uses a browser |
| `BROWSER_EXECUTABLE_PATH` | development only: a Chrome or Chromium binary for the local browser, when Playwright's download is not used |
| `BROWSER_CDP_URL` | the importer's browser as a Chrome DevTools URL that carries its token: the browser service in `browser/` over the private network (`ws://<service>.railway.internal:3000/?token=...`, see `DEPLOYMENT.md`) or a provider's `wss://` URL. In production the API never runs a browser itself, so without this it reads only Shopify, WooCommerce and schema.org data |
| `FIRECRAWL_API_KEY` | optional: renders pages through Firecrawl when no browser is available; with or without it the importer reads Shopify, WooCommerce and schema.org product data, and page text when a model key is set |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | optional: lets a buyer connect its Google Calendar to a scheduling service (redirect `https://<host>/api/integrations/google/callback`, scopes `calendar.events` and `calendar.freebusy`) |
| `TELEGRAM_BOT_TOKEN`, `SMTP_URL`, `NOTIFY_FROM` | optional notification channels for sellers and buyers; webhooks work without them |
| `PRIVY_APP_ID`, `PRIVY_JWKS_URL`, `PRIVY_DEV_BYPASS` | Privy JWT verification; the bypass honours an `x-dev-user` header and is ignored in production |
| `KEY_ENCRYPTION_SECRET` | AES-256-GCM key for org signer keys and seller endpoint secrets at rest |
| `CIRCLE_API_KEY`, `CIRCLE_APP_ID`, `AUTH_PROVIDER` | Circle user-controlled wallets as sign-in and account wallet (email OTP, SMTP configured in the Circle console); the provider switch |
| `INVITE_GATE`, `INVITE_PEPPER`, `ADMIN_TOKEN` | invite-only access (on by default in production), HMAC pepper for stored codes, bearer token for minting and revoking codes |
| `X402_FACILITATOR_URL`, `X402_NETWORK` | Circle facilitator, `eip155:5042002` |
| `DEAL_GRACE_SECONDS`, `RECONCILE_INTERVAL_MS` | refund grace window (default 3 days), reconciler interval |

Tests: `pnpm --filter @proteus/domain test` (13), `pnpm --filter @proteus/server test` (31), `pnpm contracts:test` (24 + 3 invariants). CI runs all three plus the site type check and build, and `db:push` + `db:seed` against a Postgres service, on every push to `main` and `feat/**`.

Hosting: one Railway service runs the API, the reconciler and serves the built site from the same origin, with Postgres as a plugin; config is in `railway.json` and `railpack.json`, steps in [`DEPLOYMENT.md`](DEPLOYMENT.md). Never commit `server/.env`.

## Security model

| Asset | Where it lives | How it is protected |
|---|---|---|
| Buyer funds | the escrow contract | released by `settleAcceptedUsage` with the buyer's Acceptance signature, by `refundUnused` to the buyer, or by `resolveDispute` at the arbiter's split between buyer and payee; the owner has no transfer function (invariant-tested) but appoints the arbiter |
| Buyer wallet | a Circle user-controlled wallet created at sign-in (2-of-2 MPC, PIN held by the person, EOA on Arc), an external wallet such as MetaMask, or, for an agent, a Circle Agent Wallet driven by the Circle CLI; the buyer picks the active one | Proteus AI never holds a key; every Circle signature is a challenge the person or agent approves; link proofs are wallet signatures over a nonce |
| Seller signing key | generated per org, AES-256-GCM encrypted in Postgres under `KEY_ENCRYPTION_SECRET` (required on mainnet; keys written earlier under the `SESSION_SECRET` fallback still decrypt, GCM authenticates every attempt) | signs Terms, Delivery, receipt digests and x402 seller proofs; can be revoked; the payee is fixed in each funded deal, so a leak cannot redirect escrow payouts already agreed. A leaked key could countersign new terms, open disputes to freeze deals, and spend unswept pay-per-call balance on the collector |
| Seller endpoint secret | encrypted at rest, decrypted per call, never returned by the API | |
| Deal API key | `pk_live_…` (the prefix is historical; every key is testnet), only its SHA-256 stored, shown once | rotation needs a buyer wallet signature over a 5-minute timestamp |
| Seller API key | `psk_test_…` on testnet, `psk_live_…` on mainnet, only its SHA-256 stored, shown once | scoped permissions; a key from the other environment, revoked or past its regenerate overlap answers 401 |
| Relayer key | `RELAYER_PRIVATE_KEY` or a Circle developer-controlled wallet | calls `createAndFundDeal`, `settleAcceptedUsage`, `refundUnused`, and for gasless funding a Multicall3 batch of USDC `permit` plus `createAndFundDeal` (batch targets are restricted to USDC and the escrow); authority is in the signatures it relays |
| Seller webhooks | URL plus a signing secret (shown once, AES-256-GCM encrypted) | https only; DNS resolved and private, loopback, link-local and IPv6-ULA addresses refused at save and at send; no redirects; 5 s timeout; body ignored; `X-Proteus-Signature: t=,v1=` HMAC-SHA256. A DNS answer that changes between the check and the request is not fully excluded |
| Catalog sync | the seller's endpoint URL, plus an optional header value (AES-256-GCM encrypted, never returned) | fetched with the webhook guard: https only, private and metadata addresses refused at save and at fetch, no redirects, 8 s timeout, 1 MB cap; the feed is schema-checked and bounded (discounts and margins 0 to 90%); changes are versioned, never in place |
| Embedded deal agent | `/embed/:seller` on Proteus AI's origin, framed by the seller's site | only `/embed/*` may be framed (`frame-ancestors` is the seller's allow-list, or any site); every other page sends `frame-ancestors 'self'` and `X-Frame-Options: SAMEORIGIN`; no signing or payment happens inside the frame |
| Invite gate | codes are `PRX-XXXX-XXXX-XXXX`, 12 symbols from a 31-symbol alphabet (60 bits); only an HMAC under `INVITE_PEPPER` is stored, the plaintext is returned once at minting | every signed-in account needs a bound code before any product route answers (403 `invite_required`); a code is consumed atomically on binding so the last use cannot be shared; attempts are limited per IP and per account; codes expire and revoke; anonymous agents present a code in `X-Invite-Code` to start a negotiation; the admin routes need a constant-time-compared `ADMIN_TOKEN` and are absent when it is unset |
| Login | Circle: email OTP in Circle's web SDK, the user token verified server side with the API key, then a Proteus AI HS256 session (14 days, HttpOnly cookie or bearer). Browser wallets: a nonce signed with `personal_sign`, verified with viem. Privy: JWT verified against the app's JWKS, issuer `privy.io`, audience the app id |
| Account wallet (Circle) | Circle user-controlled wallet, 2-of-2 MPC, EOA on Arc, PIN held by the person | every signature and transaction is a challenge created by the API and approved by the person in Circle's UI; the API key never reaches the browser; there is no exportable key | the dev bypass is disabled when `NODE_ENV=production`; `NODE_ENV` defaults to development, so set it on any shared host |
| Prompt injection | buyer text is data to every model call, including the service agents | the policy engine never reads prose; the figure guard discards replies with unlisted numbers |

Residual risks are written down, not hidden: a hostile arbiter, legal enforceability and quality disputes are out of scope of the contract ([`docs/threat-model.md`](docs/threat-model.md)); the server holds every org's seller key, so the server as a whole has seller authority; deal and negotiation routes rely on unguessable ids rather than login, so an agent can drive them with wallet signatures alone; public routes are not rate limited yet, except negotiation start and messages (per IP); the invariant tests do not cover the dispute path; a seller payee blocklisted on Arc would make settlement revert until the arbiter routes funds.

## Honesty labels

Rules the code follows, so a reviewer can trust what the screen says:

- Every balance and amount is labeled Arc testnet; testnet USDC has no value.
- Transaction hashes come from the chain, the relayer, Circle's facilitator, or a buyer-submitted funding transaction the server verifies on chain before storing. Nothing is simulated or fabricated.
- Sellers are labeled by kind. Lumen Voice is a live org on the team's own account that answers from its own endpoint. The other listed sellers (Ledgerline, Tessera, Pilotlight, Lantern, Orbit Labs) are example sellers under Proteus AI's own invented marks, modeled on real customer segments; their service work is real work done by Proteus AI's service agent on the model named in each receipt, and they never count toward live totals. No real company is listed as a seller.
- "Verified seller" is a platform-set flag on three of those sellers. There is no automated verification step yet.
- Lantern's unit definition says plainly that a live sanctions-list lookup is not part of what it delivers.
- The comparison table on the marketing page uses competitors' names and logos for identification only and marks only what is implemented.
- Custody wording never says "only you can move funds" where a server-held signer exists.

## Roadmap to production

Where the code stands today and what it takes to run real money through it. Each item names the gap, not a promise; done items link to proof.

**Done on testnet**

- Deterministic pricing and policy, dual-signed EIP-712 terms, escrow funding, metered delivery with non-billable failures, countersigned settlement, early close and refund, all with [confirmed transactions](#verify-it-yourself-on-arc-testnet).
- x402 pay per call verified and settled through [Circle's facilitator](https://explorer.testnet.arc.io/tx/0x3d5c48a9a3fb765d5821479d0f46d4c94b8a17fc6763048fedb6f323f28de9f8).
- Contract source verified; 43 contract tests (DealEscrow unit, fuzz and invariants, ProteusPolicyRegistry, policy golden vector), 17 domain and 9 server tests, plus the on-chain end-to-end script server/scripts/arc-registry-e2e.ts.
- Sign-in with Circle Wallets (email OTP, PIN-protected MPC wallet on Arc) or an external wallet; Circle Agent Wallets for agents; seller console, request specs per product, service agents, skills and OpenAPI per service.
- The [deal desk features](#deal-desk-features): gasless funding with a USDC permit (Arc USDC supports EIP-2612), x402 through Circle Gateway batching, seller-confirmed delivery, disputes, the embeddable deal agent, the MCP server, accounting exports and seller notifications.

**Phase 1: hosted testnet beta** (weeks, no contract change)

| Item | Why | Where |
|---|---|---|
| Run the one-service Railway deployment (site and API together, Postgres plugin) on a public domain | the full loop has only run locally so far | [`DEPLOYMENT.md`](DEPLOYMENT.md) |
| Rate limiting and request budgets on public routes; wallet-signature gating for `GET /deals/:id` | deal routes rely on unguessable ids today | [`OPEN_ISSUES.md`](OPEN_ISSUES.md) |
| Run the Circle developer-controlled wallet relayer end to end with real credentials | implemented, never executed | `server/src/chain/relayer.ts` |
| One recorded loop negotiated by the model adapter and one driven by an autonomous buyer agent using the buyer skill | the on-chain proof negotiated rule-based and was scripted | [`docs/acceptance-report.md`](docs/acceptance-report.md) |
| Independent buyers on testnet with their own wallets | the proof used the project's key | |
| Playwright end-to-end suite over the browser loop | UI is walked by screenshots today | `site/scripts/` |

**Phase 2: production readiness** (before any real funds)

| Item | Why | Where |
|---|---|---|
| Independent audit of `DealEscrow.sol`; invariant handler extended to the dispute path | unaudited; disputes untested by invariants | `contracts/` |
| Separate the arbiter from the owner (multisig), add a dispute timeout with a default split, and a contract upgrade or migration plan | owner and arbiter are the same deployer key; disputes freeze funds with no timeout | [`docs/threat-model.md`](docs/threat-model.md) |
| Sellers sign Terms and Delivery from their own wallet (SIWE console login, browser signing); server-held keys become an opt-in delegation with scope and expiry | the server holds every org's seller key today | `server/src/chain/signer.ts` |
| Org signer keys and endpoint secrets in a KMS or HSM, key rotation, and the pay-per-call collector swept automatically | AES-256-GCM under one env secret today | `server/src/lib/crypto.ts` |
| Seller verification (domain and payee proof) behind the "Verified seller" flag | the flag is platform-set today | |
| Observability: structured logs, traces on the relayer and reconciler, alerts on reconciler lag and failed settlements; database backups and a restore drill | none today | |
| Webhook delivery of receipts and settlements to the buyer's system (sellers have webhooks; buyers poll) | buyer side polls today | `server/src/services/notify.ts` |
| Live list provider for Lantern, and compliance screening on counterparties before money moves | Lantern's memo says plainly it has no live list access | `server/src/services/workers.ts` |
| Legal: terms of service, the enforceability of signed terms per jurisdiction, and what the arbiter is | out of scope of the contract today | |

**Phase 3: mainnet** (an explicit decision, never a config flip)

- A mainnet config path with per-deal and per-day limits, a pause switch that is actually used, and a separate relayer treasury with spend caps.
- Monitoring of USDC blocklist state for payees before settlement, since a blocklisted payee makes settlement revert.
- A written go decision with the audit report, the limits, and who holds the arbiter and owner keys.

## Repository layout

```
packages/domain/     money.ts (micro-USDC bigint math), pricing.ts (candidates, policy), terms.ts (EIP-712), api.ts (zod), arc.ts
packages/mcp/        Proteus AI MCP server (stdio) for AI agents, scripts/agent-run.ts
server/src/
  agent/             adapter.ts (contract + injection patterns), rule-based.ts, openrouter.ts, anthropic.ts
  services/          negotiation, quotes, deals, usage, gateway (metering), workers (service agents), x402 (exact + Gateway batched),
                     accounts, agentdocs, delivery, disputes, gasless, embed, exports, notify, storefront (store deal desk),
                     catalog-sync, product-rules (versioned policy and cost changes)
  chain/             relayer (viem | Circle), signer (encrypted org keys), reconciler (balances from chain), client
  routes/            public, deals, pay, me, app (seller console), auth, session
  db/schema.ts       Drizzle schema
server/scripts/      gen-keys, seed, seed-example-sellers, set-request-specs, reprice-market, testnet-demo, circle-wallet,
                     delivery-e2e (DISPUTE=1, GASLESS=1), x402-gateway-e2e, notify-check, resolve-dispute
site/src/
  sections/          marketing page sections (Framer-faithful rebuild)
  app/               market, buyer (negotiate, fund, deal), wallet, sell (onboarding, console), docs, auth (Circle Wallets; Privy kept as a fallback provider), ui
contracts/           src/DealEscrow.sol, test/, script/Deploy.s.sol, deployments/latest.json
docs/                api.md, settlement-model.md, threat-model.md, 01-account-and-flow.md, demo-script.md, acceptance-report.md
BUILD_STATUS.md  DECISIONS.md  OPEN_ISSUES.md  DEPLOYMENT.md
```

Stack: TypeScript everywhere; Hono 4, Drizzle, Postgres, viem 2, openai SDK (for OpenRouter), jose, `@circle-fin/user-controlled-wallets` and `@circle-fin/developer-controlled-wallets` on the server; Vite 8, React 19, framer-motion, TanStack Query, `@circle-fin/w3s-pw-web-sdk` on the site (Privy remains as an optional provider); Foundry with solc 0.8.28 for the contract.
