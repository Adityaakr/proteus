/**
 * Deal proofs on Walrus (via Morse). The Walrus network follows the deployment (env `walrus`): the Arc testnet service
 * writes to Walrus testnet, the Arc mainnet service to Walrus mainnet. Two public Morse publications per network:
 *  - "proteus-policies": one entry per product; each policy version is a new revision. It carries the salted policy
 *    commitment (the same one every quote and signed Terms point at), the capacity and which rules are in force. The
 *    floor, margin, discount and approval values stay private: publishing them would let any buyer agent read a
 *    seller's limits before negotiating.
 *  - "proteus-deals": one entry per deal, written once the deal is signed by both sides and funded on Arc, with a new
 *    revision whenever a later settlement or refund lands.
 * Walrus content is public, so records hold hashes, rule ids, terms and seller-side data only: no buyer wallet, no
 * buyer signature (it would reveal the wallet), no names, emails, keys or endpoints.
 *
 * Nothing here is on the deal's path. Writes run in a background queue that retries every 30s; a failure is logged on
 * the row and the Verify panel shows "pending". USDC settlement on Arc is untouched.
 */
import { createHash } from "node:crypto";
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import { recoverTypedDataAddress, type Address, type Hex } from "viem";
import { explorerAddress, explorerTx, hashTerms, TERMS_TYPES, domain as termsDomain } from "@proteus/domain";
import { db, schema } from "../db";
import { env, features, walrus } from "../env";
import { HttpError } from "../lib/http";
import { reviveTerms } from "./deals";
import { dealEscrowAddress } from "../chain/escrows";
import { blobUrlOn, rowNetwork, suiscanObjectOn, type WalrusNetwork } from "./walrus-network";

type Morse = typeof import("@arcadiasystems/morse-sdk");
type PolicyRow = typeof schema.policies.$inferSelect;
type DealRow = typeof schema.deals.$inferSelect;

/** The network every new write goes to. Stored rows keep their own (walrusNetwork; null means testnet). */
const NETWORK: WalrusNetwork = walrus.network;
const CONTENT_TYPE = "application/json";

/* ------------------------------------------------------------------ canonical JSON + hashes */

/** Stable JSON: sorted keys, bigints as strings. The dossier hash is sha256 over exactly these bytes. */
export function canonicalJson(v: unknown): string {
  const norm = (x: unknown): unknown => {
    if (typeof x === "bigint") return x.toString();
    if (Array.isArray(x)) return x.map(norm);
    if (x && typeof x === "object" && !(x instanceof Date)) return Object.fromEntries(Object.keys(x as object).sort().map((k) => [k, norm((x as Record<string, unknown>)[k])]));
    if (x instanceof Date) return x.toISOString();
    return x;
  };
  return JSON.stringify(norm(v));
}
const sha256 = (s: string) => `0x${createHash("sha256").update(s).digest("hex")}`;

/* ------------------------------------------------------------------ Morse clients (lazy) */

interface Clients {
  m: Morse;
  config: ReturnType<Morse["morseConfig"]>;
  adapter: InstanceType<Morse["KeypairAdapter"]>;
  writer: InstanceType<Morse["DefaultWalrusWriteAdapter"]>;
}
let clients: Promise<Clients> | null = null;
function morse(): Promise<Clients> {
  if (!env.WALRUS_SUI_PRIVATE_KEY) throw new Error("WALRUS_SUI_PRIVATE_KEY is not set");
  clients ??= (async () => {
    const m = await import("@arcadiasystems/morse-sdk");
    const { SuiGrpcClient } = await import("@mysten/sui/grpc");
    const { Ed25519Keypair } = await import("@mysten/sui/keypairs/ed25519");
    const config = m.morseConfig({ network: NETWORK });
    const client = new SuiGrpcClient({ network: NETWORK, baseUrl: config.rpcUrl });
    const keypair = Ed25519Keypair.fromSecretKey(env.WALRUS_SUI_PRIVATE_KEY!);
    const adapter = m.KeypairAdapter.fromSecretKey(env.WALRUS_SUI_PRIVATE_KEY!, client);
    // Upload through the Walrus upload relay of this network (one HTTP upload; tip 105 MIST on testnet, 40 MIST per KiB
    // of encoded size on mainnet, about 2.6M MIST per proof): writing slivers to every storage node directly fails
    // often. WALRUS_UPLOAD_RELAY="off" writes to the nodes instead.
    const relay = walrus.uploadRelay ? { host: walrus.uploadRelay, sendTip: { max: walrus.maxTipMist } } : undefined;
    const writer = m.DefaultWalrusWriteAdapter.fromConfig({ network: NETWORK, suiClient: client, ...(relay ? { uploadRelay: relay } : {}) } as never, keypair);
    return { m, config, adapter, writer };
  })();
  clients.catch(() => (clients = null));
  return clients;
}

