import { and, desc, eq, isNull, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { verifyMessage, type Address, type Hex } from "viem";
import { formatUsd, toMicro, pluralUnit, type ProductKnowledge } from "@proteus/domain";
import { ensureOrgSigner } from "../chain/signer";
import { erc20Abi } from "../chain/abi";
import { publicClient, usdcAddress } from "../chain/client";
import { db, schema } from "../db";
import { env, features } from "../env";
import { encryptSecret } from "../lib/crypto";
import { HttpError, bigintsToStrings } from "../lib/http";
import { id, publicId } from "../lib/ids";
import { loadProductById, publicProduct } from "./catalog";
import { sellerCard, sellerStats, validateBrand, type Brand } from "./brand";
import { listDeals } from "./deals";
import { scanLimit, searchRows } from "./list-search";
import { listNegotiations } from "./negotiation";
import { defaultPayments, paymentsOf, type Region } from "./payments/methods";
import type { OrgCurrency } from "../db/schema";

const LINK_NONCES = new Map<string, { nonce: string; expires: number }>();

export function linkMessage(address: string, nonce: string) {
  return `PROTEUS wallet link\naddress: ${address.toLowerCase()}\nnonce: ${nonce}`;
}

export function issueLinkNonce(userId: string) {
  const nonce = id("n", 16);
  LINK_NONCES.set(userId, { nonce, expires: Date.now() + 10 * 60_000 });
  return nonce;
}

export async function linkWallet(userId: string, address: Address, kind: "embedded" | "external", nonce: string, signature: Hex) {
  const n = LINK_NONCES.get(userId);
  if (!n || n.nonce !== nonce || n.expires < Date.now()) throw new HttpError(400, "link nonce missing or expired; request a new one");
  // Accept the message built with either the checksummed or the lower-cased address.
  const candidates = Array.from(new Set([linkMessage(address, nonce), `PROTEUS wallet link\naddress: ${address}\nnonce: ${nonce}`]));
  let ok = false;
  for (const message of candidates) if (await verifyMessage({ address, message, signature })) ok = true;
  if (!ok) throw new HttpError(400, "signature does not prove control of that address");
  LINK_NONCES.delete(userId);
  await insertWalletLink(userId, address, kind, signature);
  return meView(userId);
}

/** Records a wallet as the user's once control has been proven by any signature the caller verified. */
export async function insertWalletLink(userId: string, address: Address, kind: "embedded" | "external", proof: Hex) {
  const existing = await db.select().from(schema.walletLinks).where(eq(schema.walletLinks.userId, userId));
  // The first wallet linked becomes the active one; later links never change the choice. The client sets
  // the active wallet explicitly (PATCH /me/wallets/primary): the wallet the person signed in with by default.
  const primary = existing.length === 0;
  const already = existing.find((w) => w.address === address.toLowerCase());
  await db
    .insert(schema.walletLinks)
    .values({ id: id("wl"), userId, address: address.toLowerCase(), kind, primary, proof })
    .onConflictDoUpdate({ target: [schema.walletLinks.userId, schema.walletLinks.address], set: { kind, proof, primary: already?.primary ?? primary } });
  await linkOrgPayee(userId);
}

/** Makes one of the user's linked wallets the active one: balances, funding, payouts and signatures use it. */
export async function setPrimaryWallet(userId: string, address: Address) {
  const addr = address.toLowerCase();
  const rows = await db.select().from(schema.walletLinks).where(eq(schema.walletLinks.userId, userId));
  if (!rows.some((w) => w.address === addr)) throw new HttpError(404, "that wallet is not linked to this account");
  await db.update(schema.walletLinks).set({ primary: false }).where(eq(schema.walletLinks.userId, userId));
  await db.update(schema.walletLinks).set({ primary: true }).where(and(eq(schema.walletLinks.userId, userId), eq(schema.walletLinks.address, addr)));
  await linkOrgPayee(userId);
  return meView(userId);
}

/** An owner's business that takes USDC but has no payout wallet yet gets the owner's primary wallet as it. */
async function linkOrgPayee(userId: string) {
  const org = await userOrg(userId);
  if (!org || org.role !== "owner" || org.payeeAddress || !paymentsOf(org).usdc.enabled) return;
  const payee = (await userWallets(userId)).find((w) => w.primary)?.address;
  if (!payee) return;
  await db.update(schema.orgs).set({ payeeAddress: payee, ...(org.ownerAddress ? {} : { ownerAddress: payee }) }).where(and(eq(schema.orgs.id, org.id), isNull(schema.orgs.payeeAddress)));
}

export async function userWallets(userId: string) {
  return db.select().from(schema.walletLinks).where(eq(schema.walletLinks.userId, userId)).orderBy(desc(schema.walletLinks.primary), desc(schema.walletLinks.createdAt));
}

export async function userOrg(userId: string) {
  const [m] = await db.select().from(schema.memberships).where(eq(schema.memberships.userId, userId));
  if (!m) return undefined;
  const [org] = await db.select().from(schema.orgs).where(eq(schema.orgs.id, m.orgId));
  return org ? { ...org, role: m.role } : undefined;
}

export async function meView(userId: string) {
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, userId));
  if (!u) throw new HttpError(404, "user not found");
  const wallets = await userWallets(userId);
  const org = await userOrg(userId);
  return {
    userId: u.id,
    mode: (u.mode as "buy" | "sell" | null) ?? null,
    email: u.email,
    access: features.inviteGate ? Boolean(u.accessGrantedAt) : true,
    wallets: wallets.map((w) => ({ address: w.address, kind: w.kind, primary: w.primary })),
    org: org ? { id: org.id, slug: org.slug, name: org.name, label: org.label, role: org.role, payee: org.payeeAddress, payments: paymentsOf(org), brand: (org.brand as Brand | null) ?? {} } : undefined,
    labels: { network: features.network, note: features.network === "testnet" ? "Arc testnet. Testnet USDC has no value." : "Arc mainnet. Real USDC." },
  };
}

