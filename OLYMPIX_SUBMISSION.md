# OLYMPIX_SUBMISSION.md

## 1. Summary

**Project:** Proteus AI — DealEscrow and ProteusPolicyRegistry, deployed on Arc mainnet (chainId 5042).
**Date:** 2026-12-09
**Review level:** Max (Critical, High, Medium, Low, Informational)
**Solidity compiler:** 0.8.28 (`solc 0.8.28+commit.7893614a`), optimizer on (200 runs), `via_ir`, `evm_version = osaka`
**Build and test framework:** Foundry (`forge 1.10.1`), Slither 0.11.x for static analysis
**Base commit of this review:** `8cb6a2e364af35cbe7c4a9a734cd35b03acc2120`
**Method:** manual review at max level, Slither static analysis, and Foundry unit and invariant tests, following the Canteen × Olympix pre-audit prompt. Run in the Proteus repo on 2026-12-09.

### Files reviewed

| File | Path | SHA-256 before | SHA-256 after |
| --- | --- | --- | --- |
| DealEscrow | `contracts/src/DealEscrow.sol` | `e6e9d93e851854e5df656c62a3e690707539c5487ae638b41852bfccba6b02b9` | `f9eb2b3d22b43683ffc8e912d799fa74120d444137ae3013a5407a372269d9d3` |
| ProteusPolicyRegistry | `contracts/src/ProteusPolicyRegistry.sol` | `0631dc711a5f615fa0417871eb34010d557d2ce0330b493c37d39b7757bdbf75` | `0631dc711a5f615fa0417871eb34010d557d2ce0330b493c37d39b7757bdbf75` (unchanged) |
| Olympix fixes tests | `contracts/test/OlympixFixes.t.sol` | new file | `d1a89b10625b3c1419362e762cbb798d256eb383391f1f2f5a60c5e4719dd7fd` |

Out of scope: `contracts/src/MockUSDC.sol` (test-only mock, never deployed), tests, deploy scripts, `lib/` and `node_modules/` dependencies.

### Behavior changes made by the fixes

1. `createAndFundDeal` now rejects terms where the buyer, seller or payee is the escrow contract itself. No legitimate deal can name the escrow as a party, and this contract has no sweep, so such funds would be unrecoverable.
2. `createAndFundDeal` now measures the balance delta of the deposit transfer and reverts if the amount received differs from `prepaid`. For USDC (no transfer fee) this changes nothing; it stops a fee-on-transfer or rebasing token from recording a deposit larger than the balance held.
3. `refundUnused` on a deal whose balance is already fully settled now closes the deal (status `Closed`, `DealClosed` emitted) instead of reverting with `NothingToRefund`. No transfer happens. The `NothingToRefund` error was removed. Previously such a deal could never leave `Funded`.

No change to pricing, signature scheme, dispute semantics, admin powers, storage layout or the meaning of any existing event.

## 2. Findings

