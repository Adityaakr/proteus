import { and, desc, eq, inArray } from "drizzle-orm";
import { verifyTypedData, type Address, type Hex } from "viem";
import { ARC_NETWORK_NAMES, TERMS_TYPES, agentRegistryId, applyFx, candidateIdFor, checkoutLine, domain, expiredOffer, expiryText, lapsedOffer, offerDeadline, hashTerms, localPriceJson, policyRegistryFor, productIdHash, publicTermsHash, reviveConcession, reviveLocalPrice, toPublicCandidate, type Terms } from "@proteus/domain";
import { escrowAddress, usdcAddress } from "../chain/client";
import { orgSignerAccount } from "../chain/signer";
import { db, schema } from "../db";
import { env, features } from "../env";
import { sealJson, sealText } from "../lib/vault";
import { HttpError, bigintsToStrings } from "../lib/http";
import { id, publicId, randomDealId } from "../lib/ids";
import { evaluationContext, loadProductById } from "./catalog";
import { displayOf, hasOwnRate } from "./currency";
import { assertAgentBinding } from "./agent-registry";
import { ensurePolicyCommit, publishPolicyCommit } from "./policy-commit";
import { loadNegotiation, reviveCandidate, toOffer } from "./negotiation";
import { enqueue } from "./notify";
import { dbPaymentDeps } from "./payments/deps";
import { cancelOrder, quotePaymentOptions } from "./payments/orders";

/**
 * A quote freezes one candidate (with its cost/policy versions) and the buyer-visible terms.
 * The EIP-712 Terms message needs the buyer address, so it is materialized per buyer at read/accept time
 * from the same frozen fields; the server re-derives the hash at accept and refuses mismatches.
 */

/** What the public terms commit to about the seller's policy and on-chain identity (publicTermsVersion 2). */
export interface PolicyBinding {
  version: number;
  commitment: string;
  /** ProteusPolicyRegistry the commitment is (or will be) written to, as eip155:<chainId>:<address>. */
  registry: string;
  /** The seller's ERC-8004 agent, as {agentRegistry, agentId}, or null if the seller is not registered on Arc. */
  sellerAgent: { agentRegistry: string; agentId: string } | null;
}

export function buildPublicTerms(lp: Awaited<ReturnType<typeof loadProductById>>, c: ReturnType<typeof reviveCandidate>, binding: PolicyBinding) {
  return {
    publicTermsVersion: 2,
    product: lp.product.name,
    tier: c.tierName,
    units: c.units.toString(),
    unitLabel: lp.product.unitLabel,
    billableUnit: lp.product.billableUnit,
    unitPrice: { num: c.unitPrice.num.toString(), den: c.unitPrice.den.toString() },
    prepaidTotal: c.prepaidTotal.toString(),
    includes: c.includes,
    integrations: c.supportedIntegrations,
    excludedIntegrations: c.unsupportedIntegrations,
    overage: c.overagePrice ? { num: c.overagePrice.num.toString(), den: c.overagePrice.den.toString() } : null,
    termDays: lp.product.termDays,
    graceSeconds: env.DEAL_GRACE_SECONDS,
    refundPolicy: lp.product.refundPolicy,
    network: ARC_NETWORK_NAMES[features.network],
    chainId: env.CHAIN_ID,
    sellerAgent: binding.sellerAgent,
    policy: { version: binding.version, commitment: binding.commitment, registry: binding.registry },
    labels: [features.network, lp.org.label],
    // The offer in rupees and the dated rate it is fixed at, when the seller chose a rate (fixed or reference). Signed
    // with the rest, so the rate cannot change after the buyer sees it. Escrow still takes prepaidTotal micro-USDC. A
    // seller that never chose one signs no rupee amount (its buyers may still read rupees at the reference rate).
    ...(c.local && hasOwnRate(lp.org.currency) ? { localPrice: localPriceJson(c.local) } : {}),
  };
}

