/**
 * Escrow migration: new deals use ESCROW_ADDRESS; a deal signed against an earlier escrow keeps using that one, found
 * from the row or, for rows from before deals.escrow_address, from the termsHash (which commits to the escrow).
 */
import { describe, expect, it } from "vitest";
import { hashTerms, type Terms } from "@proteus/domain";
import { bigintsToStrings } from "../src/lib/http";
import { dealEscrowAddress, escrowForTerms, isKnownEscrow, knownEscrows } from "../src/chain/escrows";

const OLD = "0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46" as const;
const NEW = "0x1111111111111111111111111111111111111111" as const;
const OTHER = "0x2222222222222222222222222222222222222222" as const;
const terms: Terms = {
  dealId: 42n,
  buyer: "0x00000000000000000000000000000000000000b1",
  seller: "0x00000000000000000000000000000000000000c1",
  payee: "0x00000000000000000000000000000000000000d1",
  usdc: "0x3600000000000000000000000000000000000000",
  productId: `0x${"ab".repeat(32)}`,
  unitNum: 1n,
  unitDen: 1000n,
  maxUnits: 1000n,
  prepaid: 1_000_000n,
  start: 1_800_000_000n,
  end: 1_802_592_000n,
  grace: 259_200n,
  publicTermsHash: `0x${"cd".repeat(32)}`,
  nonce: 7n,
  expiry: 1_800_003_600n,
};
const stored = bigintsToStrings(terms);
const signedOnOld = { escrowAddress: null, terms: stored, termsHash: hashTerms(5042, OLD, terms) };

describe("which escrow a deal is on", () => {
  it("lists ESCROW_ADDRESS first, then the earlier escrows, once each", () => {
    expect(knownEscrows(NEW, [OLD, OLD.toLowerCase(), NEW])).toEqual([NEW, OLD]);
    expect(knownEscrows(undefined, [])).toEqual([]);
    expect(isKnownEscrow(OLD.toLowerCase(), [NEW, OLD])).toBe(true);
    expect(isKnownEscrow(OTHER, [NEW, OLD])).toBe(false);
  });

  it("finds the escrow whose EIP-712 domain reproduces the termsHash", () => {
    expect(escrowForTerms(5042, stored, signedOnOld.termsHash, [NEW, OLD])).toBe(OLD);
    expect(escrowForTerms(5042, stored, signedOnOld.termsHash, [NEW, OTHER])).toBeNull();
    // The chain id is part of the domain too: the same terms on testnet hash differently.
    expect(escrowForTerms(5042002, stored, signedOnOld.termsHash, [NEW, OLD])).toBeNull();
  });

  it("a deal from before the redeploy stays on the old escrow; a new deal uses its recorded one", () => {
    expect(dealEscrowAddress(signedOnOld, 5042, [NEW, OLD])).toBe(OLD);
    expect(dealEscrowAddress({ ...signedOnOld, escrowAddress: NEW, termsHash: hashTerms(5042, NEW, terms) }, 5042, [NEW, OLD])).toBe(NEW);
    // The recorded column wins over the hash match.
    expect(dealEscrowAddress({ ...signedOnOld, escrowAddress: OLD }, 5042, [NEW])).toBe(OLD);
  });

  it("a signed legacy row whose escrow is not configured has no escrow, never the current one", () => {
    // ESCROW_PREVIOUS_ADDRESSES left out after the redeploy: the deal must not be read or settled on NEW.
    expect(dealEscrowAddress(signedOnOld, 5042, [NEW])).toBeNull();
    expect(dealEscrowAddress(signedOnOld, 5042, [])).toBeNull();
  });

  it("a row with no signed terms uses the current escrow", () => {
    expect(dealEscrowAddress({ escrowAddress: null, terms: {}, termsHash: "" }, 5042, [NEW, OLD])).toBe(NEW);
    expect(dealEscrowAddress({ escrowAddress: null, terms: {}, termsHash: "" }, 5042, [])).toBeNull();
  });
});