export async function walrusAddress(): Promise<string | null> {
  if (!features.walrus) return null;
  return (await morse()).adapter.address;
}

/**
 * Row key of a publication in walrus_publications: the bare name on testnet (rows from before the network switch keep
 * working), "<name>@<network>" elsewhere. The Morse publication itself is named the same on every network.
 */
export const pubKey = (name: string, network: WalrusNetwork) => (network === "testnet" ? name : `${name}@${network}`);

/** The publication (and its one collection) for a record kind on this network; created on Sui the first time it is needed. */
async function publication(name: "proteus-policies" | "proteus-deals") {
  const key = pubKey(name, NETWORK);
  const [row] = await db.select().from(schema.walrusPublications).where(eq(schema.walrusPublications.name, key));
  if (row) {
    if (row.network !== NETWORK) throw new Error(`walrus_publications row ${key} is on ${row.network}, not ${NETWORK}`);
    return row;
  }
  const { m, config, adapter } = await morse();
  const slug = `${name}-${Date.now().toString(36)}`; // slugs are global on the network
  const created = await m.createPublication(adapter, config, { name, slug });
  const collection = name === "proteus-policies" ? "policies" : "deals";
  await m.createCollection(adapter, config, { publicationId: created.publicationId, publisherCapId: created.publisherCapId, name: collection, storageMode: m.StorageMode.Blob });
  const values = { name: key, network: NETWORK, slug, publicationId: created.publicationId, publisherCapId: created.publisherCapId, ownerCapId: created.ownerCapId, collection };
  await db.insert(schema.walrusPublications).values(values).onConflictDoNothing();
  console.log(`[walrus] created publication ${name} on ${NETWORK} ${created.publicationId}`);
  const [fresh] = await db.select().from(schema.walrusPublications).where(eq(schema.walrusPublications.name, key));
  return fresh!;
}

/** New entry (entryId null) or a new public revision of an existing one. */
async function writeRecord(pubName: "proteus-policies" | "proteus-deals", entryName: string, entryId: number | null, record: unknown) {
  const { m, config, adapter, writer } = await morse();
  const pub = await publication(pubName);
  const bytes = new TextEncoder().encode(canonicalJson(record));
  // Morse requires deletable blobs (entry::EBlobNotDeletable). The blob id is the content hash either way.
  const upload = { epochs: walrus.epochs, deletable: true };
  const base = { publicationId: pub.publicationId as never, publisherCapId: pub.publisherCapId as never, collectionName: pub.collection, contentType: CONTENT_TYPE };
  if (entryId === null) {
    const r = await m.addEntryFromBytes(adapter, config, { ...base, walrus: writer, name: entryName, bytes, upload });
    return { entryId: r.entryId, revisionId: r.revisionId, blobId: String(r.blobId) };
  }
  const blob = await writer.uploadBlob(bytes, upload);
  const r = await m.publishDirect(adapter, config, { ...base, entryId, blobObjectId: blob.blobObjectId });
  return { entryId, revisionId: r.revisionId, blobId: String(blob.blobId) };
}

/** The error and its causes (Morse wraps the Sui failure in UncertifiedBlobError.cause). */
const errText = (e: unknown) => {
  const parts: string[] = [];
  for (let x: unknown = e, i = 0; x && i < 4; x = (x as { cause?: unknown }).cause, i++) parts.push(String((x as Error).message ?? x));
  return parts.join(" <- ").slice(0, 600);
};