/** Why an offer can no longer be quoted: the seller's rules changed, or (for a rupee-priced offer) the rate moved. */
export function staleReason(lp: Awaited<ReturnType<typeof loadProductById>>, c: ReturnType<typeof reviveCandidate>): string | null {
  const tier = lp.product.tiers.find((t) => t.id === c.tierId);
  const ctx = evaluationContext(lp);
  if (tier && candidateIdFor(ctx, tier, c.units, c.unitPrice) === c.candidateId) return null;
  // Same rules at the offer's own rate: only the rate moved. The list price is re-converted, so the tier is too.
  if (tier && c.local && lp.fx) {
    const then = { ...ctx, fx: c.local.rate, product: applyFx(lp.product, c.local.rate) };
    const thenTier = then.product.tiers.find((t) => t.id === c.tierId)!;
    if (candidateIdFor(then, thenTier, c.units, c.unitPrice) === c.candidateId) return "The exchange rate was updated after this offer was made. Ask for a fresh offer at today's rate.";
  }
  return "The seller updated its pricing rules after this offer was made. Ask for a fresh offer.";
}

/** What a buyer is told when an agreed price lapsed (`at` 0: its deadline is no longer on record). */
function lapsedMessage(at: number): string {
  return at > 0 ? `That offer stood until ${expiryText(at)} and has expired. Ask the agent for a fresh offer.` : "That offer has expired. Ask the agent for a fresh offer.";
}

