/**
 * Wire types for docs/api.md (v0). Money is integer micro-USDC as a decimal string ("1440000000" = $1,440);
 * fields ending in `Usd` are display decimals. Units are integer strings. Never parse money into JS numbers.
 */
import type { UsageAckBody } from "@proteus/domain";

export type MicroStr = string;
export type UnitsStr = string;
export type Hex = `0x${string}`;
export type Address = `0x${string}`;
export type IsoTime = string;
export type NetworkLabel = "testnet" | "mainnet" | "sandbox" | "illustrative";
export type SellerLabel = "sandbox" | "live";

export interface Health {
  ok: boolean;
  network: NetworkLabel;
  chainId: number;
  escrowAddress: Address;
  usdcAddress: Address;
  agentAdapter: "rule-based" | "anthropic";
  relayer: "circle" | "viem" | "none";
  /** Explorer base URL for this deployment's chain. */
  explorer?: string;
  /** The same product on the other network, when deployed, for the header switch. */
  peer?: { network: "testnet" | "mainnet"; url: string } | null;
  /** Server feature flags that change what the site shows. */
  features?: { inviteGate?: boolean; admin?: boolean; [k: string]: boolean | undefined };
  /** Which sign-in the site should offer, and the public ids it needs. */
  auth?: { provider: "privy" | "circle"; privyAppId: string; circleAppId: string | null; circleChain: string; circleEmail?: boolean; devBypass?: boolean };
}

export interface PublicTier {
  id: string;
  name: string;
  includedUnits: UnitsStr;
  unitPriceUsd: string;
  prepaidTotalUsd: string;
  /** The prepaid total in micro-USDC (what escrow takes). */
  prepaidTotal?: MicroStr;
  includes: string[];
  /** In rupees ("1050.00"): the seller's own price (stated) or the USDC converted at the rate; null without a rate. */
  inr?: { unitPrice: string; prepaidTotal: string; stated: boolean } | null;
}

/** A dated rate: rupees per 1 USD (USDC). */
export interface FxRateWire {
  currency: "INR";
  perUsd: string;
  asOf: string;
  kind: "fixed" | "reference";
  source: string;
}

export type CurrencyCode = "USD" | "INR";

/** How a seller shows prices: which currency first, and the rate rupee amounts are stated at (null: none). */
export interface SellerCurrency {
  display: CurrencyCode;
  rate: FxRateWire | null;
  mode?: "fixed" | "reference" | null;
  reference?: FxRateWire | null;
}

/** An offer in rupees, fixed at its dated rate. */
export interface LocalPriceWire {
  currency: "INR";
  unitPrice: string;
  total: string;
  stated: boolean;
  rate: FxRateWire;
}

/** Public seller identity. Logo is an https URL, a site asset path or a small data URL. */
export interface SellerBrand {
  logoUrl?: string;
  /** Square icon for avatars; the wordmark stays in logoUrl. */
  markUrl?: string;
  tagline?: string;
  category?: string;
  website?: string;
  accent?: string;
  /** Public profiles (https links on each network's own domain). */
  socials?: { x?: string; instagram?: string; farcaster?: string };
  /** Verified by Proteus AI (platform-set). */
  verified?: boolean;
}

/** Real per-seller numbers from the deals table (micro-USDC strings). */
export interface SellerStats {
  dealsFunded: number;
  settled: MicroStr;
  inEscrow: MicroStr;
  since: IsoTime;
  /** Verified ERC-8004 ratings: distinct buyers counted, their average, a ranking score with a neutral prior,
   *  ratings excluded as linked to the seller, ratings still being checked, and USDC settled behind the counted votes. */
  ratings?: { count: number; verifiedBuyers: number; average: number; score: number; excluded: number; beforeChecks: number; pending: number; settledBehind: MicroStr } | null;
}

/** The seller's ERC-8004 agent on Arc (owned by the seller's wallet), or null until it registers. */
export interface SellerAgent {
  agentId: string;
  /** eip155:<chainId>:<IdentityRegistry> */
  agentRegistry: string;
  /** The ERC-8004 registration transaction, sent from the seller's own wallet. */
  registeredTx?: string | null;
}

export type ServiceKind = "seller-endpoint" | "sample-store" | "example";

export type RequestFieldType = "text" | "textarea" | "number" | "file";
export interface RequestField {
  key: string;
  label: string;
  type: RequestFieldType;
  required?: boolean;
  placeholder?: string;
  hint?: string;
}
export interface RequestSpec {
  intro?: string;
  fields: RequestField[];
}