export async function walletView(userId: string) {
  const wallets = await userWallets(userId);
  const primary = wallets.find((w) => w.primary) ?? wallets[0];
  if (!primary) return { address: null, usdc: "0", native: "0", faucetUrl: features.network === "testnet" ? "https://faucet.circle.com" : null, chainId: env.CHAIN_ID, explorerUrl: null };
  const address = primary.address as Address;
  const [usdc, native] = await Promise.all([
    publicClient.readContract({ address: usdcAddress, abi: erc20Abi, functionName: "balanceOf", args: [address] }) as Promise<bigint>,
    publicClient.getBalance({ address }),
  ]);
  return { address, usdc, usdcUsd: formatUsd(usdc), native: native.toString(), faucetUrl: features.network === "testnet" ? "https://faucet.circle.com" : null, chainId: env.CHAIN_ID, explorerUrl: `https://explorer.testnet.arc.io/address/${address}`, labels: { network: features.network } };
}

/**
 * Wallet links are stored lowercase while negotiations, deals and payments keep the address as it was signed or
 * seen onchain (checksum case). Every "mine" query therefore compares case-insensitively; an exact match would hide
 * a deal the moment its buyer address was written in a different case.
 */
function addressIn(col: AnyPgColumn, wallets: string[]): SQL {
  if (!wallets.length) return sql`false`;
  return sql`lower(${col}) in (${sql.join(wallets.map((w) => sql`${w.toLowerCase()}`), sql`, `)})`;
}

/** The buyer's negotiations, newest first: the newest 100, or with `q` the newest 100 matching it (see list-search). */
export async function myNegotiations(userId: string, q?: string) {
  const wallets = (await userWallets(userId)).map((w) => w.address);
  const rows = await db.select().from(schema.negotiations).where(addressIn(schema.negotiations.buyerAddress, wallets)).orderBy(desc(schema.negotiations.updatedAt)).limit(scanLimit(q, 100));
  const load = productLoader();
  const out = [];
  for (const n of rows) {
    const lp = await load(n.productId);
    const cands = (n.candidates as Record<string, unknown>[]) ?? [];
    out.push({ id: n.id, publicId: n.publicId, status: n.status, sellerSlug: lp.org.slug, sellerName: lp.org.name, sellerLabel: lp.org.label, sellerBrand: (lp.org.brand as Brand | null) ?? {}, productSlug: lp.product.slug, productName: lp.product.name, offers: cands.filter((c) => c.status !== "rejected").length, updatedAt: n.updatedAt, createdAt: n.createdAt });
  }
  return searchRows(out, q, 100, (n) => [n.publicId, n.status, n.sellerName, n.sellerSlug, n.productName, n.productSlug]);
}