export async function createQuote(negId: string, candidateId: string) {
  const { neg, lp } = await loadNegotiation(negId);
  const candidates = (neg.candidates as Record<string, unknown>[]).map(reviveCandidate);
  const c = candidates.find((x) => x.candidateId === candidateId);
  const concession = reviveConcession(neg.concession);
  // An agent offer that lapsed and has since left the offers on show is still known: say it expired, not "not found".
  const gone = c ? undefined : expiredOffer(concession, candidateId, Date.now());
  if (gone !== undefined) throw new HttpError(409, lapsedMessage(gone));
  if (!c) throw new HttpError(404, "candidate not found");
  if (c.status === "rejected") throw new HttpError(409, "candidate was rejected by policy", { reasons: toPublicCandidate(c).publicReasons });
  // An agreed price below list stands only until its expiry (concession.ts); after that the buyer asks for a fresh one.
  // Checked before anything else (an open quote is not reused for it either) and again just before the insert below.
  const ectx = evaluationContext(lp);
  const lapsedBefore = lapsedOffer(ectx, concession, c, Date.now());
  if (lapsedBefore !== undefined) throw new HttpError(409, lapsedMessage(lapsedBefore));
  // Reuse an open quote for the same candidate if present.
  const [existing] = await db.select().from(schema.quotes).where(and(eq(schema.quotes.negotiationId, negId), eq(schema.quotes.candidateId, candidateId)));
  if (existing && ["draft", "approval_required", "approved"].includes(existing.status) && existing.expiresAt.getTime() > Date.now()) return quoteView(existing.id);

  // The candidate id hashes the policy and cost versions it was priced under (pricing.ts stableId); if the seller edited
  // either since, the offer no longer reflects the current rules, so the buyer must ask for a fresh one.
  // A rupee-priced offer's id also carries the rate it was made at, so an offer from before a rate change is refused too.
  const stale = staleReason(lp, c);
  if (stale) throw new HttpError(409, stale);
  await assertAgentBinding(lp.org);
  const commit = await ensurePolicyCommit(lp.policyRow, lp.product.slug);
  if (lp.org.agentId) {
    // Put this policy version on chain before the buyer can fund; a failure is logged and retried on the next quote.
    await publishPolicyCommit(lp.org, { ...lp.policyRow, salt: commit.salt, policyCommit: commit.commit }, lp.product.slug).catch((e) => console.warn(`[quotes] policy commit for ${lp.org.slug}: ${(e as Error).message}`));
  }
  const binding: PolicyBinding = {
    version: lp.policy.version,
    commitment: commit.commit,
    registry: `eip155:${env.CHAIN_ID}:${policyRegistryFor(env.CHAIN_ID)}`,
    sellerAgent: lp.org.agentId ? { agentRegistry: agentRegistryId(env.CHAIN_ID), agentId: lp.org.agentId } : null,
  };
  // Again after the awaited steps above, so an offer that lapses meanwhile is never quoted.
  const lapsed = lapsedOffer(ectx, concession, c, Date.now());
  if (lapsed !== undefined) throw new HttpError(409, lapsedMessage(lapsed));
  const quoteId = id("q");
  const dealIdOnchain = randomDealId();
  // A quote (and the terms it signs) never outlives the agreed price it freezes: it expires at the offer's deadline when
  // that comes before the seller's quote TTL. List-price offers have no deadline.
  const ttlEnd = Date.now() + lp.policy.quoteTtlSeconds * 1000;
  const offerEnd = offerDeadline(concession, c.candidateId);
  const expiresAt = new Date(offerEnd !== undefined && offerEnd < ttlEnd ? offerEnd : ttlEnd);
  const publicTerms = buildPublicTerms(lp, c, binding);
  // Terms hash placeholder until buyer address is known; stored for traceability of the frozen offer.
  await db.insert(schema.quotes).values({
    id: quoteId,
    orgId: lp.org.id,
    negotiationId: negId,
    productId: lp.row.id,
    candidateId,
    candidate: bigintsToStrings(c),
    publicTerms,
    terms: {},
    termsHash: "",
    dealIdOnchain,
    status: c.status === "approval_required" ? "approval_required" : "draft",
    costVersion: lp.cost.version,
    policyVersion: lp.policy.version,
    expiresAt,
  });
  if (c.status === "approval_required") {
    await db.insert(schema.approvals).values({
      id: id("apr"),
      orgId: lp.org.id,
      quoteId,
      reason: `Prepaid total above the approval threshold (${c.rules.join(", ")})`,
      ruleIds: c.rules,
      expiresAt,
    });
    await db.insert(schema.decisions).values({ id: id("dec"), orgId: lp.org.id, negotiationId: negId, kind: "approval", ruleIds: c.rules, candidateId, summary: "Quote requires owner approval", privateBasis: await sealJson(lp.org.id, bigintsToStrings({ candidate: c })), publicExplanation: "An agreement of this size needs the seller's approval before it can be offered." });
    await enqueue(lp.org.id, "approval_required", `approval:${quoteId}`, { product: lp.product.name, tier: c.tierName, units: c.units.toString(), amountUsdc: `${c.prepaidTotal / 1_000_000n}.${(c.prepaidTotal % 1_000_000n).toString().padStart(6, "0")}`, link: `${env.WEB_ORIGIN}/app/sell/approvals` }).catch(() => {});
  } else {
    await db.insert(schema.decisions).values({ id: id("dec"), orgId: lp.org.id, negotiationId: negId, kind: "quote", ruleIds: [], candidateId, summary: `Quote issued for ${c.tierName} ${c.units} units`, privateBasis: await sealJson(lp.org.id, bigintsToStrings({ candidate: c, expiresAt })), publicExplanation: "Offer issued within policy." });
  }
  return quoteView(quoteId);
}

export function termsFor(q: typeof schema.quotes.$inferSelect, lp: Awaited<ReturnType<typeof loadProductById>>, buyer: Address): Terms {
  // USDC terms name the wallet the escrow pays out to; a seller that takes rupees only has none.
  if (!lp.org.payeeAddress) throw new HttpError(409, "This seller does not take USDC payments. Pay in rupees or through the seller's international payment option.");
  const c = reviveCandidate(q.candidate as Record<string, unknown>);
  const start = BigInt(Math.floor(q.createdAt.getTime() / 1000));
  const end = start + BigInt(lp.product.termDays * 86400);
  return {
    dealId: q.dealIdOnchain,
    buyer,
    seller: lp.org.sellerSignerAddress as Address,
    payee: lp.org.payeeAddress as Address,
    usdc: usdcAddress,
    productId: productIdHash(lp.product.slug),
    unitNum: c.unitPrice.num,
    unitDen: c.unitPrice.den,
    maxUnits: c.units,
    prepaid: c.prepaidTotal,
    start,
    end,
    grace: BigInt(env.DEAL_GRACE_SECONDS),
    publicTermsHash: publicTermsHash(q.publicTerms as Record<string, unknown>),
    nonce: q.dealIdOnchain,
    expiry: BigInt(Math.floor(q.expiresAt.getTime() / 1000)),
  };
}

