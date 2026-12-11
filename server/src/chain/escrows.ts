import { and, inArray, isNull } from "drizzle-orm";
import { isAddressEqual, type Address } from "viem";
import { hashTerms } from "@proteus/domain";
import { db, schema } from "../db";
import { env } from "../env";
import { reviveTerms } from "../services/deals";

/**
 * Which DealEscrow a deal lives on. New deals are signed against ESCROW_ADDRESS. After a redeploy, deals signed against
 * an earlier escrow (ESCROW_PREVIOUS_ADDRESSES) stay there: their EIP-712 signatures name that contract as the
 * verifyingContract, so funding, settlement, refunds, disputes and reconciliation for them must keep going to it.
 *
 * The deal row records the escrow (deals.escrow_address). Rows from before that column carry null; their escrow is the
 * known one whose domain reproduces the deal's termsHash, which is exact: the hash commits to the escrow address.
 */

/** ESCROW_ADDRESS first, then the earlier escrows, without duplicates. */
export function knownEscrows(current: string | undefined = env.ESCROW_ADDRESS, previous: readonly string[] = env.ESCROW_PREVIOUS_ADDRESSES ?? []): Address[] {
  const out: Address[] = [];
  for (const a of [current, ...previous]) if (a && !out.some((o) => isAddressEqual(o, a as Address))) out.push(a as Address);
  return out;
}

export function isKnownEscrow(address: string, known: readonly Address[] = knownEscrows()): boolean {
  return known.some((k) => isAddressEqual(k, address as Address));
}

type DealEscrowFields = { escrowAddress: string | null; terms: unknown; termsHash: string };

/** The escrow among `candidates` whose EIP-712 domain reproduces termsHash; null when none does. */
export function escrowForTerms(chainId: number, terms: unknown, termsHash: string, candidates: readonly Address[]): Address | null {
  const t = reviveTerms(terms as Record<string, unknown>);
  for (const c of candidates) if (hashTerms(chainId, c, t).toLowerCase() === termsHash.toLowerCase()) return c;
  return null;
}

/**
 * The escrow a deal was signed against: its recorded address, else the known escrow that matches its termsHash. A row
 * with no signed terms uses ESCROW_ADDRESS. Null when a signed row matches no known escrow (its escrow is missing from
 * ESCROW_PREVIOUS_ADDRESSES) or no escrow is configured.
 */
export function dealEscrowAddress(deal: DealEscrowFields, chainId: number = env.CHAIN_ID, known: readonly Address[] = knownEscrows()): Address | null {
  if (deal.escrowAddress) return deal.escrowAddress as Address;
  if (!deal.termsHash) return known[0] ?? null;
  return escrowForTerms(chainId, deal.terms, deal.termsHash, known);
}

/** As dealEscrowAddress, for code that sends to the escrow: throws when none is configured or the deal's is unknown. */
export function dealEscrow(deal: DealEscrowFields): Address {
  const a = dealEscrowAddress(deal);
  if (!a) throw new Error(env.ESCROW_ADDRESS ? "deal escrow unknown: its termsHash matches neither ESCROW_ADDRESS nor ESCROW_PREVIOUS_ADDRESSES" : "ESCROW_ADDRESS not configured (deploy contracts first)");
  if (!isKnownEscrow(a)) throw new Error(`deal escrow ${a} is neither ESCROW_ADDRESS nor in ESCROW_PREVIOUS_ADDRESSES`);
  return a;
}

/**
 * Records the escrow on deal rows that predate deals.escrow_address. Runs at startup, before the reconciler. A row
 * whose termsHash matches no known escrow is left null and logged: add its escrow to ESCROW_PREVIOUS_ADDRESSES.
 */
export async function backfillDealEscrows(): Promise<{ filled: number; unmatched: string[] }> {
  const known = knownEscrows();
  if (!known.length) return { filled: 0, unmatched: [] };
  const rows = await db.select({ id: schema.deals.id, terms: schema.deals.terms, termsHash: schema.deals.termsHash }).from(schema.deals).where(isNull(schema.deals.escrowAddress));
  const byEscrow = new Map<Address, string[]>();
  const unmatched: string[] = [];
  for (const r of rows) {
    const e = escrowForTerms(env.CHAIN_ID, r.terms, r.termsHash, known);
    if (e) byEscrow.set(e, [...(byEscrow.get(e) ?? []), r.id]);
    else unmatched.push(r.id);
  }
  let filled = 0;
  for (const [escrow, ids] of byEscrow) {
    for (let i = 0; i < ids.length; i += 500) {
      const chunk = ids.slice(i, i + 500);
      const done = await db.update(schema.deals).set({ escrowAddress: escrow }).where(and(inArray(schema.deals.id, chunk), isNull(schema.deals.escrowAddress))).returning({ id: schema.deals.id });
      filled += done.length;
    }
  }
  if (filled) console.log(`[escrows] recorded the escrow on ${filled} earlier deal(s)`);
  if (unmatched.length) console.warn(`[escrows] ${unmatched.length} deal(s) match no known escrow (ESCROW_ADDRESS, ESCROW_PREVIOUS_ADDRESSES): ${unmatched.slice(0, 10).join(", ")}`);
  return { filled, unmatched };
}