/** The buyer's deals, newest first: the newest 100, or with `q` the newest 100 matching it (see list-search). */
export async function myDeals(userId: string, q?: string) {
  const wallets = (await userWallets(userId)).map((w) => w.address);
  const rows = await db.select().from(schema.deals).where(addressIn(schema.deals.buyerAddress, wallets)).orderBy(desc(schema.deals.createdAt)).limit(scanLimit(q, 100));
  const load = productLoader();
  const out = [];
  for (const d of rows) {
    const lp = await load(d.productId);
    out.push({ id: d.id, publicId: d.publicId, status: d.status, sellerName: lp.org.name, sellerSlug: lp.org.slug, sellerBrand: (lp.org.brand as Brand | null) ?? {}, productName: lp.product.name, deposit: d.deposit, settled: d.settled, refunded: d.refunded, remaining: d.deposit - d.settled - d.refunded, balancesSource: d.balancesSource, createdAt: d.createdAt });
  }
  return searchRows(out, q, 100, (d) => [d.publicId, d.status, d.sellerName, d.sellerSlug, d.productName]);
}

/** loadProductById, once per product for one list. */
function productLoader() {
  const seen = new Map<string, ReturnType<typeof loadProductById>>();
  return (id: string) => {
    let p = seen.get(id);
    if (!p) seen.set(id, (p = loadProductById(id)));
    return p;
  };
}

export async function myActivity(userId: string) {
  const wallets = (await userWallets(userId)).map((w) => w.address);
  const negotiations = await myNegotiations(userId);
  const deals = await myDeals(userId);
  const ppc = await db.select().from(schema.payPerCallPayments).where(and(addressIn(schema.payPerCallPayments.payer, wallets), eq(schema.payPerCallPayments.status, "settled")));
  const org = await userOrg(userId);
  const sell = org ? { negotiations: (await listNegotiations(org.id)).length, deals: await listDeals(org.id) } : undefined;
  return { negotiations, deals, payPerCall: { calls: ppc.length, spent: ppc.reduce((s, p) => s + p.amount, 0n) }, sell: sell ? { negotiations: sell.negotiations, dealsFunded: sell.deals.filter((d) => d.deposit > 0n).length, settled: sell.deals.reduce((s, d) => s + d.settled, 0n) } : undefined };
}

/** Does this user control the deal's buyer address? */
export async function userOwnsAddress(userId: string, address: string) {
  const wallets = await userWallets(userId);
  return wallets.some((w) => w.address.toLowerCase() === address.toLowerCase());
}

/* ------------------------------------------------------------------ */
/* Orgs and products                                                    */
/* ------------------------------------------------------------------ */

function slugify(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "seller";
}

/**
 * Makes the signed-in user's business. No wallet is needed: every business takes USDC, and an Indian business takes
 * rupees too (to its own UPI ID or gateway account, set under Settings). A primary wallet the user already linked
 * becomes the USDC payout wallet; without one, the first wallet the owner links or makes primary becomes it.
 */
export async function createOrg(userId: string, name: string, slug?: string, brandInput?: Partial<Brand>, opts: { region?: Region; currency?: OrgCurrency } = {}) {
  const brand = validateBrand(brandInput) ?? {};
  if (await userOrg(userId)) throw new HttpError(409, "you already have a seller account");
  const wallets = await userWallets(userId);
  const payee = wallets.find((w) => w.primary)?.address ?? null;
  const region: Region = opts.region ?? "IN";
  const payments = defaultPayments(region);
  let s = slugify(slug ?? name);
  const taken = await db.select().from(schema.orgs).where(eq(schema.orgs.slug, s));
  if (taken.length) s = `${s}-${id("", 3).replace("_", "")}`;
  const orgId = id("org");
  await db.insert(schema.orgs).values({ id: orgId, slug: s, name, label: "live", brand, ownerAddress: payee, ownerUserId: userId, sellerSignerAddress: "0x0000000000000000000000000000000000000000", payeeAddress: payee, payments, ...(opts.currency ? { currency: opts.currency } : {}) });
  await db.insert(schema.memberships).values({ id: id("mem"), userId, orgId, role: "owner" });
  await ensureOrgSigner(orgId);
  const org = await userOrg(userId);
  return { id: orgId, slug: s, name, label: "live", role: "owner", payee, payments, signer: org?.sellerSignerAddress };
}

