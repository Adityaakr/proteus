import { sql } from "drizzle-orm";
import { bigint, boolean, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

/**
 * Money columns are bigint micro-USDC. JSON columns that carry money store strings.
 * Every seller-scoped row carries org_id. Commercial records are append-only: policy/cost versions,
 * decisions, receipts, acceptances, chain txs and journal entries are never updated after insert
 * (status fields on quotes/deals are the exception and are the only mutable commercial state).
 */

/** People. Keyed by the Privy DID. */
export const users = pgTable("users", {
  id: text("id").primaryKey(),
  privyDid: text("privy_did").notNull().unique(),
  email: text("email"),
  /** What the person came to do: "buy" or "sell". Chosen once after sign-in; switchable in the shell. */
  mode: text("mode"),
  /** Set when an invite code was bound to this account. Null means the account is locked out of the product. */
  accessGrantedAt: timestamp("access_granted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Invite codes. Only an HMAC of the code is stored; the plaintext is shown once at generation and never
 * again. A code grants access to `maxUses` accounts, stops at `expiresAt`, and can be revoked at any time.
 */
export const invites = pgTable("invites", {
  id: text("id").primaryKey(),
  codeHash: text("code_hash").notNull().unique(),
  label: text("label"),
  maxUses: integer("max_uses").notNull().default(1),
  uses: integer("uses").notNull().default(0),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Which account used which invite. One row per account: access is granted once. */
export const inviteRedemptions = pgTable("invite_redemptions", {
  id: text("id").primaryKey(),
  inviteId: text("invite_id").notNull().references(() => invites.id),
  userId: text("user_id").notNull().references(() => users.id).unique(),
  ip: text("ip"),
  redeemedAt: timestamp("redeemed_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Wallet addresses a user proved control of (embedded or external). */
export const walletLinks = pgTable(
  "wallet_links",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().references(() => users.id),
    address: text("address").notNull(),
    kind: text("kind").notNull().default("embedded"), // embedded | external
    primary: boolean("primary").notNull().default(true),
    proof: text("proof"), // signature over the link message
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("wallet_links_user_address").on(t.userId, t.address), index("wallet_links_address").on(t.address)],
);

export const memberships = pgTable(
  "memberships",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().references(() => users.id),
    orgId: text("org_id").notNull(),
    role: text("role").notNull().default("owner"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("memberships_user_org").on(t.userId, t.orgId)],
);

/** Per-org delegated seller signer (server-held, encrypted at rest). Signs Terms and Delivery only. */
export const orgSigners = pgTable("org_signers", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  address: text("address").notNull(),
  encryptedKey: text("encrypted_key").notNull(),
  scope: text("scope").notNull().default("terms+delivery"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
});

/** x402 pay-per-call payments. Unique per (payer, requestId): a retry never settles twice. */
export const payPerCallPayments = pgTable(
  "pay_per_call_payments",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull(),
    productId: text("product_id").notNull(),
    payer: text("payer").notNull(),
    requestId: text("request_id").notNull(),
    resource: text("resource").notNull(),
    amount: bigint("amount", { mode: "bigint" }).notNull(),
    nonce: text("nonce").notNull(),
    /** "exact": Circle facilitator, one EIP-3009 transfer per call. "gateway": Circle Gateway batched settlement from the buyer's Gateway balance. */
    scheme: text("scheme").notNull().default("exact"),
    status: text("status").notNull().default("quoted"), // quoted | verified | executed | settled | failed
    paymentId: text("payment_id"),
    settleTxHash: text("settle_tx_hash"),
    response: jsonb("response"),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("ppc_payer_request").on(t.payer, t.requestId)],
);

export const orgs = pgTable("orgs", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  /** "sandbox" rows are excluded from live counters and labeled everywhere. */
  label: text("label").notNull().default("sandbox"),
  ownerAddress: text("owner_address"),
  ownerUserId: text("owner_user_id"),
  /** Public identity: { logoUrl?, tagline?, category?, website?, accent? }. logoUrl is an https URL, a site asset path or a small data URL. */
  brand: jsonb("brand"),
  /** Seller signer (delegated, server-held for the sandbox seller). */
  sellerSignerAddress: text("seller_signer_address").notNull(),
  /**
   * Where USDC payouts go. Null for a business that never turned on USDC payments: it is set when the seller turns
   * them on (an embedded wallet made for the owner, or a wallet the owner already linked). USDC quotes need it.
   */
  payeeAddress: text("payee_address"),
  /** Which payment methods this seller takes (OrgPayments). Null: a seller from before methods existed (USDC only). */
  payments: jsonb("payments").$type<OrgPayments>(),
  /** This seller's data key (AES-256), wrapped with the platform key. Encrypts its buyers' chats, order details and private pricing basis. Removing it makes that data unreadable. */
  dataKeyEnc: text("data_key_enc"),
  /** ERC-8004 identity of this seller's agent on Arc, owned by the seller's own wallet (null until registered). */
  agentId: text("agent_id"),
  /** The identity's owner when it was confirmed; quotes are refused if ownerOf(agentId) has moved since. */
  agentOwner: text("agent_owner"),
  agentRegisteredTx: text("agent_registered_tx"),
  /**
   * Sites allowed to embed this seller's deal agent (/embed/<slug>), as origins like "https://shop.example.com".
   * Empty or null: any site may embed it (it only shows public prices and starts a negotiation; signing always
   * happens in a top-level Proteus window).
   */
  embedDomains: jsonb("embed_domains").$type<string[]>(),
  /**
   * How buyers see prices: { display: "USD" | "INR", rate?: { mode: "fixed", perUsd, asOf } | { mode: "reference" } }.
   * Null: USD, with the daily reference rate for buyers who switch to rupees. Escrow and settlement are always USDC.
   */
  currency: jsonb("currency").$type<OrgCurrency>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * A seller's payment methods. Rupee and international payments go straight to the seller's own UPI ID, gateway
 * account or collection link: Proteus never holds the money. USDC payments go into the escrow contract on Arc.
 */
export interface OrgPayments {
  /** Where the business is based. USDC is on by default for both; "IN" also turns rupees on. */
  region: "IN" | "GLOBAL";
  /** Rupees: to the seller's own UPI ID, and through its own Razorpay or Cashfree account when one is connected. */
  inr: { enabled: boolean; upiVpa?: string; upiName?: string; advancePct?: number };
  /** USDC on Arc, through the escrow contract (needs a payee wallet). */
  usdc: { enabled: boolean };
  /** Overseas buyers pay through the seller's own international collection account (a link and/or instructions). */
  international: { enabled: boolean; provider?: string; url?: string; instructions?: string };
}

/** A seller's currency settings (see orgs.currency). */
export interface OrgCurrency {
  display: "USD" | "INR";
  rate?: { mode: "fixed"; perUsd: string; asOf: string } | { mode: "reference" };
}

/** The latest published reference rate per currency (rupees per 1 USD), refreshed daily from the ECB feed. */
export const fxRates = pgTable("fx_rates", {
  currency: text("currency").primaryKey(),
  /** Units of `currency` per 1 USD, decimal string. */
  perUsd: text("per_usd").notNull(),
  /** The date the published rate is for (YYYY-MM-DD). */
  asOf: text("as_of").notNull(),
  source: text("source").notNull(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
});

export const products = pgTable(
  "products",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull().references(() => orgs.id),
    slug: text("slug").notNull(),
    /** Public product definition (domain Product with bigints as strings). */
    public: jsonb("public").notNull(),
    /** Suggested buyer starters, public. */
    starters: jsonb("starters").notNull().default([]),
    /** Service adapter key: "http" (the seller's own HTTPS endpoint) or "order-support" (first-party sample store, demo). */
    adapter: text("adapter").notNull(),
    /** For adapter "http": { url, authHeader?, secretEnc? }. The secret is AES-GCM encrypted and never returned by the API. */
    upstream: jsonb("upstream"),
    /** Pay-per-call price in micro-USDC (x402); null = prepaid deals only. */
    payPerCallPrice: bigint("pay_per_call_price", { mode: "bigint" }),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("products_org_slug").on(t.orgId, t.slug)],
);

/** Append-only private cost model versions. */
export const costModels = pgTable(
  "cost_models",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull(),
    productId: text("product_id").notNull().references(() => products.id),
    version: integer("version").notNull(),
    variableCostPerUnit: bigint("variable_cost_per_unit", { mode: "bigint" }).notNull(),
    directCostPerDeal: bigint("direct_cost_per_deal", { mode: "bigint" }).notNull(),
    txCostBps: integer("tx_cost_bps").notNull(),
    freshUntil: timestamp("fresh_until", { withTimezone: true }).notNull(),
    /** Lowest price per unit the agent may offer (micro-USDC), enforced as the FLOOR_PRICE rule. Null: no explicit floor. */
    floorUnitPrice: bigint("floor_unit_price", { mode: "bigint" }),
    /** The floor stated in rupees (paise per unit), checked at the seller's current rate on every offer. Null: none. */
    floorUnitPriceInr: bigint("floor_unit_price_inr", { mode: "bigint" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("cost_models_product_version").on(t.productId, t.version)],
);

/** Append-only commercial policy versions. */
export const policies = pgTable(
  "policies",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull(),
    productId: text("product_id").notNull().references(() => products.id),
    version: integer("version").notNull(),
    minMarginBps: integer("min_margin_bps").notNull(),
    maxDiscountBps: integer("max_discount_bps").notNull(),
    approvalThreshold: bigint("approval_threshold", { mode: "bigint" }).notNull(),
    prepaidMinimum: bigint("prepaid_minimum", { mode: "bigint" }).notNull(),
    availableCapacityUnits: bigint("available_capacity_units", { mode: "bigint" }).notNull(),
    quoteTtlSeconds: integer("quote_ttl_seconds").notNull(),
    allowNonPositiveContribution: boolean("allow_non_positive_contribution").notNull().default(false),
    /**
     * How the agent negotiates inside the limits above (domain NegotiationStyle as JSON; omitted fields take the
     * defaults). Seller-private tactics, not a limit, so not part of the policy commitment. Null: all defaults.
     */
    negotiation: jsonb("negotiation"),
    /** 32-byte random salt for this version's commitment (hex). Kept private unless the seller reveals the version. */
    salt: text("salt"),
    /** policyCommitment(fields, salt) from @proteus/domain; carried in every quote's public terms. */
    policyCommit: text("policy_commit"),
    /** ProteusPolicyRegistry commitBySig transaction, once this version is on chain for the seller's ERC-8004 agent. */
    commitTx: text("commit_tx"),
    /** Walrus proof (Morse "proteus-policies"): one entry per product, one revision per version. Null until written. */
    walrusEntryId: integer("walrus_entry_id"),
    walrusRevisionId: integer("walrus_revision_id"),
    walrusBlobId: text("walrus_blob_id"),
    /** Walrus network the blob above is on ("testnet" | "mainnet"); null for rows written before the network switch (testnet). */
    walrusNetwork: text("walrus_network"),
    walrusError: text("walrus_error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("policies_product_version").on(t.productId, t.version)],
);

export const negotiations = pgTable(
  "negotiations",
  {
    id: text("id").primaryKey(),
    publicId: text("public_id").notNull().unique(),
    orgId: text("org_id").notNull(),
    productId: text("product_id").notNull(),
    buyerAddress: text("buyer_address"),
    /** sha256 of the buyer's negotiation key (returned once at start). Null for negotiations started before keys existed. */
    buyerKeyHash: text("buyer_key_hash"),
    /** The currency the buyer chose to see prices in ("USD" or "INR"); the agent quotes in it. Null: the seller's display currency. */
    currency: text("currency"),
    status: text("status").notNull().default("open"),
    /** domain Requirements, bigints as strings. */
    requirements: jsonb("requirements").notNull(),
    /** Latest candidate set snapshot (full, with economics). Private. */
    candidates: jsonb("candidates").notNull().default([]),
    /** Buyer-visible activity for ReasoningText/AgentActivity. */
    activity: jsonb("activity").notNull().default([]),
    /**
     * The agent's price-negotiation memory (domain ConcessionState: rounds, concessions given, stall count, the buyer's
     * last price, a final offer and when agent offers expire). Private: never in a buyer view. Holds no seller limit.
     */
    concession: jsonb("concession"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("negotiations_org_updated").on(t.orgId, t.updatedAt)],
);

export const turns = pgTable(
  "turns",
  {
    id: text("id").primaryKey(),
    negotiationId: text("negotiation_id").notNull().references(() => negotiations.id),
    seq: integer("seq").notNull(),
    role: text("role").notNull(), // buyer | agent | system
    kind: text("kind").notNull().default("message"), // message | offers | decision | clarify
    content: text("content").notNull(),
    /** Public payload (offers / decision) as stored for buyers. */
    payload: jsonb("payload"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("turns_negotiation_seq").on(t.negotiationId, t.seq)],
);

/** Append-only decision log: every candidate set, counter evaluation, quote, approval, blocked injection. */
export const decisions = pgTable(
  "decisions",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull(),
    negotiationId: text("negotiation_id").notNull(),
    kind: text("kind").notNull(),
    ruleIds: jsonb("rule_ids").notNull().default([]),
    candidateId: text("candidate_id"),
    summary: text("summary").notNull(),
    privateBasis: jsonb("private_basis").notNull(),
    publicExplanation: text("public_explanation").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("decisions_negotiation").on(t.negotiationId)],
);

/** Agent runs: adapter used, steps, duration. Seller-visible only. */
export const agentRuns = pgTable("agent_runs", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  negotiationId: text("negotiation_id").notNull(),
  adapter: text("adapter").notNull(),
  steps: jsonb("steps").notNull(),
  durationMs: integer("duration_ms").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const quotes = pgTable("quotes", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  negotiationId: text("negotiation_id").notNull(),
  productId: text("product_id").notNull(),
  candidateId: text("candidate_id").notNull(),
  /** Full candidate snapshot incl. economics (private). */
  candidate: jsonb("candidate").notNull(),
  /** Offer-level public terms (plaintext behind publicTermsHash). */
  publicTerms: jsonb("public_terms").notNull(),
  /** EIP-712 Terms message, bigints as strings. */
  terms: jsonb("terms").notNull(),
  termsHash: text("terms_hash").notNull(),
  dealIdOnchain: bigint("deal_id_onchain", { mode: "bigint" }).notNull(),
  status: text("status").notNull().default("draft"),
  costVersion: integer("cost_version").notNull(),
  policyVersion: integer("policy_version").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const approvals = pgTable("approvals", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  quoteId: text("quote_id").notNull().references(() => quotes.id),
  reason: text("reason").notNull(),
  ruleIds: jsonb("rule_ids").notNull(),
  status: text("status").notNull().default("pending"), // pending | approved | declined | expired
  decisionReason: text("decision_reason"),
  decidedBy: text("decided_by"),
  ownerSignature: text("owner_signature"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const deals = pgTable(
  "deals",
  {
    id: text("id").primaryKey(),
    publicId: text("public_id").notNull().unique(),
    orgId: text("org_id").notNull(),
    productId: text("product_id").notNull(),
    negotiationId: text("negotiation_id").notNull(),
    quoteId: text("quote_id").notNull().references(() => quotes.id),
    dealIdOnchain: bigint("deal_id_onchain", { mode: "bigint" }).notNull().unique(),
    /**
     * The DealEscrow the terms were signed against (the EIP-712 verifyingContract). Every later call for this deal goes
     * there, so deals signed before an escrow redeploy keep settling on the old contract. Null only on rows from before
     * this column; chain/escrows.ts fills those in at startup by matching termsHash against the known escrows.
     */
    escrowAddress: text("escrow_address"),
    buyerAddress: text("buyer_address").notNull(),
    sellerAddress: text("seller_address").notNull(),
    payeeAddress: text("payee_address").notNull(),
    terms: jsonb("terms").notNull(),
    publicTerms: jsonb("public_terms").notNull(),
    termsHash: text("terms_hash").notNull(),
    buyerSignature: text("buyer_signature").notNull(),
    sellerSignature: text("seller_signature").notNull(),
    status: text("status").notNull().default("awaiting_funding"),
    fundingTxHash: text("funding_tx_hash"),
    fundedAt: timestamp("funded_at", { withTimezone: true }),
    /** Balances as last reconciled from chain events. */
    deposit: bigint("deposit", { mode: "bigint" }).notNull().default(sql`0`),
    settled: bigint("settled", { mode: "bigint" }).notNull().default(sql`0`),
    refunded: bigint("refunded", { mode: "bigint" }).notNull().default(sql`0`),
    balancesSource: text("balances_source").notNull().default("pending"),
    lastReconciledBlock: bigint("last_reconciled_block", { mode: "bigint" }).notNull().default(sql`0`),
    /** Service credential hash (sha256 of the bearer key). Key shown once. */
    apiKeyHash: text("api_key_hash"),
    serviceStatus: text("service_status").notNull().default("pending"),
    /** Cumulative accepted (buyer-signed) usage. */
    acceptedUnits: bigint("accepted_units", { mode: "bigint" }).notNull().default(sql`0`),
    acceptedAmount: bigint("accepted_amount", { mode: "bigint" }).notNull().default(sql`0`),
    acceptedNonce: bigint("accepted_nonce", { mode: "bigint" }).notNull().default(sql`0`),
    sellerClosedAt: timestamp("seller_closed_at", { withTimezone: true }),
    refundTxHash: text("refund_tx_hash"),
    /**
     * Walrus deal dossier (Morse "proteus-deals"): entry id, latest revision and its blob, and the last Arc tx the
     * dossier covers (a newer settlement or refund appends a revision). Null until the first write succeeds.
     */
    walrusEntryId: integer("walrus_entry_id"),
    walrusRevisionId: integer("walrus_revision_id"),
    walrusBlobId: text("walrus_blob_id"),
    walrusCoveredTx: text("walrus_covered_tx"),
    /** Walrus network the dossier is on ("testnet" | "mainnet"); null for rows written before the network switch (testnet). */
    walrusNetwork: text("walrus_network"),
    walrusError: text("walrus_error"),
    walrusUpdatedAt: timestamp("walrus_updated_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("deals_org_created").on(t.orgId, t.createdAt), index("deals_buyer").on(t.buyerAddress)],
);

/** Every metered service request. Unique per (deal, requestId): retries never double charge. */
export const serviceRequests = pgTable(
  "service_requests",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull(),
    dealId: text("deal_id").notNull().references(() => deals.id),
    requestId: text("request_id").notNull(),
    status: text("status").notNull(), // delivered | failed | handoff
    billable: boolean("billable").notNull(),
    units: integer("units").notNull(),
    /** Cumulative billable units after this request (0 if not billable). */
    cumulativeUnits: bigint("cumulative_units", { mode: "bigint" }).notNull(),
    cumulativeCharged: bigint("cumulative_charged", { mode: "bigint" }).notNull(),
    input: jsonb("input").notNull(),
    output: jsonb("output").notNull(),
    evidenceDigest: text("evidence_digest").notNull(),
    sellerSignature: text("seller_signature"),
    latencyMs: integer("latency_ms").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("service_requests_deal_request").on(t.dealId, t.requestId)],
);

/** Buyer-signed cumulative acceptances and their settlement state. */
export const usageAcceptances = pgTable(
  "usage_acceptances",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull(),
    dealId: text("deal_id").notNull().references(() => deals.id),
    nonce: bigint("nonce", { mode: "bigint" }).notNull(),
    cumulativeUnits: bigint("cumulative_units", { mode: "bigint" }).notNull(),
    cumulativeAmount: bigint("cumulative_amount", { mode: "bigint" }).notNull(),
    receiptsRoot: text("receipts_root").notNull(),
    expiry: bigint("expiry", { mode: "bigint" }).notNull(),
    buyerSignature: text("buyer_signature").notNull(),
    sellerDeliverySignature: text("seller_delivery_signature").notNull(),
    settlementTxHash: text("settlement_tx_hash"),
    status: text("status").notNull().default("submitted"), // submitted | confirmed | failed
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("usage_acceptances_deal_nonce").on(t.dealId, t.nonce)],
);

/** Onchain transactions we sent or observed. Unique by tx hash. */
export const chainTxs = pgTable(
  "chain_txs",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id"),
    dealId: text("deal_id"),
    kind: text("kind").notNull(), // fund | settle | refund | close_term | approve
    txHash: text("tx_hash").notNull(),
    submittedVia: text("submitted_via").notNull(), // buyer-wallet | circle | viem
    status: text("status").notNull().default("pending"), // pending | confirmed | failed
    blockNumber: bigint("block_number", { mode: "bigint" }),
    meta: jsonb("meta"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("chain_txs_hash").on(t.txHash)],
);

/** Onchain events observed by the reconciler. Unique by (txHash, logIndex). */
export const chainEvents = pgTable(
  "chain_events",
  {
    id: text("id").primaryKey(),
    dealIdOnchain: bigint("deal_id_onchain", { mode: "bigint" }).notNull(),
    name: text("name").notNull(),
    txHash: text("tx_hash").notNull(),
    logIndex: integer("log_index").notNull(),
    blockNumber: bigint("block_number", { mode: "bigint" }).notNull(),
    args: jsonb("args").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("chain_events_tx_log").on(t.txHash, t.logIndex)],
);

/** Append-only double-entry journal. Each entry has balanced lines in `lines`. */
export const journalEntries = pgTable("journal_entries", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  dealId: text("deal_id"),
  kind: text("kind").notNull(), // funding | earned | settlement | refund
  memo: text("memo").notNull(),
  /** [{ account, debit, credit }] micro strings. */
  lines: jsonb("lines").notNull(),
  evidence: jsonb("evidence").notNull(), // { txHash?, requestIds?, acceptanceId? }
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  kind: text("kind").notNull(), // sandbox | siwe
  address: text("address"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Sample store for the first-party order-support adapter. Explicitly labeled demo data. */
export const sampleOrders = pgTable("sample_orders", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  orderId: text("order_id").notNull().unique(),
  email: text("email").notNull(),
  status: text("status").notNull(),
  carrier: text("carrier"),
  tracking: text("tracking"),
  eta: text("eta"),
  items: jsonb("items").notNull(),
  total: text("total").notNull(),
});

/**
 * Buyer ratings of sellers, each one an ERC-8004 ReputationRegistry giveFeedback transaction on Arc that the server
 * verified: posted by the deal's buyer address, for the seller's agentId, tagged ("proteus-deal", <on-chain dealId>),
 * on a deal with settled USDC. One rating per deal; a newer verified rating replaces the older one.
 */
export const sellerRatings = pgTable("seller_ratings", {
  dealId: text("deal_id").primaryKey(),
  orgId: text("org_id").notNull(),
  agentId: text("agent_id").notNull(),
  buyerAddress: text("buyer_address").notNull(),
  /** 1 to 5 stars (ERC-8004 value with valueDecimals 0). */
  value: integer("value").notNull(),
  /** USDC settled on the deal when the rating was verified (micro), used as the rating's weight. */
  weight: bigint("weight", { mode: "bigint" }).notNull(),
  txHash: text("tx_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  /** "verified" (WhatsApp or a Proteus account with an email) counts fully; "wallet" counts half. Null until checked. */
  buyerTier: text("buyer_tier"),
  /** Link check between buyer and seller: "pending", "clear" or "linked". Only "clear" ratings count. */
  linkStatus: text("link_status").notNull().default("pending"),
  /** Why a rating is linked to the seller (public, no private data). */
  linkReason: text("link_reason"),
  linkCheckedAt: timestamp("link_checked_at", { withTimezone: true }),
});

/**
 * Disputes opened on DealEscrow (openDispute by the buyer or the seller). The reason is stored here and only its hash
 * goes on chain; the arbiter can only split the deal's unspent balance between buyer and seller (resolveDispute).
 */
export const disputes = pgTable("disputes", {
  dealId: text("deal_id").primaryKey(),
  orgId: text("org_id").notNull(),
  openedBy: text("opened_by").notNull(),
  reason: text("reason").notNull(),
  reasonHash: text("reason_hash").notNull(),
  openTx: text("open_tx").notNull(),
  status: text("status").notNull().default("open"),
  toSeller: bigint("to_seller", { mode: "bigint" }),
  toBuyer: bigint("to_buyer", { mode: "bigint" }),
  resolveTx: text("resolve_tx"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
});

/** Where a seller wants deal events: email, Telegram chat, and/or an HMAC-signed webhook. */
export const notificationSettings = pgTable("notification_settings", {
  orgId: text("org_id").primaryKey(),
  email: text("email"),
  telegramChatId: text("telegram_chat_id"),
  webhookUrl: text("webhook_url"),
  /** HMAC-SHA256 key for the X-Proteus-Signature header, encrypted at rest; shown to the seller once. */
  webhookSecretEnc: text("webhook_secret_enc"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Outbox: each deal event is written once (unique key) and delivered by the reconciler tick with retries. */
export const notifications = pgTable(
  "notifications",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull(),
    dealId: text("deal_id"),
    event: text("event").notNull(),
    /** Unique per event occurrence, e.g. "<event>:<txHash>", so a re-scanned block never notifies twice. */
    dedupeKey: text("dedupe_key").notNull(),
    payload: jsonb("payload").notNull(),
    status: text("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("notifications_dedupe").on(t.dedupeKey)],
);

/** A seller's own catalog endpoint. Proteus pulls stock, cost and order rules from it; every change becomes a new
 * policy or cost version exactly like an edit in the dashboard (and a new policy version is committed on Arc). */
export const catalogSyncs = pgTable("catalog_syncs", {
  orgId: text("org_id").primaryKey(),
  url: text("url").notNull(),
  /** Optional header the endpoint expects, e.g. "authorization" or "x-api-key"; its value is stored encrypted. */
  authHeader: text("auth_header"),
  secretEnc: text("secret_enc"),
  enabled: boolean("enabled").notNull().default(true),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  lastStatus: text("last_status"),
  lastResult: jsonb("last_result"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/* ---------------------------------------------------------------- WhatsApp channel */

/** A seller's own WhatsApp Business number (Cloud API). The access token is sealed with the seller's data key. */
export const whatsappAccounts = pgTable("whatsapp_accounts", {
  orgId: text("org_id").primaryKey(),
  phoneNumberId: text("phone_number_id").notNull().unique(),
  displayPhone: text("display_phone"),
  tokenEnc: text("token_enc").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * One buyer's WhatsApp conversation with one seller. The buyer is known only by an HMAC of Meta's business-scoped
 * user id; the ids needed to reply are sealed with the seller's key. No phone number or name is stored in clear.
 */
export const whatsappSessions = pgTable(
  "whatsapp_sessions",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull(),
    senderHash: text("sender_hash").notNull(),
    contactEnc: text("contact_enc").notNull(),
    negotiationId: text("negotiation_id"),
    productSlug: text("product_slug"),
    optedInAt: timestamp("opted_in_at", { withTimezone: true }),
    optedOutAt: timestamp("opted_out_at", { withTimezone: true }),
    /** While set and in the future, the agent stays quiet and the seller's team replies. */
    humanUntil: timestamp("human_until", { withTimezone: true }),
    lastInboundAt: timestamp("last_inbound_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("whatsapp_sessions_sender").on(t.orgId, t.senderHash), index("whatsapp_sessions_neg").on(t.negotiationId)],
);

/** Consent and handoff log: opt_in, opt_out, human, resume. Kept for audit; carries no message text. */
export const whatsappEvents = pgTable("whatsapp_events", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  senderHash: text("sender_hash").notNull(),
  event: text("event").notNull(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
});

/** Message ids already handled, so Meta's webhook retries are processed once. */
export const whatsappInbound = pgTable("whatsapp_inbound", {
  wamid: text("wamid").primaryKey(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
});

/** Opaque, short-lived links sent in chat. They open the offer page without putting any id in the chat text. */
export const whatsappLinks = pgTable("whatsapp_links", {
  token: text("token").primaryKey(),
  orgId: text("org_id").notNull(),
  quoteId: text("quote_id").notNull(),
  senderHash: text("sender_hash").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * What a buyer connects to a Proteus-run service for its deal: a Google Calendar (OAuth tokens) or the business
 * profile the agent answers from (hours, services, prices, timezone). `data` is sealed with the seller org's vault
 * key; tokens are never returned by any endpoint.
 */
export const serviceConnections = pgTable(
  "service_connections",
  {
    id: text("id").primaryKey(),
    dealId: text("deal_id").notNull(),
    orgId: text("org_id").notNull(),
    /** "google_calendar" | "business_profile" */
    kind: text("kind").notNull(),
    data: jsonb("data").notNull(),
    /** Public label, e.g. the connected calendar's email. */
    label: text("label"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("service_connections_deal_kind").on(t.dealId, t.kind)],
);

/**
 * Human progress on a deal that the chain does not show: a seller's order status for physical goods (accepted,
 * in production, shipped with tracking) and a buyer's status on a service request (a booking confirmed or done).
 * `data` ({ note?, url? }) is sealed with the seller org's vault key; only the deal's buyer and seller read it.
 */
export const dealUpdates = pgTable(
  "deal_updates",
  {
    id: text("id").primaryKey(),
    dealId: text("deal_id").notNull(),
    orgId: text("org_id").notNull(),
    /** "seller" | "buyer" */
    actor: text("actor").notNull(),
    /** "order_status" | "request_status" */
    kind: text("kind").notNull(),
    status: text("status").notNull(),
    /** For request_status: the service request it marks. */
    requestId: text("request_id"),
    data: jsonb("data"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("deal_updates_deal").on(t.dealId)],
);

/**
 * Seller API keys for the /api/v1/seller endpoints. Only a SHA-256 of the key is stored, plus a short non-secret
 * prefix and the last 4 characters for the masked view; the full key is returned once, by create or regenerate.
 * `env` is "test" (Arc testnet data) or "live" (Arc mainnet data); a key only works on a deployment of its network.
 * Regenerating with an overlap sets `expiresAt` on the old key; revoking sets `revokedAt` and takes effect at once.
 */
export const sellerApiKeys = pgTable(
  "seller_api_keys",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull(),
    name: text("name").notNull(),
    env: text("env").notNull(), // test | live
    keyHash: text("key_hash").notNull(),
    /** Non-secret display prefix, e.g. "psk_live_Ab3x". */
    prefix: text("prefix").notNull(),
    last4: text("last4").notNull(),
    scopes: jsonb("scopes").notNull(),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    /** Set when the key was replaced with an overlap: it keeps working until then. */
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    /** The key that replaced this one on regenerate. */
    replacedBy: text("replaced_by"),
  },
  (t) => [uniqueIndex("seller_api_keys_hash").on(t.keyHash), index("seller_api_keys_org").on(t.orgId)],
);

/**
 * "Create your deal agent": one reading of a seller's website and the seller's answers in the chat that follows. The
 * scraped catalog (`result`) is the seller's own public website. The answers carry the private floors, so they are
 * stored encrypted. Nothing becomes a product until the seller confirms; `published` records what was created.
 */
export const catalogImports = pgTable(
  "catalog_imports",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    /** The seller org the products were published to (null until published). */
    orgId: text("org_id"),
    url: text("url").notNull(),
    status: text("status").notNull().default("running"), // running | ready | publishing | failed | published
    progress: jsonb("progress").notNull().default([]),
    result: jsonb("result"),
    /** BuilderAnswers as AES-GCM ciphertext (crypto.ts): floors and discounts are seller-private. */
    answersEnc: text("answers_enc"),
    /** The chat transcript the seller sees (agent and seller lines, no secrets). */
    transcript: jsonb("transcript").notNull().default([]),
    error: text("error"),
    published: jsonb("published"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("catalog_imports_user").on(t.userId, t.createdAt)],
);

/* ---------------------------------------------------------------- direct payments (rupees and international) */

/**
 * A seller's own payment gateway account (Razorpay or Cashfree). Payment links are created on the seller's account, so
 * the buyer pays the seller and Proteus never holds the money. The secrets are sealed with the seller's data key and
 * never returned or logged. `webhookToken` is the random path segment of this seller's webhook URL.
 */
export const paymentGateways = pgTable(
  "payment_gateways",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull(),
    provider: text("provider").notNull(), // razorpay | cashfree
    mode: text("mode").notNull(), // test | live
    /** Public half of the credentials: a Razorpay key id or a Cashfree app id. */
    keyId: text("key_id").notNull(),
    secretEnc: text("secret_enc").notNull(),
    webhookSecretEnc: text("webhook_secret_enc"),
    webhookToken: text("webhook_token").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("payment_gateways_org_provider").on(t.orgId, t.provider), uniqueIndex("payment_gateways_token").on(t.webhookToken)],
);

/**
 * An accepted offer paid straight to the seller (rupees by UPI or the seller's gateway, or an overseas payment through
 * the seller's own collection account), instead of USDC escrow. One per quote. Amounts are in the order's currency's
 * minor unit: paise for INR, cents for USD. The buyer's details are sealed with the seller's data key.
 */
export const directOrders = pgTable(
  "direct_orders",
  {
    id: text("id").primaryKey(),
    publicId: text("public_id").notNull().unique(),
    orgId: text("org_id").notNull(),
    quoteId: text("quote_id").notNull().unique(),
    negotiationId: text("negotiation_id").notNull(),
    productId: text("product_id").notNull(),
    currency: text("currency").notNull(), // INR | USD
    total: bigint("total", { mode: "bigint" }).notNull(),
    /** The offer's USDC total (micro), for reference: what the same offer costs in USDC. */
    usdcTotal: bigint("usdc_total", { mode: "bigint" }).notNull(),
    /** The rupee rate the total was fixed at (FxRate), for a rupee order converted from USDC. */
    rate: jsonb("rate"),
    /** { name, email?, phone?, company? }, sealed. */
    buyer: jsonb("buyer").notNull(),
    /** What was bought, public: { product, tier, units, unitLabel }. */
    summary: jsonb("summary").notNull(),
    status: text("status").notNull().default("awaiting_payment"), // awaiting_payment | part_paid | paid | cancelled
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("direct_orders_org_created").on(t.orgId, t.createdAt)],
);

/**
 * One amount asked of the buyer on a direct order: the whole order, or an advance and later the balance. A buyer's
 * payment reference (UTR) only marks it "reported"; it is "paid" when the seller confirms it or a verified gateway
 * webhook says so. Never on the buyer's word alone.
 */
export const paymentRequests = pgTable(
  "payment_requests",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull(),
    orderId: text("order_id").notNull().references(() => directOrders.id),
    seq: integer("seq").notNull(),
    kind: text("kind").notNull(), // full | advance | balance
    currency: text("currency").notNull(),
    amount: bigint("amount", { mode: "bigint" }).notNull(),
    /** Short reference the buyer's payment carries (UPI note and transaction reference, gateway reference id). */
    reference: text("reference").notNull().unique(),
    status: text("status").notNull().default("open"), // open | reported | paid | cancelled
    /** The buyer's reported payment reference (UTR or the overseas transfer id), sealed. */
    buyerRef: text("buyer_ref"),
    /** How it was paid once paid: upi | razorpay | cashfree | international | other. */
    paidVia: text("paid_via"),
    gatewayProvider: text("gateway_provider"),
    gatewayLinkId: text("gateway_link_id"),
    gatewayLinkUrl: text("gateway_link_url"),
    gatewayPaymentId: text("gateway_payment_id"),
    confirmedBy: text("confirmed_by"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("payment_requests_order_seq").on(t.orderId, t.seq), index("payment_requests_link").on(t.gatewayLinkId)],
);

/** Append-only audit trail of a direct order: who did what, when. `data` holds no secrets; buyer details stay sealed. */
export const paymentEvents = pgTable(
  "payment_events",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull(),
    orderId: text("order_id").notNull(),
    requestId: text("request_id"),
    actor: text("actor").notNull(), // buyer | seller | gateway | api | system
    /** Who exactly: a user id, an API key id, or the gateway name. */
    actorRef: text("actor_ref"),
    event: text("event").notNull(),
    data: jsonb("data"),
    /** Gateway event id, so a webhook retry is applied once. */
    dedupeKey: text("dedupe_key"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("payment_events_order").on(t.orderId, t.createdAt), uniqueIndex("payment_events_dedupe").on(t.dedupeKey)],
);

/** Recent webhook deliveries per seller (sample tests and real events), trimmed to the newest few dozen. */
export const webhookDeliveries = pgTable(
  "webhook_deliveries",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull(),
    event: text("event").notNull(),
    /** The outbox row this delivery sent, when it was a real event. */
    notificationId: text("notification_id"),
    url: text("url").notNull(),
    ok: boolean("ok").notNull(),
    statusCode: integer("status_code"),
    latencyMs: integer("latency_ms").notNull(),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("webhook_deliveries_org").on(t.orgId, t.createdAt)],
);

/**
 * Morse publications this server writes to on Walrus (created once per network, on first use). `name` is the row key:
 * the publication name on testnet ("proteus-deals"), and "<name>@mainnet" on mainnet (walrus-proofs pubKey).
 */
export const walrusPublications = pgTable("walrus_publications", {
  name: text("name").primaryKey(),
  network: text("network").notNull(),
  slug: text("slug").notNull(),
  publicationId: text("publication_id").notNull(),
  publisherCapId: text("publisher_cap_id").notNull(),
  ownerCapId: text("owner_cap_id").notNull(),
  collection: text("collection").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
