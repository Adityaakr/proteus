# How we prove what an AI agent agreed to: deal proofs on Walrus, settlement on Arc

> When a seller's AI agent closes a deal on Proteus AI, the USDC goes into escrow on Arc and a public proof goes to Walrus. Anyone can check it; the limits stay private.

Aditya, founder of Proteus AI · published 2026-12-10 · 12 min read · https://app.proteus.co.in/blog/ai-agent-deal-proofs-on-walrus

## Key takeaways

- When an AI agent signs a deal for a business, the record of what it agreed to should not live only in the operator's database. On Proteus AI it now also lives on Walrus.
- Every funded deal gets a dossier on Walrus testnet: the signed terms, the terms hash, the seller's signature, the escrow transaction on Arc and the agent's decision trace, step by step.
- The seller's limit values and the buyer's identity are never published. Rules show only as active, behind a salted commitment, and private rule ids read SELLER_LIMIT.
- Anyone can press Re-check on a public record, or run the same check with nothing but a Walrus aggregator and Arc's public RPC. The live example in this post passes both.

## The question I could not answer well

On Proteus AI, a seller sets its prices and limits once, and a deal agent answers buyers inside them. The buyer can be a person or another company's AI agent. The prices come from plain code that reads the seller's rules, both sides sign the same terms, and the buyer's USDC goes into escrow on Arc. I have written about each of those parts on this blog.

The part I kept getting stuck on was the record. Say a seller asks what its agent agreed to on Tuesday, or a buyer says the terms were different from what they signed. Until December 10 the honest answer was "look at our database." The negotiation, the rules in force and the agent's decisions all lived in our Postgres. The escrow balance was on chain. The reasons behind it were in a database that only we can edit.

That is a weak answer for software that makes commitments on a business's behalf. If an agent can say yes for you, you should be able to check later what it was allowed to say and what it signed, without taking the operator's word for it.