export interface ProductCreateInput {
  name: string;
  slug?: string;
  unitLabel: string;
  billableUnit: string;
  capabilities: string[];
  supportedIntegrations: string[];
  /**
   * `unitPriceUsd` is dollars per unit. A tier checked by parseTiers (the seller API) carries its exact price instead:
   * `unitPrice` as a fraction of micro-USDC, and `unitPriceInr` when the seller priced it in rupees.
   */
  tiers: { id?: string; name: string; includedUnits: string; unitPriceUsd: string; unitPrice?: { num: string; den: string }; unitPriceInr?: string; includes: string[] }[];
  maxUnitsPerDeal: string;
  termDays: number;
  refundPolicy: string;
  cost: { variableCostPerUnitUsd: string; directCostPerDealUsd: string; txCostBps: number; floorUnitPriceUsd?: string; floorUnitPriceInrPaise?: bigint };
  policy: { minMarginBps: number; maxDiscountBps: number; approvalThresholdUsd: string; prepaidMinimumUsd: string; availableCapacityUnits: string; quoteTtlSeconds: number };
  payPerCall?: { priceUsd: string };
  summary?: string;
  category?: string;
  request?: { intro?: string; fields: { key?: string; label: string; type: "text" | "textarea" | "number" | "file"; required?: boolean; placeholder?: string; hint?: string }[] };
  /** "http": the seller's own endpoint (real). "order-support": first-party sample store (demo). */
  adapter?: "http" | "order-support";
  upstream?: { url: string; authHeader?: string; secret?: string };
  /**
   * Goods and offline work the seller delivers itself: no service endpoint. Buyers send order details, the seller records
   * each delivery with proof (gateway.ts sellerDelivered). Set by the website importer, not by the public product form.
   */
  sellerDelivered?: boolean;
  /** Public facts imported from the seller's own website (variants, list price, policies), for the deal agent and buyers. */
  knowledge?: ProductKnowledge;
  /** Suggested buyer openers; a default is generated when absent. */
  starters?: string[];
}


/** Seller-defined request fields: at most 6, keys derived from labels when missing, types restricted. */
export function normalizeRequestSpec(spec: { intro?: string; fields: { key?: string; label: string; type: string; required?: boolean; placeholder?: string; hint?: string }[] }) {
  const types = new Set(["text", "textarea", "number", "file"]);
  const fields = spec.fields.slice(0, 6).map((f, i) => {
    const label = String(f.label ?? "").trim().slice(0, 60);
    if (!label) throw new HttpError(400, `request field ${i + 1} needs a label`);
    const key = (f.key?.trim() || label).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 32) || `field_${i + 1}`;
    if (!types.has(f.type)) throw new HttpError(400, `request field "${label}" has an unknown type`);
    return { key, label, type: f.type as "text" | "textarea" | "number" | "file", required: Boolean(f.required), ...(f.placeholder?.trim() ? { placeholder: f.placeholder.trim().slice(0, 120) } : {}), ...(f.hint?.trim() ? { hint: f.hint.trim().slice(0, 160) } : {}) };
  });
  const keys = new Set(fields.map((f) => f.key));
  if (keys.size !== fields.length) throw new HttpError(400, "request fields must have distinct names");
  return { ...(spec.intro?.trim() ? { intro: spec.intro.trim().slice(0, 200) } : {}), fields };
}

/** Only https endpoints, except loopback for local development. */
export function validateUpstreamUrl(raw: string): string {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    throw new HttpError(400, "endpoint must be a full URL, for example https://api.example.com/proteus");
  }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  if (u.protocol !== "https:" && !(u.protocol === "http:" && loopback)) throw new HttpError(400, "endpoint must use https");
  if (u.username || u.password) throw new HttpError(400, "endpoint must not embed credentials");
  return u.toString();
}