/* ------------------------------------------------------------------ policy revisions */

async function syncPolicy(row: PolicyRow) {
  const { ensurePolicyCommit } = await import("./policy-commit");
  const [product] = await db.select().from(schema.products).where(eq(schema.products.id, row.productId));
  const [org] = await db.select().from(schema.orgs).where(eq(schema.orgs.id, row.orgId));
  if (!product || !org) return;
  const commit = await ensurePolicyCommit(row, product.slug);
  const [cost] = await db.select().from(schema.costModels).where(eq(schema.costModels.productId, row.productId)).orderBy(desc(schema.costModels.version)).limit(1);
  // The product's Walrus entry: the one an earlier version of this product's policy already wrote to.
  const [prev] = await db
    .select({ entryId: schema.policies.walrusEntryId, version: schema.policies.version, blobId: schema.policies.walrusBlobId, network: schema.policies.walrusNetwork })
    .from(schema.policies)
    .where(and(eq(schema.policies.productId, row.productId), isNotNull(schema.policies.walrusEntryId)))
    .orderBy(desc(schema.policies.version))
    .limit(1);
  const record = {
    schema: "proteus.policy-revision/v1",
    network: { walrus: NETWORK, arc: features.network, arcChainId: env.CHAIN_ID },
    seller: org.slug,
    product: product.slug,
    productIdHash: commit.productId,
    version: row.version,
    // Salted keccak commitment over every limit (domain policyCommitment). Quotes and the signed Terms point at it.
    policyCommit: commit.commit,
    rulesInForce: [
      { rule: "PRICE_FLOOR", active: Boolean(cost?.floorUnitPrice || cost?.floorUnitPriceInr), value: "private" },
      { rule: "MIN_MARGIN", active: true, value: "private" },
      { rule: "MAX_DISCOUNT", active: true, value: "private" },
      { rule: "APPROVAL_THRESHOLD", active: true, value: "private" },
      { rule: "PREPAID_MINIMUM", active: row.prepaidMinimum > 0n, value: "private" },
      { rule: "CAPACITY", active: true, value: row.availableCapacityUnits.toString() },
      { rule: "QUOTE_TTL", active: true, value: `${row.quoteTtlSeconds}s` },
    ],
    previous: prev && prev.version < row.version ? { version: prev.version, blobId: prev.blobId, walrus: rowNetwork(prev.network) } : null,
    savedAt: row.createdAt.toISOString(),
  };
  // An entry lives in one network's publication: after a network switch the product starts a new entry there, and
  // `previous` still names the last blob on the old network.
  const entryId = prev && rowNetwork(prev.network) === NETWORK ? prev.entryId : null;
  const r = await writeRecord("proteus-policies", `policy-${product.slug}`.slice(0, 120), entryId, record);
  await db.update(schema.policies).set({ walrusEntryId: r.entryId, walrusRevisionId: r.revisionId, walrusBlobId: r.blobId, walrusNetwork: NETWORK, walrusError: null }).where(eq(schema.policies.id, row.id));
  console.log(`[walrus] policy ${product.slug} v${row.version} → ${NETWORK} entry ${r.entryId} rev ${r.revisionId} blob ${r.blobId}`);
}

/* ------------------------------------------------------------------ deal dossiers */

/** The policy version a deal was signed under: the one whose commitment its public terms carry. */
async function dealPolicy(deal: DealRow): Promise<PolicyRow | undefined> {
  const commit = (deal.publicTerms as { policy?: { commitment?: string } }).policy?.commitment;
  if (commit) {
    const [p] = await db.select().from(schema.policies).where(and(eq(schema.policies.productId, deal.productId), eq(schema.policies.policyCommit, commit)));
    if (p) return p;
  }
  const [p] = await db.select().from(schema.policies).where(and(eq(schema.policies.productId, deal.productId), lte(schema.policies.createdAt, deal.createdAt))).orderBy(desc(schema.policies.version)).limit(1);
  return p;
}