export async function quoteView(quoteId: string, buyer?: Address) {
  const [q] = await db.select().from(schema.quotes).where(eq(schema.quotes.id, quoteId));
  if (!q) throw new HttpError(404, "quote not found");
  const lp = await loadProductById(q.productId);
  const c = reviveCandidate(q.candidate as Record<string, unknown>);
  const [approval] = await db.select().from(schema.approvals).where(eq(schema.approvals.quoteId, quoteId));
  // The deal created from this quote, so a reloaded fund page can resume instead of relying on browser storage.
  const [deal] = await db.select({ id: schema.deals.id }).from(schema.deals).where(eq(schema.deals.quoteId, quoteId));
  const expired = q.expiresAt.getTime() < Date.now() && !["accepted"].includes(q.status);
  const escrow = env.ESCROW_ADDRESS as Address | undefined;
  // Which ways the buyer can pay: USDC escrow (as before) and, when the seller takes them, rupees or an overseas
  // payment straight to the seller. A seller from before payment methods existed takes USDC only, exactly as before.
  const payments = await quotePaymentOptions(dbPaymentDeps(), q.orgId, q.id);
  const terms = buyer && escrow && payments.methods.usdc ? termsFor(q, lp, buyer) : undefined;
  return {
    id: q.id,
    negotiationId: q.negotiationId,
    dealId: deal?.id ?? null,
    status: expired ? "expired" : q.status,
    offer: toOffer(c),
    /** "You pay 485.55 USDC (₹45,000 at ₹92.68/$, rate fixed for this offer)": from the signed public terms. */
    payLine: checkoutLine(c.prepaidTotal, reviveLocalPrice((q.publicTerms as { localPrice?: unknown }).localPrice)),
    /** Whose offer this is and which currency it shows first, so the checkout page reads in the buyer's choice. */
    seller: { slug: lp.org.slug, display: displayOf(lp.org.currency) },
    expiresAt: q.expiresAt,
    chainId: env.CHAIN_ID,
    escrowAddress: escrow ?? null,
    usdcAddress,
    sellerSigner: lp.org.sellerSignerAddress,
    payee: lp.org.payeeAddress,
    terms: terms ? bigintsToStrings(terms) : null,
    typedData: terms && escrow ? bigintsToStrings({ domain: domain(env.CHAIN_ID, escrow), types: TERMS_TYPES, primaryType: "Terms", message: terms }) : null,
    publicTerms: q.publicTerms,
    payments: { ...payments, checkoutPath: `/pay/offer/${q.id}` },
    approval: approval ? { id: approval.id, status: approval.status, reason: toPublicCandidate(c).publicReasons.join(" "), decidedAt: approval.decidedAt, decisionReason: approval.decisionReason } : undefined,
    labels: { seller: lp.org.label, network: features.network },
  };
}