export interface PublicProduct {
  /** Scheduling services: what they do on this deployment, in plain words (server/src/services/calendar.ts). */
  today?: string[];
  slug: string;
  name: string;
  summary?: string | null;
  category?: string | null;
  maxUnitsPerDeal?: UnitsStr;
  payPerCallUsd?: string | null;
  service?: ServiceKind;
  request?: RequestSpec | null;
  billableUnit: string;
  unitLabel: string;
  capabilities: string[];
  supportedIntegrations: string[];
  tiers: PublicTier[];
  /** The seller's currency and rate (also on every product, so a product page alone can show rupees). */
  currency?: { display: CurrencyCode; rate: FxRateWire | null };
  termDays: number;
  refundPolicy: string;
  starters: string[];
  /** Public lines the seller's own website gave (minimum order, lead time, samples); never a source of prices. */
  knowledge?: { notes?: string[] } | null;
  network?: NetworkLabel;
}

export interface PublicSeller {
  slug: string;
  name: string;
  label: SellerLabel;
  brand?: SellerBrand;
  stats?: SellerStats;
  agent?: SellerAgent | null;
  currency?: SellerCurrency;
  products: PublicProduct[];
  network?: NetworkLabel;
}

export interface UnitPriceWire {
  num: string;
  den: string;
}

export type CandidateStatus = "eligible" | "approval_required" | "rejected";
export type CandidateOrigin = "tier" | "budget_fit" | "requested_units" | "counter" | "seller_counter";

/** PublicCandidate from @proteus/domain over the wire (bigints as strings) plus display fields. */
export interface Offer {
  candidateId: string;
  tierId: string;
  tierName: string;
  units: UnitsStr;
  unitPrice: UnitPriceWire;
  prepaidTotal: MicroStr;
  overagePrice?: UnitPriceWire;
  includes: string[];
  supportedIntegrations: string[];
  unsupportedIntegrations: string[];
  status: CandidateStatus;
  origin: CandidateOrigin;
  origins: CandidateOrigin[];
  publicReasons: string[];
  unitPriceUsd: string;
  prepaidTotalUsd: string;
  overagePriceUsd?: string;
  /** The offer in rupees with the rate it is fixed at; null when the seller has no rate. */
  local?: LocalPriceWire | null;
}

export interface WireRequirements {
  desiredUnits?: UnitsStr;
  budget?: MicroStr;
  /** The budget as the buyer said it in rupees, in paise ("4500000" is ₹45,000); budget is it in micro-USDC. */
  budgetInr?: string;
  integrations: string[];
  openQuestions: string[];
  assumptions: string[];
}

export type TurnRole = "buyer" | "agent" | "system";
export type TurnKind = "message" | "offers" | "decision" | "clarify" | "consult";

/** A recommendation on a store conversation that is not on one product yet (turn kind "consult"). */
export interface ConsultPayload {
  intro: string;
  picks: { slug: string; name: string; unitLabel: string; reason: string; fromPrice: string | null }[];
  questions: string[];
  needs: { occasion?: string; audience?: string; quantity?: number; budgetTotal?: number; budgetUnit?: number; deadline?: string; branding?: boolean };
}
/**
 * The agent's answer to a counteroffer. approved: your price is accepted. countered: the agent came down to a new
 * offer. held: the price stays where it was for now. final: best and final, until expiresAt when below list. paused:
 * the agent has stopped negotiating price until you bring something new. rejected: outside a limit other than price.
 */
export type CounterDecisionKind = "approved" | "approval_required" | "rejected" | "countered" | "held" | "final" | "paused";

export interface Turn {
  id: string;
  role: TurnRole;
  content: string;
  createdAt: IsoTime;
  kind?: TurnKind;
  offers?: Offer[];
  decision?: { decision: CounterDecisionKind; reasons: string[]; offer?: Offer; alternative?: Offer; expiresAt?: IsoTime; final?: boolean };
  consult?: ConsultPayload;
}

export interface ActivityItem {
  at: IsoTime;
  label: string;
  state: "done" | "working";
}

export interface Negotiation {
  id: string;
  publicId: string;
  sellerSlug: string;
  sellerName?: string;
  sellerBrand?: SellerBrand;
  productSlug: string;
  productName?: string;
  productSummary?: string | null;
  termDays?: number;
  unitLabel?: string;
  labels?: { seller?: SellerLabel; network?: string; pricing?: string };
  status: "open" | "quoted" | "accepted" | "closed";
  requirements: WireRequirements;
  turns: Turn[];
  offers: Offer[];
  activity: ActivityItem[];
  /** buyer: the currency the agent quotes in; display: the seller's; rate: what rupee amounts are stated at. */
  currency?: { buyer: CurrencyCode; display: CurrencyCode; rate: FxRateWire | null };
  network?: NetworkLabel;
}