/**
 * Rule ids that name a seller's private limit. Buyers never see them (see test/public-fields), since knowing which
 * limit a counter hit helps search for its value; the public trace says SELLER_LIMIT instead.
 */
const PRIVATE_RULE = /MARGIN_FLOOR_BPS|MAX_DISCOUNT_BPS|APPROVAL_THRESHOLD|PREPAID_MINIMUM|FLOOR_PRICE|NON_POSITIVE_CONTRIBUTION/;
const publicRules = (ids: string[]) => [...new Set(ids.map((r) => (PRIVATE_RULE.test(r) ? "SELLER_LIMIT" : r)))];

/** Per policy-engine step of the negotiation: which rules fired and whether the step was allowed or blocked. */
async function decisionTrace(negotiationId: string) {
  const rows = await db.select().from(schema.decisions).where(eq(schema.decisions.negotiationId, negotiationId)).orderBy(asc(schema.decisions.createdAt));
  return rows.map((d, i) => {
    const rules = publicRules((d.ruleIds as string[]) ?? []);
    let outcome: string;
    let offers: { allowed: number; blocked: number } | undefined;
    if (d.kind === "candidates") {
      const m = /Generated (\d+) offer\(s\), rejected (\d+)/.exec(d.summary);
      offers = m ? { allowed: Number(m[1]), blocked: Number(m[2]) } : undefined;
      outcome = offers && offers.allowed === 0 ? "blocked" : "allowed";
    } else if (d.kind === "counter" || d.kind === "concession") {
      // The buyer's price is "allowed" only when the engine accepted it; countered, held, final or rejected means the
      // policy blocked that price and the agent answered with its own.
      const m = /:\s*([a-z_]+)/.exec(d.summary);
      outcome = m?.[1] === "accepted" ? "allowed" : "blocked";
    }
    else if (d.kind === "injection_blocked") outcome = "blocked";
    else if (d.kind === "approval") outcome = /declined/.test(d.summary) ? "blocked" : /approved/.test(d.summary) ? "allowed" : "approval_required";
    else outcome = "allowed";
    return { step: i + 1, kind: d.kind, rules, outcome, ...(offers ? { offers } : {}), explanation: d.publicExplanation, at: d.createdAt.toISOString() };
  });
}

/** Terms as published: the buyer wallet is redacted (re-check fills it back in from the deal row, server side). */
function publishedTerms(deal: DealRow) {
  const t = { ...(deal.terms as Record<string, unknown>) };
  t.buyer = "redacted";
  return t;
}

async function lastTx(deal: DealRow): Promise<{ kind: string; txHash: string } | null> {
  if (deal.refundTxHash) return { kind: "refund", txHash: deal.refundTxHash };
  const [settle] = await db
    .select({ txHash: schema.chainTxs.txHash })
    .from(schema.chainTxs)
    .where(and(eq(schema.chainTxs.dealId, deal.id), eq(schema.chainTxs.kind, "settle"), eq(schema.chainTxs.status, "confirmed")))
    .orderBy(desc(schema.chainTxs.createdAt))
    .limit(1);
  if (settle) return { kind: "settle", txHash: settle.txHash };
  return deal.fundingTxHash ? { kind: "fund", txHash: deal.fundingTxHash } : null;
}