/** Buyer accepts: verify buyer signature over the exact server-derived Terms; seller signer countersigns; deal is created. */
export async function acceptQuote(quoteId: string, buyer: Address, buyerSignature: Hex) {
  const [q] = await db.select().from(schema.quotes).where(eq(schema.quotes.id, quoteId));
  if (!q) throw new HttpError(404, "quote not found");
  if (q.expiresAt.getTime() < Date.now()) throw new HttpError(409, "quote expired");
  if (q.status === "approval_required") throw new HttpError(409, "quote is waiting for seller approval");
  if (q.status === "declined") throw new HttpError(409, "quote was declined by the seller");
  if (q.status === "accepted") {
    const [existing] = await db.select().from(schema.deals).where(eq(schema.deals.quoteId, quoteId));
    if (existing) return existing.id;
  }
  const deps = dbPaymentDeps();
  const options = await quotePaymentOptions(deps, q.orgId, quoteId);
  if (!options.methods.usdc) throw new HttpError(409, options.methods.usdcReason ?? "This seller does not take USDC payments.");
  if (options.order && options.order.status !== "awaiting_payment") throw new HttpError(409, "This offer is already being paid directly to the seller.");
  const escrow = escrowAddress();
  const lp = await loadProductById(q.productId);
  const terms = termsFor(q, lp, buyer);
  const ok = await verifyTypedData({ address: buyer, domain: domain(env.CHAIN_ID, escrow), types: TERMS_TYPES, primaryType: "Terms", message: terms, signature: buyerSignature });
  if (!ok) throw new HttpError(400, "buyer signature does not match the quoted terms");
  const termsHash = hashTerms(env.CHAIN_ID, escrow, terms);

  // A seller registered on Arc must still name this payee and signer on chain before its key countersigns.
  await assertAgentBinding(lp.org);
  // Seller-side delegated signer countersigns identical terms (policy already enforced deterministically).
  const signer = await orgSignerAccount(lp.org.id);
  if (signer.address.toLowerCase() !== terms.seller.toLowerCase()) throw new HttpError(500, "seller signer mismatch; the org signer changed after the quote was issued");
  const sellerSignature = await signer.signTypedData({ domain: domain(env.CHAIN_ID, escrow), types: TERMS_TYPES, primaryType: "Terms", message: terms });
  // The buyer started a direct (rupee) order for this offer but now pays in USDC: cancel it, unless a payment on it was
  // reported or confirmed meanwhile, so the same offer is never paid twice.
  const direct = await deps.store.orderByQuote(quoteId);
  if (direct && direct.status !== "cancelled") {
    const reqs = await deps.store.requests(direct.id);
    if (reqs.some((r) => r.status === "reported" || r.status === "paid")) throw new HttpError(409, "This offer is already being paid directly to the seller.");
    await cancelOrder(deps, q.orgId, direct.id, { kind: "system" }, { reason: "The buyer chose to pay in USDC instead." });
  }

  const dealId = id("deal");
  await db.transaction(async (tx) => {
    await tx.update(schema.quotes).set({ status: "accepted", terms: bigintsToStrings(terms), termsHash }).where(eq(schema.quotes.id, quoteId));
    await tx.insert(schema.deals).values({
      id: dealId,
      publicId: publicId("d"),
      orgId: q.orgId,
      productId: q.productId,
      negotiationId: q.negotiationId,
      quoteId,
      dealIdOnchain: q.dealIdOnchain,
      buyerAddress: buyer,
      sellerAddress: terms.seller,
      payeeAddress: terms.payee,
      terms: bigintsToStrings(terms),
      publicTerms: q.publicTerms,
      termsHash,
      buyerSignature,
      sellerSignature,
      status: "awaiting_funding",
    });
    await tx.update(schema.negotiations).set({ status: "accepted", buyerAddress: buyer, updatedAt: new Date() }).where(eq(schema.negotiations.id, q.negotiationId));
  });
  return dealId;
}

