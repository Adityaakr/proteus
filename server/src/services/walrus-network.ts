/**
 * Which Walrus network deal proofs go to, and what one proof costs there. Pure: no env reads, no I/O, so the switch
 * and the arithmetic are unit-tested (test/walrus-network.test.ts).
 *
 * The Walrus network follows the deployment: the Arc mainnet service (CHAIN_ID 5042) writes to Walrus mainnet, the Arc
 * testnet service to Walrus testnet. WALRUS_NETWORK overrides that; an upload relay URL that names the other network
 * is refused rather than silently mixing a mainnet Sui key with a testnet relay (or the reverse).
 */
export type WalrusNetwork = "testnet" | "mainnet";

export interface WalrusNetworkInfo {
  label: string;
  aggregator: string;
  uploadRelay: string;
  /** Upper bound on the relay tip per upload, in MIST. Testnet charges a constant 105 MIST; mainnet 40 MIST per KiB of encoded size. */
  maxTipMist: number;
  /** Storage epochs per blob when WALRUS_EPOCHS is unset: about 5 days on testnet (1-day epochs), about a year on mainnet (14-day epochs). */
  defaultEpochs: number;
  /** Approximate epoch length, for labels and cost notes (the live value is in the Walrus staking object). */
  epochDays: number;
  suiscan: string;
}

export const WALRUS_NETWORKS: Record<WalrusNetwork, WalrusNetworkInfo> = {
  testnet: {
    label: "Walrus testnet",
    aggregator: "https://aggregator.walrus-testnet.walrus.space",
    uploadRelay: "https://upload-relay.testnet.walrus.space",
    maxTipMist: 10_000,
    defaultEpochs: 5,
    epochDays: 1,
    suiscan: "https://suiscan.xyz/testnet",
  },
  mainnet: {
    label: "Walrus mainnet",
    aggregator: "https://aggregator.walrus-mainnet.walrus.space",
    uploadRelay: "https://upload-relay.mainnet.walrus.space",
    // A ~4 KB dossier encodes to about 62 MiB (the per-blob metadata dominates), so the tip is about 2.5M MIST.
    maxTipMist: 10_000_000,
    defaultEpochs: 26,
    epochDays: 14,
    suiscan: "https://suiscan.xyz/mainnet",
  },
};

export interface WalrusSettings {
  network: WalrusNetwork;
  info: WalrusNetworkInfo;
  /** Relay host, or undefined to write slivers to the storage nodes directly (WALRUS_UPLOAD_RELAY=off). */
  uploadRelay: string | undefined;
  maxTipMist: number;
  epochs: number;
}

export interface WalrusEnvInput {
  /** The Arc network this service runs on (from CHAIN_ID). */
  arcNetwork: WalrusNetwork;
  WALRUS_NETWORK?: WalrusNetwork;
  WALRUS_UPLOAD_RELAY?: string;
  WALRUS_EPOCHS?: number;
  WALRUS_MAX_TIP_MIST?: number;
}

/** Resolves the Walrus settings for this service. Throws on a relay that belongs to the other network. */
export function resolveWalrusSettings(input: WalrusEnvInput): WalrusSettings {
  const network = input.WALRUS_NETWORK ?? input.arcNetwork;
  const info = WALRUS_NETWORKS[network];
  const relaySetting = input.WALRUS_UPLOAD_RELAY?.trim() || info.uploadRelay;
  const uploadRelay = relaySetting === "off" ? undefined : relaySetting;
  const other: WalrusNetwork = network === "mainnet" ? "testnet" : "mainnet";
  if (uploadRelay && new RegExp(`[./-]${other}[./-]`, "i").test(uploadRelay)) {
    throw new Error(`WALRUS_UPLOAD_RELAY=${uploadRelay} is a ${other} relay but proofs go to Walrus ${network}. Unset it (the ${network} relay is the default) or set WALRUS_NETWORK.`);
  }
  return { network, info, uploadRelay, maxTipMist: input.WALRUS_MAX_TIP_MIST ?? info.maxTipMist, epochs: input.WALRUS_EPOCHS ?? info.defaultEpochs };
}

/** Network a stored row was written to. Rows from before the switch carry null: every earlier write went to testnet. */
export const rowNetwork = (v: string | null | undefined): WalrusNetwork => (v === "mainnet" ? "mainnet" : "testnet");

export const blobUrlOn = (network: WalrusNetwork, blobId: string) => `${WALRUS_NETWORKS[network].aggregator}/v1/blobs/${blobId}`;
export const suiscanObjectOn = (network: WalrusNetwork, id: string) => `${WALRUS_NETWORKS[network].suiscan}/object/${id}`;

/* ------------------------------------------------------------------ cost of one proof */

const DIGEST_LEN = 32;
const BLOB_ID_LEN = 32;
const MIB = 1024 * 1024;

/**
 * Encoded size of a blob, as @mysten/walrus computes it (RS2 encoding). For a small blob the per-shard metadata
 * (n_shards x 2 digests, stored on every shard) dominates: with 1000 shards that is about 61 MiB whatever the payload.
 */
export function encodedBlobLength(unencoded: number, nShards: number): number {
  const maxFaulty = Math.floor((nShards - 1) / 3);
  const minCorrect = nShards - maxFaulty;
  const primary = minCorrect - maxFaulty;
  const secondary = minCorrect;
  let symbol = Math.floor((Math.max(unencoded, 1) - 1) / (primary * secondary)) + 1;
  if (symbol % 2 === 1) symbol += 1;
  const sliverBytes = (primary + secondary) * symbol * nShards;
  const metadata = nShards * DIGEST_LEN * 2 + BLOB_ID_LEN;
  return nShards * metadata + sliverBytes;
}

export interface WalrusPrices {
  nShards: number;
  /** FROST (1e-9 WAL) per MiB of encoded size per epoch. */
  storagePricePerUnit: bigint;
  /** FROST per MiB of encoded size, once per write. */
  writePricePerUnit: bigint;
}

export interface ProofCostInput {
  bytes: number;
  epochs: number;
  prices: WalrusPrices;
  /** Relay tip: a constant (testnet) or MIST per KiB of encoded size (mainnet); none when writing to nodes directly. */
  tip?: { constMist?: number; perKibMist?: number };
  /** Net SUI gas of the transactions one proof takes, in MIST (computation + storage - rebate). */
  gasMist: bigint;
}

/** WAL (in FROST) and SUI (in MIST) one proof write spends. */
export function proofCost(c: ProofCostInput) {
  const encoded = encodedBlobLength(c.bytes, c.prices.nShards);
  const units = BigInt(Math.ceil(encoded / MIB));
  const storageFrost = units * c.prices.storagePricePerUnit * BigInt(c.epochs);
  const writeFrost = units * c.prices.writePricePerUnit;
  const tipMist = c.tip?.constMist !== undefined ? BigInt(c.tip.constMist) : c.tip?.perKibMist !== undefined ? BigInt(Math.ceil(encoded / 1024)) * BigInt(c.tip.perKibMist) : 0n;
  return { encodedBytes: encoded, storageUnits: Number(units), walFrost: storageFrost + writeFrost, storageFrost, writeFrost, tipMist, gasMist: c.gasMist, suiMist: c.gasMist + tipMist };
}