async function syncDeal(deal: DealRow) {
  const escrow = dealEscrowAddress(deal);
  if (!escrow) throw new Error("the deal's escrow is not configured (its termsHash matches neither ESCROW_ADDRESS nor ESCROW_PREVIOUS_ADDRESSES)");
  const policy = await dealPolicy(deal);
  // The dossier points at a policy revision published on the same network.
  if (policy && (!policy.walrusBlobId || rowNetwork(policy.walrusNetwork) !== NETWORK)) await syncPolicy(policy);
  const pol = policy ? (await db.select().from(schema.policies).where(eq(schema.policies.id, policy.id)))[0] : undefined;
  const [product] = await db.select({ slug: schema.products.slug }).from(schema.products).where(eq(schema.products.id, deal.productId));
  const [org] = await db.select({ slug: schema.orgs.slug }).from(schema.orgs).where(eq(schema.orgs.id, deal.orgId));
  const latest = await lastTx(deal);
  const settles = await db.select({ txHash: schema.chainTxs.txHash, status: schema.chainTxs.status }).from(schema.chainTxs).where(and(eq(schema.chainTxs.dealId, deal.id), eq(schema.chainTxs.kind, "settle")));
  const terms = publishedTerms(deal);
  const final = deal.status === "closed" || Boolean(deal.refundTxHash);
  const record = {
    schema: "proteus.deal-dossier/v1",
    network: { walrus: NETWORK, arc: features.network, arcChainId: env.CHAIN_ID },
    stage: final ? "final" : latest?.kind === "settle" ? "settled" : "funded",
    deal: { id: deal.publicId, onchainId: deal.dealIdOnchain.toString(), seller: org?.slug ?? null, product: product?.slug ?? null, signedAt: deal.createdAt.toISOString() },
    policyRevision: pol?.walrusBlobId ? { version: pol.version, policyCommit: pol.policyCommit, entryId: pol.walrusEntryId, revisionId: pol.walrusRevisionId, blobId: pol.walrusBlobId, walrus: rowNetwork(pol.walrusNetwork) } : null,
    terms,
    publicTerms: deal.publicTerms,
    termsHash: deal.termsHash,
    termsHashScheme: "EIP-712 Terms (domain ProteusDealEscrow, chainId, escrow); terms.buyer redacted here",
    decisionTrace: await decisionTrace(deal.negotiationId),
    signatures: {
      seller: deal.sellerSignature,
      sellerSigner: deal.sellerAddress,
      // The buyer's signature would reveal the buyer's wallet, so only its hash is public.
      buyerSignatureSha256: sha256(deal.buyerSignature),
    },
    escrow: { contract: escrow, fundingTx: deal.fundingTxHash, fundedAt: deal.fundedAt?.toISOString() ?? null },
    metering: {
      acceptedUnits: deal.acceptedUnits.toString(),
      acceptedAmountMicroUsdc: deal.acceptedAmount.toString(),
      depositMicroUsdc: deal.deposit.toString(),
      settledMicroUsdc: deal.settled.toString(),
      refundedMicroUsdc: deal.refunded.toString(),
      settlementTxs: settles.filter((s) => s.status === "confirmed").map((s) => s.txHash),
    },
    finalTx: final && latest ? latest : null,
    latestTx: latest,
    previousBlobId: deal.walrusBlobId ?? null,
    ...(deal.walrusBlobId && rowNetwork(deal.walrusNetwork) !== NETWORK ? { previousWalrus: rowNetwork(deal.walrusNetwork) } : {}),
    writtenAt: new Date().toISOString(),
  };
  // Same rule as policies: a dossier first written on another network starts a new entry on this one.
  const entryId = deal.walrusEntryId != null && rowNetwork(deal.walrusNetwork) === NETWORK ? deal.walrusEntryId : null;
  const r = await writeRecord("proteus-deals", `deal-${deal.publicId}`, entryId, record);
  await db
    .update(schema.deals)
    .set({ walrusEntryId: r.entryId, walrusRevisionId: r.revisionId, walrusBlobId: r.blobId, walrusNetwork: NETWORK, walrusCoveredTx: latest?.txHash ?? null, walrusError: null, walrusUpdatedAt: new Date() })
    .where(eq(schema.deals.id, deal.id));
  console.log(`[walrus] deal ${deal.publicId} (${record.stage}) → ${NETWORK} entry ${r.entryId} rev ${r.revisionId} blob ${r.blobId}`);
}

/* ------------------------------------------------------------------ background queue */

let running: Promise<void> | null = null;
let again = false;

/** Ask the queue to run now (after a policy save, a signature or a chain event). Never throws. */
export function kickWalrus() {
  if (!features.walrus) return;
  if (running) {
    again = true;
    return;
  }
  running = walrusSweepOnce()
    .catch((e) => console.error("[walrus] sweep", errText(e)))
    .finally(() => {
      running = null;
      if (again) {
        again = false;
        kickWalrus();
      }
    });
}