/** EIP-712 Terms message, all uint/bigint fields as decimal strings. */
export interface TermsWire {
  dealId: string;
  buyer: Address;
  seller: Address;
  payee: Address;
  usdc: Address;
  productId: Hex;
  unitNum: string;
  unitDen: string;
  maxUnits: string;
  prepaid: MicroStr;
  start: string;
  end: string;
  grace: string;
  publicTermsHash: Hex;
  nonce: string;
  expiry: string;
}

export interface TypedDataField {
  name: string;
  type: string;
}

export interface TypedDataWire<P extends string = string, M = Record<string, unknown>> {
  domain: { name: string; version: string; chainId: number | string; verifyingContract: Address };
  types: Record<string, TypedDataField[]>;
  primaryType: P;
  message: M;
}

export interface PublicTerms {
  includes: string[];
  billableUnit: string;
  integrations: string[];
  refundPolicy: string;
  termDays: number;
  overage?: string;
}

export type QuoteStatus = "draft" | "approval_required" | "approved" | "declined" | "accepted" | "expired";

export interface Quote {
  id: string;
  negotiationId: string;
  /** The deal created from this quote once it was accepted, else null. */
  dealId?: string | null;
  status: QuoteStatus;
  offer: Offer;
  expiresAt: IsoTime;
  chainId: number;
  escrowAddress: Address;
  usdcAddress: Address;
  terms: TermsWire;
  typedData: TypedDataWire<"Terms", TermsWire>;
  publicTerms: PublicTerms & { localPrice?: LocalPriceWire };
  /** "You pay 485.55 USDC (₹45,000 at ₹92.68/$, rate fixed for this offer)", from the signed public terms. */
  payLine?: string;
  seller?: { slug: string; display: CurrencyCode };
  approval?: { id: string; status: "pending" | "approved" | "declined"; reason: string; decidedAt?: IsoTime };
  network?: NetworkLabel;
  /** How the buyer can pay: USDC escrow, and rupees or an overseas payment straight to the seller when it takes them. */
  payments?: QuotePayments;
}

export type DealStatus = "awaiting_funding" | "funding_pending" | "funded" | "active" | "closed" | "disputed";

export interface Deal {
  id: string;
  publicId: string;
  status: DealStatus;
  chainId: number;
  /** Null when the deal was signed on an escrow this service no longer lists. */
  escrowAddress: Address | null;
  usdcAddress: Address;
  dealIdOnchain: string;
  terms: TermsWire;
  publicTerms: PublicTerms;
  signatures: { buyer: Hex; seller: Hex };
  buyerAddress: Address;
  sellerPayee: Address;
  funding: { txHash?: Hex; confirmedAt?: IsoTime; explorerUrl?: string };
  balances: { deposit: MicroStr; settled: MicroStr; refunded: MicroStr; remaining: MicroStr; source: "chain" | "pending" };
  service: { status: "pending" | "provisioned" | "suspended"; endpoint: string; apiKey?: string; docsUrl: string; request?: RequestSpec | null; sellerDelivered?: boolean; sampleStore?: { label: string; orderIds: string[] } };
  usage: { units: UnitsStr; charged: MicroStr; settled: MicroStr };
  refundableAt: IsoTime;
  explorer: { escrow: string; funding?: string; settlements: string[]; refund?: string };
  labels: { network: "testnet"; seller: SellerLabel };
  network?: NetworkLabel;
}

export type ReceiptStatus = "delivered" | "failed" | "handoff";

export interface Receipt {
  requestId: string;
  status: ReceiptStatus;
  units: UnitsStr;
  chargedCumulative: MicroStr;
  digest: Hex;
  createdAt: IsoTime;
  answerPreview: string;
}

export interface AcceptanceWire {
  dealId: string;
  termsHash: Hex;
  cumulativeAmount: MicroStr;
  cumulativeUnits: UnitsStr;
  receiptsRoot: Hex;
  nonce: string;
  expiry: string;
}

export interface UsageResponse {
  receipts: Receipt[];
  cumulativeUnits: UnitsStr;
  cumulativeCharged: MicroStr;
  settledOnchain: MicroStr;
  pendingAcceptance?: { typedData: TypedDataWire<"Acceptance", AcceptanceWire>; acceptance: AcceptanceWire };
}

export type { UsageAckBody };

export interface UsageAckResponse {
  /** txHash can be absent while the settlement is queued (and always in mock mode). */
  settlement: { txHash?: Hex; status: string };
  deal: Deal;
}

export interface RefundResponse {
  status: "submitted" | "too_early";
  refundableAt: IsoTime;
  txHash?: Hex;
}

/** Free-form request body for a service call. The product's request spec says which keys the seller expects. */
export type ExecuteInput = Record<string, unknown>;