| ID | Severity | Source | Title | File and line | Status | Fix or reason still open |
| --- | --- | --- | --- | --- | --- | --- |
| F-01 | Medium | Review | A dispute can freeze the remaining balance indefinitely: either party can open one at any time (including just before a refund), and nothing forces the arbiter to resolve it | `DealEscrow.sol` L302-324 (`openDispute`, `resolveDispute`) | Open | A timeout path would change the trust model, so this needs a product decision. Options: let the buyer refund if the arbiter has not acted within N days of the dispute, or cap disputes to before `end + grace`. |
| F-02 | Medium | Review | Centralized arbiter: the owner can replace the arbiter at any moment, including while a dispute is open, and the arbiter may award the entire remaining balance to either party | `DealEscrow.sol` L102, L311-324, L338-342 | Open | Two-step or delayed `setArbiter`, plus a documented arbiter policy, is an operational decision for the owner. The arbiter can never take more than the remaining balance and never touches settled funds. |
| F-03 | Low | Review | The escrow could be named as buyer, seller or payee in signed terms; payments to it would be trapped because there is no sweep | `DealEscrow.sol` L190-192 | Fixed | Explicit rejection of `address(this)` as any party. |
| F-04 | Low | Review | The deposit was credited by its nominal amount; a fee-on-transfer or rebasing token would make the recorded deposit exceed the balance, breaking solvency and later settlements | `DealEscrow.sol` L223-225 | Fixed | Deposit must equal the measured balance delta. |
| F-05 | Low | Review | A fully settled deal could never reach `Closed`: `refundUnused` reverted, so the deal stayed `Funded` forever and `DealClosed` was never emitted | `DealEscrow.sol` L280-296 | Fixed | Close without a transfer when nothing remains. |
| F-06 | Low | Review | Settlement is not gated on `Terms.start`, so a buyer and seller can settle before the service window opens | `DealEscrow.sol` L239-264 | Accepted risk | Both parties sign every acceptance; enforcing `start` on-chain would break legitimate pre-delivery settlements and retroactive settlement of a deal funded late. |
| F-07 | Low | Review | `productId`, `unitNum`, `unitDen` and `publicTermsHash` are signed but unused on-chain, so the contract cannot check that the amount matches the unit price or the unit count | `DealEscrow.sol` L34-51 | Accepted risk | Documented trust model: the buyer countersigns every cumulative amount and unit count. Enforcing pricing on-chain needs a full quote format and is out of scope for this scan. |
| F-08 | Low | Review | A reverting payee or buyer (for example a contract that refuses USDC) blocks settlement, refund or dispute resolution for that deal | `DealEscrow.sol` L261, L293, L320-321 | Accepted risk | The payee is chosen and signed by the seller and the buyer is the party at risk; both are self-inflicted. A rescue path would add an admin power over funds. |
| F-09 | Low | Review | `ProteusPolicyRegistry` cannot store version 0: `latestVersion` defaults to 0 and `_write` requires `version > latest`, so a client numbering policies from 0 gets `VersionNotIncreasing(0, 0)` | `ProteusPolicyRegistry.sol` L106-113 | Accepted risk | Documented: versions start at 1. Changing it would break monotonicity or require a sentinel, and the off-chain engine already starts at 1. |
| F-10 | Informational | Review | ERC-1271 signature checks (`SignatureChecker`) run as `staticcall`, so a contract signer cannot re-enter and change deal state mid-settlement. Verified rather than assumed. | `DealEscrow.sol` L201-202, L251-252; `ProteusPolicyRegistry.sol` L85 | No action | No reentrancy guard is needed on `openDispute` or `sellerCloseTerm`; neither makes an external call. |
| F-11 | Informational | Review | USDC sent to the contract outside a deal is unrecoverable, by design: no sweep and no rescue | `DealEscrow.sol` L22, whole contract | Accepted risk | Deliberate: the owner must never be able to move funds. Documented for operators. |
| F-12 | Informational | Slither | `arbitrary-send-erc20`: `createAndFundDeal` pulls from `t.buyer`, which is not `msg.sender` | `DealEscrow.sol` L224 | False positive | The buyer's address, amount and every other term are covered by the buyer's EIP-712 signature, which is verified before the transfer. Relayers are intended. |
| F-13 | Informational | Slither | `timestamp`: four block.timestamp comparisons (terms expiry, acceptance expiry, `end + grace`, signature deadline) | `DealEscrow.sol` L194, L245-246, L283; `ProteusPolicyRegistry.sol` L81 | Accepted risk | Deadlines are the mechanism. Validator drift of a few seconds can only move a deadline slightly, never release funds to the wrong party. |
| F-14 | Informational | Slither | `cyclomatic-complexity` 13 in `settleAcceptedUsage` | `DealEscrow.sol` L239-264 | Accepted risk | The checks are sequential preconditions with distinct errors, which keeps revert reasons precise. |
| F-15 | Informational | Slither | `naming-convention`: immutable `USDC` is not mixedCase | `DealEscrow.sol` L101 | Accepted risk | Matches the token's own symbol and is part of the deployed ABI (`USDC()`); renaming would be a breaking interface change. |

Slither, after the fixes: 7 results, all listed above (F-12 to F-15), no new detectors and none High or Critical.

## 3. Tests

**Command:** `cd contracts && forge test`
**Result:** 48 passed, 0 failed, 0 skipped.

| Test file | Tests | Covers |
| --- | --- | --- |
| `test/DealEscrow.t.sol` | 24 | funding, settlement, nonce and replay rejection, refunds, pause, disputes, payee pinning |
| `test/DealEscrow.invariants.t.sol` | 1 invariant run (3 invariants, randomized handler calls) | conservation: funded == paid + refunded + escrow balance; per-deal `deposit == settled + refunded + remaining`; owner holds nothing |
| `test/ProteusPolicyRegistry.t.sol` | 15 | authorization via ERC-8004, `commitBySig`, monotonic versions (fuzz), replay and rotation rejection |
| `test/PolicyCommitment.t.sol` | 1 | golden vector for the policy commitment hash |
| `test/OlympixFixes.t.sol` | 7 | **F-03** (escrow rejected as buyer, seller, payee), **F-04** (fee-on-transfer deposit rejected; standard token still funds), **F-05** (fully settled deal closes; partial settlement still refunds) |

## 4. Open items

- **F-01 (Medium):** either party can dispute a deal at any point, which stops `refundUnused`, and the balance then waits on the arbiter with no deadline. Risk in plain language: a seller who has already been paid for delivered work can still block the buyer's refund of the remainder until a human acts, and a lost arbiter key would freeze that remainder permanently. Decision needed: add an arbiter-timeout refund for the buyer, or restrict disputes to the deal window.
- **F-02 (Medium):** the arbiter is a single address the owner can swap instantly, including mid-dispute. Risk: the owner and arbiter together can direct the remaining balance of a disputed deal to either party. They cannot touch already-settled funds. Decision needed: whether `setArbiter` should be two-step or time-locked, and who holds the arbiter key.
- **F-06 (Low):** no `start` gate on settlement. Decision needed: leave as is (recommended) or enforce `block.timestamp >= start`.
- **F-07 (Low):** pricing is not enforceable on-chain. Decision needed: leave as documented, or move to an on-chain quote format in a later version.
- **F-08 (Low):** a reverting payee or buyer blocks that deal. Decision needed: whether to document a payee requirement (an EOA or a USDC-receiving contract) in the seller onboarding flow.
- **F-09 (Low):** policy versions start at 1 in the registry. Decision needed: confirm the off-chain engine never emits version 0, or add a registry-side note in the docs.

## 5. Audit Provenance

None. Proteus has not been audited and has not had an Olympix scan before; this review is the first, and no reviewer has produced an Audit Provenance table to reproduce here. (The form's question "Have these contracts had an audit or an Olympix scan before?" is answered **No**, and the Arc Studio scan from this form does not count.)