/** A write that must commit together with a new product's rows (the website importer records what it created). */
export type ProductTxHook = (tx: Parameters<Parameters<typeof db.transaction>[0]>[0], productId: string) => Promise<void>;

export async function createProduct(orgId: string, input: ProductCreateInput, inTx?: ProductTxHook) {
  if (!input.tiers.length) throw new HttpError(400, "at least one tier is required");
  const productId = id("prod");
  const slug = slugify(input.slug ?? input.name);
  const pub = {
    id: productId,
    slug,
    name: input.name,
    billableUnit: input.billableUnit,
    unitLabel: input.unitLabel,
    supportedIntegrations: input.supportedIntegrations,
    capabilities: input.capabilities,
    tiers: input.tiers.map((t, i) => ({ id: t.id ?? (slugify(t.name) || `tier-${i}`), name: t.name, includedUnits: t.includedUnits, unitPrice: t.unitPrice ?? { num: toMicro(t.unitPriceUsd).toString(), den: "1" }, ...(t.unitPriceInr ? { unitPriceInr: t.unitPriceInr } : {}), includes: t.includes })),
    maxUnitsPerDeal: input.maxUnitsPerDeal,
    termDays: input.termDays,
    refundPolicy: input.refundPolicy,
    ...(input.summary?.trim() ? { summary: input.summary.trim().slice(0, 160) } : {}),
    ...(input.category ? { category: input.category } : {}),
    ...(input.request?.fields?.length ? { request: normalizeRequestSpec(input.request) } : {}),
  };
  const adapter = "http" as const;
  if (!input.sellerDelivered && !input.upstream?.url) throw new HttpError(400, "an endpoint URL is required; every product runs on the seller's own service");
  const upstream = !input.sellerDelivered && input.upstream ? { url: validateUpstreamUrl(input.upstream.url), authHeader: input.upstream.authHeader?.trim() || undefined, secretEnc: input.upstream.secret?.trim() ? encryptSecret(input.upstream.secret.trim()) : undefined } : null;
  const starters = input.starters?.length ? input.starters.slice(0, 4) : [`We need about ${input.tiers[0]!.includedUnits} ${input.tiers[0]!.includedUnits === "1" ? input.unitLabel : pluralUnit(input.unitLabel)}. What can you offer?`];
  await db.transaction(async (tx) => {
    await tx.insert(schema.products).values({ id: productId, orgId, slug, public: { ...pub, ...(input.knowledge ? { knowledge: input.knowledge } : {}) }, starters, adapter, upstream, payPerCallPrice: input.payPerCall ? toMicro(input.payPerCall.priceUsd) : null });
    await tx.insert(schema.costModels).values({ id: id("cost"), orgId, productId, version: 1, variableCostPerUnit: toMicro(input.cost.variableCostPerUnitUsd), directCostPerDeal: toMicro(input.cost.directCostPerDealUsd), txCostBps: input.cost.txCostBps, floorUnitPrice: input.cost.floorUnitPriceUsd ? toMicro(input.cost.floorUnitPriceUsd) : null, ...(input.cost.floorUnitPriceInrPaise ? { floorUnitPriceInr: input.cost.floorUnitPriceInrPaise } : {}), freshUntil: new Date(Date.now() + 30 * 86400 * 1000) });
    await tx.insert(schema.policies).values({ id: id("pol"), orgId, productId, version: 1, minMarginBps: input.policy.minMarginBps, maxDiscountBps: input.policy.maxDiscountBps, approvalThreshold: toMicro(input.policy.approvalThresholdUsd), prepaidMinimum: toMicro(input.policy.prepaidMinimumUsd), availableCapacityUnits: BigInt(input.policy.availableCapacityUnits), quoteTtlSeconds: input.policy.quoteTtlSeconds });
    if (inTx) await inTx(tx, productId);
  });
  return productId;
}

