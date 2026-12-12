# Upgrading a live escrow contract without touching anyone's money: Proteus on Arc mainnet, with deal proofs on Walrus mainnet

> We deployed a fixed DealEscrow on Arc mainnet. Old deals finish on the old contract, new deals use the new one, and mainnet deal proofs go to Walrus mainnet.

Aditya, founder of Proteus AI · published 2026-12-12 · 7 min read · https://app.proteus.co.in/blog/mainnet-escrow-upgrade-walrus-proofs

## Key takeaways

- A pre-audit scan found three things to fix in our escrow contract. Contracts on Arc cannot be edited in place, so the fixed DealEscrow is a new contract: 0xb82d45fA8b8514152659A0712e9267D7691eff36 on Arc mainnet, deployed on December 11.
- Nobody's money moves. Every deal is signed for one specific escrow contract, so deals opened on the earlier contract (0x5085…) finish there, and new deals use the new one. The app watches both.
- Each deal now records which escrow it was signed for. If the app cannot tell, it refuses to act instead of guessing.
- Deal proofs follow the network: deals on Arc mainnet get their dossiers on Walrus mainnet, kept for about a year, at about 0.2 WAL per proof. Arc testnet stays on Walrus testnet.

## Why there is a second escrow contract

On Proteus AI, when a buyer accepts a deal, the USDC goes into DealEscrow, a contract on Arc. The seller is paid from it for each unit the buyer countersigns, and whatever is left goes back to the buyer. That contract has been live on Arc mainnet since October 17 at [`0x5085…6a46`](https://explorer.arc.io/address/0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46).

On December 9 we ran an Olympix pre-audit scan over it and fixed three things:

- **The escrow cannot be a party to its own deal.** The contract now refuses a deal that names the escrow itself as the buyer, the seller or the payee. It has no way to sweep funds sent to itself, so they would be lost.
- **A deposit counts only if the money arrived.** Funding now checks the escrow's USDC balance before and after the transfer, and credits the deal only if the full amount came in.
- **A fully paid deal can be closed.** On the old code, a deal whose prepaid amount had all been paid to the seller stayed open with nothing left in it. Now `refundUnused` closes it.

None of these had cost anyone money. But they are the kind of thing you want fixed before a contract holds more than a few dollars, and a contract on Arc cannot be changed once it is deployed. So the fixed DealEscrow is a new contract.

## The new contract

The fixed DealEscrow is at [`0xb82d45fA8b8514152659A0712e9267D7691eff36`](https://explorer.arc.io/address/0xb82d45fA8b8514152659A0712e9267D7691eff36) on Arc mainnet. It was deployed on December 11 in transaction [`0xcca69367…3ecc9`](https://explorer.arc.io/tx/0xcca69367bf1c71a4520002a7bfc6137c0ac03b1cdfc3dbc05d9d7cf0b7c3ecc9), from the same wallet that deployed the first one, which is also its owner and arbiter.

Before writing this I compared the code on chain with a build of [DealEscrow.sol](https://github.com/Adityaakr/proteus/blob/main/contracts/src/DealEscrow.sol) from our repository. They match byte for byte, apart from the values set at deployment, such as the USDC address. Source verification on the Arc explorer is the next step after this release.

Our [ProteusPolicyRegistry](https://explorer.arc.io/address/0x376dFc4f1D356E78cc46983478A0F2e12CA7C84B), which holds the commitments to each seller's pricing rules, did not change. Its code on chain is the same as today's build, so it stays where it is.

## Why old deals cannot move

When a buyer and a seller agree on a deal, both sign the terms as EIP-712 typed data. The signature covers the terms and also a domain, and the domain names the exact contract the terms are for:

```json
{ "name": "ProteusDealEscrow", "version": "1", "chainId": 5042,
  "verifyingContract": "0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46" }
```

That is on purpose. It stops a signed deal from being replayed on some other contract. It also means a deal signed for the old escrow can only ever be funded, settled and refunded there. Moving it would need both sides to sign again, and nobody should have to do that because we fixed our code.

So the plan is simple. Deals opened on the old escrow finish on the old escrow. Deals opened after the switch use the new one. For a while, both are live.

## How the app runs two escrows

This took more care than deploying the contract. Until now the app had one escrow address in its config and sent everything there. Now:

- **Every deal records its escrow.** Each deal stores the contract it was signed for. Deals from before this change get it filled in at startup, by checking their terms hash against each configured escrow. The hash includes the contract address, so the match is exact.
- **Every call goes to the deal's own escrow.** Funding, gasless funding, settlement, refunds, the seller's close, disputes and usage signatures all go to the deal's own contract. The relayer that pays gas for gasless actions refuses any contract that is not configured.
- **The app watches both contracts.** It reads events from every escrow that still has an open deal, and stops watching the old one once its last deal closes.
- **Anyone can see which contracts are live.** [`/api/health`](https://app.proteus.co.in/api/health) lists the current escrow and the earlier ones, and our MCP server will only fund a deal on a contract listed there.
- **When the app cannot tell, it refuses.** If a deal's terms match none of the configured contracts, the app does not guess the current one. It refuses to act on that deal and says why.

That last rule came out of review. The first version fell back to the current escrow when it could not match a deal. That is harmless on a service with one contract. With two, a deal from the old contract could have been read against the new one if someone mistyped a setting: its balance would show as empty, and its proof on Walrus would name the wrong contract forever. Now the app stops and says why.

Review caught two more mistakes before any of this shipped. The script our arbiter uses to resolve disputes still sent its call to the current escrow, which would have failed for an old deal. And our deploy script could have listed the new escrow as its own predecessor if a deployment was retried. Both are fixed and covered by tests.

## Deal proofs on Walrus mainnet

On December 10 I wrote about [deal proofs on Walrus](https://app.proteus.co.in/blog/ai-agent-deal-proofs-on-walrus): every funded deal gets a public dossier with the signed terms, the escrow transaction and the agent's decisions, and the seller's limits stay private. Until now those proofs went to Walrus testnet, even for deals on Arc mainnet.

Now the Walrus network follows the Arc network. The Arc mainnet app writes to Walrus mainnet, and the Arc testnet app keeps writing to Walrus testnet. You cannot mix them by accident: once the proof key is set, the mainnet service will not start if it is pointed at a testnet upload relay. Every proof link in the app now says which Walrus network it is on.

On mainnet, storage costs real WAL. I measured it on Walrus mainnet on December 12:

| | Per proof |
|---|---|
| Storage, 26 epochs of 14 days (about a year) | about 0.204 WAL |
| Sui gas and upload relay tip | about 0.01 SUI |

Most of the cost comes from encoding, not from our data. A dossier is about 4 KB. Walrus encodes every blob across its 1,000 shards so that it can be rebuilt even if many storage nodes fail, and a small blob comes out at about 63 MiB of encoded storage. That is the price of a record that does not depend on us. Walrus mainnet is also not wiped the way testnet is, so a mainnet proof lasts for as long as its storage is paid for.

On December 12 the proof wallet ([`0x1b41…7283`](https://suiscan.xyz/mainnet/account/0x1b418e6c904fd85af500a5fc75bf987d6dc9fc4ce454c8fd1479626847837283)) held about 59.72 WAL and 3.633 SUI, read from Sui mainnet. That is enough for about 290 deals at a year of storage each.

The first record on Walrus mainnet is already there. It is not a deal dossier: it is the deployment record for the new DealEscrow, with the contract address, the deploy transaction and the owner. Its blob ID is [`QSnGwGGdzOcW0VONH9hGP_ni62VQd3SZNFoGVRZ3zDw`](https://aggregator.walrus-mainnet.walrus.space/v1/blobs/QSnGwGGdzOcW0VONH9hGP_ni62VQd3SZNFoGVRZ3zDw), and it is entry 0 in the Morse publication [`0xc57c…d86d`](https://suiscan.xyz/mainnet/object/0xc57c0aa3966b6491fa6e92382eec729b612eb0731c6fe92b6e19b7985df3d86d).

## What we checked

- **A rehearsal.** We ran the whole migration on a local Arc node: funded a deal on one escrow, deployed a second, restarted the app with both, ran a new deal end to end on the new contract, and settled, closed and refunded the old deal on the old one.
- **Tests.** Automated tests cover how each deal finds its escrow, the startup backfill, the drain report, the dispute script and the deployment record.
- **Code on chain.** The deployed contract was compared with our build, as described above.

One honest gap: the rehearsal ran before review changed the code. The review fixes are covered by the tests, but the full rehearsal was not repeated on the final code.

## What happens next

1. Verify the new contract's source on the Arc explorer.
2. Switch the mainnet app to the new escrow, with the old one listed as earlier. New deals go to `0xb82d…`.
3. Watch the old escrow drain. When this was written it held 0.25 USDC across its open deals. They settle and refund there as usual.
4. Turn on Walrus mainnet proofs for the mainnet app. The escrow deployment record is already on Walrus mainnet, but no deal dossier is yet. The first one comes from the first deal funded after the switch.

## Read the code

- [DealEscrow.sol](https://github.com/Adityaakr/proteus/blob/main/contracts/src/DealEscrow.sol): the escrow contract.
- [escrows.ts](https://github.com/Adityaakr/proteus/blob/main/server/src/chain/escrows.ts): how each deal finds its escrow.
- [reconciler.ts](https://github.com/Adityaakr/proteus/blob/main/server/src/chain/reconciler.ts): watching more than one escrow.
- [walrus-network.ts](https://github.com/Adityaakr/proteus/blob/main/server/src/services/walrus-network.ts): Walrus network settings and the cost model.
- [DEPLOYMENT.md](https://github.com/Adityaakr/proteus/blob/main/DEPLOYMENT.md): the migration runbook.

## Frequently asked questions

### What is the Proteus DealEscrow address on Arc mainnet?

New deals use 0xb82d45fA8b8514152659A0712e9267D7691eff36, deployed on December 11, 2026, from the time the mainnet app switches to it. The earlier contract, 0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46, finishes the deals that were opened on it. On Arc testnet, DealEscrow stays at 0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46.

### Do I need to do anything about a deal I opened on the old escrow?

No. It settles, refunds and closes on the contract it was signed for, the same as before. The app reads the deal's escrow from the deal itself.

### Why not move the old deals to the new contract?

Each deal is signed with EIP-712, and the signature names the contract the terms are for. A deal signed for the old escrow can only be funded and settled there. Moving it would need both sides to sign again.

### What changed in the contract?

Three fixes from an Olympix pre-audit scan on December 9, 2026: the escrow cannot be a party to its own deal, a deposit counts only if the full amount arrived, and refundUnused closes a deal whose prepaid amount was fully paid out.

### Are deal proofs on Walrus mainnet now?

For the Arc mainnet app, yes, from the time it switches to the new escrow and turns proofs on. The escrow deployment record is already on Walrus mainnet; the first deal dossier comes from the first deal funded after the switch. Proofs follow the Arc network: the mainnet app writes to Walrus mainnet and the testnet app to Walrus testnet. A mainnet proof is stored for 26 epochs of 14 days, about a year, at about 0.2 WAL each.

### Is the contract audited?

No. It has had an automated pre-audit scan, and we fixed what it found. It has not had a full audit.