export function startWalrusProofs() {
  if (!features.walrus) return;
  setTimeout(kickWalrus, 10_000);
  setInterval(kickWalrus, 30_000);
}

export async function walrusSweepOnce() {
  // Policies: the newest version of each product with a deal or saved since this feature shipped.
  // Only recent saves are backfilled here (a deal pulls in its own policy version whenever it is older).
  const since = new Date(Date.now() - env.WALRUS_BACKFILL_HOURS * 3600_000);
  const pols = await db
    .select()
    .from(schema.policies)
    .where(and(isNull(schema.policies.walrusBlobId), gt(schema.policies.createdAt, since)))
    .orderBy(desc(schema.policies.createdAt))
    .limit(10);
  const latestByProduct = new Map<string, PolicyRow>();
  for (const p of pols) latestByProduct.set(p.productId, p);
  for (const p of latestByProduct.values()) {
    const [newer] = await db.select({ v: schema.policies.version }).from(schema.policies).where(and(eq(schema.policies.productId, p.productId), sql`${schema.policies.version} > ${p.version}`)).limit(1);
    if (newer) continue; // superseded before it was published; the newer version carries the chain
    try {
      await syncPolicy(p);
    } catch (e) {
      await db.update(schema.policies).set({ walrusError: errText(e) }).where(eq(schema.policies.id, p.id));
      console.warn(`[walrus] policy ${p.id}`, errText(e));
    }
  }
  // Deals: funded on Arc and not yet written, or with a newer Arc tx than the dossier covers.
  const deals = await db
    .select()
    .from(schema.deals)
    .where(and(isNotNull(schema.deals.fundingTxHash), inArray(schema.deals.status, ["funding_pending", "funded", "active", "closed", "disputed"])))
    .orderBy(desc(schema.deals.updatedAt))
    .limit(50);
  for (const d of deals) {
    if (d.status === "funding_pending") continue; // wait for the reconciler to see the funding event
    const latest = await lastTx(d);
    if (d.walrusBlobId && d.walrusCoveredTx === (latest?.txHash ?? null)) continue;
    if (!d.walrusBlobId && d.createdAt.getTime() < Date.now() - env.WALRUS_BACKFILL_HOURS * 3600_000) continue; // no backfill of old deals
    try {
      await syncDeal(d);
    } catch (e) {
      await db.update(schema.deals).set({ walrusError: errText(e), walrusUpdatedAt: new Date() }).where(eq(schema.deals.id, d.id));
      console.warn(`[walrus] deal ${d.publicId}`, errText(e));
    }
  }
}

/* ------------------------------------------------------------------ views + re-check */

const WALRUS_LABEL: Record<WalrusNetwork, string> = { testnet: "Walrus testnet", mainnet: "Walrus mainnet" };

/** A deal by its public record id (404 otherwise). */
export async function dealOrNotFound(publicId: string): Promise<DealRow> {
  const [deal] = await db.select().from(schema.deals).where(eq(schema.deals.publicId, publicId));
  if (!deal) throw new HttpError(404, "record not found");
  return deal;
}

/** The proof view for anyone holding the public record link: the same public data, no internal ids. */
export async function publicProof(deal: DealRow) {
  return dealProofView(deal);
}

