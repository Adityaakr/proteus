/**
 * Escrow migration status. Read-only: for ESCROW_ADDRESS and every escrow in ESCROW_PREVIOUS_ADDRESSES (and any other
 * escrow a deal row names), prints the USDC it holds, the deals this database has on it by status, and each open
 * deal's on-chain state. An earlier escrow is drained when no deal on it is Funded with money left or Disputed. An open
 * deal whose escrow cannot be found (its termsHash matches no configured escrow) counts as still running.
 *   npx tsx scripts/escrow-status.ts
 * Exit code 0 always; the last line says "drained" or names what still runs there.
 */
import { sql as dsql } from "drizzle-orm";
import { formatUnits, isAddressEqual, type Address } from "viem";
import { dealEscrowAbi, erc20Abi } from "../src/chain/abi";
import { publicClient, usdcAddress } from "../src/chain/client";
import { dealEscrowAddress, knownEscrows } from "../src/chain/escrows";
import { db, schema, sql } from "../src/db";
import { env } from "../src/env";

const OPEN = ["awaiting_funding", "funding_pending", "funded", "active", "disputed"];
const STATUS = ["None", "Funded", "Disputed", "Closed"];

const rows = await db.select().from(schema.deals);
const escrows = knownEscrows();
for (const d of rows) {
  const e = dealEscrowAddress(d);
  if (e && !escrows.some((x) => isAddressEqual(x, e))) escrows.push(e);
}
if (!escrows.length) throw new Error("ESCROW_ADDRESS is not set");

const usdc = (n: bigint) => formatUnits(n, 6);
let stillRunning = 0;
for (const escrow of escrows) {
  const role = isAddressEqual(escrow, (env.ESCROW_ADDRESS ?? escrow) as Address) ? "current (new deals)" : (env.ESCROW_PREVIOUS_ADDRESSES ?? []).some((p) => isAddressEqual(p as Address, escrow)) ? "earlier (ESCROW_PREVIOUS_ADDRESSES)" : "named by a deal row but not configured";
  const held = (await publicClient.readContract({ address: usdcAddress, abi: erc20Abi, functionName: "balanceOf", args: [escrow] })) as bigint;
  const mine = rows.filter((d) => { const e = dealEscrowAddress(d); return e && isAddressEqual(e, escrow); });
  const byStatus = Object.entries(mine.reduce<Record<string, number>>((m, d) => ((m[d.status] = (m[d.status] ?? 0) + 1), m), {})).map(([k, v]) => `${k} ${v}`).join(", ") || "none";
  console.log(`\n${escrow}  ${role}\n  holds ${usdc(held)} USDC; deals here: ${byStatus}`);
  if (isAddressEqual(escrow, (env.ESCROW_ADDRESS ?? "0x0000000000000000000000000000000000000000") as Address)) continue;
  for (const d of mine.filter((x) => OPEN.includes(x.status))) {
    const [deposit, settled, refunded] = (await publicClient.readContract({ address: escrow, abi: dealEscrowAbi, functionName: "balances", args: [d.dealIdOnchain] })) as readonly [bigint, bigint, bigint, bigint];
    const onchain = (await publicClient.readContract({ address: escrow, abi: dealEscrowAbi, functionName: "getDeal", args: [d.dealIdOnchain] })) as { status: number };
    const left = deposit - settled - refunded;
    // A deal Funded with nothing left is over: the pre-fix escrow cannot close it (refundUnused reverts NothingToRefund).
    const live = (onchain.status === 1 && left > 0n) || onchain.status === 2;
    if (live) stillRunning++;
    console.log(`  ${d.id} db ${d.status}, chain ${STATUS[onchain.status] ?? onchain.status}, remaining ${usdc(left)} USDC${live ? "  <- still settling or refunding here" : ""}`);
  }
}
const unmatched = rows.filter((d) => OPEN.includes(d.status) && !dealEscrowAddress(d));
if (unmatched.length) {
  console.log(`\nno known escrow (add the escrow they were signed on to ESCROW_PREVIOUS_ADDRESSES):`);
  for (const d of unmatched) console.log(`  ${d.id} db ${d.status}`);
}
stillRunning += unmatched.length;
const [{ n } = { n: 0 }] = await db.select({ n: dsql<number>`count(*)::int` }).from(schema.deals).where(dsql`${schema.deals.escrowAddress} is null`);
console.log(`\n${stillRunning ? `${stillRunning} deal(s) still running on earlier escrows: keep them in ESCROW_PREVIOUS_ADDRESSES` : "earlier escrows drained: no Funded deal with money left and no dispute"}${n ? `; ${n} deal row(s) still have no escrow recorded` : ""}`);
await sql.end();