export interface ExecuteResponse {
  requestId: string;
  status: ReceiptStatus;
  billable: boolean;
  units: UnitsStr;
  answer: string;
  source: { store: string; orderId?: string; fields: string[] };
  receipt: { digest: Hex; sellerSignature: Hex };
  deal: { cumulativeUnits: UnitsStr; cumulativeCharged: MicroStr; remaining: MicroStr };
}

/* Review (public, redacted) */
export interface ReviewListItem {
  publicId: string;
  sellerLabel: SellerLabel;
  productName: string;
  status: string;
  fundedUsd: string;
  settledUsd: string;
  refundedUsd: string;
  network: NetworkLabel;
  createdAt: IsoTime;
}

export type ReviewEventKind = "quote" | "accept" | "fund" | "service" | "usage_accept" | "settle" | "refund";

export interface ReviewRecord {
  timeline: { at: IsoTime; kind: ReviewEventKind; summary: string; txHash?: Hex; explorerUrl?: string }[];
  termsHash: Hex;
  publicTerms: PublicTerms;
  balances: Deal["balances"];
  labels: { network: NetworkLabel; seller: SellerLabel };
}

/* Seller console (/api/app/*). Shapes the doc leaves open are typed loosely on purpose. */
export interface SellerOrg {
  slug: string;
  name: string;
  label: SellerLabel;
}

export interface SellerOverview {
  quotes: number;
  approvalsPending: number;
  dealsFunded: number;
  fundedValue: MicroStr;
  earnedSettled: MicroStr;
  pendingLiability: MicroStr;
  refunded: MicroStr;
  usageUnits: UnitsStr;
  labels: { network: NetworkLabel; seller: SellerLabel };
}

export interface EconomicsWire {
  expectedRevenue: MicroStr;
  expectedVariableCost: MicroStr;
  expectedTxCost: MicroStr;
  allocatedDirectCost: MicroStr;
  expectedContribution: MicroStr;
  expectedContributionMarginBps: string;
  discountBps: string;
}

export type CandidateWithEconomics = Omit<Offer, "publicReasons"> & { rules: string[]; economics: EconomicsWire; publicReasons?: string[] };

export interface ProductWithPrivate extends PublicProduct {
  id: string;
  maxUnitsPerDeal: UnitsStr;
  cost: { version: number; variableCostPerUnit: MicroStr; directCostPerDeal: MicroStr; txCostBps: number; freshUntil: number | IsoTime; floorUnitPrice?: MicroStr; /** Paise per unit, checked at the seller's rate. */ floorUnitPriceInr?: string };
  policy: {
    version: number;
    minMarginBps: number;
    maxDiscountBps: number;
    approvalThreshold: MicroStr;
    prepaidMinimum: MicroStr;
    availableCapacityUnits: UnitsStr;
    quoteTtlSeconds: number;
    allowNonPositiveContribution?: boolean;
  };
  previewCases?: { label: string; desiredUnits?: UnitsStr; budget?: MicroStr }[];
  [k: string]: unknown;
}

export interface NegotiationSummary {
  id: string;
  publicId: string;
  sellerSlug?: string;
  sellerName?: string;
  sellerLabel?: SellerLabel;
  sellerBrand?: SellerBrand;
  productName?: string;
  productSlug: string;
  status: Negotiation["status"];
  createdAt: IsoTime;
  updatedAt?: IsoTime;
  turns?: number;
  bestOfferUsd?: string;
  [k: string]: unknown;
}

export interface DecisionLog {
  id: string;
  at: IsoTime;
  kind: "candidates" | "counter" | "concession" | "quote" | "approval" | "injection_blocked";
  ruleIds: string[];
  candidateId?: string;
  summary: string;
  privateBasis: Record<string, unknown>;
  publicExplanation: string;
}

export interface AgentRun {
  id: string;
  at: IsoTime;
  adapter: string;
  steps: { at: IsoTime; label: string; state: "done" | "working" | "blocked"; detail?: string }[];
  durationMs: number;
}

export type SellerNegotiation = Negotiation & { candidates: CandidateWithEconomics[]; decisions: DecisionLog[]; agentRuns: AgentRun[] };

export interface Approval {
  id: string;
  quoteId: string;
  status: "pending" | "approved" | "declined";
  reason: string;
  createdAt: IsoTime;
  decidedAt?: IsoTime;
  offer?: Offer;
  economics?: EconomicsWire;
  [k: string]: unknown;
}

export interface DealSummary {
  id: string;
  publicId: string;
  status: DealStatus;
  productSlug?: string;
  deposit: MicroStr;
  settled: MicroStr;
  remaining: MicroStr;
  createdAt: IsoTime;
  [k: string]: unknown;
}