export async function dealProofView(deal: DealRow) {
  const policy = await dealPolicy(deal);
  // A stored dossier is shown on the network it was written to; a pending one on the network it will be written to.
  const network = deal.walrusBlobId ? rowNetwork(deal.walrusNetwork) : NETWORK;
  const [pub] = await db.select().from(schema.walrusPublications).where(eq(schema.walrusPublications.name, pubKey("proteus-deals", network)));
  const escrow = dealEscrowAddress(deal);
  const policyNetwork = rowNetwork(policy?.walrusNetwork);
  return {
    enabled: features.walrus,
    network,
    networkLabel: WALRUS_LABEL[network],
    status: deal.walrusBlobId ? "stored" : deal.fundingTxHash ? "pending" : "awaiting_funding",
    lastError: deal.walrusBlobId ? null : deal.walrusError ? "Walrus write failed; retrying in the background." : null,
    dossier: deal.walrusBlobId
      ? { network, entryId: deal.walrusEntryId, revisionId: deal.walrusRevisionId, blobId: deal.walrusBlobId, url: blobUrlOn(network, deal.walrusBlobId), publicationId: pub?.publicationId ?? null, publicationUrl: pub ? suiscanObjectOn(network, pub.publicationId) : null, updatedAt: deal.walrusUpdatedAt }
      : null,
    policy: policy
      ? { network: policy.walrusBlobId ? policyNetwork : null, version: policy.version, policyCommit: policy.policyCommit, entryId: policy.walrusEntryId, revisionId: policy.walrusRevisionId, blobId: policy.walrusBlobId, url: policy.walrusBlobId ? blobUrlOn(policyNetwork, policy.walrusBlobId) : null }
      : null,
    arc: { escrow, escrowUrl: escrow ? explorerAddress(escrow) : null, fundingTx: deal.fundingTxHash, fundingTxUrl: deal.fundingTxHash ? explorerTx(deal.fundingTxHash) : null, latestTx: deal.walrusCoveredTx, latestTxUrl: deal.walrusCoveredTx ? explorerTx(deal.walrusCoveredTx) : null },
    termsHash: deal.termsHash,
  };
}

/**
 * Re-check: fetch the dossier from a Walrus aggregator, recompute the EIP-712 terms hash from the terms it holds (the
 * redacted buyer filled back in from the deal row) and compare it with the hash in the blob and the one both parties
 * signed. Also recovers the seller signature over that hash.
 */
export async function recheckDeal(deal: DealRow) {
  if (!deal.walrusBlobId) throw new HttpError(409, "no Walrus dossier for this deal yet");
  const url = blobUrlOn(rowNetwork(deal.walrusNetwork), deal.walrusBlobId);
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new HttpError(502, `Walrus aggregator answered ${res.status}`);
  const raw = await res.text();
  const blob = JSON.parse(raw) as { termsHash: string; terms: Record<string, unknown>; signatures: { seller: Hex; sellerSigner: Address }; escrow: { contract: Address | null } };
  const terms = reviveTerms({ ...blob.terms, buyer: deal.buyerAddress });
  const escrow = blob.escrow.contract ?? dealEscrowAddress(deal);
  if (!escrow) throw new HttpError(409, "The dossier names no escrow contract and this deal's escrow is not configured here, so its terms hash cannot be recomputed.");
  const recomputed = hashTerms(env.CHAIN_ID, escrow, terms);
  const sellerRecovered = await recoverTypedDataAddress({ domain: termsDomain(env.CHAIN_ID, escrow), types: TERMS_TYPES, primaryType: "Terms", message: terms, signature: blob.signatures.seller }).catch(() => null);
  const checks = {
    blobTermsHash: blob.termsHash,
    recomputedTermsHash: recomputed,
    signedTermsHash: deal.termsHash,
    termsHashMatches: recomputed.toLowerCase() === blob.termsHash.toLowerCase() && recomputed.toLowerCase() === deal.termsHash.toLowerCase(),
    sellerSignatureValid: Boolean(sellerRecovered && sellerRecovered.toLowerCase() === blob.signatures.sellerSigner.toLowerCase()),
    blobSha256: sha256(raw),
    bytes: raw.length,
  };
  return { ok: checks.termsHashMatches && checks.sellerSignatureValid, blobId: deal.walrusBlobId, url, checkedAt: new Date().toISOString(), ...checks };
}

/** For scripts/tests: counts of what is still waiting to be written. */
export async function walrusBacklog() {
  const [p] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.policies).where(and(isNull(schema.policies.walrusBlobId), isNotNull(schema.policies.walrusError)));
  const [d] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.deals).where(or(and(isNotNull(schema.deals.fundingTxHash), isNull(schema.deals.walrusBlobId)), isNotNull(schema.deals.walrusError)));
  return { policiesFailing: p?.n ?? 0, dealsPending: d?.n ?? 0 };
}
