/**
 * What one deal proof costs on Walrus, from live network state. Read-only: it queries the Walrus system object, the
 * Sui reference gas price and the upload relay's tip config, and sends no transaction.
 *   npx tsx scripts/walrus-cost.ts [network=mainnet] [epochs=<network default>] [proofs=1000]
 *
 * Sizes are the real ones: a deal dossier is about 4 KB and a policy revision about 0.8 KB (measured on testnet blobs
 * linked from the README). For a blob this small the encoded size is dominated by per-shard metadata, so the cost per
 * proof barely depends on the payload.
 *
 * SUI gas per transaction is measured, not guessed: every Morse write on Walrus testnet (register_blob, then
 * certify_blob + add_entry_to_collection) uses 1,000 computation units and about 3.0M MIST of net storage
 * (storage cost minus rebate; checked on 50 testnet transactions, 2026-12-11). Storage is priced the same on both
 * networks; computation scales with the reference gas price, which is read live. A new entry takes two transactions,
 * a revision three (upload register + certify, then publish_direct).
 */
import { SuiGrpcClient } from "@mysten/sui/grpc";
import { WalrusClient } from "@mysten/walrus";
import { proofCost, WALRUS_NETWORKS, type WalrusNetwork } from "../src/services/walrus-network";

const network = (process.argv[2] ?? "mainnet") as WalrusNetwork;
if (!(network in WALRUS_NETWORKS)) throw new Error("network: mainnet or testnet");
const info = WALRUS_NETWORKS[network];
const epochs = Number(process.argv[3] ?? info.defaultEpochs);
const proofs = Number(process.argv[4] ?? 1000);

const COMPUTATION_UNITS_PER_TX = 1000n;
const STORAGE_NET_MIST_PER_TX = 3_000_000n;
/** Gas budget the wallet must hold while a register_blob runs (its gross storage charge before the rebate). */
const PEAK_BUDGET_MIST = 120_000_000n;

const suiClient = new SuiGrpcClient({ network, baseUrl: network === "mainnet" ? "https://fullnode.mainnet.sui.io:443" : "https://fullnode.testnet.sui.io:443" });
const walrus = new WalrusClient({ network, suiClient } as never);
const system = await walrus.systemState();
const staking = await walrus.stakingState();
const rgp = BigInt((await suiClient.getReferenceGasPrice()).referenceGasPrice);
const tipConfig = (await (await fetch(`${info.uploadRelay}/v1/tip-config`)).json()) as { send_tip?: { kind?: { const?: number; linear?: { base: number; encoded_size_mul_per_kib: number } } } };
const kind = tipConfig.send_tip?.kind;
const tip = kind?.const !== undefined ? { constMist: kind.const } : kind?.linear ? { perKibMist: kind.linear.encoded_size_mul_per_kib } : undefined;

const prices = { nShards: Number(system.committee.n_shards), storagePricePerUnit: BigInt(system.storage_price_per_unit_size), writePricePerUnit: BigInt(system.write_price_per_unit_size) };
const perTx = COMPUTATION_UNITS_PER_TX * rgp + STORAGE_NET_MIST_PER_TX;
const epochMs = Number((staking as { epoch_duration?: string | number }).epoch_duration ?? 0);

const fmt = (v: bigint) => (Number(v) / 1e9).toFixed(6);
console.log(`${info.label}: ${prices.nShards} shards, storage ${prices.storagePricePerUnit} FROST/MiB/epoch, write ${prices.writePricePerUnit} FROST/MiB, epoch ${epochMs ? (epochMs / 86_400_000).toFixed(1) : "?"} days, reference gas price ${rgp} MIST, relay tip ${JSON.stringify(kind ?? null)}`);
console.log(`epochs per blob: ${epochs}${epochMs ? ` (about ${Math.round((epochs * epochMs) / 86_400_000)} days)` : ""}`);
const rows = [
  { what: "deal dossier, first write (new entry, 2 txs)", bytes: 4000, txs: 2n },
  { what: "deal dossier, later revision (3 txs)", bytes: 4000, txs: 3n },
  { what: "policy revision, first write (2 txs)", bytes: 800, txs: 2n },
];
for (const r of rows) {
  const c = proofCost({ bytes: r.bytes, epochs, prices, tip, gasMist: perTx * r.txs });
  console.log(`${r.what}: encoded ${(c.encodedBytes / 1048576).toFixed(1)} MiB (${c.storageUnits} units) -> ${fmt(c.walFrost)} WAL (storage ${fmt(c.storageFrost)} + write ${fmt(c.writeFrost)}), ${fmt(c.suiMist)} SUI (gas ${fmt(c.gasMist)} + tip ${fmt(c.tipMist)})`);
}
// A typical deal is written three times (funded, settled, final) and pulls in one policy revision when its product's
// current policy has none yet; budget on the costlier revision shape for every proof to stay on the safe side.
const worst = proofCost({ bytes: 4000, epochs, prices, tip, gasMist: perTx * 3n });
console.log(`budget for ${proofs} proofs: ${fmt(worst.walFrost * BigInt(proofs))} WAL and ${fmt(worst.suiMist * BigInt(proofs) + PEAK_BUDGET_MIST)} SUI (incl. ${fmt(PEAK_BUDGET_MIST)} SUI kept for the gas budget of a register_blob)`);