/** Owner decision on an approval request. */
export async function decideApproval(orgId: string, approvalId: string, decision: "approve" | "decline", reason: string | undefined, decidedBy: string, ownerSignature?: string) {
  const [a] = await db.select().from(schema.approvals).where(and(eq(schema.approvals.id, approvalId), eq(schema.approvals.orgId, orgId)));
  if (!a) throw new HttpError(404, "approval not found");
  if (a.status !== "pending") throw new HttpError(409, `approval already ${a.status}`);
  const status = decision === "approve" ? "approved" : "declined";
  await db.transaction(async (tx) => {
    await tx.update(schema.approvals).set({ status, decisionReason: reason, decidedBy, ownerSignature, decidedAt: new Date() }).where(eq(schema.approvals.id, approvalId));
    await tx.update(schema.quotes).set({ status: decision === "approve" ? "approved" : "declined" }).where(eq(schema.quotes.id, a.quoteId));
    const [q] = await tx.select().from(schema.quotes).where(eq(schema.quotes.id, a.quoteId));
    if (q) {
      await tx.insert(schema.decisions).values({ id: id("dec"), orgId, negotiationId: q.negotiationId, kind: "approval", ruleIds: a.ruleIds as string[], candidateId: q.candidateId, summary: `Owner ${status} the quote${reason ? `: ${reason}` : ""}`, privateBasis: await sealJson(orgId, { approvalId, decidedBy }), publicExplanation: decision === "approve" ? "The seller approved this agreement." : "The seller declined this agreement." });
      const turnsCount = await tx.select().from(schema.turns).where(eq(schema.turns.negotiationId, q.negotiationId));
      await tx.insert(schema.turns).values({ id: id("turn"), negotiationId: q.negotiationId, seq: turnsCount.length + 1, role: "agent", kind: "message", content: await sealText(orgId, decision === "approve" ? "The seller approved the larger package. You can accept it now." : "The seller declined the larger package. The standing options are still available.") });
    }
  });
  // A buyer waiting in WhatsApp gets the link once the seller approves (best effort, after the commit).
  if (decision === "approve") {
    const [q] = await db.select({ negotiationId: schema.quotes.negotiationId }).from(schema.quotes).where(eq(schema.quotes.id, a.quoteId));
    if (q) void import("./whatsapp").then((w) => w.notifyApproved(q.negotiationId, a.quoteId)).catch(() => {});
  }
  const [updated] = await db.select().from(schema.approvals).where(eq(schema.approvals.id, approvalId));
  return updated!;
}

/**
 * The seller's quotes, newest first (GET /v1/seller/quotes): what its agent offered, whether the buyer took it, and how
 * it is being paid (a USDC deal, or a direct order in rupees or from abroad).
 */
export async function sellerQuotes(orgId: string, limit = 200) {
  const rows = await db.select().from(schema.quotes).where(eq(schema.quotes.orgId, orgId)).orderBy(desc(schema.quotes.createdAt)).limit(limit);
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const deals = new Map((await db.select({ id: schema.deals.id, quoteId: schema.deals.quoteId }).from(schema.deals).where(and(eq(schema.deals.orgId, orgId), inArray(schema.deals.quoteId, ids)))).map((d) => [d.quoteId, d.id]));
  const orders = new Map((await db.select({ id: schema.directOrders.id, quoteId: schema.directOrders.quoteId, status: schema.directOrders.status, currency: schema.directOrders.currency }).from(schema.directOrders).where(and(eq(schema.directOrders.orgId, orgId), inArray(schema.directOrders.quoteId, ids)))).map((o) => [o.quoteId, o]));
  const now = Date.now();
  return rows.map((q) => {
    const pt = (q.publicTerms ?? {}) as Record<string, unknown>;
    const order = orders.get(q.id);
    return {
      id: q.id,
      negotiationId: q.negotiationId,
      productId: q.productId,
      status: q.expiresAt.getTime() < now && q.status !== "accepted" && !order ? "expired" : q.status,
      product: pt.product ?? null,
      tier: pt.tier ?? null,
      units: pt.units ?? null,
      unitLabel: pt.unitLabel ?? null,
      /** Micro-USDC. */
      prepaidTotal: String(pt.prepaidTotal ?? "0"),
      localPrice: pt.localPrice ?? null,
      expiresAt: q.expiresAt,
      createdAt: q.createdAt,
      dealId: deals.get(q.id) ?? null,
      order: order ? { id: order.id, status: order.status, currency: order.currency } : null,
      offerUrl: `${env.WEB_ORIGIN.replace(/\/$/, "")}/pay/offer/${q.id}`,
    };
  });
}