export interface JournalEntry {
  id: string;
  at: IsoTime;
  kind: string;
  debit?: string;
  credit?: string;
  amount: MicroStr;
  memo: string;
  txHash?: Hex;
  [k: string]: unknown;
}

export type SellerDeal = Omit<Deal, "status"> & { status: DealStatus | "settled"; chainStatus?: DealStatus; economics: EconomicsWire | Record<string, unknown>; journal: JournalEntry[]; chainTxs: { kind: string; txHash: Hex; at: IsoTime; explorerUrl?: string }[] };

export interface SellerFinance {
  funded: MicroStr;
  earned: MicroStr;
  settled: MicroStr;
  liability: MicroStr;
  refunded: MicroStr;
  journal: JournalEntry[];
  reconciliation: { lastRunAt: IsoTime | null; discrepancies: unknown[] };
}

export interface PolicyUpdate {
  minMarginBps?: number;
  maxDiscountBps?: number;
  approvalThreshold?: MicroStr;
  prepaidMinimum?: MicroStr;
  availableCapacityUnits?: UnitsStr;
  quoteTtlSeconds?: number;
}

export interface CostUpdate {
  variableCostPerUnit: MicroStr;
  directCostPerDeal?: MicroStr;
  txCostBps?: number;
  /** Micro-USDC per unit; null removes the dollar floor. */
  floorUnitPrice?: MicroStr | null;
  /** Rupees per unit ("850"), checked at the seller's current rate; null removes it. */
  floorUnitPriceInr?: string | null;
}

export interface ApprovalDecision {
  decision: "approve" | "decline";
  reason?: string;
  ownerSignature?: Hex;
}

/* ------------------------------------------------------------------ */
/* v1 additions: accounts, dashboard, pay per call (docs/api.md)       */
/* ------------------------------------------------------------------ */

export interface MeWallet {
  address: Address;
  /** Server field name. `type` is accepted too (earlier draft of the contract). */
  kind?: "embedded" | "external";
  type?: "embedded" | "external";
  primary: boolean;
}

export function walletKind(w: MeWallet): "embedded" | "external" {
  return w.kind ?? w.type ?? "embedded";
}

/** The exact message signed (personal_sign) to sign in with a browser wallet. */
export function walletLoginMessage(address: string, nonce: string): string {
  return `PROTEUS sign in\naddress: ${address}\nnonce: ${nonce}`;
}

/** The exact message signed (personal_sign) to link a wallet to the account. */
export function walletLinkMessage(address: string, nonce: string): string {
  return `PROTEUS wallet link\naddress: ${address}\nnonce: ${nonce}`;
}

export interface MeOrg {
  id: string;
  slug: string;
  name: string;
  label: SellerLabel;
  role: "owner";
  brand?: SellerBrand;
  /** How the seller takes payment (rupees, international, USDC). */
  payments?: OrgPayments;
  /** The USDC payout wallet, once the owner has one. */
  payee?: Address | null;
}

export type AccountMode = "buy" | "sell";

export interface MeResponse {
  userId: string;
  /** Chosen once after sign-in; null until the person picks Buy or Sell. */
  mode?: AccountMode | null;
  email?: string;
  wallets: MeWallet[];
  org?: MeOrg;
  /** False while the invite gate is on and no invite code has been bound to this account. */
  access?: boolean;
  labels: { network: "testnet" };
}

export interface InviteStatus {
  gate: boolean;
  /** A code was checked in this browser before sign-in; it binds on the first signed-in request. */
  pending: boolean;
  access: boolean | null;
}

export interface MeWalletBalance {
  address: Address;
  /** micro-USDC (6 decimals, ERC-20 view of the native balance). */
  usdc: MicroStr;
  /** native balance in wei (18 decimals), as a decimal string. */
  native: string;
  faucetUrl: string;
  chainId: number;
  explorerUrl: string;
}

export interface MeActivity {
  negotiations: NegotiationSummary[];
  deals: DealSummary[];
  payPerCall: { calls: number; spent: MicroStr };
}

export interface SignerInfo {
  address: Address;
  scope: "terms+delivery";
  createdAt: IsoTime;
  revokedAt?: IsoTime;
}

export interface ProductCreateBody {
  name: string;
  slug?: string;
  unitLabel: string;
  billableUnit: string;
  capabilities: string[];
  supportedIntegrations: string[];
  tiers: { name: string; includedUnits: UnitsStr | number; unitPriceUsd: string; includes: string[] }[];
  maxUnitsPerDeal: UnitsStr | number;
  termDays: number;
  refundPolicy: string;
  cost: { variableCostPerUnitUsd: string; directCostPerDealUsd: string; txCostBps: number };
  policy: { minMarginBps: number; maxDiscountBps: number; approvalThresholdUsd: string; prepaidMinimumUsd: string; availableCapacityUnits: UnitsStr | number; quoteTtlSeconds: number };
  payPerCall?: { priceUsd: string };
  summary?: string;
  category?: string;
  request?: { intro?: string; fields: { key?: string; label: string; type: RequestFieldType; required?: boolean; placeholder?: string; hint?: string }[] };
  /** "http": the seller's own HTTPS endpoint (real). "order-support": first-party sample store (demo). */
  adapter?: "http" | "order-support";
  upstream?: { url: string; authHeader?: string; secret?: string };
}

