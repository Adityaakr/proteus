# Deal proofs on Walrus · Proteus AI docs

Source: <https://app.proteus.co.in/docs/walrus-proofs> · facts as of 2026-11-22 · all docs: <https://app.proteus.co.in/docs.md>

_A public, checkable record of what a seller's agent was allowed to agree to and what it signed, with the private parts left out._

For sellers, buyers and auditors who want proof of a deal that does not depend on Proteus. You will learn what is published to Walrus, what is kept private, how to check a deal yourself, and what happens when a write fails.

> **Proof without giving away your limits:** Each time a seller saves its rules, and each time a deal is funded in escrow on Arc, Proteus writes a record to [Walrus](https://www.walrus.xyz) through Morse publications on Sui: Walrus mainnet for the Arc mainnet app, Walrus testnet for the Arc testnet app. Anyone can later check what the agent agreed to. The seller's floor, margin and discount values and the buyer's identity are never published.

<a id="walrus-why"></a>

### Why it matters

- **For sellers.** A record of every rules change and every deal your agent signed, outside your own database. If a buyer questions a deal, the signed terms, your signature and the agent's decisions are on Walrus, linked to the escrow transaction on Arc.
- **For buyers and their agents.** Check that the terms you signed are the ones in the record and that the seller's key signed them, without trusting a Proteus screen.
- **Without giving away your limits.** Only a salted commitment to the rules is published. Knowing which limit stopped a counter would help a buyer search for its value, so private rule names show as `SELLER_LIMIT`.

<a id="walrus-publications"></a>

### The two publications

| Publication | One entry per | A new revision when |
|---|---|---|
| `proteus-policies` | Product | The seller saves its rules for that product (a new policy version). Each revision points at the one before it. |
| `proteus-deals` | Deal | The deal is signed by both sides and funded in escrow on Arc, then again when a settlement or a refund lands on Arc. Its stage reads `funded`, `settled` or `final` (refunded or closed). |

_Each revision is a JSON blob on the Walrus network that matches the app (mainnet or testnet); the Walrus blob id is derived from its content. Code: [walrus-proofs.ts](https://github.com/Adityaakr/proteus/blob/main/server/src/services/walrus-proofs.ts)._

<a id="walrus-published"></a>

### What is published and what is kept private

| Record | Published | Kept private |
|---|---|---|
| Policy revision | Seller and product, policy version, the salted `policyCommit` (the commitment every quote and signed terms point at), capacity, quote validity, which rules are in force, and the previous revision | The floor, margin, discount, approval and prepaid-minimum values: each shows only as active or not, with value `private` |
| Deal dossier | The signed EIP-712 terms, the terms hash, the seller signature and signer, the policy revision it was signed under, the DealEscrow contract and funding transaction, amounts settled and refunded with their Arc transactions, and the agent's decision trace (each step's rules and whether it was allowed or blocked) | The buyer: `terms.buyer` is `redacted`, and only a SHA-256 of the buyer signature is kept, since the signature would reveal the wallet. Private rule ids show as `SELLER_LIMIT`. No names, emails, chats, keys or endpoints |

<a id="walrus-verify"></a>

### Check a deal

Every funded deal's page has a Verify on Walrus panel, and so does its public record page at `/records/<id>`, which anyone with the link can open. The panel shows the policy revision and dossier blobs, the terms hash, and links to the dossier on Walrus, the escrow transaction on Arc and the publication on Sui.

1. **Press Re-check.** Proteus fetches the dossier from a Walrus aggregator, recomputes the EIP-712 terms hash from the terms in the blob (with the redacted buyer filled back in from the deal), and compares it with the hash in the blob and the hash both sides signed.
2. **Read the result.** Match means the recomputed terms hash matches the signed hash and the seller signature recovers to the seller signer over those terms. Mismatch says which of the two failed.
3. **Or check it without Proteus.** Fetch the blob from any Walrus aggregator and compare its `termsHash` with the `DealFunded` event in the funding transaction on Arc, which carries the terms hash DealEscrow holds for the deal.

**Fetch the live example's dossier:**

```bash
curl -s https://aggregator.walrus-testnet.walrus.space/v1/blobs/xvNftWHLjRNmQDkaP80XRdCX7cOJmiVGoUBxfrNb2qw \
  | jq '{stage, termsHash, buyer: .terms.buyer, escrow}'
```

Its `termsHash` is `0xdaa921c8…c8d0`, the same hash as in the `DealFunded` event of its funding transaction [0x33974e19…a9a2](https://explorer.testnet.arc.io/tx/0x33974e1912de54baf135fa66d51ac7dcd88cff8548db982080a62258e4d1a9a2) on DealEscrow `0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46`. Recomputing the hash yourself needs the buyer wallet, which only the buyer and Proteus hold.

<a id="walrus-pending"></a>

### When a Walrus write fails

- **The deal is not held up.** Writes run in a background queue, off the deal's path. Signing, funding, settlement and refunds on Arc go ahead as usual.
- **It retries on its own.** The queue runs again every 30 seconds until the record is written.
- **The panel shows pending.** Until then it shows Pending ("Walrus write failed; retrying in the background" after a failure) and refreshes every 10 seconds. Before the escrow is funded it says the proof is written once funding lands.

<a id="walrus-limits"></a>

### Limits

- The Walrus network follows the Arc network. The Arc testnet service writes to Walrus testnet, through Morse on Sui testnet; Walrus testnet is wiped every few months. The Arc mainnet service writes to Walrus mainnet, stored for 26 epochs of 14 days (about a year) at about 0.2 WAL per proof. Each record and link names its network.
- Only deals funded in USDC escrow on Arc get a dossier.
- Proteus writes the records with its own key, so they show what Proteus recorded. The terms hash, the seller signature and the Arc transactions are what you can check independently.

<a id="walrus-example"></a>

### Live example

- [Public record d_i62wtthlg24napjr](https://ai.proteus.co.in/records/d_i62wtthlg24napjr): Verify on Walrus panel with Re-check
- [Its deal dossier on Walrus](https://aggregator.walrus-testnet.walrus.space/v1/blobs/xvNftWHLjRNmQDkaP80XRdCX7cOJmiVGoUBxfrNb2qw): Walrus testnet blob
- [Its funding transaction](https://explorer.testnet.arc.io/tx/0x33974e1912de54baf135fa66d51ac7dcd88cff8548db982080a62258e4d1a9a2): Arc testnet
- [Verify it yourself](https://app.proteus.co.in/docs/verify): contracts and transactions on Arc