So since December 10, every deal funded on our Arc testnet app at [ai.proteus.co.in](https://ai.proteus.co.in) leaves a proof on Walrus. This post covers what is in it, what is kept out, how to check one yourself, and what broke on the way.

If you would rather watch first, here is the two-minute walk through a live deal.

![Two-minute demo: a live deal on Proteus AI, its policy revision and dossier on Walrus, and Re-check](https://app.proteus.co.in/blog/walrus-demo.mp4 "The demo, also [posted on X](https://x.com/proteuslayer/status/2130998105416061119). The deals, policy revisions and dossiers in it are real testnet records.")

## What a proof has to show

A useful record needs three things in it and has to keep two things out.

It needs the terms both sides signed, byte for byte, so anyone can recompute the hash they signed. It needs the rules the agent was working under at that moment, so nobody can swap in a different policy afterwards. And it needs the agent's decisions, step by step: which offers it made, which counteroffers it turned down, and which rule stopped them.

It must never show the seller's limits. If the floor price, minimum margin or largest discount were public, any buyer agent could read them before negotiating and walk straight to the floor. And it must never identify the buyer.

## Why Arc for the money and Walrus for the evidence

Arc already does the money. USDC is the gas token, so buyers never need a second coin, and our DealEscrow contract holds the deposit. When a deal is funded, the contract emits a `DealFunded` event that carries the hash of the signed terms. Everything in the proof links back to that hash.

The evidence is a different shape of data. A deal dossier is a few kilobytes of JSON, and it grows each time a settlement or refund lands. Putting that in contract storage or calldata would cost gas on every update for data no contract ever reads.

[Walrus](https://www.walrus.xyz) is a blob store for exactly this kind of data. A blob's id is derived from its content, so if one byte changes, it is a different blob. Anyone can read a blob from any Walrus aggregator without an account. On top of Walrus we use [Morse](https://docs.morsecms.xyz) publications on Sui, which give us named entries with append-only revisions. That matters for rules: when a seller changes its policy, the old revision stays where it was, and the new one points back at it.

## What we built

There are two public Morse publications, both on Walrus testnet.

### proteus-policies: every rules change

Each time a seller saves its rules for a product, Proteus publishes a new revision of that product's entry. It holds the seller and product, the policy version, the capacity, the quote validity, which rules are in force, and a `policyCommit`. The commit is a salted hash over the policy version's limits: margin, discount, approval threshold, prepaid minimum, capacity and quote validity. The limit values themselves show only as `private`.

The same commitment is carried in the public terms of every quote, and the signed terms include a hash of those public terms. So a signed deal points at exactly one policy version, and that version is on Walrus, without revealing a single limit. A seller who wants to prove what a version contained can publish its salt later.

Here is the [policy revision](https://aggregator.walrus-testnet.walrus.space/v1/blobs/V0CJ4pTGNxhGioGL5HI9u-bfCq4cXZpDPuaqEYNpPYE) behind the deal below. Minimum margin, largest discount and the approval threshold are active. Capacity is 200,000 and quotes are valid for 21,600 seconds. The limit values are not there.

### proteus-deals: one dossier per deal

Once a deal is signed by both sides and funded on Arc, Proteus writes a dossier. It holds the signed EIP-712 terms, the terms hash, the seller's signature and signer, the policy revision it was signed under, the DealEscrow address and funding transaction, the amounts settled and refunded with their Arc transactions, and the agent's decision trace. Each step of the trace lists the rules that fired and whether the step was allowed or blocked. When a settlement or a refund lands later, the dossier gets a new revision, and its stage moves from `funded` to `settled` to `final`.

![The live deal dossier as the Walrus testnet aggregator serves it](https://app.proteus.co.in/blog/walrus-blob.jpg "The dossier blob for the deal below, from the Walrus testnet aggregator, pretty-printed. Long hashes are shortened and a few fields folded for space; the highlighted fields are the ones Re-check uses.")

### Re-check, on a page anyone can open

Every funded deal's page has a Verify on Walrus panel, and so does its public record page, which needs no sign-in. Press Re-check and Proteus fetches the dossier from a Walrus aggregator, recomputes the EIP-712 terms hash from the terms inside it, and compares that with the hash in the blob and the hash both sides signed. It also recovers the seller's signature over those terms. Match means both checks passed. If one fails, the panel says which.

![The public record page for deal d_i62wtthlg24napjr](https://app.proteus.co.in/blog/walrus-record.jpg "The public record on ai.proteus.co.in: $10.00 deposited, read from the escrow contract, with the funding transaction linked from the timeline.")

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

The terms hash in the blob is `0xdaa921c8…acb8c8d0`. The `DealFunded` event in the funding transaction carries the same hash, along with a deposit of 10,000,000, which is $10.00 in USDC's six decimals.

### Checking it without us

Re-check runs on our server, which means it still asks you to trust us a little. So I wanted to know whether the check works with Proteus left out entirely, and it does. The only input the blob leaves out is the buyer's wallet, and the funding transaction on Arc already has it, because `DealFunded` indexes the buyer address. The core of the check is below. It reads the blob from Walrus and the receipt from Arc's public RPC, then recomputes the hash and recovers the signer with viem. The [full script](https://app.proteus.co.in/blog/walrus-check.mjs) is about 30 lines and needs only Node and viem.

```js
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
```

![Re-check on the record page next to the same check run independently](https://app.proteus.co.in/blog/walrus-recheck.jpg "Left: Re-check on the public record page. Right: the same check run from my laptop against the Walrus aggregator and the Arc testnet RPC, on December 10.")

The `Terms` type list is in [terms.ts](https://github.com/Adityaakr/proteus/blob/main/packages/domain/src/terms.ts), and the contract that emits the event is [DealEscrow.sol](https://github.com/Adityaakr/proteus/blob/main/contracts/src/DealEscrow.sol).

## Where the privacy line sits

| | On Walrus | Never published |
|---|---|---|
| Seller rules | Which rules are in force, capacity, quote validity, a salted commitment | Floor, margin, discount, approval and prepaid-minimum values |
| Agent decisions | Each step, allowed or blocked, with public rule ids; private ones read `SELLER_LIMIT` | Which private limit stopped a counteroffer |
| Buyer | A SHA-256 of the buyer's signature | Wallet (`terms.buyer` is `redacted`), signature, name, email |
| Everything else | Signed terms, terms hash, seller signature, escrow and Arc transactions, amounts | Chats, API keys, service endpoints, request contents |

The decision trace needed the most care. Knowing that a counteroffer hit the margin floor, as opposed to the discount cap, helps a buyer search for the value. So every private rule id is replaced with `SELLER_LIMIT` before anything is written.

![The privacy table in the Deal proofs on Walrus docs](https://app.proteus.co.in/blog/walrus-docs-privacy.jpg "The same split in the docs, at [Deal proofs on Walrus](https://app.proteus.co.in/docs/walrus-proofs).")

Some things this line does not cover:

- **The buyer is redacted on Walrus, not anonymous.** Like any payment on a public chain, the escrow funding on Arc shows the buyer's wallet. That is the reason the independent check above works. The redaction keeps the Walrus record from adding anything about the buyer.
- **Proteus writes the records with its own key.** The terms hash, the seller's signature and the Arc transactions are what you can verify without us. The decision trace is what our policy engine recorded. Once published it can only change by adding a new revision, but it is still our account of the negotiation.
- **This is testnet.** Walrus testnet is wiped every few months, which deletes these blobs. Treat them as a working example of the format. Mainnet needs a longer storage period and a key funded with mainnet WAL.

## What broke, and how we fixed it

Most of the work went into getting every write to land, and into catching places where our own record said the wrong thing.

1. **Direct writes to storage nodes kept failing.** Writing a blob directly means sending its pieces to every testnet storage node, and from our server that failed often. We switched to the Walrus upload relay: one HTTP upload, with a tip of about 105 MIST. Direct node writes are still there behind a setting.
2. **`EBlobNotDeletable`.** Morse rejected our entries with this error until we uploaded blobs with `deletable: true`, which Morse requires. The blob id is the content hash either way, so the proof does not change.
3. **Sui JSON-RPC is deprecated.** We use `SuiGrpcClient` from `@mysten/sui` for every call.
4. **Two code paths for one idea.** The first version of a record goes through `addEntryFromBytes`. Every later revision needs `uploadBlob` and then `publishDirect`. We keep the entry id on each row to pick the right path; an upsert helper in the SDK would remove that.
5. **Getting testnet WAL.** We could not find a clear guide, so we wrote [a small script](https://github.com/Adityaakr/proteus/blob/main/server/scripts/walrus-get-wal.ts) that swaps testnet SUI for WAL through the Walrus testnet exchange.

We sent those five points to the Morse and Walrus teams as builder feedback.

The sixth problem was ours, and Walrus kept the evidence of it. In a local test run before launch, an example seller's deal went through funding, a $2.50 settlement and a $12.50 refund, all real transactions on Arc testnet. Its dossier has five revisions. In the first three, step 3 of the trace said the buyer's counteroffer was `allowed`, when the policy had in fact blocked that price and the agent answered with its own. We fixed the label, and the [fourth revision](https://aggregator.walrus-testnet.walrus.space/v1/blobs/2IFPa9nWKi6jmUYIfZtdZ0uCLwCl2nsWl3nhx50qRas) says `blocked`. It still named the private rule, though: `MARGIN_FLOOR_BPS`. The [fifth revision](https://aggregator.walrus-testnet.walrus.space/v1/blobs/n97i6rhX5xu58IMAdS-1WNJLeA0TSLyhf3Xz-p3eWPU) replaces it with `SELLER_LIMIT`. The earlier revisions are still readable on testnet. They name the rule, never its value, and I would much rather find that kind of mistake in a test run than in a seller's live deal.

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
- [DealEscrow.sol](https://github.com/Adityaakr/proteus/blob/main/contracts/src/DealEscrow.sol): the escrow contract and its `DealFunded` event.
- [Deal proofs on Walrus](https://app.proteus.co.in/docs/walrus-proofs): the docs page, with the full field list.

## Frequently asked questions

### What is a deal proof on Walrus?

A public JSON record, stored on Walrus testnet through Morse publications on Sui, of what a seller's AI agent agreed to: the signed EIP-712 terms, their hash, the seller's signature, the policy version it was signed under, the escrow transaction on Arc and each step of the agent's decisions. A new revision is added when a settlement or refund lands.

### Can a buyer read a seller's floor price or margin from it?

No. Policy revisions publish which rules are in force and a salted commitment to the limits, never the values. In the decision trace, any rule that names a private limit is replaced with SELLER_LIMIT, so a buyer cannot tell which limit stopped a counteroffer.

### Is the buyer's identity on Walrus?

No. The terms carry buyer: redacted and only a SHA-256 of the buyer's signature is kept. The escrow funding on Arc does show the buyer's wallet, as any payment on a public chain does.

### How do I check a deal without trusting Proteus?

Fetch the dossier from any Walrus aggregator, take the buyer wallet from the DealFunded event in its funding transaction on Arc, recompute the EIP-712 terms hash and recover the seller's signature. Our script at /blog/walrus-check.mjs does this with Node and viem.

### What happens if Walrus is down when a deal is funded?

The deal goes ahead on Arc as usual. Walrus writes run in a background queue that retries every 30 seconds, and the deal's Verify on Walrus panel shows pending until the record is written.

### Is this on mainnet?

When this post was written, no: records went to Walrus testnet. Since the mainnet escrow upgrade release, deals on the Arc mainnet app get their dossiers on Walrus mainnet. See the post on the mainnet escrow upgrade.