export interface MarketItem {
  sellerSlug: string;
  sellerName: string;
  sellerLabel: SellerLabel;
  sellerBrand?: SellerBrand;
  productSlug: string;
  name: string;
  summary?: string | null;
  category?: string | null;
  unitLabel: string;
  termDays?: number;
  startingTierUsd: string;
  perCallUsd?: string;
}

export interface MarketSellerProduct {
  slug: string;
  name: string;
  summary?: string | null;
  category?: string | null;
  unitLabel: string;
  capabilities: string[];
  termDays: number;
  tiers: number;
  startingTierUsd: string | null;
  bestUnitPriceUsd: string | null;
  perCallUsd: string | null;
  service: ServiceKind;
}

export interface MarketSeller {
  slug: string;
  name: string;
  label: SellerLabel;
  brand: SellerBrand;
  stats?: SellerStats;
  agent?: SellerAgent | null;
  products: MarketSellerProduct[];
}

export interface PayAccept {
  scheme: "exact";
  network: string;
  asset: Address;
  payTo: Address;
  /** micro-USDC */
  amount: MicroStr;
  maxTimeoutSeconds: number;
  resource: string;
  extra: { name: string; version: string };
}

/** Body of the 402 response from POST /api/pay/:seller/:product/execute. */
export interface PayRequired {
  x402Version: number;
  accepts: PayAccept[];
  requestId: string;
  nonce?: Hex;
}

export interface PayAuthorization {
  from: Address;
  to: Address;
  value: MicroStr;
  validAfter: string;
  validBefore: string;
  nonce: Hex;
}

export interface PayExecuteBody {
  requestId: string;
  input: ExecuteInput;
  payer?: Address;
  payment?: { signature: Hex; authorization: PayAuthorization };
}

export type PayExecuteResponse = Partial<ExecuteResponse> & {
  requestId: string;
  answer: string;
  status: ReceiptStatus;
  payment: { paymentId: string; settleTxHash?: Hex; status: "settled" | "pending" };
};

/** GET /app/agent: inputs for register(agentURI, metadata[]) on Arc's ERC-8004 IdentityRegistry. */
export interface AgentRegistration {
  chainId: number;
  registry: Address;
  agentURI: string;
  owner: Address;
  payee: Address;
  signer: Address;
  metadata: { metadataKey: string; metadataValue: `0x${string}` }[];
  registered: { agentId: string; owner: string | null; tx: string | null } | null;
}

/** GET /deals/:id/rating: giveFeedback inputs on Arc's ERC-8004 ReputationRegistry, and any rating already verified. */
export interface DealRating {
  eligible: boolean;
  reason: string | null;
  reputationRegistry: Address;
  buyer: Address;
  args: { agentId: string; valueDecimals: number; tag1: string; tag2: string; endpoint: string; feedbackURI: string; feedbackHash: `0x${string}` } | null;
  existing: { value: number; txHash: string; createdAt: IsoTime } | null;
}

/** GET /deals/:id/dispute */
export interface DealDispute {
  canOpen: boolean;
  escrow: Address;
  dealIdOnchain: string;
  buyer: Address;
  arbiter: Address;
  dispute: { status: "open" | "resolved"; openedBy: "buyer" | "seller"; reason: string; openTx: string; toSeller: MicroStr | null; toBuyer: MicroStr | null; resolveTx: string | null; createdAt: IsoTime; resolvedAt: IsoTime | null } | null;
}

/** Seller notification channels. `channels` says which ones this deployment can send (email needs SMTP, Telegram a bot token). */
export interface NotifySettings {
  email: string | null;
  telegramChatId: string | null;
  webhookUrl: string | null;
  channels: { email: boolean; telegram: boolean; webhook: boolean };
}

/** USDC EIP-2612 permit prepared by the server for gasless funding (GET /deals/:id/permit). */
export interface PermitRequest {
  domain: { name: string; version: string; chainId: number; verifyingContract: string };
  primaryType: "Permit";
  message: { owner: string; spender: string; value: string; nonce: string; deadline: string };
  note: string;
}

