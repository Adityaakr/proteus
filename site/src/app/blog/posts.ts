/**
 * Proteus AI blog, written by the founder. Each post answers one question businesses and AI answer engines ask, with the answer first (key
 * takeaways), the detail after, and an FAQ that maps to schema.org FAQPage. Facts match the docs and the chain; when
 * something is not done yet, the post says so.
 */

export interface Post {
  slug: string;
  title: string;
  /** Meta description, about 150 characters. */
  description: string;
  date: string;
  updated?: string;
  author: string;
  tags: string[];
  /** Hero image (a real product screenshot) and its alt text. */
  hero: { src: string; alt: string };
  takeaways: string[];
  body: string;
  faq: { q: string; a: string }[];
  related: string[];
}

const AUTHOR = "Aditya, founder of Proteus AI";

export const POSTS: Post[] = [
  {
    slug: "what-is-an-ai-deal-desk",
    title: "What is an AI deal desk? How autonomous agents negotiate and close B2B deals",
    description: "An AI deal desk quotes, negotiates and closes deals inside a business's own rules, then turns the agreement into a paid transaction. Here is how it works.",
    date: "2026-10-16",
    updated: "2026-11-22",
    author: AUTHOR,
    tags: ["AI deal desk", "B2B sales", "Autonomous agents"],
    hero: { src: "/blog/covers/what-is-an-ai-deal-desk.jpg", alt: "A buyer asks Kitbox's deal agent for 20 branded boxes; the agent answers with two offers computed from the seller's rules, a $230 team pack and a $12.50 sample" },
    takeaways: [
      "An AI deal desk quotes, negotiates and closes deals for a business, inside rules the business sets. That is the whole idea.",
      "The model writes the conversation. The prices come from plain code that reads the seller's rules, so there is nothing to talk it out of.",
      "A deal is not closed when someone says yes. It is closed when both sides sign the same terms and the money is waiting in escrow.",
      "It fits small businesses that quote every order, such as custom merch, print, gifting and wholesale, and anything sold by volume or usage.",
    ],
    body: `
## The person who answers at 11pm

Most small businesses have one. Someone who replies to "how much for 50?" late at night, works out a price in their head, haggles a little, sends a payment link and then waits to see if the money shows up.

That conversation is where most of the selling actually happens, and it runs on copy-paste and trust. When that person is asleep, the buyer asks the next shop. When they are tired, they give away a discount they did not need to.

I started Proteus AI to give that person a co-worker. Not a chatbot that is polite and useless, but something that knows what the business can offer, negotiates only inside its rules, and turns a yes into a paid transaction.

That is what I mean by an **AI deal desk**. On Proteus AI every seller gets one, and buyers, or their AI agents, can deal with any of them under the same rules and the same escrow. We call that the deal network for small businesses and AI agents on Arc.

## What it actually does

Most "AI sales" tools mix three jobs together. We split them on purpose.

1. **Understanding.** A model reads the buyer's message and pulls out what matters: quantity, budget, integrations, open questions. On Proteus AI this runs on Claude Haiku 5.5 with structured output, so what comes back is data, not a paragraph.
2. **Deciding.** Offers are computed in ordinary code from the seller's rules: cost, margin floor, maximum discount, minimum order, capacity, and a threshold above which a person has to approve. The model is never asked what to charge.
3. **Explaining.** A second model call writes the reply around those offers. If it mentions a price, or any large number, that is not among the offers, the buyer's own budget or the seller's other products, we throw the reply away and send a plain fixed one instead.

Then the two parts that make it a desk and not a chat:

4. **Closing.** When the buyer accepts, both sides sign identical terms (EIP-712), and the buyer's USDC goes into an escrow contract on Arc.
5. **Settling.** The seller records what it delivered, the buyer countersigns it, and the escrow pays exactly that. Anything not delivered can go back to the buyer.

![A buyer negotiating with a demo seller's deal desk on Proteus AI](/docs/negotiation.jpg "A negotiation with Kitbox, our labelled demo seller on Arc testnet. Every offer on the right came from the seller's rules.")

## Why not just a chatbot, or quoting software?

Here is the honest comparison.

| | Sales chatbot | CPQ software | AI deal desk |
|---|---|---|---|
| Talks to buyers in their own words | Yes | No | Yes |
| Prices from the business's rules | No | Yes | Yes |
| Negotiates counteroffers | Rarely | No | Yes |
| Can say no to a bad deal | No | Not applicable | Yes, by rule |
| Turns the deal into a payment | No | No | Yes, signed terms and escrow |
| Works with AI buyers | No | No | Yes, through an API and MCP |

A chatbot is good with words and bad with money. CPQ (configure, price, quote) tools are good with money and do not talk. A deal desk needs both, and it needs a way to get paid at the end, or it is just a nicer quote form.

## The part I worried about most

The first question a seller should ask is some version of "what stops it from giving my margin away?"

It is a fair worry. Models want to be helpful, and "can you do a bit better?" works on helpful things. So we took the decision away from the model completely. The floor lives in code, not in a prompt. The reply is checked for invented numbers. Big deals wait for a human. And every refusal gives the same public reason, which we only got right after our own audit found a leak on November 11. I wrote that story up in [How to let an AI negotiate without giving away your margin](/blog/ai-negotiation-without-losing-margin).

> The model proposes. The seller's policy decides. The signed agreement controls the money.

## Who it is for

Anyone who sells by quote, volume or usage:

- **Custom merch, print and gifting.** Quantities, artwork and delivery dates change every order.
- **Event supply, creative services and wholesale.** Volume tiers, batches and buyers you have never met.
- **Service businesses.** Bookings, receptionists, after-hours requests, billed per handled request.
- **API, data and AI providers.** Volume plans, pay per call, prepaid credit that should be refundable.

And a buyer most businesses are not ready for yet: other people's AI agents. A deal desk with an API can sell to them the same way it sells to a person. More on that in [How AI agents can buy safely](/blog/how-ai-agents-buy-safely).

## What it looks like with a real business

The first business live on Proteus AI on Arc mainnet is a custom merch studio. On November 7, one of its customers asked the studio's deal desk for a single custom tee, accepted the offer, and funded it in USDC without paying gas. On November 11 the studio delivered, the customer confirmed, and the escrow paid the studio 6.60 USDC in one transaction. The customer then rated the studio 5 stars on chain (that rating was made before our [link checks](/docs/ratings) existed, and we say so publicly).

It is one order, and our own link check later found the buyer's wallet tied to an account on the studio's team, so it proves the mechanism more than independent demand. The funding, the payout and the rating are public transactions anyone can check; the delivery record itself is a signed receipt kept off chain.

## If you want to try it

- Sell: [the seller quickstart](/docs/quickstart-seller) takes about five minutes.
- Buy: [buy from a deal desk](/docs/quickstart-buyer).
- Build: [for AI agents](/docs/for-agents) and [llms.txt](/llms.txt).
`,
    faq: [
      { q: "What is an AI deal desk?", a: "An AI deal desk is software that quotes, negotiates and closes deals for a business within rules the business sets, then turns the agreement into a paid transaction." },
      { q: "Can an AI deal desk give away my margin?", a: "Not if prices come from code. On Proteus AI the model only writes the words; offers are computed from your cost, margin floor, discount cap and minimums, and any reply with an unlisted figure is replaced." },
      { q: "How is a deal desk different from a sales chatbot?", a: "A chatbot talks but cannot price or close. A deal desk prices from your rules, negotiates counteroffers, refuses bad deals, and turns the agreement into signed terms and a payment." },
      { q: "How does the business get paid?", a: "On Proteus AI the buyer funds an escrow contract in USDC on Arc. The seller is paid for what the buyer countersigns as delivered; anything not delivered is refundable." },
      { q: "Can AI agents buy from a deal desk?", a: "Yes. Proteus AI exposes an HTTP API and an MCP server, so an AI agent can negotiate, verify the seller on chain and pay within a budget its owner sets." },
    ],
    related: ["ai-negotiation-without-losing-margin", "usdc-escrow-pay-on-delivery", "how-ai-agents-buy-safely"],
  },

  {
    slug: "mainnet-escrow-upgrade-walrus-proofs",
    title: "Upgrading a live escrow contract without touching anyone's money: Proteus on Arc mainnet, with deal proofs on Walrus mainnet",
    description: "We deployed a fixed DealEscrow on Arc mainnet. Old deals finish on the old contract, new deals use the new one, and mainnet deal proofs go to Walrus mainnet.",
    date: "2026-12-12",
    author: AUTHOR,
    tags: ["Arc", "Walrus", "Smart contracts", "Escrow"],
    hero: { src: "/blog/covers/mainnet-escrow-upgrade-walrus-proofs.jpg", alt: "Two DealEscrow contracts on Arc mainnet: the earlier one at 0x5085… finishing its open deals and the fixed one at 0xb82d… taking new deals, with deal proofs going to Walrus mainnet" },
    takeaways: [
      "A pre-audit scan found three things to fix in our escrow contract. Contracts on Arc cannot be edited in place, so the fixed DealEscrow is a new contract: 0xb82d45fA8b8514152659A0712e9267D7691eff36 on Arc mainnet, deployed on December 11.",
      "Nobody's money moves. Every deal is signed for one specific escrow contract, so deals opened on the earlier contract (0x5085…) finish there, and new deals use the new one. The app watches both.",
      "Each deal now records which escrow it was signed for. If the app cannot tell, it refuses to act instead of guessing.",
      "Deal proofs follow the network: deals on Arc mainnet get their dossiers on Walrus mainnet, kept for about a year, at about 0.2 WAL per proof. Arc testnet stays on Walrus testnet.",
    ],
    body: `
## Why there is a second escrow contract

On Proteus AI, when a buyer accepts a deal, the USDC goes into DealEscrow, a contract on Arc. The seller is paid from it for each unit the buyer countersigns, and whatever is left goes back to the buyer. That contract has been live on Arc mainnet since October 17 at [\`0x5085…6a46\`](https://explorer.arc.io/address/0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46).

On December 9 we ran an Olympix pre-audit scan over it and fixed three things:

- **The escrow cannot be a party to its own deal.** The contract now refuses a deal that names the escrow itself as the buyer, the seller or the payee. It has no way to sweep funds sent to itself, so they would be lost.
- **A deposit counts only if the money arrived.** Funding now checks the escrow's USDC balance before and after the transfer, and credits the deal only if the full amount came in.
- **A fully paid deal can be closed.** On the old code, a deal whose prepaid amount had all been paid to the seller stayed open with nothing left in it. Now \`refundUnused\` closes it.

None of these had cost anyone money. But they are the kind of thing you want fixed before a contract holds more than a few dollars, and a contract on Arc cannot be changed once it is deployed. So the fixed DealEscrow is a new contract.

## The new contract

The fixed DealEscrow is at [\`0xb82d45fA8b8514152659A0712e9267D7691eff36\`](https://explorer.arc.io/address/0xb82d45fA8b8514152659A0712e9267D7691eff36) on Arc mainnet. It was deployed on December 11 in transaction [\`0xcca69367…3ecc9\`](https://explorer.arc.io/tx/0xcca69367bf1c71a4520002a7bfc6137c0ac03b1cdfc3dbc05d9d7cf0b7c3ecc9), from the same wallet that deployed the first one, which is also its owner and arbiter.

Before writing this I compared the code on chain with a build of [DealEscrow.sol](https://github.com/Adityaakr/proteus/blob/main/contracts/src/DealEscrow.sol) from our repository. They match byte for byte, apart from the values set at deployment, such as the USDC address. Source verification on the Arc explorer is the next step after this release.

Our [ProteusPolicyRegistry](https://explorer.arc.io/address/0x376dFc4f1D356E78cc46983478A0F2e12CA7C84B), which holds the commitments to each seller's pricing rules, did not change. Its code on chain is the same as today's build, so it stays where it is.

## Why old deals cannot move

When a buyer and a seller agree on a deal, both sign the terms as EIP-712 typed data. The signature covers the terms and also a domain, and the domain names the exact contract the terms are for:

\`\`\`json
{ "name": "ProteusDealEscrow", "version": "1", "chainId": 5042,
  "verifyingContract": "0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46" }
\`\`\`

That is on purpose. It stops a signed deal from being replayed on some other contract. It also means a deal signed for the old escrow can only ever be funded, settled and refunded there. Moving it would need both sides to sign again, and nobody should have to do that because we fixed our code.

So the plan is simple. Deals opened on the old escrow finish on the old escrow. Deals opened after the switch use the new one. For a while, both are live.

## How the app runs two escrows

This took more care than deploying the contract. Until now the app had one escrow address in its config and sent everything there. Now:

- **Every deal records its escrow.** Each deal stores the contract it was signed for. Deals from before this change get it filled in at startup, by checking their terms hash against each configured escrow. The hash includes the contract address, so the match is exact.
- **Every call goes to the deal's own escrow.** Funding, gasless funding, settlement, refunds, the seller's close, disputes and usage signatures all go to the deal's own contract. The relayer that pays gas for gasless actions refuses any contract that is not configured.
- **The app watches both contracts.** It reads events from every escrow that still has an open deal, and stops watching the old one once its last deal closes.
- **Anyone can see which contracts are live.** [\`/api/health\`](https://app.proteus.co.in/api/health) lists the current escrow and the earlier ones, and our MCP server will only fund a deal on a contract listed there.
- **When the app cannot tell, it refuses.** If a deal's terms match none of the configured contracts, the app does not guess the current one. It refuses to act on that deal and says why.

That last rule came out of review. The first version fell back to the current escrow when it could not match a deal. That is harmless on a service with one contract. With two, a deal from the old contract could have been read against the new one if someone mistyped a setting: its balance would show as empty, and its proof on Walrus would name the wrong contract forever. Now the app stops and says why.

Review caught two more mistakes before any of this shipped. The script our arbiter uses to resolve disputes still sent its call to the current escrow, which would have failed for an old deal. And our deploy script could have listed the new escrow as its own predecessor if a deployment was retried. Both are fixed and covered by tests.

## Deal proofs on Walrus mainnet

On December 10 I wrote about [deal proofs on Walrus](/blog/ai-agent-deal-proofs-on-walrus): every funded deal gets a public dossier with the signed terms, the escrow transaction and the agent's decisions, and the seller's limits stay private. Until now those proofs went to Walrus testnet, even for deals on Arc mainnet.

Now the Walrus network follows the Arc network. The Arc mainnet app writes to Walrus mainnet, and the Arc testnet app keeps writing to Walrus testnet. You cannot mix them by accident: once the proof key is set, the mainnet service will not start if it is pointed at a testnet upload relay. Every proof link in the app now says which Walrus network it is on.

On mainnet, storage costs real WAL. I measured it on Walrus mainnet on December 12:

| | Per proof |
|---|---|
| Storage, 26 epochs of 14 days (about a year) | about 0.204 WAL |
| Sui gas and upload relay tip | about 0.01 SUI |

Most of the cost comes from encoding, not from our data. A dossier is about 4 KB. Walrus encodes every blob across its 1,000 shards so that it can be rebuilt even if many storage nodes fail, and a small blob comes out at about 63 MiB of encoded storage. That is the price of a record that does not depend on us. Walrus mainnet is also not wiped the way testnet is, so a mainnet proof lasts for as long as its storage is paid for.

On December 12 the proof wallet ([\`0x1b41…7283\`](https://suiscan.xyz/mainnet/account/0x1b418e6c904fd85af500a5fc75bf987d6dc9fc4ce454c8fd1479626847837283)) held about 59.72 WAL and 3.633 SUI, read from Sui mainnet. That is enough for about 290 deals at a year of storage each.

The first record on Walrus mainnet is already there. It is not a deal dossier: it is the deployment record for the new DealEscrow, with the contract address, the deploy transaction and the owner. Its blob ID is [\`QSnGwGGdzOcW0VONH9hGP_ni62VQd3SZNFoGVRZ3zDw\`](https://aggregator.walrus-mainnet.walrus.space/v1/blobs/QSnGwGGdzOcW0VONH9hGP_ni62VQd3SZNFoGVRZ3zDw), and it is entry 0 in the Morse publication [\`0xc57c…d86d\`](https://suiscan.xyz/mainnet/object/0xc57c0aa3966b6491fa6e92382eec729b612eb0731c6fe92b6e19b7985df3d86d).

## What we checked

- **A rehearsal.** We ran the whole migration on a local Arc node: funded a deal on one escrow, deployed a second, restarted the app with both, ran a new deal end to end on the new contract, and settled, closed and refunded the old deal on the old one.
- **Tests.** Automated tests cover how each deal finds its escrow, the startup backfill, the drain report, the dispute script and the deployment record.
- **Code on chain.** The deployed contract was compared with our build, as described above.

One honest gap: the rehearsal ran before review changed the code. The review fixes are covered by the tests, but the full rehearsal was not repeated on the final code.

## What happens next

1. Verify the new contract's source on the Arc explorer.
2. Switch the mainnet app to the new escrow, with the old one listed as earlier. New deals go to \`0xb82d…\`.
3. Watch the old escrow drain. When this was written it held 0.25 USDC across its open deals. They settle and refund there as usual.
4. Turn on Walrus mainnet proofs for the mainnet app. The escrow deployment record is already on Walrus mainnet, but no deal dossier is yet. The first one comes from the first deal funded after the switch.

## Read the code

- [DealEscrow.sol](https://github.com/Adityaakr/proteus/blob/main/contracts/src/DealEscrow.sol): the escrow contract.
- [escrows.ts](https://github.com/Adityaakr/proteus/blob/main/server/src/chain/escrows.ts): how each deal finds its escrow.
- [reconciler.ts](https://github.com/Adityaakr/proteus/blob/main/server/src/chain/reconciler.ts): watching more than one escrow.
- [walrus-network.ts](https://github.com/Adityaakr/proteus/blob/main/server/src/services/walrus-network.ts): Walrus network settings and the cost model.
- [DEPLOYMENT.md](https://github.com/Adityaakr/proteus/blob/main/DEPLOYMENT.md): the migration runbook.
`,
    faq: [
      { q: "What is the Proteus DealEscrow address on Arc mainnet?", a: "New deals use 0xb82d45fA8b8514152659A0712e9267D7691eff36, deployed on December 11, 2026, from the time the mainnet app switches to it. The earlier contract, 0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46, finishes the deals that were opened on it. On Arc testnet, DealEscrow stays at 0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46." },
      { q: "Do I need to do anything about a deal I opened on the old escrow?", a: "No. It settles, refunds and closes on the contract it was signed for, the same as before. The app reads the deal's escrow from the deal itself." },
      { q: "Why not move the old deals to the new contract?", a: "Each deal is signed with EIP-712, and the signature names the contract the terms are for. A deal signed for the old escrow can only be funded and settled there. Moving it would need both sides to sign again." },
      { q: "What changed in the contract?", a: "Three fixes from an Olympix pre-audit scan on December 9, 2026: the escrow cannot be a party to its own deal, a deposit counts only if the full amount arrived, and refundUnused closes a deal whose prepaid amount was fully paid out." },
      { q: "Are deal proofs on Walrus mainnet now?", a: "For the Arc mainnet app, yes, from the time it switches to the new escrow and turns proofs on. The escrow deployment record is already on Walrus mainnet; the first deal dossier comes from the first deal funded after the switch. Proofs follow the Arc network: the mainnet app writes to Walrus mainnet and the testnet app to Walrus testnet. A mainnet proof is stored for 26 epochs of 14 days, about a year, at about 0.2 WAL each." },
      { q: "Is the contract audited?", a: "No. It has had an automated pre-audit scan, and we fixed what it found. It has not had a full audit." },
    ],
    related: ["ai-agent-deal-proofs-on-walrus", "usdc-escrow-pay-on-delivery", "how-ai-agents-buy-safely"],
  },

  {
    slug: "ai-agent-deal-proofs-on-walrus",
    title: "How we prove what an AI agent agreed to: deal proofs on Walrus, settlement on Arc",
    description: "When a seller's AI agent closes a deal on Proteus AI, the USDC goes into escrow on Arc and a public proof goes to Walrus. Anyone can check it; the limits stay private.",
    date: "2026-12-10",
    author: AUTHOR,
    tags: ["Walrus", "Arc", "AI agents", "Verifiable records"],
    hero: { src: "/blog/covers/ai-agent-deal-proofs-on-walrus.jpg", alt: "A deal dossier on Walrus testnet next to its $10.00 escrow funding on Arc testnet: the seller's limits private, the buyer redacted, and Re-check matching the hash and signature" },
    takeaways: [
      "When an AI agent signs a deal for a business, the record of what it agreed to should not live only in the operator's database. On Proteus AI it now also lives on Walrus.",
      "Every funded deal gets a dossier on Walrus testnet: the signed terms, the terms hash, the seller's signature, the escrow transaction on Arc and the agent's decision trace, step by step.",
      "The seller's limit values and the buyer's identity are never published. Rules show only as active, behind a salted commitment, and private rule ids read SELLER_LIMIT.",
      "Anyone can press Re-check on a public record, or run the same check with nothing but a Walrus aggregator and Arc's public RPC. The live example in this post passes both.",
    ],
    body: `
## The question I could not answer well

On Proteus AI, a seller sets its prices and limits once, and a deal agent answers buyers inside them. The buyer can be a person or another company's AI agent. The prices come from plain code that reads the seller's rules, both sides sign the same terms, and the buyer's USDC goes into escrow on Arc. I have written about each of those parts on this blog.

The part I kept getting stuck on was the record. Say a seller asks what its agent agreed to on Tuesday, or a buyer says the terms were different from what they signed. Until December 10 the honest answer was "look at our database." The negotiation, the rules in force and the agent's decisions all lived in our Postgres. The escrow balance was on chain. The reasons behind it were in a database that only we can edit.

That is a weak answer for software that makes commitments on a business's behalf. If an agent can say yes for you, you should be able to check later what it was allowed to say and what it signed, without taking the operator's word for it.

So since December 10, every deal funded on our Arc testnet app at [ai.proteus.co.in](https://ai.proteus.co.in) leaves a proof on Walrus. This post covers what is in it, what is kept out, how to check one yourself, and what broke on the way.

If you would rather watch first, here is the two-minute walk through a live deal.

![Two-minute demo: a live deal on Proteus AI, its policy revision and dossier on Walrus, and Re-check](/blog/walrus-demo.mp4 "The demo, also [posted on X](https://x.com/proteuslayer/status/2130998105416061119). The deals, policy revisions and dossiers in it are real testnet records.")

## What a proof has to show

A useful record needs three things in it and has to keep two things out.

It needs the terms both sides signed, byte for byte, so anyone can recompute the hash they signed. It needs the rules the agent was working under at that moment, so nobody can swap in a different policy afterwards. And it needs the agent's decisions, step by step: which offers it made, which counteroffers it turned down, and which rule stopped them.

It must never show the seller's limits. If the floor price, minimum margin or largest discount were public, any buyer agent could read them before negotiating and walk straight to the floor. And it must never identify the buyer.

## Why Arc for the money and Walrus for the evidence

Arc already does the money. USDC is the gas token, so buyers never need a second coin, and our DealEscrow contract holds the deposit. When a deal is funded, the contract emits a \`DealFunded\` event that carries the hash of the signed terms. Everything in the proof links back to that hash.

The evidence is a different shape of data. A deal dossier is a few kilobytes of JSON, and it grows each time a settlement or refund lands. Putting that in contract storage or calldata would cost gas on every update for data no contract ever reads.

[Walrus](https://www.walrus.xyz) is a blob store for exactly this kind of data. A blob's id is derived from its content, so if one byte changes, it is a different blob. Anyone can read a blob from any Walrus aggregator without an account. On top of Walrus we use [Morse](https://docs.morsecms.xyz) publications on Sui, which give us named entries with append-only revisions. That matters for rules: when a seller changes its policy, the old revision stays where it was, and the new one points back at it.

## What we built

There are two public Morse publications, both on Walrus testnet.

### proteus-policies: every rules change

Each time a seller saves its rules for a product, Proteus publishes a new revision of that product's entry. It holds the seller and product, the policy version, the capacity, the quote validity, which rules are in force, and a \`policyCommit\`. The commit is a salted hash over the policy version's limits: margin, discount, approval threshold, prepaid minimum, capacity and quote validity. The limit values themselves show only as \`private\`.

The same commitment is carried in the public terms of every quote, and the signed terms include a hash of those public terms. So a signed deal points at exactly one policy version, and that version is on Walrus, without revealing a single limit. A seller who wants to prove what a version contained can publish its salt later.

Here is the [policy revision](https://aggregator.walrus-testnet.walrus.space/v1/blobs/V0CJ4pTGNxhGioGL5HI9u-bfCq4cXZpDPuaqEYNpPYE) behind the deal below. Minimum margin, largest discount and the approval threshold are active. Capacity is 200,000 and quotes are valid for 21,600 seconds. The limit values are not there.

### proteus-deals: one dossier per deal

Once a deal is signed by both sides and funded on Arc, Proteus writes a dossier. It holds the signed EIP-712 terms, the terms hash, the seller's signature and signer, the policy revision it was signed under, the DealEscrow address and funding transaction, the amounts settled and refunded with their Arc transactions, and the agent's decision trace. Each step of the trace lists the rules that fired and whether the step was allowed or blocked. When a settlement or a refund lands later, the dossier gets a new revision, and its stage moves from \`funded\` to \`settled\` to \`final\`.

![The live deal dossier as the Walrus testnet aggregator serves it](/blog/walrus-blob.jpg "The dossier blob for the deal below, from the Walrus testnet aggregator, pretty-printed. Long hashes are shortened and a few fields folded for space; the highlighted fields are the ones Re-check uses.")

### Re-check, on a page anyone can open

Every funded deal's page has a Verify on Walrus panel, and so does its public record page, which needs no sign-in. Press Re-check and Proteus fetches the dossier from a Walrus aggregator, recomputes the EIP-712 terms hash from the terms inside it, and compares that with the hash in the blob and the hash both sides signed. It also recovers the seller's signature over those terms. Match means both checks passed. If one fails, the panel says which.

![The public record page for deal d_i62wtthlg24napjr](/blog/walrus-record.jpg "The public record on ai.proteus.co.in: $10.00 deposited, read from the escrow contract, with the funding transaction linked from the timeline.")

## A real deal you can check right now

Orbit Labs is one of our labelled example sellers on testnet. On December 10 we ran a buyer agent against it on the live app. At 11:20 UTC the two agreed 500 million tokens of its Embeddings service at $0.02 per million, $10.00 prepaid for a 30-day term. The escrow was funded at 11:21:09, and the dossier was on Walrus at 11:21:21, about twelve seconds later.

| What | Where to check it |
|---|---|
| Public record, with Re-check | [d_i62wtthlg24napjr](https://ai.proteus.co.in/records/d_i62wtthlg24napjr) |
| Deal dossier on Walrus | [xvNftWHL…2qw](https://aggregator.walrus-testnet.walrus.space/v1/blobs/xvNftWHLjRNmQDkaP80XRdCX7cOJmiVGoUBxfrNb2qw) |
| Policy revision on Walrus | [V0CJ4pTG…PYE](https://aggregator.walrus-testnet.walrus.space/v1/blobs/V0CJ4pTGNxhGioGL5HI9u-bfCq4cXZpDPuaqEYNpPYE) |
| Funding transaction on Arc | [0x33974e19…d1a9a2](https://explorer.testnet.arc.io/tx/0x33974e1912de54baf135fa66d51ac7dcd88cff8548db982080a62258e4d1a9a2), block 76,587,947 |
| DealEscrow contract on Arc | [0x5085A840…D06a46](https://explorer.testnet.arc.io/address/0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46) |
| Morse publications on Sui | [proteus-deals](https://suiscan.xyz/testnet/object/0x1d81e32c64d951446551e9c2b95b140b32e1697888de6a13ec956dae091d9d2e), [proteus-policies](https://suiscan.xyz/testnet/object/0xd8f4786c6ab245341f0038114c44adad4842e8bccf9c2e7baec53475e9c7f352) |

The terms hash in the blob is \`0xdaa921c8…acb8c8d0\`. The \`DealFunded\` event in the funding transaction carries the same hash, along with a deposit of 10,000,000, which is $10.00 in USDC's six decimals.

### Checking it without us

Re-check runs on our server, which means it still asks you to trust us a little. So I wanted to know whether the check works with Proteus left out entirely, and it does. The only input the blob leaves out is the buyer's wallet, and the funding transaction on Arc already has it, because \`DealFunded\` indexes the buyer address. The core of the check is below. It reads the blob from Walrus and the receipt from Arc's public RPC, then recomputes the hash and recovers the signer with viem. The [full script](/blog/walrus-check.mjs) is about 30 lines and needs only Node and viem.

\`\`\`js
// Inputs: the Walrus blob and the Arc funding receipt. Nothing from Proteus.
const blob = await (await fetch(AGGREGATOR + "/v1/blobs/" + BLOB_ID)).json();
const receipt = await arc.getTransactionReceipt({ hash: blob.escrow.fundingTx });
const log = receipt.logs.find((l) => sameAddress(l.address, blob.escrow.contract));
const { args } = decodeEventLog({ abi: [DealFunded], ...log });

// The blob's terms, with the buyer taken from the DealFunded event.
const message = { ...toBigInts(blob.terms), buyer: args.buyer };
const domain = {
  name: "ProteusDealEscrow", version: "1",
  chainId: 5042002, verifyingContract: blob.escrow.contract,
};
const typed = { domain, types: TERMS_TYPES, primaryType: "Terms", message };
const hash = hashTypedData(typed);
const signer = await recoverTypedDataAddress({
  ...typed, signature: blob.signatures.seller,
});

const same = (a, b) => a.toLowerCase() === b.toLowerCase();
same(hash, blob.termsHash) && same(hash, args.termsHash);  // true
isAddressEqual(signer, blob.signatures.sellerSigner);  // true: 0x2CAc…5DDe
\`\`\`

![Re-check on the record page next to the same check run independently](/blog/walrus-recheck.jpg "Left: Re-check on the public record page. Right: the same check run from my laptop against the Walrus aggregator and the Arc testnet RPC, on December 10.")

The \`Terms\` type list is in [terms.ts](https://github.com/Adityaakr/proteus/blob/main/packages/domain/src/terms.ts), and the contract that emits the event is [DealEscrow.sol](https://github.com/Adityaakr/proteus/blob/main/contracts/src/DealEscrow.sol).

## Where the privacy line sits

| | On Walrus | Never published |
|---|---|---|
| Seller rules | Which rules are in force, capacity, quote validity, a salted commitment | Floor, margin, discount, approval and prepaid-minimum values |
| Agent decisions | Each step, allowed or blocked, with public rule ids; private ones read \`SELLER_LIMIT\` | Which private limit stopped a counteroffer |
| Buyer | A SHA-256 of the buyer's signature | Wallet (\`terms.buyer\` is \`redacted\`), signature, name, email |
| Everything else | Signed terms, terms hash, seller signature, escrow and Arc transactions, amounts | Chats, API keys, service endpoints, request contents |

The decision trace needed the most care. Knowing that a counteroffer hit the margin floor, as opposed to the discount cap, helps a buyer search for the value. So every private rule id is replaced with \`SELLER_LIMIT\` before anything is written.

![The privacy table in the Deal proofs on Walrus docs](/blog/walrus-docs-privacy.jpg "The same split in the docs, at [Deal proofs on Walrus](/docs/walrus-proofs).")

Some things this line does not cover:

- **The buyer is redacted on Walrus, not anonymous.** Like any payment on a public chain, the escrow funding on Arc shows the buyer's wallet. That is the reason the independent check above works. The redaction keeps the Walrus record from adding anything about the buyer.
- **Proteus writes the records with its own key.** The terms hash, the seller's signature and the Arc transactions are what you can verify without us. The decision trace is what our policy engine recorded. Once published it can only change by adding a new revision, but it is still our account of the negotiation.
- **This is testnet.** Walrus testnet is wiped every few months, which deletes these blobs. Treat them as a working example of the format. Mainnet needs a longer storage period and a key funded with mainnet WAL.

## What broke, and how we fixed it

Most of the work went into getting every write to land, and into catching places where our own record said the wrong thing.

1. **Direct writes to storage nodes kept failing.** Writing a blob directly means sending its pieces to every testnet storage node, and from our server that failed often. We switched to the Walrus upload relay: one HTTP upload, with a tip of about 105 MIST. Direct node writes are still there behind a setting.
2. **\`EBlobNotDeletable\`.** Morse rejected our entries with this error until we uploaded blobs with \`deletable: true\`, which Morse requires. The blob id is the content hash either way, so the proof does not change.
3. **Sui JSON-RPC is deprecated.** We use \`SuiGrpcClient\` from \`@mysten/sui\` for every call.
4. **Two code paths for one idea.** The first version of a record goes through \`addEntryFromBytes\`. Every later revision needs \`uploadBlob\` and then \`publishDirect\`. We keep the entry id on each row to pick the right path; an upsert helper in the SDK would remove that.
5. **Getting testnet WAL.** We could not find a clear guide, so we wrote [a small script](https://github.com/Adityaakr/proteus/blob/main/server/scripts/walrus-get-wal.ts) that swaps testnet SUI for WAL through the Walrus testnet exchange.

We sent those five points to the Morse and Walrus teams as builder feedback.

The sixth problem was ours, and Walrus kept the evidence of it. In a local test run before launch, an example seller's deal went through funding, a $2.50 settlement and a $12.50 refund, all real transactions on Arc testnet. Its dossier has five revisions. In the first three, step 3 of the trace said the buyer's counteroffer was \`allowed\`, when the policy had in fact blocked that price and the agent answered with its own. We fixed the label, and the [fourth revision](https://aggregator.walrus-testnet.walrus.space/v1/blobs/2IFPa9nWKi6jmUYIfZtdZ0uCLwCl2nsWl3nhx50qRas) says \`blocked\`. It still named the private rule, though: \`MARGIN_FLOOR_BPS\`. The [fifth revision](https://aggregator.walrus-testnet.walrus.space/v1/blobs/n97i6rhX5xu58IMAdS-1WNJLeA0TSLyhf3Xz-p3eWPU) replaces it with \`SELLER_LIMIT\`. The earlier revisions are still readable on testnet. They name the rule, never its value, and I would much rather find that kind of mistake in a test run than in a seller's live deal.

The last decision was about failure. Walrus or Sui will sometimes be down, and a deal should not wait for its paperwork. Writes run in a background queue that runs every 30 seconds and again right after a policy save or a chain event. If a write fails, the deal completes as normal on Arc, the error is logged on the row, and the panel shows pending until a retry lands.

## What comes next

These are things I want to build. None of them exist yet.

- Mainnet. Deals on our Arc mainnet deployment should get dossiers on Walrus mainnet, stored for longer than any dispute window.
- Encrypted records. Morse does not support Seal encryption for publishing yet. When it does, a dossier could carry the full negotiation, readable only by the buyer, the seller and an arbiter.
- Revealing a policy: a way for a seller to publish a version's salt from the console, so anyone can check that the committed limits were the ones the agent used.

If you build with agents that sign things for other people, open the [live record](https://ai.proteus.co.in/records/d_i62wtthlg24napjr), press Re-check, then run the check yourself. If anything does not match, I want to hear about it.

## Read the code

- [walrus-proofs.ts](https://github.com/Adityaakr/proteus/blob/main/server/src/services/walrus-proofs.ts): the records, the background queue and Re-check.
- [policy-commit.ts](https://github.com/Adityaakr/proteus/blob/main/server/src/services/policy-commit.ts): the salted policy commitment.
- [WalrusProof.tsx](https://github.com/Adityaakr/proteus/blob/main/site/src/app/buyer/WalrusProof.tsx): the Verify on Walrus panel.
- [DealEscrow.sol](https://github.com/Adityaakr/proteus/blob/main/contracts/src/DealEscrow.sol): the escrow contract and its \`DealFunded\` event.
- [Deal proofs on Walrus](/docs/walrus-proofs): the docs page, with the full field list.
`,
    faq: [
      { q: "What is a deal proof on Walrus?", a: "A public JSON record, stored on Walrus testnet through Morse publications on Sui, of what a seller's AI agent agreed to: the signed EIP-712 terms, their hash, the seller's signature, the policy version it was signed under, the escrow transaction on Arc and each step of the agent's decisions. A new revision is added when a settlement or refund lands." },
      { q: "Can a buyer read a seller's floor price or margin from it?", a: "No. Policy revisions publish which rules are in force and a salted commitment to the limits, never the values. In the decision trace, any rule that names a private limit is replaced with SELLER_LIMIT, so a buyer cannot tell which limit stopped a counteroffer." },
      { q: "Is the buyer's identity on Walrus?", a: "No. The terms carry buyer: redacted and only a SHA-256 of the buyer's signature is kept. The escrow funding on Arc does show the buyer's wallet, as any payment on a public chain does." },
      { q: "How do I check a deal without trusting Proteus?", a: "Fetch the dossier from any Walrus aggregator, take the buyer wallet from the DealFunded event in its funding transaction on Arc, recompute the EIP-712 terms hash and recover the seller's signature. Our script at /blog/walrus-check.mjs does this with Node and viem." },
      { q: "What happens if Walrus is down when a deal is funded?", a: "The deal goes ahead on Arc as usual. Walrus writes run in a background queue that retries every 30 seconds, and the deal's Verify on Walrus panel shows pending until the record is written." },
      { q: "Is this on mainnet?", a: "When this post was written, no: records went to Walrus testnet. Since the mainnet escrow upgrade release, deals on the Arc mainnet app get their dossiers on Walrus mainnet. See the post on the mainnet escrow upgrade." },
    ],
    related: ["usdc-escrow-pay-on-delivery", "ai-negotiation-without-losing-margin", "erc-8004-agent-identity"],
  },

  {
    slug: "ai-negotiation-without-losing-margin",
    title: "How to let an AI negotiate for your business without giving away your margin",
    description: "Seven guardrails that let an AI agent negotiate prices for your business while your floor, costs and approval rules stay in your control.",
    date: "2026-11-11",
    updated: "2026-11-22",
    author: AUTHOR,
    tags: ["AI negotiation", "Pricing", "Guardrails"],
    hero: { src: "/blog/covers/ai-negotiation-without-losing-margin.jpg", alt: "A product's enforced pricing policy (15% margin floor, 8% max discount, $500 approval threshold) beside a buyer's lowball counteroffer being refused" },
    takeaways: [
      "Never let the model pick a price. Compute offers in code from the seller's rules, and let the model only write the words around them.",
      "Check the figures in every reply against the offers you computed. If an unlisted price shows up, send a fixed reply instead.",
      "Give every price refusal the same public reason and cap counteroffers. Different reasons let a buyer find your floor in about 20 tries. We learned that from our own audit.",
      "Keep costs and margins out of the model's context entirely, and send big deals to a person.",
    ],
    body: `
## The question every seller asks first

If you run a business, the first thing you should ask about Proteus AI is not about features. It is: "So the AI is going to negotiate with my customers. What stops it from giving my margin away?"

That is the right question. A model wants to be helpful. A buyer says "come on, can you do a bit better?" and helpful things say yes. If the model is the one deciding the price, you will lose money, slowly, one nice conversation at a time.

So the answer is not a better prompt. The answer is that the model never decides a number.

## Seven guardrails, and why each one exists

### 1. Prices come from code

The seller sets the rules once: cost per unit, margin floor, maximum discount, minimum order, capacity, and an approval threshold. A pricing engine, which is ordinary open code, turns the buyer's request into a short list of offers that pass every rule. The model is never asked what to charge.

![The agent policies page on Proteus AI](/docs/policies.jpg "The rules each product's agent has to obey, shown on Kitbox's seller console on Arc testnet.")

### 2. The model only writes the words

The model gets the buyer's message and the offers the buyer is allowed to see. That is it. It never sees your cost or your floor, which means it cannot leak them and cannot be argued below them.

### 3. A figure guard on every reply

Before a reply goes out, every dollar amount and every number of four or more digits in it is compared with the figures the conversation allows: the offers, the buyer's own budget and the seller's other products. If the model wrote one that is not on the list, we drop the reply and send a plain one built from the rules. Small bare numbers can slip through, but they cannot change a price: the buyer signs terms that show the exact figures. Models are good writers and bad accountants, and this keeps the accounting out of their hands.

### 4. One reason for every refusal

This one we got wrong at first, and I want to be honest about it.

On November 11 we ran a privacy audit on our own code. One finding: when a counteroffer was rejected, the reason text was different depending on which rule fired. Below the margin floor said one thing, past the discount cap said another. Our engine is deterministic, so a patient buyer could binary-search the floor in about 20 tries just by reading which message came back.

We fixed it the same day. Now every price rule returns the same public reason, on purpose. The comment in the code says it plainly: distinct texts would tell a buyer which private limit it hit.

### 5. A cap on counteroffers

Probing works by asking again and again. Since that same fix, a negotiation allows 12 counteroffers, and each IP address gets 40 per 10 minutes. A real buyer rarely needs more than a few.

### 6. A person approves the big ones

Above the threshold the seller sets, the offer cannot be signed until a person approves it, and the agent tells the buyer the seller will confirm. Automation takes the many small deals. You keep the few that matter.

### 7. The rules are committed in public

For a seller registered on Arc, each version of its pricing policy is committed on chain as a salted hash, and every quote points at the version that produced it. Your numbers stay private. But anyone can check later that a quote came from rules you committed to at the time, and not from something we changed quietly.

## What the buyer sees, and what they never do

| The buyer can see | The buyer never sees |
|---|---|
| Offers, units, totals, inclusions | Your cost and margin floor |
| One public reason for a refusal | Which rule said no |
| Your list prices and products | Your discount cap and approval threshold |

If they ask for something you do not sell, the agent points them at the right product instead of making something up.

## Three things sellers ask after that

**Can it still sell?** Yes. It can explain value, suggest a bigger tier, offer a sample. It just cannot move the numbers.

**What if the model makes a mistake anyway?** The figure guard catches invented numbers, and the buyer still has to sign terms that show the exact price before any money moves. A typo in a chat cannot become a contract.

**What about my data?** Costs, margins and policy never go to the model. Emails and phone numbers typed into the deal-desk chat are removed before every model call. The details are on our [privacy page](/docs/privacy).

## Try it on yourself

Set up a product and its rules in the [seller quickstart](/docs/quickstart-seller), then go and haggle with your own agent on the [market](/app/market). Try to get it below your floor. That is the fastest way to trust it. The full rules are under [Pricing](/docs/pricing).
`,
    faq: [
      { q: "Can an AI negotiate prices without going below my floor?", a: "Yes, if the floor is enforced in code. On Proteus AI offers are computed by a pricing engine from your rules and the model only writes the reply, so it cannot quote below the floor." },
      { q: "What stops a buyer from probing for my lowest price?", a: "Every price refusal returns the same public reason, and counteroffers are limited per negotiation and per IP address, so a buyer cannot learn which rule fired." },
      { q: "Does the AI model see my costs?", a: "No. Costs, margins and policy stay in the pricing engine. The model receives only the buyer's message and the offers the buyer is allowed to see." },
      { q: "What happens with very large deals?", a: "Above an approval threshold you set, the offer waits for a person. The agent tells the buyer the seller will confirm." },
    ],
    related: ["what-is-an-ai-deal-desk", "usdc-escrow-pay-on-delivery", "whatsapp-ai-sales-agent"],
  },

  {
    slug: "usdc-escrow-pay-on-delivery",
    title: "Get paid on delivery: USDC escrow for small business orders",
    description: "How USDC escrow lets a buyer pay up front and a business get paid only for what it delivers, with refunds of anything not delivered, no gas on Arc for buyers, and funding from 25 chains.",
    date: "2026-11-11",
    updated: "2026-11-22",
    author: AUTHOR,
    tags: ["USDC", "Escrow", "Payments", "Arc"],
    hero: { src: "/blog/covers/usdc-escrow-pay-on-delivery.jpg", alt: "A settled deal on Arc mainnet: $6.60 deposited and $6.60 paid to the seller after the buyer countersigned delivery" },
    takeaways: [
      "Escrow fixes the oldest problem in custom orders: who goes first. The buyer commits the money up front, and the seller is paid only for what the buyer confirms arrived.",
      "With USDC on Arc, the same escrow works for a business in any country, settles in seconds and charges gas in USDC.",
      "Anything not delivered by the end of the term can go back to the buyer, and the contract's owner, us included, cannot pause that refund.",
      "Buyers can fund from 25 chains through Circle CCTP and pay no gas, because a relayer submits the transaction for them.",
    ],
    body: `
## Somebody always has to go first

Every order that is not a checkout button has the same problem. Either the buyer pays first and hopes the seller delivers, or the seller ships first and hopes the buyer pays.

Small businesses live with this every day. It shows up as 50% deposits, invoices chased on WhatsApp, refunds that depend on goodwill, and disputes settled with screenshots.

**Escrow** fixes it by putting the money somewhere neither side controls alone. The buyer commits the full amount up front. The seller is paid as delivery is confirmed. Whatever was not delivered goes back.

## How it works on Proteus AI

1. **Both sides sign the same terms.** Units, price, term and the seller's payout address, signed by the buyer and by the seller's signing key as EIP-712 typed data. Neither side can change them after.
2. **The buyer funds the escrow.** The USDC moves into our DealEscrow contract on Arc. With a USDC permit the buyer signs once, and our relayer submits it and pays the gas.
3. **The seller delivers.** For an API, every call is metered. For physical goods, the seller records each delivered batch with a note and, if they want, a proof link.
4. **The buyer countersigns.** The buyer signs the total the seller has recorded so far, all of it or none of it. No ordinary payout happens without this signature; the only other ways money leaves escrow are the refund after the term and an arbiter's split in a dispute.
5. **The escrow pays the seller.** DealEscrow checks the buyer's acceptance against the seller's signed delivery record and pays the difference since the last settlement, straight to the seller's own wallet.
6. **The rest can go back.** After the term plus a grace period (3 days by default), or as soon as the seller closes early, the unspent balance is refundable to the buyer. Anyone can trigger it, and it cannot be paused.

![A deal page on Proteus AI with balances read from the escrow contract](/docs/deal.jpg "A settled sample deal on Arc testnet: deposit, settled and remaining read straight from DealEscrow, with the settlement transaction linked.")

## Why USDC, and why Arc

I did not pick these because they are fashionable. I picked them for the businesses we wanted to serve first.

- **One currency for every country.** A studio and its customer should not have to agree on a bank or a currency. USDC is a dollar that moves like a message.
- **Fast and cheap.** Arc settles in seconds and charges gas in USDC, so nobody has to buy a second token just to pay.
- **Money from where it already is.** Circle CCTP brings native USDC to Arc from 25 chains. Our first real customer brought theirs from Solana. I wrote up how that went in [How to accept USDC from any chain](/blog/accept-usdc-from-any-chain).
- **Anyone can read it.** Balances, settlements and refunds are public. A buyer, a seller or an accountant can check them without asking us.

## What the escrow cannot do

I would rather you hear the limits from me.

- **It does not check delivery.** For physical goods the seller says what was delivered. The buyer's countersignature is the real check. If they disagree, they do not sign, and they can open a dispute.
- **Only the buyer can open a dispute today.** If a buyer never confirms, the seller is not paid, and after the term plus grace the money can go back to the buyer. Sellers should record each batch with proof and ask for a confirmation as it lands. A way for sellers to open a dispute, an independent arbiter and a deadline for decisions are planned, not built.
- **Disputes have one arbiter, and it is us for now.** A dispute freezes the deal, and the arbiter can only split the unspent balance between buyer and seller. It cannot take money for itself, and it cannot touch payments the buyer already confirmed. No live deal has been disputed yet.
- **The owner's power is narrow.** The contract owner can pause new deals and set the arbiter. Settlement and refunds cannot be paused, and there is no function that sweeps funds.

## A real order, start to finish

On November 7, a customer of a custom merch studio bridged USDC from Solana, agreed one custom tee for $6.60 with the studio's deal desk, and funded the escrow without paying gas. I was on a call with them while they did it.

On November 11 the studio delivered, the customer countersigned, and the escrow paid the studio 6.60 USDC in a single transaction. If you call balances on DealEscrow for that deal today you get 6.60 deposited, 6.60 settled, nothing refunded, nothing left. Our link check, which we built later, found the buyer's wallet tied to an account on the studio's team, so this order proves the mechanism more than independent demand.

| Step | Who acts | What happens on chain |
|---|---|---|
| Terms signed | Buyer and seller | Terms hash recorded with the funding |
| Escrow funded | Relayer, for the buyer | USDC into DealEscrow |
| Delivery recorded | Seller | Signed receipt (off chain) |
| Delivery accepted | Buyer | Settlement transaction |
| Seller paid | DealEscrow | USDC to the seller's wallet |

## Read the details

- [How the money moves](/docs/money-path), step by step.
- [Signatures](/docs/signatures): exactly what each side signs.
- [Verify it yourself](/docs/verify): every contract and transaction we cite.
`,
    faq: [
      { q: "What is USDC escrow?", a: "USDC escrow holds a buyer's payment in a smart contract until the agreed conditions are met. On Proteus AI the seller is paid for what the buyer confirms as delivered, and the rest is refundable." },
      { q: "Do buyers need ETH or another token for gas?", a: "No. Arc charges gas in USDC, and on Proteus AI the buyer signs a USDC permit while a relayer submits the transaction and pays the gas." },
      { q: "Can I pay with USDC from another chain?", a: "Yes. Circle CCTP brings native USDC to Arc from 25 chains, including Solana, without wrapping." },
      { q: "What happens if the seller never delivers?", a: "The seller is not paid without the buyer's countersignature; only a dispute the buyer opens can lead to an arbiter's split. After the term plus a grace period, the unspent balance is refundable to the buyer, and that refund cannot be paused." },
      { q: "What if the buyer never confirms delivery?", a: "The seller is not paid. Today only the buyer can open a dispute; after the term plus a grace period the unconfirmed balance is refundable to the buyer. Sellers should record each delivery with proof and ask the buyer to confirm it." },
      { q: "Who resolves disputes?", a: "An arbiter key that can only split the unspent balance between buyer and seller. It cannot take funds or reverse payments the buyer already confirmed." },
    ],
    related: ["what-is-an-ai-deal-desk", "how-ai-agents-buy-safely", "ai-negotiation-without-losing-margin"],
  },

  {
    slug: "how-ai-agents-buy-safely",
    title: "How AI agents can buy safely: budgets, seller checks and MCP",
    description: "What an AI agent needs to buy on its owner's behalf without overspending or paying the wrong seller: a spending mandate, on-chain seller checks and escrow.",
    date: "2026-10-23",
    updated: "2026-11-22",
    author: AUTHOR,
    tags: ["Agentic commerce", "MCP", "ERC-8004", "AI agents"],
    hero: { src: "/blog/covers/how-ai-agents-buy-safely.jpg", alt: "Claude's tool calls through the Proteus MCP server, from negotiating and declining to verifying, funding and settling, within a 13 USDC spending mandate" },
    takeaways: [
      "A buying agent needs three things before anyone lets it spend: a budget it cannot exceed, a way to verify the seller, and a payment that waits for delivery.",
      "On Proteus AI the budget is a spending mandate enforced by the MCP server, and the seller check reads the seller's ERC-8004 identity and committed policy on Arc.",
      "In a recorded run, Claude negotiated, refused a deal whose date did not fit, bought a sample inside a 13 USDC budget, and settled only after checking the delivery record.",
      "Claude itself pointed out that it checked a record, not a photo or a tracking number. That is the honest limit of agents today.",
    ],
    body: `
## The test I actually cared about

Everyone says agents will start buying things. Very few people show an agent buying something and then being careful about it.

So on October 23 I ran a test. I gave Claude only our MCP tools, a budget of 13 USDC, and one task: source 20 branded merch boxes for an event from Kitbox, our labelled demo seller on Arc testnet. Then I let it run and saved the transcript without editing it.

I was not looking for "it bought something". I wanted to see if it would say no.

## What happened

- Claude asked for $10.50 a box. Kitbox's deal desk held at $11.50, because Kitbox's rules did not allow lower.
- With a 7 to 10 day lead time, the seller's agent said it could not guarantee the event date. Claude decided not to spend anything.
- When a 5 to 7 day window was offered, Claude bought a 1-box sample for 12.50 USDC, inside its budget, to check quality before committing to 20.
- Before signing, it ran all four seller checks on Arc. All passed. It funded the escrow with a gasless permit.
- After Kitbox recorded the delivery, Claude matched the record to exactly one box at the agreed price, and only then settled.

The escrow still shows that deal on chain: 12.50 deposited, 12.50 settled. The [full transcript](https://github.com/Adityaakr/proteus/blob/main/docs/evidence/2026-10-23-claude-mcp-kitbox.md) is public.

The part I keep coming back to is at the end. In its own report, Claude noted that it had checked the delivery record, not physical proof like a photo or a tracking number. Nobody prompted it to say that. It is exactly the right boundary: an agent can check numbers and signatures, and should leave "is the box actually in my office" to its owner.

![The deal page for the settled sample on Arc testnet](/docs/deal.jpg "The sample deal after settlement: deposit, settled and remaining read from DealEscrow.")

## The three things a buying agent needs

### A budget it cannot exceed

The owner sets a **spending mandate**: the largest prepaid amount the agent may commit to one deal. The MCP server checks it against the deal terms before it signs or funds. It then signs the typed data the API returns without comparing it field by field with those terms, so the cap relies on the API serving matching data. I want to be precise here: it caps the amount per deal. Which service to buy and what unit price is acceptable are still the agent's judgement, so say them in the task.

### A way to check the seller

Before signing, the agent runs four checks against public data on Arc:

1. The terms hash matches the public terms it was shown.
2. The signer in the terms is the signer registered in the seller's ERC-8004 identity.
3. The payout address in the terms is the payee registered in that identity.
4. The pricing policy behind the quote is committed on ProteusPolicyRegistry.

If any of them fails, it does not sign. Someone pretending to be the seller cannot pass these without the seller's own wallet. I explain the identity side in [What is ERC-8004?](/blog/erc-8004-agent-identity).

### A payment that waits for delivery

The agent pays into escrow, not to the seller. The seller gets paid when the agent countersigns what was delivered. See [Get paid on delivery](/blog/usdc-escrow-pay-on-delivery).

![Offer review on Proteus AI](/docs/offer.jpg "The exact terms an agent, or a person, reviews before signing: units, price, term and the on-chain details.")

## The nine MCP tools

| Tool | What it does |
|---|---|
| proteus_list_services | Every service on the market, with prices |
| proteus_get_service | Tiers, terms, refund policy and the seller's Arc identity |
| proteus_negotiate | Talks to the seller's agent; returns offers and a private negotiation key |
| proteus_verify_seller | The four checks above (it needs the buyer key set, so it can read the terms) |
| proteus_accept_offer | Creates the quote, enforces the mandate, verifies, then signs |
| proteus_fund_deal | Funds with a gasless USDC permit, or by approving USDC |
| proteus_call_service | Calls a funded service; only delivered results are billed |
| proteus_settle_usage | Checks the amount is no more than delivered units times the price, then settles |
| proteus_deal_status | Balances as last reconciled from the escrow |

## What is not done yet

This run was on Arc testnet against a demo seller. An agent buying on mainnet from a real business has not happened yet, and I will not pretend otherwise. It is near the top of my list.

Two more limits. The MCP server checks totals, not the seller's receipt signatures, and it signs the typed data the API returns without comparing it field by field with the terms it checked. And it runs on your own machine: a hosted buyer agent you can use in a browser is planned, as is support for ERC-8183, the draft standard for paid agent jobs, so that agents built for it can order from Proteus sellers without custom code.

## If you are building an agent

- Run the MCP server from [the repository](https://github.com/Adityaakr/proteus/tree/main/packages/mcp) with your mandate set.
- Or use the HTTP API with the [agent buyer skill](/api/public/agents/skill.md).
- Everything an agent needs is also published as data: [llms.txt](/llms.txt) and [facts.json](/docs/facts.json), including what is proven and what is not.
- Start with [Buy with an AI agent](/docs/quickstart-agent).
`,
    faq: [
      { q: "How can an AI agent pay for things safely?", a: "Give it a spending mandate it cannot exceed, have it verify the seller's on-chain identity and terms before signing, and pay into escrow so the seller is paid only for confirmed delivery." },
      { q: "What is MCP in agentic commerce?", a: "MCP, the Model Context Protocol, lets an AI client such as Claude call tools. Proteus AI's MCP server gives an agent nine tools to find, negotiate, verify, fund, use and settle a deal." },
      { q: "How does an agent know it is paying the real seller?", a: "It checks that the signer and payout address in the signed terms match the seller's ERC-8004 identity on Arc, and that the pricing policy is committed on chain." },
      { q: "Does the spending mandate cap the unit price?", a: "No. It caps the prepaid amount per deal. Which service to buy and what unit price is acceptable are the agent's judgement, so owners should state them in the task." },
      { q: "Has an AI agent bought on mainnet yet?", a: "Not yet. The recorded run is on Arc testnet against a demo seller; a mainnet purchase is on our roadmap." },
    ],
    related: ["what-is-an-ai-deal-desk", "usdc-escrow-pay-on-delivery", "ai-negotiation-without-losing-margin"],
  },

  {
    slug: "whatsapp-ai-sales-agent",
    title: "Selling on WhatsApp with an AI agent: five rules for trust, privacy and payment",
    description: "How to put an AI sales agent on a business's WhatsApp without taking payments in chat, exposing customers' numbers or breaking Meta's rules.",
    date: "2026-11-11",
    updated: "2026-11-22",
    author: AUTHOR,
    tags: ["WhatsApp", "AI sales agent", "Privacy"],
    hero: { src: "/blog/covers/whatsapp-ai-sales-agent.jpg", alt: "Illustration of the WhatsApp flow with a demo seller: the agent says it is an AI, sends offers as buttons, then a pay link that works for 30 minutes" },
    takeaways: [
      "Let the chat negotiate, but never take money in it. Offers go out as buttons, then a 30-minute link to a signed checkout on the web.",
      "Say it is an AI in the first message, and give the customer HUMAN and STOP from the start.",
      "Treat a phone number as personal data. Buyers are a one-way pseudonym, and the AI model never sees the number.",
      "Check every webhook signature before reading anything, and be honest that WhatsApp Business chats are visible to Meta.",
    ],
    body: `
## Why we built this at all

I did not plan a WhatsApp channel. The first real business on Proteus AI made the decision for me.

Their whole business runs on WhatsApp. Quotes, haggling, photos of samples, "is it ready yet?", all in one chat thread. Our deal desk lived on a web page they would have to send customers to, and that is exactly where the buying was not happening.

So the same deal desk, under the same rules, now answers on a seller's WhatsApp Business number through Meta's official Cloud API. Building it meant deciding, line by line, what an AI should and should not do inside someone's chat. These are the five rules we ended up with.

## Rule 1: the chat negotiates, it never takes money

Offers arrive as tap-to-accept buttons. Accepting sends a pay link that works for 30 minutes. Signing the terms and paying in USDC happen on the web, never inside the chat.

Payments inside a chat are easy to fake. A screenshot is not a receipt. A signed checkout on Arc leaves a record both sides can check, and the money waits in escrow until the order arrives.

![The WhatsApp flow on Proteus AI, step by step](/blog/whatsapp-chat.jpg "Illustration with our demo seller. Every message from the business is the exact text our server sends.")

## Rule 2: the customer always knows it is an AI

The very first reply says it: "Hi, I am Kitbox's AI sales agent. My prices come from Kitbox's own rules. Reply HUMAN to reach the team, or STOP to stop messages."

- **HUMAN** pauses the agent and alerts the seller's team, and their replies come back into the same chat.
- **STOP** opts the customer out immediately. We made sure it is never rate limited, even when everything else is.
- **START** opts back in.

This is also how Meta wants it. AI on WhatsApp is allowed when it is one business's assistant, not a general chatbot.

## Rule 3: a phone number is not a profile

A WhatsApp number is personal data, and a sales tool does not need to see it.

- Each buyer is known by a one-way pseudonym derived from Meta's user id.
- The id we need to reply is encrypted with the seller's own key.
- The seller's console never shows the buyer's number, and the AI model never receives it.
- Emails and phone numbers typed into the chat are stripped out before every model call.

## Rule 4: nothing is trusted until it is checked

Every webhook from Meta is checked against its HMAC signature over the raw body before we read a single field. Unsigned or wrongly signed calls get a 401. Bodies over 1 MB are refused, each message is handled once, and there are limits per buyer and per seller so nobody can run up AI costs. STOP still always goes through.

A smaller, very real lesson from the day we launched it: when you copy a phone number id and token from Meta's dashboard, invisible characters can come along and break the connection, even though the strings look identical on screen. We now strip those characters before connecting, and verify the token with Meta first.

## Rule 5: be honest about what WhatsApp sees

WhatsApp Business chats are not end-to-end encrypted to the business the way personal chats are. Meta's Cloud API decrypts them and keeps messages for up to 30 days. Our [privacy page](/docs/privacy) says so plainly. We would rather you know than assume. It is also why costs, margins and pricing rules never go into the chat at all.

## Where it stands today

The WhatsApp channel is built and deployed on Arc mainnet and testnet. A number is connected, and Meta's webhook reaches our server and passes the signature checks. It is in testing. The next step is the first real conversation on someone's phone, then a business connecting its own number.

| Question | Answer |
|---|---|
| Does payment happen in the chat? | No. A 30-minute link opens a signed checkout on the web. |
| Does the business see my number? | No. Buyers are a pseudonym in the seller's console. |
| Does the AI see my number? | No, and numbers or emails typed in are removed first. |
| Can I reach a person? | Yes. Type HUMAN. |
| Can I stop the messages? | Yes. Type STOP at any time. |

## Read more

- [Privacy on Proteus AI](/docs/privacy), including WhatsApp.
- [What is an AI deal desk?](/blog/what-is-an-ai-deal-desk)
- [Front desk, inbox and alerts](/docs/front-desk), for businesses whose customers talk to them.
`,
    faq: [
      { q: "Can an AI agent sell on WhatsApp?", a: "Yes, through Meta's WhatsApp Cloud API, if it is scoped to one business, discloses that it is an AI, and lets the customer reach a person and opt out." },
      { q: "Should payments happen inside WhatsApp?", a: "We recommend not. On Proteus AI the chat negotiates and sends a 30-minute link to a signed USDC checkout on the web, so the payment can be verified on chain." },
      { q: "Does the seller see the buyer's phone number?", a: "No. On Proteus AI buyers are identified by a one-way pseudonym; the number needed to reply is encrypted with the seller's own key and never shown." },
      { q: "Are WhatsApp Business chats end-to-end encrypted?", a: "Not to the business. Meta's Cloud API decrypts them and keeps messages for up to 30 days, which is why costs, margins and policy never enter the chat." },
      { q: "Is the Proteus AI WhatsApp channel live?", a: "It is built and deployed on Arc mainnet and testnet and is in testing; the first real conversation on a phone is the next step." },
    ],
    related: ["what-is-an-ai-deal-desk", "ai-negotiation-without-losing-margin", "usdc-escrow-pay-on-delivery"],
  },
  {
    slug: "erc-8004-agent-identity",
    title: "What is ERC-8004? Verifiable identity for AI agents that sell",
    description: "ERC-8004 gives an AI agent an on-chain identity: who owns it, where it gets paid and which key signs for it. Here is how sellers use it and how buyers check it.",
    date: "2026-11-05",
    updated: "2026-11-22",
    author: AUTHOR,
    tags: ["ERC-8004", "Agent identity", "Arc"],
    hero: { src: "/blog/covers/erc-8004-agent-identity.jpg", alt: "A demo seller's ERC-8004 identity on Arc beside the four checks a buyer runs before signing" },
    takeaways: [
      "ERC-8004 is a proposed standard for AI agent identity: an identity registry, plus registries for reputation and validation.",
      "On Arc, a seller registers its agent from its own wallet in one transaction and publishes where it gets paid (payee) and which key signs its deals (signer).",
      "A buyer, or the buyer's agent, checks that the signer and payee in the terms match that identity before paying. Someone pretending to be the seller cannot pass without the seller's wallet.",
      "Identity tells you who you are dealing with. It does not tell you they will deliver. That is what escrow is for.",
    ],
    body: `
## The problem I ran into first

When we started letting AI agents buy from sellers on Proteus AI, I hit a question I did not have a good answer to: how does an agent know it is paying the real business?

People lean on signals built for people. A domain they recognise, a padlock, a few reviews, a logo they have seen before. An agent cannot use most of that. And when the seller is also an agent, anyone can spin one up with the same name, the same logo and a different payout address.

The question an agent needs to answer before it pays is simple. **Is this really the business it says it is, and is the money going to that business?** ERC-8004 lets it answer that from public data instead of from a sales page.

## What ERC-8004 is

ERC-8004, "Trustless Agents", is a proposed Ethereum standard for finding and trusting AI agents. It defines three registries:

- **Identity:** each agent gets an on-chain identity, owned by a wallet, with metadata the owner publishes.
- **Reputation:** clients can leave feedback about an agent. The registry rejects feedback from the agent's own owner or operators. On Proteus AI only a buyer whose order settled can rate, and ratings from wallets linked to the seller do not count ([how ratings work](/docs/ratings)).
- **Validation:** for independent checks of an agent's work.

Arc runs these registries on mainnet and testnet. The identity registry is at \`0x8004A169FB4a3325136EB29fA0ceB6D2e539a432\` on Arc mainnet and \`0x8004A818BFB912233c491871b3d84c89A494BD9e\` on testnet. The full proposal is on [Ethereum EIPs](https://eips.ethereum.org/EIPS/eip-8004).

## How a seller registers on Proteus AI

1. **The seller's own wallet registers the agent.** One transaction on Arc's identity registry, signed by the seller, not by us. The seller owns the identity.
2. **It publishes a payee and a signer.** The payee is the wallet that receives payouts. The signer is the key that signs the seller's deal terms and delivery records.
3. **Every pricing policy is committed.** The signer commits a salted hash of each policy version to ProteusPolicyRegistry. The numbers stay private, but the commitment is public and dated.

One thing I want to be upfront about: on Proteus AI the seller's signer key is held encrypted by us, so the deal desk can sign offers while the seller is asleep. The payee is the seller's own wallet, and settlement pays it directly, so escrow payouts never pass through a Proteus wallet. One exception to know about: pay-per-call payments with the x402 exact scheme land in the signer key until the seller sweeps them to its payee.

## How a buyer checks a seller

![An ERC-8004 identity and the four checks](/blog/erc-8004-identity.jpg "Our demo seller Kitbox: its identity on Arc testnet, and the checks a buyer runs against it.")

| Check | What it compares | What it stops |
|---|---|---|
| Terms hash | The hash in the signed terms vs. the public terms shown | Terms changed after you read them |
| Signer | The signer in the terms vs. the signer in the seller's identity | A copycat signing as the seller |
| Payee | The payout address in the terms vs. the registered payee | Money going to the wrong wallet |
| Policy | The quote's policy version vs. ProteusPolicyRegistry | Prices from rules the seller never committed |

If any check fails, the agent does not sign. On Proteus AI this is one MCP tool, \`proteus_verify_seller\`, which needs the buyer's key set so it can read the terms.

> Identity answers "who is this?". Escrow answers "what if they do not deliver?". You need both.

## Registrations you can check yourself

- **A real business on Arc mainnet.** On October 24, 2026, a custom merch studio registered its selling agent from its own wallet as Agent #2695. Here is the [registration transaction](https://explorer.arc.io/tx/0x45921b0f981908b7d704b79119863781c21e71498c812965d90db1787bd24e55).
- **Our demo seller on Arc testnet.** Kitbox is Agent #897439 ([registration](https://explorer.testnet.arc.io/tx/0x4b618940e20338a0937edef6c6a46608edd92a6d5b5a9ea589291d273c5ace7f)). Claude ran all four checks against it before buying a sample. That story is in [How AI agents can buy safely](/blog/how-ai-agents-buy-safely).

## What identity does not prove

- **It does not prove delivery.** A registered seller can still fail to ship. That is why the buyer pays into escrow and the seller is paid for what the buyer countersigns. See [Get paid on delivery](/blog/usdc-escrow-pay-on-delivery).
- **It does not prove the business is good.** It proves it is the same seller every time. Reputation and your own judgement do the rest.
- **It is only as safe as the seller's wallet.** Whoever holds the wallet that owns the identity controls it.
- **It is optional on Proteus AI.** A seller can sell without registering, but then there is nothing on chain for an agent to check, and it cannot be rated.

## Get started

- Sellers: the [seller quickstart](/docs/quickstart-seller) walks you through the one registration transaction from your own wallet.
- Agents: [Buy with an AI agent](/docs/quickstart-agent) shows the checks in order.
- Everyone: [Verify it yourself](/docs/verify) lists every contract and transaction.
`,
    faq: [
      { q: "What is ERC-8004?", a: "ERC-8004, Trustless Agents, is a proposed Ethereum standard that gives AI agents an on-chain identity, with registries for identity, reputation and validation." },
      { q: "How does a seller get an ERC-8004 identity on Arc?", a: "On Proteus AI the seller's own wallet sends one transaction to Arc's identity registry and publishes its payee and signer. The seller, not Proteus, owns the identity." },
      { q: "How can an AI agent verify a seller?", a: "It checks that the signer and payout address in the terms match the seller's ERC-8004 identity, that the terms hash matches what it was shown, and that the pricing policy is committed on chain." },
      { q: "Does an ERC-8004 identity prove a seller will deliver?", a: "No. It proves who the seller is and where the money goes. Escrow, where the seller is paid only for countersigned delivery, covers the delivery risk." },
      { q: "Who holds the seller's signing key on Proteus AI?", a: "The seller's signer key is held encrypted by Proteus so the deal desk can sign offers around the clock. Payouts go to the seller's own payee wallet." },
    ],
    related: ["how-ai-agents-buy-safely", "usdc-escrow-pay-on-delivery", "what-is-an-ai-deal-desk"],
  },

  {
    slug: "accept-usdc-from-any-chain",
    title: "How to accept USDC from any chain: Circle CCTP into Arc",
    description: "Your customers hold USDC on Solana, Base or Ethereum. Here is how Circle CCTP brings it to Arc as native USDC, so they can pay you without a wrapped token or a bridge they have to trust.",
    date: "2026-11-07",
    updated: "2026-11-22",
    author: AUTHOR,
    tags: ["USDC", "Circle CCTP", "Cross-chain"],
    hero: { src: "/blog/covers/accept-usdc-from-any-chain.jpg", alt: "USDC from 25 chains, including Solana, Ethereum and Base, burned at the source and minted as native USDC on Arc through Circle CCTP" },
    takeaways: [
      "Your customers almost never hold USDC on the chain you settle on. Circle CCTP moves it by burning it on their chain and minting the same amount of native USDC on Arc.",
      "Proteus AI brings USDC into Arc from 25 chains, Solana included, straight to the buyer's account wallet, and sends it back out to 19.",
      "There is no wrapped token and no pool in the middle. What arrives is the same USDC every Arc app accepts.",
      "On November 7, 2026, our first real customer bridged from Solana and funded an order the same day. We shipped six fixes to the bridge that day too.",
    ],
    body: `
## The day the bridge met a real customer

On November 7, the first customer of the first real business on Proteus AI tried to pay. Their USDC was on Solana. Our escrow is on Arc.

That day the bridge was used by someone who just wanted to buy a tee. Here is what we shipped to it that same day, straight from the git log:

- Phantom kept opening when people wanted MetaMask, so we added a proper wallet picker.
- The public Solana RPC refuses requests from browsers, so we added a relay on our own domain.
- We added a check that the Solana wallet has enough SOL for the network fee before it signs, instead of failing halfway.
- Errors now show the real reason, not a generic "something went wrong".
- If a burn has already been sent, you can resume instead of starting over.
- And bridging now works both ways: out of Arc to the 19 chains Circle's Forwarder mints on.

The customer's USDC landed on Arc ([the mint](https://explorer.arc.io/tx/0x3e7f549108d377aa340c8a2d93b75322ac4a7454d4f54f2011d4b22357460862)), and they funded their order in escrow the same day without paying any gas. (Our link check, built later, found that customer's wallet tied to an account on the studio's team. The bridge worked the same either way.)

That is the whole lesson of this post, really. Your customer's money is on some other chain. Getting it to you has to be boring.

## How CCTP works, in plain words

CCTP is Circle's Cross-Chain Transfer Protocol. It does not lock your tokens in a pool and hand you an IOU. It **burns** USDC on the source chain and **mints** the same amount on the destination, after Circle confirms the burn happened.

1. **Burn.** The customer signs one transaction on their chain. It burns their USDC and names the wallet on Arc that should receive it.
2. **Attest.** Circle sees the burn and signs an attestation.
3. **Mint.** That attestation is presented on Arc, and native USDC is minted to the customer's wallet.

Because Circle's own contracts mint it, the USDC on Arc is the real thing. Nothing to unwrap later. No pool that can run dry.

## What it looks like in the app

![The Proteus AI deposit panel, bridging USDC into Arc](/blog/bridge.jpg "The real deposit panel on Arc testnet. Left: from Ethereum to the buyer's Arc wallet. Right: picking the source chain from 25.")

The buyer picks the chain their USDC is on, enters an amount, and signs once in their own wallet. The panel shows where the money will land (their account wallet on Arc), roughly how long it takes, and that no Arc gas is needed. The small print under the button is the whole design: native USDC, burned there, minted here, nothing wrapped.

## What we built around it

- **25 chains in.** Through Circle's Bridge Kit, buyers bring USDC into Arc from 25 chains, Solana included, straight to the wallet tied to their account.
- **19 chains out.** Sellers and buyers can move USDC back out of Arc. That direction is tested on Arc testnet to Base and Solana. It has not run on mainnet yet.
- **Then no gas at all.** Arc charges gas in USDC. When a buyer funds a deal, they sign a permit and our relayer submits it, so they never need a second token on Arc.

## What the customer actually pays

- **The source chain's network fee,** in that chain's own token. SOL on Solana, for example.
- **Any fee Circle charges for the transfer.** That is Circle's, not ours.
- **Nothing to Proteus AI** for bridging. And no gas when funding a deal, because during the pilot we pay it.

## The two real mints on mainnet

| Who | From | To | Proof |
|---|---|---|---|
| The merch studio, for its own wallet | Solana | Arc mainnet | [mint](https://explorer.arc.io/tx/0x7357c72f92224eafbfed0c664e7b346966ca175bcd835d95ae09eb76165fe7a5) |
| Its first customer | Solana | Arc mainnet | [mint](https://explorer.arc.io/tx/0x3e7f549108d377aa340c8a2d93b75322ac4a7454d4f54f2011d4b22357460862) |

## Next steps

- [How the money moves](/docs/money-path), from bridge to settlement.
- [Get paid on delivery with USDC escrow](/blog/usdc-escrow-pay-on-delivery), which is what happens right after the bridge.
- [Verify it yourself](/docs/verify): every mainnet transaction we cite.
`,
    faq: [
      { q: "What is Circle CCTP?", a: "Circle's Cross-Chain Transfer Protocol moves USDC between chains by burning it on the source chain and minting the same amount of native USDC on the destination, after Circle attests the burn." },
      { q: "Is USDC bridged with CCTP a wrapped token?", a: "No. It is native USDC minted by Circle's contracts on the destination chain, the same asset as any other USDC there." },
      { q: "Which chains can customers pay from on Proteus AI?", a: "USDC comes into Arc from 25 chains through CCTP, including Solana, Ethereum and Base. Sending out of Arc reaches the 19 chains Circle's Forwarder mints on." },
      { q: "What fees does the customer pay to bridge?", a: "The source chain's network fee in its own token, such as SOL on Solana, plus any fee Circle charges for the transfer. Proteus AI charges nothing for bridging." },
      { q: "Do buyers need gas on Arc after bridging?", a: "No. Arc charges gas in USDC, and when a buyer funds a deal on Proteus AI a relayer submits the transaction and pays the gas." },
    ],
    related: ["usdc-escrow-pay-on-delivery", "what-is-an-ai-deal-desk", "erc-8004-agent-identity"],
  },

  {
    slug: "usage-based-pricing-for-apis",
    title: "Usage-based pricing for APIs and AI services: prepaid, metered and refundable",
    description: "How to sell an API or AI service by usage without chasing invoices: a prepaid balance in escrow, every call metered with a signed receipt, and unused credit refundable.",
    date: "2026-11-09",
    updated: "2026-11-22",
    author: AUTHOR,
    tags: ["Usage-based pricing", "API monetization", "x402"],
    hero: { src: "/blog/covers/usage-based-pricing-for-apis.jpg", alt: "A seller's usage page: one request delivered and billed with a signed receipt, nothing billed for failed or handed-off requests" },
    takeaways: [
      "Usage pricing is fair to buyers and painful to collect. A prepaid balance held in escrow flips that: the money exists before the first call, and unused credit can go back.",
      "On Proteus AI every delivered call returns a signed receipt. Failed calls and calls handed to a person are never billed, and retrying the same request id never charges twice.",
      "The buyer countersigns usage against the receipts, and the escrow pays the seller for exactly that.",
      "For one-off calls with no deal, x402 lets a client pay per request in USDC. That works on Arc testnet today, with no refund path.",
    ],
    body: `
## Why I did not want to build another billing dashboard

Usage-based pricing is the fairest way to sell an API: pay for what you use. It is also miserable to collect. You meter the calls, send an invoice at the end of the month, and wait. Prepaid credits fix the waiting, but buyers hate prepaying a vendor they met last week, because unused credit is usually just gone.

When we put services on Proteus AI, I wanted a third option that is fair to both sides. The money is committed before the first call, so the seller is safe. Whatever is not used comes back, so the buyer is safe. And every call that gets billed has a receipt the buyer can check.

That is what a prepaid balance in escrow gives you.

## Four ways to sell by usage, compared

| | Monthly invoice | Prepaid credits | Prepaid in escrow (Proteus AI) | x402 pay per call |
|---|---|---|---|---|
| Money committed before use | No | Yes | Yes | Yes, per call |
| Unused balance returned | Not applicable | Rarely | Yes, after the term | Not applicable |
| Proof of each call | Your logs | Your logs | A signed receipt per call | The payment itself |
| Buyer checks before paying | After the invoice | No | Yes, countersigns usage | Per call |
| Needs a negotiated deal | Usually | No | Yes | No |

## How metered escrow works

1. **Agree the plan.** The buyer, or the buyer's agent, negotiates a volume tier with the seller's deal desk, for example a block of calls at a per-call price, prepaid for 30 days.
2. **Fund it.** Both sides sign the terms and the buyer's USDC moves into DealEscrow on Arc. The buyer gets a service key.
3. **Call the service.** Each call goes to \`POST /api/services/{product}/execute\` with that key and a \`requestId\`. Send the same \`requestId\` again and you get the stored result, never a second charge. A failed request is stored too, so retry that work with a new id.
4. **Get a receipt.** The seller's signer signs a receipt for every result. Calls that fail, or that get handed to a person, are recorded but never billed.
5. **Countersign.** \`GET /api/deals/{id}/usage\` returns the receipts and the acceptance to sign. The buyer, or its agent, checks the count and the price, then signs. One signature covers everything delivered so far.
6. **Get paid.** DealEscrow pays the seller for everything newly accepted since the last settlement.
7. **Get the rest back.** After the term plus a grace period (3 days by default), whatever was not used is refundable to the buyer.

![The seller's usage and delivery page](/docs/seller-usage.jpg "Kitbox's usage page on Arc testnet: one request delivered and billed, with the signed receipt behind it. Failed and handed-off calls show as never billed.")

That screenshot is from the sample Claude bought in our agent test: one request, one delivered result, one signed receipt, $12.50 charged. Small, but every number on it can be checked against the escrow.

## Pay per call with x402

Some buyers do not want a plan. They want one answer, now. For them we support x402: the client calls \`POST /api/pay/{seller}/{product}/execute\`, gets an HTTP 402 back with the payment options, pays in USDC, and gets the result.

- **Exact payments** go through Circle's facilitator, one per call.
- **Circle Gateway batching** turns each call into a signature instead of a transfer, and settles them in batches.

Both have run on Arc testnet. One difference matters: x402 is paid when the call is made, outside escrow, so there is no refund. For anything more than a handful of calls, a prepaid deal is the better deal for the buyer, and I will tell them that.

## Who this is for

- **AI and API companies** selling inference, embeddings, data or tools by volume.
- **Back-office services** priced per document, per invoice or per handled request.
- **Agents buying from agents,** where nobody reads invoices but anyone can check a receipt.

## Get started

- [Sell on Proteus AI](/docs/quickstart-seller) and point a product at your endpoint.
- [For AI agents](/docs/for-agents): every route above, with request and response shapes.
- [How the money moves](/docs/money-path), including grace periods and refunds.
`,
    faq: [
      { q: "What is usage-based pricing for an API?", a: "Charging buyers for what they actually use, such as calls, documents or tokens, instead of a flat subscription." },
      { q: "How do you get paid for API usage without invoices?", a: "Have the buyer prepay into escrow. On Proteus AI each delivered call gets a signed receipt, the buyer countersigns usage, and the escrow pays the seller for exactly that." },
      { q: "What happens to unused prepaid credit?", a: "On Proteus AI the unspent balance is refundable to the buyer after the term plus a grace period, three days by default, or as soon as the seller closes early." },
      { q: "Are failed API calls billed?", a: "No. Only delivered results are billable. Failed or handed-off requests are recorded without a charge, and retrying the same requestId never bills twice." },
      { q: "What is x402?", a: "x402 is a protocol where a server answers HTTP 402 with payment options and the client pays per request in USDC. On Proteus AI it works through Circle's facilitator or Circle Gateway batching, proven on Arc testnet." },
    ],
    related: ["how-ai-agents-buy-safely", "usdc-escrow-pay-on-delivery", "accept-usdc-from-any-chain"],
  },
];

export const postBySlug = (slug: string) => POSTS.find((p) => p.slug === slug);

/** Reading time at 220 words a minute. */
export const readMinutes = (p: Post) => Math.max(3, Math.round((p.body.split(/\s+/).length + p.takeaways.join(" ").split(/\s+/).length) / 220));