/** Public market listing across sellers (flat product items; live sellers first). */
export async function marketList() {
  const rows = await db.select().from(schema.products).where(eq(schema.products.active, true));
  const out = [];
  for (const r of rows) {
    const lp = await loadProductById(r.id);
    const pub = publicProduct(lp);
    const brand = (lp.org.brand as Brand | null) ?? {};
    out.push({ sellerSlug: lp.org.slug, sellerName: lp.org.name, sellerLabel: lp.org.label, sellerBrand: brand, productSlug: pub.slug, name: pub.name, summary: pub.summary, category: pub.category ?? brand.category ?? null, unitLabel: pub.unitLabel, capabilities: pub.capabilities, termDays: pub.termDays, startingTierUsd: pub.tiers[0]?.prepaidTotalUsd ?? null, perCallUsd: r.payPerCallPrice ? formatUsd(r.payPerCallPrice, 4) : null, ...bigintsToStrings({}) });
  }
  return out.sort((a, b) => (a.sellerLabel === b.sellerLabel ? 0 : a.sellerLabel === "live" ? -1 : 1));
}

/** The smallest of display amounts like "$1,050.00" or "$12.5" (they sort as text otherwise). */
const usdValue = (v: string) => Number(v.replace(/[^0-9.]/g, ""));
const lowest = (vs: string[]) => [...vs].sort((a, b) => usdValue(a) - usdValue(b))[0] ?? null;

/** Seller-centric market: every seller with its brand, real stats and published products. Live sellers first. */
export async function marketSellers() {
  const orgs = await db.select().from(schema.orgs);
  const products = await db.select().from(schema.products).where(eq(schema.products.active, true));
  const stats = await sellerStats(orgs.map((o) => o.id));
  const out = [];
  for (const org of orgs) {
    const mine = products.filter((p) => p.orgId === org.id);
    if (!mine.length) continue;
    const items = [];
    for (const r of mine) {
      const pub = publicProduct(await loadProductById(r.id));
      items.push({ slug: pub.slug, name: pub.name, summary: pub.summary, category: pub.category, unitLabel: pub.unitLabel, capabilities: pub.capabilities, termDays: pub.termDays, tiers: pub.tiers.length, startingTierUsd: lowest(pub.tiers.map((t) => t.prepaidTotalUsd)), bestUnitPriceUsd: lowest(pub.tiers.map((t) => t.unitPriceUsd)), perCallUsd: pub.payPerCallUsd, service: pub.service });
    }
    out.push({ ...sellerCard(org, stats.get(org.id)), products: items });
  }
  return out.sort((a, b) => (a.label === b.label ? b.products.length - a.products.length : a.label === "live" ? -1 : 1));
}

export { publicId };

/**
 * Discards a seller account that was never used: no negotiations, quotes, deals, paid calls, receipts, chain records or
 * ratings, and no identity on Arc. Used when a listing was published from the wrong wallet, so the business can publish
 * it from its own. Anything with history stays; unpublish its products instead.
 */
export async function discardUnusedOrg(orgId: string) {
  const [org] = await db.select().from(schema.orgs).where(eq(schema.orgs.id, orgId));
  if (!org) throw new HttpError(404, "seller not found");
  if (org.agentId) throw new HttpError(409, "this seller is registered on Arc; it cannot be discarded");
  const history = ["negotiations", "quotes", "approvals", "deals", "pay_per_call_payments", "service_requests", "usage_acceptances", "chain_txs", "journal_entries", "sample_orders", "seller_ratings", "disputes", "agent_runs", "decisions"];
  for (const t of history) {
    const r = await db.execute(sql`select count(*)::int as n from ${sql.identifier(t)} where org_id = ${orgId}`);
    if (Number((r as unknown as { n: number }[])[0]?.n ?? 0) > 0) throw new HttpError(409, "this seller has activity on record; unpublish its products instead");
  }
  await db.transaction(async (tx) => {
    for (const t of [schema.costModels, schema.policies, schema.products, schema.notifications, schema.notificationSettings, schema.orgSigners, schema.sessions, schema.memberships]) await tx.delete(t).where(eq((t as unknown as { orgId: AnyPgColumn }).orgId, orgId));
    await tx.delete(schema.orgs).where(eq(schema.orgs.id, orgId));
  });
  return { discarded: org.slug };
}