/** Result of one catalog sync run: what changed per product, what was already current, what was skipped. */
export interface CatalogSyncResult {
  at: string;
  status: "ok" | "error";
  updated: { slug: string; changes: string[] }[];
  unchanged: string[];
  notOnProteus: string[];
  errors: string[];
}

export interface CatalogSync {
  url: string | null;
  authHeader: string | null;
  hasSecret: boolean;
  enabled: boolean;
  everyMinutes: number;
  lastRunAt: string | null;
  lastStatus: "ok" | "error" | null;
  lastResult: CatalogSyncResult | null;
}

/** What a buyer told a scheduling service about its business (hours, services, prices, timezone). */
export interface BusinessProfile {
  businessName?: string;
  timezone?: string;
  hours?: string;
  services?: string;
  prices?: string;
  emergencyContact?: string;
  slotMinutes?: number;
  notes?: string;
}

export interface ServiceConnections {
  googleCalendar: { available: boolean; connected: boolean; account: string | null; connectedAt: string | null };
  profileSaved: boolean;
  profile?: BusinessProfile | null;
}

export type OrderStatus = "accepted" | "in_production" | "shipped" | "out_for_delivery" | "delayed" | "note";
export type RequestMark = "new" | "confirmed" | "done" | "cancelled";

/** A deal's order history, like a shop's "track your order". */
export interface OrderTimeline {
  dealId: string;
  product: string;
  seller: string;
  sellerDelivered: boolean;
  steps: { id: "paid" | "accepted" | "in_production" | "shipped" | "delivered" | "settled"; done: boolean }[];
  current: string | null;
  tracking: string | null;
  events: { at: string; kind: string; label: string; status?: string; note?: string; url?: string; txHash?: string; units?: number }[];
}

export interface CustomerLink { url: string; embed: string; createdAt: string }
export interface InboxItem { requestId: string; at: string; via: "customer" | "you"; status: string; billable: boolean; answer: string; mark: RequestMark }
export interface TalkPage { business: string | null; service: string; greeting: string; starters: string[]; hours: string | null; voice: boolean }

export interface BuyerNotify { email: string | null; telegramChatId: string | null; webhookUrl: string | null; channels: { email: boolean; telegram: boolean; webhook: boolean }; telegramBot: string | null }

/* ---------------------------------------------------------------- paying the seller directly */

/** Where a business sells: IN takes rupees and USDC by default, GLOBAL takes USDC. Either can take both. */
export type PaymentRegion = "IN" | "GLOBAL";
export type GatewayProvider = "razorpay" | "cashfree";
export type IntlProvider = "razorpay" | "cashfree" | "paypal" | "skydo" | "wise" | "bank" | "other";

/** How a seller takes payment. Money goes to the seller's own UPI ID, gateway or account: Proteus never holds it. */
export interface OrgPayments {
  region: PaymentRegion;
  inr: { enabled: boolean; upiVpa?: string; upiName?: string; advancePct?: number };
  usdc: { enabled: boolean };
  international: { enabled: boolean; provider?: IntlProvider; url?: string; instructions?: string };
}

/** Which of the seller's methods a buyer can actually use right now. */
export interface AcceptedMethods {
  inr: boolean;
  upi: boolean;
  gateways: GatewayProvider[];
  usdc: boolean;
  /** Why USDC is not available, for the buyer. */
  usdcReason: string | null;
  international: boolean;
}

export interface GatewayConnection {
  provider: GatewayProvider;
  mode: "test" | "live";
  keyId: string;
  /** Paste this into the gateway's webhook settings so paid links confirm on their own. */
  webhookUrl: string;
  webhookSecretSet: boolean;
  connectedAt: IsoTime;
}

export interface PaymentSettings {
  payments: OrgPayments;
  /** False for a seller from before payment methods existed (USDC only until it saves). */
  configured: boolean;
  accepted: AcceptedMethods;
  gateways: GatewayConnection[];
  payee: Address | null;
  escrow: boolean;
  network: NetworkLabel;
  /** Which gateway keys this deployment takes: test keys on testnet, live keys on mainnet. */
  gatewayMode: "test" | "live";
}

export interface PaymentSettingsPatch {
  region?: PaymentRegion;
  inr?: { enabled?: boolean; upiVpa?: string; upiName?: string; advancePct?: number };
  usdc?: { enabled?: boolean };
  international?: { enabled?: boolean; provider?: IntlProvider | ""; url?: string; instructions?: string };
}

/** On a quote: how the buyer can pay this offer. */
export interface QuotePayments {
  methods: AcceptedMethods;
  region: PaymentRegion;
  /** The direct-payment order already made for this offer, if any. */
  order: { id: string; currency: "INR" | "USD"; status: DirectOrderStatus } | null;
  /** Site path of the page where the buyer chooses how to pay. */
  checkoutPath: string;
}

export type DirectOrderStatus = "awaiting_payment" | "part_paid" | "paid" | "cancelled";
export type PayRequestStatus = "open" | "reported" | "paid" | "cancelled";
export type PaidVia = "upi" | "bank" | "cash" | "card" | "international" | "other";

export interface OrderSummary { product: string; tier: string; units: string; unitLabel: string }
export interface BuyerDetails { name: string; email?: string; phone?: string; company?: string }

/** The buyer's pay page (public by its unguessable id; never shows the buyer's contact details). */
export interface BuyerOrder {
  id: string;
  quoteId: string;
  status: DirectOrderStatus;
  currency: "INR" | "USD";
  total: string;
  totalText: string;
  paid: string;
  paidText: string;
  due: string;
  seller: { name: string; slug: string; logoUrl: string | null };
  summary: OrderSummary;
  createdAt: IsoTime;
  requests: {
    id: string;
    seq: number;
    kind: "full" | "advance" | "balance";
    amount: string;
    amountText: string;
    /** Prefilled in the UPI app and on the seller's statement. */
    reference: string;
    status: PayRequestStatus;
    paidVia: string | null;
    paidAt: IsoTime | null;
    upi: { link: string; vpa: string; name: string } | null;
    gateways: GatewayProvider[];
    checkoutUrl: string | null;
    /** The seller's reason when it could not find the payment the buyer reported. */
    rejection: string | null;
  }[];
  international: { provider: IntlProvider | null; url: string | null; instructions: string | null } | null;
  timeline: { event: string; at: IsoTime; requestId: string | null; text: string }[];
  note: string;
}

export interface SellerOrderRow {
  id: string;
  publicId: string;
  quoteId: string;
  status: DirectOrderStatus;
  currency: "INR" | "USD";
  total: string;
  totalText: string;
  paid: string;
  buyerName: string;
  company: string | null;
  summary: OrderSummary;
  /** A buyer reported paying and the seller has not confirmed or rejected it yet. */
  needsAction: boolean;
  references: string[];
  createdAt: IsoTime;
  updatedAt: IsoTime;
}

export interface SellerOrder {
  id: string;
  publicId: string;
  quoteId: string;
  negotiationId: string;
  productId: string;
  status: DirectOrderStatus;
  currency: "INR" | "USD";
  total: string;
  totalText: string;
  paid: string;
  paidText: string;
  usdcTotal: string;
  rate: unknown;
  summary: OrderSummary;
  buyer: BuyerDetails;
  payPage: string;
  canRequestBalance: boolean;
  balanceDue: string;
  requests: {
    id: string;
    seq: number;
    kind: "full" | "advance" | "balance";
    currency: "INR" | "USD";
    amount: string;
    amountText: string;
    reference: string;
    status: PayRequestStatus;
    /** What the buyer says its bank or UPI app showed (the UTR). */
    buyerReference: string | null;
    paidVia: string | null;
    gateway: { provider: string; linkId: string | null; paymentId: string | null } | null;
    confirmedBy: string | null;
    paidAt: IsoTime | null;
    createdAt: IsoTime;
  }[];
  audit: { id: string; at: IsoTime; actor: string; actorRef: string | null; event: string; requestId: string | null; data: Record<string, unknown> | null }[];
  createdAt: IsoTime;
  updatedAt: IsoTime;
}

/** Deal proof on Walrus (GET /deals/:id/walrus): testnet for Arc testnet deals, mainnet for Arc mainnet deals. */
export interface WalrusProof {
  enabled: boolean;
  /** Walrus network of the stored dossier, or of the pending write. */
  network: "testnet" | "mainnet";
  networkLabel?: string;
  status: "stored" | "pending" | "awaiting_funding";
  lastError: string | null;
  dossier: { network?: "testnet" | "mainnet"; entryId: number | null; revisionId: number | null; blobId: string; url: string; publicationId: string | null; publicationUrl: string | null; updatedAt: IsoTime | null } | null;
  policy: { network?: "testnet" | "mainnet" | null; version: number; policyCommit: string | null; entryId: number | null; revisionId: number | null; blobId: string | null; url: string | null } | null;
  arc: { escrow: string | null; escrowUrl: string | null; fundingTx: string | null; fundingTxUrl: string | null; latestTx: string | null; latestTxUrl: string | null };
  termsHash: string;
}

/** POST /deals/:id/walrus/recheck */
export interface WalrusRecheck {
  ok: boolean;
  blobId: string;
  url: string;
  checkedAt: IsoTime;
  blobTermsHash: string;
  recomputedTermsHash: string;
  signedTermsHash: string;
  termsHashMatches: boolean;
  sellerSignatureValid: boolean;
  blobSha256: string;
  bytes: number;
}
