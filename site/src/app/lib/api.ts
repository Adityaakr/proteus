/**
 * Typed client for docs/api.md (v0 plus the v1 account routes). Every route in the contract has a function here.
 * Money and units stay strings end to end; JSON is parsed with a guard that quotes any bare
 * integer too large for a JS number so precision is never lost.
 * Mock mode (VITE_MOCK=1, or localStorage "proteus:mock" = "1") routes the same calls to an
 * in-browser mock that returns data shaped exactly like the contract.
 */
import type * as T from "./types";
import type * as D from "../sell/developers/types";
import type * as B from "../sell/builder/types";
export type * from "./types";

const BASE = "/api";

export function isMock(): boolean {
  if (import.meta.env.VITE_MOCK === "1" || import.meta.env.VITE_MOCK === "true") return true;
  try {
    return typeof window !== "undefined" && window.localStorage.getItem("proteus:mock") === "1";
  } catch {
    return false;
  }
}

export class ApiError extends Error {
  status: number;
  code?: string;
  body: unknown;
  constructor(status: number, message: string, body?: unknown, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
    this.code = code;
  }
}

/** Quote bare integer literals with more than 15 digits that sit outside JSON strings. */
export function parseJsonBigSafe<R = unknown>(text: string): R {
  if (!text) return undefined as R;
  let out = "";
  let i = 0;
  let inStr = false;
  while (i < text.length) {
    const ch = text[i]!;
    if (inStr) {
      out += ch;
      if (ch === "\\") {
        out += text[i + 1] ?? "";
        i += 2;
        continue;
      }
      if (ch === '"') inStr = false;
      i++;
      continue;
    }
    if (ch === '"') {
      inStr = true;
      out += ch;
      i++;
      continue;
    }
    if (ch === "-" || (ch >= "0" && ch <= "9")) {
      let j = i + 1;
      while (j < text.length && /[0-9.eE+-]/.test(text[j]!)) j++;
      const tok = text.slice(i, j);
      out += /^-?\d{16,}$/.test(tok) ? `"${tok}"` : tok;
      i = j;
      continue;
    }
    out += ch;
    i++;
  }
  return JSON.parse(out) as R;
}

/** JSON.stringify that writes bigints as decimal strings. */
export function stringifyBigSafe(v: unknown): string {
  return JSON.stringify(v, (_k, val) => (typeof val === "bigint" ? val.toString() : val));
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/**
 * Access token source for `Authorization: Bearer`. PrivyAppProvider registers Privy's
 * getAccessToken here; requests that pass their own Authorization header (service API keys) keep it.
 */
type TokenGetter = () => Promise<string | null>;
let tokenGetter: TokenGetter | null = null;
export function setAccessTokenGetter(fn: TokenGetter | null): void {
  tokenGetter = fn;
}
const DEV_USER_HEADER: Record<string, string> = import.meta.env.DEV && import.meta.env.VITE_DEV_USER ? { "x-dev-user": String(import.meta.env.VITE_DEV_USER) } : {};
async function authHeader(): Promise<Record<string, string>> {
  if (!tokenGetter) return { ...DEV_USER_HEADER };
  try {
    const t = await tokenGetter();
    return t ? { Authorization: `Bearer ${t}` } : {};
  } catch {
    return {};
  }
}

/** Downloads a file from the API with the same auth as `request` (cookie or bearer), e.g. accounting CSVs. */
export async function downloadFile(path: string, fallbackName: string): Promise<void> {
  const res = await fetch(`${BASE}${path}`, { credentials: "include", headers: { ...(await authHeader()) } });
  if (!res.ok) throw new Error((await res.json().catch(() => ({ error: `HTTP ${res.status}` }))).error ?? `HTTP ${res.status}`);
  const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface RequestOpts {
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

/**
 * Each negotiation's key, returned once when it starts and kept in this browser only. The server requires it to read or
 * continue the negotiation, so a negotiation link alone does not open someone's conversation. A signed-in buyer who
 * owns the buyer wallet does not need it (other devices).
 */
const negotiationKeys = {
  store(): Record<string, string> {
    try {
      return JSON.parse(localStorage.getItem("proteus.negotiationKeys") ?? "{}") as Record<string, string>;
    } catch {
      return {};
    }
  },
  set(id: string, key: string) {
    try {
      const all = this.store();
      all[id] = key;
      const ids = Object.keys(all);
      for (const old of ids.slice(0, Math.max(0, ids.length - 200))) delete all[old];
      localStorage.setItem("proteus.negotiationKeys", JSON.stringify(all));
    } catch {
      /* storage blocked: the key still works for this page through memoryKeys */
    }
    memoryKeys.set(id, key);
  },
  header(id: string): Record<string, string> | undefined {
    const key = memoryKeys.get(id) ?? this.store()[id];
    return key ? { "X-Negotiation-Key": key } : undefined;
  },
};
const memoryKeys = new Map<string, string>();

/** Whether this browser holds the key for a negotiation (it started here). Chats started in an embed or on WhatsApp do not. */
export function hasNegotiationKey(id: string): boolean {
  return Boolean(negotiationKeys.header(id));
}

export interface WhatsAppAccount {
  platformReady: boolean;
  webhookUrl: string;
  connected: boolean;
  phoneNumberId: string | null;
  displayPhone: string | null;
  connectedAt: string | null;
  /** Meta's "Connect WhatsApp" popup, when configured on this deployment. */
  signup: { appId: string; configId: string } | null;
}
export type NegotiationChannel = { channel: null } | { channel: "whatsapp"; humanActive: boolean; optedOut: boolean; replyWindowOpen: boolean; lastInboundAt: string };

async function request<R>(method: Method, path: string, opts: RequestOpts = {}): Promise<R> {
  if (isMock()) {
    const { mockRequest } = await import("./mock");
    return mockRequest<R>(method, path, opts.body === undefined ? undefined : JSON.parse(stringifyBigSafe(opts.body)), opts.headers ?? {});
  }
  const hasAuth = Object.keys(opts.headers ?? {}).some((k) => k.toLowerCase() === "authorization");
  const auth = hasAuth ? {} : await authHeader();
  let res: Response;
  try {
    res = await fetch(BASE + path, {
      method,
      credentials: "include",
      signal: opts.signal,
      headers: { Accept: "application/json", ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}), ...auth, ...opts.headers },
      body: opts.body !== undefined ? stringifyBigSafe(opts.body) : undefined,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiError(0, "Could not reach the Proteus AI API. Check that the server is running.", e, "network");
  }
  const text = await res.text();
  let data: unknown = undefined;
  try {
    data = parseJsonBigSafe(text);
  } catch {
    data = text;
  }
  if (!res.ok) {
    const obj = (data && typeof data === "object" ? data : {}) as { error?: string | { message?: string; code?: string }; message?: string; code?: string };
    const msg = typeof obj.error === "string" ? obj.error : obj.error?.message ?? obj.message ?? `Request failed (${res.status})`;
    const code = typeof obj.error === "object" ? obj.error?.code : obj.code;
    throw new ApiError(res.status, msg, data, code);
  }
  return data as R;
}

const enc = encodeURIComponent;
/** `?q=` for the capped lists that search on the server; nothing for a blank query. */
const searchQs = (q?: string) => (q?.trim() ? `?q=${enc(q.trim())}` : "");

export const api = {
  /* Public */
  health: () => request<T.Health>("GET", "/health"),
  seller: (sellerSlug: string) => request<T.PublicSeller>("GET", `/public/sellers/${enc(sellerSlug)}`),
  /** Store-wide deal desk: which of the seller's products this message is about. */
  /** `mode: "consult"`: an open question, so stay on all products and ask for a recommendation (api.consult). */
  routeSeller: (sellerSlug: string, message: string, current?: string) =>
    request<{ mode?: "product" | "consult"; productSlug: string; productName: string; matched: boolean; switched: boolean; reason: string; suggested?: string[] }>("POST", `/public/sellers/${enc(sellerSlug)}/route`, { body: { message, current } }),
  product: (sellerSlug: string, productSlug: string) => request<T.PublicProduct>("GET", `/public/sellers/${enc(sellerSlug)}/products/${enc(productSlug)}`),

  /* Negotiation (buyer) */
  /** `opts.embed`: the seller slug when started from that seller's embedded deal agent on its own website. */
  startNegotiation: async (body: { sellerSlug: string; productSlug: string; buyerAddress?: string; mandateCap?: T.MicroStr; store?: "open" | "continue"; currency?: T.CurrencyCode }, opts?: { embed?: string }) => {
    const n = await request<T.Negotiation & { buyerKey?: string }>("POST", "/negotiations", { body, headers: opts?.embed ? { "X-Proteus-Embed": opts.embed } : undefined });
    if (n.buyerKey) negotiationKeys.set(n.id, n.buyerKey);
    return n;
  },
  negotiation: (id: string) => request<T.Negotiation>("GET", `/negotiations/${enc(id)}`, { headers: negotiationKeys.header(id) }),
  /** `currency`: the buyer's choice, so the agent's reply quotes in it. */
  sendMessage: (id: string, content: string, currency?: T.CurrencyCode) => request<T.Negotiation>("POST", `/negotiations/${enc(id)}/messages`, { body: { content, ...(currency ? { currency } : {}) }, headers: negotiationKeys.header(id) }),
  /** An open question on a store conversation: the agent recommends products and asks follow-ups (a "consult" turn). */
  consult: (id: string, content: string, current?: string) => request<T.Negotiation>("POST", `/negotiations/${enc(id)}/consult`, { body: { content, current }, headers: negotiationKeys.header(id) }),
  counter: (id: string, body: { candidateId: string; targetTotal?: T.MicroStr; targetTotalInr?: string; targetUnits?: T.UnitsStr; currency?: T.CurrencyCode }) =>
    request<T.Negotiation>("POST", `/negotiations/${enc(id)}/counter`, { body, headers: negotiationKeys.header(id) }),
  createQuote: (id: string, candidateId: string) => request<T.Quote>("POST", `/negotiations/${enc(id)}/quotes`, { body: { candidateId }, headers: negotiationKeys.header(id) }),

  /* Quotes */
  quote: (id: string, buyer?: string) => request<T.Quote>("GET", `/quotes/${enc(id)}${buyer ? `?buyer=${enc(buyer)}` : ""}`),
  acceptQuote: (id: string, body: { buyerAddress: string; buyerSignature: string }) => request<T.Deal>("POST", `/quotes/${enc(id)}/accept`, { body }),
  /** Pay the seller directly (rupees by UPI or its gateway, or USD through its international account) instead of USDC. */
  directOrder: (quoteId: string, body: { currency: "INR" | "USD"; buyer: T.BuyerDetails }) => request<T.BuyerOrder>("POST", `/quotes/${enc(quoteId)}/direct-order`, { body }),
  payOrder: (publicId: string) => request<T.BuyerOrder>("GET", `/checkout/${enc(publicId)}`),
  /** The buyer paid and gives the reference its UPI or bank app shows (UTR). The seller still confirms it. */
  reportPayment: (publicId: string, requestId: string, reference: string) => request<T.BuyerOrder>("POST", `/checkout/${enc(publicId)}/requests/${enc(requestId)}/reference`, { body: { reference } }),
  /** A payment link on the seller's own Razorpay or Cashfree account. Cashfree needs the buyer's phone. */
  gatewayCheckout: (publicId: string, requestId: string, body: { provider: T.GatewayProvider; phone?: string }) => request<{ url: string }>("POST", `/checkout/${enc(publicId)}/requests/${enc(requestId)}/gateway`, { body }),
  rotateServiceKey: (dealId: string, body: { address: string; ts: number; signature: string }) => request<T.Deal>("POST", `/deals/${enc(dealId)}/service/rotate-key`, { body }),

  /* Deals (buyer) */
  deal: (id: string) => request<T.Deal>("GET", `/deals/${enc(id)}`),
  /** Deal proof on Walrus (the network follows the deployment), and a re-check that fetches the dossier blob and recomputes the terms hash. */
  dealWalrus: (id: string) => request<T.WalrusProof>("GET", `/deals/${enc(id)}/walrus`),
  dealWalrusRecheck: (id: string) => request<T.WalrusRecheck>("POST", `/deals/${enc(id)}/walrus/recheck`),
  fundingIntent: (id: string, body: { txHash?: string } = {}) => request<T.Deal>("POST", `/deals/${enc(id)}/funding-intent`, { body }),
  /** Gasless funding: the permit to sign, then the relayer submits permit + createAndFundDeal in one transaction. */
  dealPermit: (id: string) => request<T.PermitRequest>("GET", `/deals/${enc(id)}/permit`),
  fundGasless: (id: string, body: { deadline: string; signature: string }) => request<T.Deal>("POST", `/deals/${enc(id)}/fund-gasless`, { body }),
  usage: (id: string) => request<T.UsageResponse>("GET", `/deals/${enc(id)}/usage`),
  /** ERC-8004 rating: giveFeedback inputs for this deal, and confirmation the server reads back from the chain. */
  dealRating: (id: string) => request<T.DealRating>("GET", `/deals/${enc(id)}/rating`),
  /** Disputes: the party's wallet calls openDispute on the escrow; the server verifies the event and keeps the reason. */
  dealDispute: (id: string) => request<T.DealDispute>("GET", `/deals/${enc(id)}/dispute`),
  dealNotifications: (id: string, apiKey?: string | null) => request<T.BuyerNotify>("GET", `/deals/${enc(id)}/notifications`, apiKey ? { headers: { Authorization: `Bearer ${apiKey}` } } : {}),
  saveDealNotifications: (id: string, body: { email?: string | null; telegramChatId?: string | null; webhookUrl?: string | null }, apiKey?: string | null) =>
    request<T.BuyerNotify & { webhookSecret?: string }>("PUT", `/deals/${enc(id)}/notifications`, { body, ...(apiKey ? { headers: { Authorization: `Bearer ${apiKey}` } } : {}) }),
  /** The buyer's order history (signed-in owner of the buyer wallet, or the deal's service key). */
  dealTimeline: (id: string, apiKey?: string | null) => request<T.OrderTimeline>("GET", `/deals/${enc(id)}/timeline`, apiKey ? { headers: { Authorization: `Bearer ${apiKey}` } } : {}),
  markRequest: (id: string, requestId: string, body: { status: T.RequestMark; note?: string }, apiKey?: string | null) =>
    request<{ requestId: string; status: string }>("POST", `/deals/${enc(id)}/requests/${enc(requestId)}/status`, { body, ...(apiKey ? { headers: { Authorization: `Bearer ${apiKey}` } } : {}) }),
  recordDispute: (id: string, txHash: string, reason: string) => request<T.DealDispute>("POST", `/deals/${enc(id)}/dispute`, { body: { txHash, reason } }),
  confirmDealRating: (id: string, txHash: string) => request<{ value: number; txHash: string }>("POST", `/deals/${enc(id)}/rating`, { body: { txHash } }),
  acknowledgeUsage: (id: string, body: T.UsageAckBody) => request<T.UsageAckResponse>("POST", `/deals/${enc(id)}/usage-acknowledgments`, { body }),
  requestRefund: (id: string) => request<T.RefundResponse>("POST", `/deals/${enc(id)}/refund-request`, { body: {} }),

  /* Service */
  execute: (productSlug: string, apiKey: string, body: { requestId: string; input: T.ExecuteInput }) =>
    request<T.ExecuteResponse>("POST", `/services/${enc(productSlug)}/execute`, { body, headers: { Authorization: `Bearer ${apiKey}` } }),
  /* A business's customer link (scheduling services) and its inbox. */
  customerLink: (productSlug: string, apiKey: string) => request<{ link: T.CustomerLink | null }>("GET", `/services/${enc(productSlug)}/customer-link`, { headers: { Authorization: `Bearer ${apiKey}` } }),
  rotateCustomerLink: (productSlug: string, apiKey: string) => request<{ link: T.CustomerLink | null }>("POST", `/services/${enc(productSlug)}/customer-link`, { body: {}, headers: { Authorization: `Bearer ${apiKey}` } }),
  revokeCustomerLink: (productSlug: string, apiKey: string) => request<{ link: null }>("DELETE", `/services/${enc(productSlug)}/customer-link`, { headers: { Authorization: `Bearer ${apiKey}` } }),
  serviceInbox: (productSlug: string, apiKey: string) => request<{ items: T.InboxItem[] }>("GET", `/services/${enc(productSlug)}/inbox`, { headers: { Authorization: `Bearer ${apiKey}` } }),
  /* The public customer page (no sign-in). */
  talkPage: (token: string) => request<T.TalkPage>("GET", `/public/talk/${enc(token)}`),
  talkSend: (token: string, body: { sessionId: string; messages: { role: "customer" | "assistant"; text: string }[] }) =>
    request<{ done: boolean; reply: string; urgent?: boolean }>("POST", `/public/talk/${enc(token)}/messages`, { body }),

  /* Scheduling services: the buyer's business profile and Google Calendar, authorised by the deal's service key. */
  serviceConnections: (productSlug: string, apiKey: string) =>
    request<T.ServiceConnections>("GET", `/services/${enc(productSlug)}/connections`, { headers: { Authorization: `Bearer ${apiKey}` } }),
  saveBusinessProfile: (productSlug: string, apiKey: string, body: T.BusinessProfile) =>
    request<{ profile: T.BusinessProfile }>("PUT", `/services/${enc(productSlug)}/profile`, { body, headers: { Authorization: `Bearer ${apiKey}` } }),
  connectGoogleCalendar: (productSlug: string, apiKey: string) =>
    request<{ url: string }>("POST", `/services/${enc(productSlug)}/connections/google`, { body: {}, headers: { Authorization: `Bearer ${apiKey}` } }),
  disconnectGoogleCalendar: (productSlug: string, apiKey: string) =>
    request<T.ServiceConnections>("DELETE", `/services/${enc(productSlug)}/connections/google`, { headers: { Authorization: `Bearer ${apiKey}` } }),

  /* Pay per call (x402). A 402 response throws ApiError with status 402 and body PayRequired. */
  payExecute: (sellerSlug: string, productSlug: string, body: T.PayExecuteBody) =>
    request<T.PayExecuteResponse>("POST", `/pay/${enc(sellerSlug)}/${enc(productSlug)}/execute`, { body }),

  /* Account (v1, Bearer auth) */
  me: () => request<T.MeResponse>("GET", "/me"),
  inviteStatus: () => request<T.InviteStatus>("GET", "/invites/status"),
  // Circle sign-in and wallet challenges (the server holds the API key; the browser executes challenges in Circle's UI).
  circleEmail: (body: { email: string; deviceId: string }) => request<{ deviceToken: string; deviceEncryptionKey: string; otpToken: string }>("POST", "/auth/circle/email", { body }),
  circleSession: (body: { userToken: string; email?: string }) => request<{ token: string; userId: string; circleUserId: string }>("POST", "/auth/circle/session", { body }),
  circleRefresh: (body: { userToken: string; refreshToken: string; deviceId: string }) => request<{ userToken: string; encryptionKey?: string }>("POST", "/auth/circle/refresh", { body }),
  circleWallet: (body: { userToken: string }) => request<{ wallet?: { id: string; address: T.Address; chain: string }; challengeId?: string }>("POST", "/auth/circle/wallet", { body }),
  circleSignTypedData: (body: { userToken: string; walletId: string; typedData: Record<string, unknown>; memo?: string }) => request<{ challengeId: string }>("POST", "/auth/circle/sign-typed-data", { body }),
  circleSignMessage: (body: { userToken: string; walletId: string; message: string; memo?: string }) => request<{ challengeId: string }>("POST", "/auth/circle/sign-message", { body }),
  circleContractCall: (body: { userToken: string; walletId: string; contractAddress: string; callData: string; refId?: string }) => request<{ challengeId: string }>("POST", "/auth/circle/contract-call", { body }),
  circleChallenge: (id: string, userToken: string) => request<{ status: string; type: string; correlationIds: string[]; errorMessage: string | null }>("GET", `/auth/circle/challenge/${enc(id)}`, { headers: { "x-circle-user-token": userToken } }),
  circleTx: (id: string, userToken: string) => request<{ state: string; txHash: string | null; errorReason: string | null }>("GET", `/auth/circle/tx/${enc(id)}`, { headers: { "x-circle-user-token": userToken } }),
  /** Turns a Privy sign-in into a Proteus AI session; the identity token carries the verified email. */
  privySession: (body: { accessToken: string; identityToken?: string }) => request<{ token: string; userId: string; email: string | null }>("POST", "/auth/privy/session", { body }),
  walletLoginNonce: (address: string) => request<{ nonce: string; message: string }>("POST", "/auth/wallet/nonce", { body: { address } }),
  walletLogin: (body: { address: string; nonce: string; signature: string }) => request<{ token: string; userId: string }>("POST", "/auth/wallet", { body }),
  logout: () => request<{ ok: boolean }>("POST", "/auth/logout"),
  redeemInvite: (code: string) => request<{ ok: boolean; bound: boolean }>("POST", "/invites/redeem", { body: { code } }),
  walletLinkNonce: () => request<{ nonce: string; [k: string]: unknown }>("GET", "/me/wallets/nonce"),
  linkWallet: (body: { address: string; kind: "embedded" | "external"; nonce: string; signature: string }) => request<T.MeResponse | { ok: boolean; [k: string]: unknown }>("POST", "/me/wallets/link", { body }),
  meWallet: () => request<T.MeWalletBalance>("GET", "/me/wallet"),
  setPrimaryWallet: (address: string) => request<T.MeResponse>("PATCH", "/me/wallets/primary", { body: { address } }),
  updateMe: (body: { mode: T.AccountMode }) => request<T.MeResponse>("PATCH", "/me", { body }),
  meNegotiations: (q?: string) => request<T.NegotiationSummary[]>("GET", `/me/negotiations${searchQs(q)}`),
  meDeals: (q?: string) => request<T.DealSummary[]>("GET", `/me/deals${searchQs(q)}`),
  meActivity: () => request<T.MeActivity>("GET", "/me/activity"),
  createOrg: (body: { name: string; slug?: string; brand?: T.SellerBrand; region?: T.PaymentRegion }) => request<T.MeOrg>("POST", "/orgs", { body }),

  /* Create your deal agent: read a website, answer the questions, test, publish (signed-in account). */
  builder: {
    start: (url: string) => request<B.BuilderImport>("POST", "/builder/imports", { body: { url } }),
    latest: () => request<B.BuilderImport | null>("GET", "/builder/imports/latest"),
    get: (id: string) => request<B.BuilderImport>("GET", `/builder/imports/${enc(id)}`),
    answers: (id: string, patch: B.AnswersPatch) => request<B.BuilderImport>("PATCH", `/builder/imports/${enc(id)}/answers`, { body: patch }),
    message: (id: string, text: string) => request<{ understood: string[]; view: B.BuilderImport }>("POST", `/builder/imports/${enc(id)}/messages`, { body: { text } }),
    floorsCsv: (id: string, csv: string) => request<{ applied: number; unmatched: string[]; errors: string[]; view: B.BuilderImport }>("POST", `/builder/imports/${enc(id)}/floors`, { body: { csv } }),
    test: (id: string, body: { productKey?: string; message?: string; counterUsd?: string } = {}) => request<B.TestNegotiation>("POST", `/builder/imports/${enc(id)}/test`, { body }),
    publish: (id: string) => request<B.BuilderImport>("POST", `/builder/imports/${enc(id)}/publish`, { body: { confirm: true } }),
    continue: (id: string) => request<B.BuilderImport>("POST", `/builder/imports/${enc(id)}/continue`, { body: {} }),
  },
  /** Removes a seller account that was never used and is not on Arc (published from the wrong wallet). */
  discardOrg: () => request<{ discarded: string }>("DELETE", "/app/org"),
  market: () => request<T.MarketItem[]>("GET", "/market"),
  marketSellers: () => request<T.MarketSeller[]>("GET", "/market/sellers"),

  /* Review */
  reviewList: () => request<T.ReviewListItem[]>("GET", "/review"),
  reviewRecord: (publicId: string) => request<T.ReviewRecord>("GET", `/review/${enc(publicId)}`),
  reviewWalrus: (publicId: string) => request<T.WalrusProof>("GET", `/review/${enc(publicId)}/walrus`),
  reviewWalrusRecheck: (publicId: string) => request<T.WalrusRecheck>("POST", `/review/${enc(publicId)}/walrus/recheck`),

  /* Seller console */
  app: {
    sandboxSession: () => request<{ org: T.SellerOrg }>("POST", "/app/session/sandbox", { body: {} }),
    siweSession: (body: { message?: string; nonce: string; signature: string; address?: string }) => request<{ org: T.SellerOrg }>("POST", "/app/session/siwe", { body }),
    overview: () => request<T.SellerOverview>("GET", "/app/overview"),
    products: () => request<T.ProductWithPrivate[]>("GET", "/app/products"),
    product: (id: string) => request<T.ProductWithPrivate>("GET", `/app/products/${enc(id)}`),
    /** Each tier priced in dollars (unitPriceUsd) or rupees (unitPriceInr, converted at the seller's rate). */
    updateTiers: (id: string, tiers: { name: string; includedUnits: string; unitPriceUsd?: string; unitPriceInr?: string; includes: string[] }[]) => request<T.ProductWithPrivate>("PATCH", `/app/products/${enc(id)}/tiers`, { body: { tiers } }),
    updatePolicy: (id: string, body: T.PolicyUpdate) => request<T.ProductWithPrivate>("PATCH", `/app/products/${enc(id)}/policy`, { body }),
    updateCost: (id: string, body: T.CostUpdate) => request<T.ProductWithPrivate>("PATCH", `/app/products/${enc(id)}/cost`, { body }),
    preview: (id: string, body: { desiredUnits?: T.UnitsStr; budget?: T.MicroStr }) =>
      request<{ candidates: T.CandidateWithEconomics[] }>("POST", `/app/products/${enc(id)}/preview`, { body }),
    negotiations: (q?: string) => request<T.NegotiationSummary[]>("GET", `/app/negotiations${searchQs(q)}`),
    negotiation: (id: string) => request<T.SellerNegotiation>("GET", `/app/negotiations/${enc(id)}`),
    approvals: () => request<T.Approval[]>("GET", "/app/approvals"),
    decideApproval: (id: string, body: T.ApprovalDecision) => request<T.Approval>("POST", `/app/approvals/${enc(id)}/decision`, { body }),
    deals: (q?: string) => request<T.DealSummary[]>("GET", `/app/deals${searchQs(q)}`),
    deal: (id: string) => request<T.SellerDeal>("GET", `/app/deals/${enc(id)}`),
    closeTerm: (id: string) => request<{ txHash: T.Hex }>("POST", `/app/deals/${enc(id)}/close-term`, { body: {} }),
    /** Seller-confirmed delivery: records N delivered units with proof as a signed receipt the buyer then countersigns. */
    recordDelivery: (id: string, body: { units: number; note: string; proofUrl?: string; requestId: string }) => request<{ requestId: string; units: number; deal: { cumulativeUnits: string; cumulativeCharged: string } }>("POST", `/app/deals/${enc(id)}/deliveries`, { body }),
    dealTimeline: (id: string) => request<T.OrderTimeline>("GET", `/app/deals/${enc(id)}/timeline`),
    postOrderUpdate: (id: string, body: { status: T.OrderStatus; note?: string; trackingUrl?: string }) => request<{ id: string; status: string; label: string }>("POST", `/app/deals/${enc(id)}/order-updates`, { body }),
    finance: () => request<T.SellerFinance>("GET", "/app/finance"),
    signer: () => request<T.SignerInfo>("GET", "/app/signer"),
    revokeSigner: () => request<{ revokedAt: T.IsoTime; note?: string; [k: string]: unknown }>("POST", "/app/signer/revoke", { body: {} }),
    /** ERC-8004 identity on Arc: the inputs the seller's wallet signs, and confirmation read back from the chain. */
    agent: () => request<T.AgentRegistration>("GET", "/app/agent"),
    /** Deal notifications: email and Telegram (the webhook is managed on Developers; leaving webhookUrl out keeps it). */
    notifications: () => request<T.NotifySettings>("GET", "/app/notifications"),
    setNotifications: (body: { email: string | null; telegramChatId: string | null; webhookUrl?: string | null }) => request<T.NotifySettings & { webhookSecret: string | null }>("PUT", "/app/notifications", { body }),
    testNotification: () => request<{ ok: boolean; errors: string[] }>("POST", "/app/notifications/test"),
    /** The seller's own WhatsApp Business number (Cloud API). The access token goes in once and is never returned. */
    whatsapp: () => request<WhatsAppAccount>("GET", "/app/whatsapp"),
    connectWhatsapp: (body: { phoneNumberId: string; accessToken: string; displayPhone?: string }) => request<WhatsAppAccount>("PUT", "/app/whatsapp", { body }),
    completeWhatsappSignup: (body: { code: string; wabaId: string; phoneNumberId?: string; event: string; pin?: string }) => request<WhatsAppAccount>("POST", "/app/whatsapp/embedded-signup", { body }),
    disconnectWhatsapp: () => request<WhatsAppAccount>("DELETE", "/app/whatsapp"),
    negotiationChannel: (id: string) => request<NegotiationChannel>("GET", `/app/negotiations/${enc(id)}/whatsapp`),
    whatsappReply: (id: string, text: string) => request<NegotiationChannel>("POST", `/app/negotiations/${enc(id)}/whatsapp/reply`, { body: { text } }),
    whatsappResume: (id: string) => request<NegotiationChannel>("POST", `/app/negotiations/${enc(id)}/whatsapp/resume`, { body: {} }),
    /** Embedded deal agent: the seller's slug and the sites allowed to embed it (empty: any site). */
    embed: () => request<{ slug: string; label: string; domains: string[] }>("GET", "/app/embed"),
    setEmbedDomains: (domains: string[]) => request<{ slug: string; label: string; domains: string[] }>("PUT", "/app/embed", { body: { domains } }),
    confirmAgent: (txHash: string) => request<{ agentId: string; owner: string; payee: string; signer: string; tx: string; policies?: { product: string; tx: string | null }[] }>("POST", "/app/agent/confirm", { body: { txHash } }),
    createProduct: (body: T.ProductCreateBody) => request<T.ProductWithPrivate>("POST", "/app/products", { body }),
    /** Catalog sync from the seller's own endpoint (stock, cost and order rules). */
    catalogSync: () => request<T.CatalogSync>("GET", "/app/catalog-sync"),
    setCatalogSync: (body: { url: string | null; authHeader?: string | null; secret?: string | null; enabled?: boolean }) => request<T.CatalogSync>("PUT", "/app/catalog-sync", { body }),
    runCatalogSync: () => request<T.CatalogSyncResult>("POST", "/app/catalog-sync/run"),
    setListing: (id: string, active: boolean) => request<T.ProductWithPrivate>("PATCH", `/app/products/${enc(id)}/listing`, { body: { active } }),
    deleteProduct: (id: string) => request<{ deleted: string }>("DELETE", `/app/products/${enc(id)}`),
    dashboard: () => request<import("../seller/console").Dashboard>("GET", "/app/dashboard"),
    customers: () => request<import("../seller/console").Customer[]>("GET", "/app/customers"),
    usage: () => request<import("../seller/console").Usage>("GET", "/app/usage"),
    insights: () => request<import("../seller/console").Insights>("GET", "/app/insights"),
    /** Display currency (USD or INR first) and the rate rupee amounts are stated at. */
    currency: () => request<T.SellerCurrency>("GET", "/app/currency"),
    setCurrency: (body: { display: T.CurrencyCode; rate: { mode: "fixed"; perUsd: string; asOf: string } | { mode: "reference" } | null }) => request<T.SellerCurrency>("PUT", "/app/currency", { body }),
    updateOrg: (body: { name?: string; brand?: Partial<T.SellerBrand> }) => request<{ slug: string; name: string; label: T.SellerLabel; brand: T.SellerBrand }>("PATCH", "/app/org", { body }),
    /** Developers: seller API keys (the full key comes back once, from create or regenerate) and the webhook. */
    developers: () => request<D.DevelopersOverview>("GET", "/app/developers"),
    createApiKey: (body: { name: string; scopes: D.ApiScope[] }) => request<D.KeyReveal>("POST", "/app/developers/keys", { body }),
    regenerateApiKey: (id: string, overlapHours: number) => request<D.KeyReveal>("POST", `/app/developers/keys/${enc(id)}/regenerate`, { body: { overlapHours } }),
    revokeApiKey: (id: string) => request<D.ApiKey>("POST", `/app/developers/keys/${enc(id)}/revoke`, { body: {} }),
    webhook: () => request<D.WebhookSettings>("GET", "/app/developers/webhook"),
    setWebhookUrl: (url: string | null) => request<D.WebhookSettings>("PUT", "/app/developers/webhook", { body: { url } }),
    rotateWebhookSecret: () => request<D.WebhookSettings>("POST", "/app/developers/webhook/secret", { body: {} }),
    testWebhook: () => request<D.WebhookTestResult>("POST", "/app/developers/webhook/test", { body: {} }),
    /** How you get paid: rupees (UPI ID, Razorpay or Cashfree), international and USDC. 409 wallet_required turning USDC on with no wallet. */
    paymentSettings: () => request<T.PaymentSettings>("GET", "/app/payments/settings"),
    savePaymentSettings: (body: T.PaymentSettingsPatch) => request<T.PaymentSettings>("PUT", "/app/payments/settings", { body }),
    /** The seller's own gateway keys: checked with the gateway, kept encrypted, never shown again. */
    connectGateway: (provider: T.GatewayProvider, body: { keyId: string; secret: string; webhookSecret?: string; mode?: "test" | "live" }) => request<T.PaymentSettings>("PUT", `/app/payments/gateways/${enc(provider)}`, { body }),
    disconnectGateway: (provider: T.GatewayProvider) => request<T.PaymentSettings>("DELETE", `/app/payments/gateways/${enc(provider)}`),
    /** Orders buyers pay to you directly, and confirming the payments. */
    orders: (q?: string) => request<{ orders: T.SellerOrderRow[] }>("GET", `/app/orders${searchQs(q)}`),
    order: (id: string) => request<T.SellerOrder>("GET", `/app/orders/${enc(id)}`),
    confirmPayment: (id: string, requestId: string, body: { via?: T.PaidVia; note?: string }) => request<T.SellerOrder>("POST", `/app/orders/${enc(id)}/requests/${enc(requestId)}/confirm`, { body }),
    rejectPayment: (id: string, requestId: string, reason: string) => request<T.SellerOrder>("POST", `/app/orders/${enc(id)}/requests/${enc(requestId)}/reject`, { body: { reason } }),
    requestBalance: (id: string) => request<T.SellerOrder>("POST", `/app/orders/${enc(id)}/balance`, { body: {} }),
    cancelOrder: (id: string, reason?: string) => request<T.SellerOrder>("POST", `/app/orders/${enc(id)}/cancel`, { body: reason ? { reason } : {} }),
  },
};

/** Client generated request id for idempotent service calls (min 8 chars per the contract). */
export function newRequestId(prefix = "req"): string {
  const rnd = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
  return `${prefix}_${rnd}`;
}

/** True for 401/403 from the API (the account routes before the server verifies Privy tokens). */
export function isAuthError(e: unknown): boolean {
  return e instanceof ApiError && (e.status === 401 || e.status === 403);
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error) return e.message;
  return "Something went wrong.";
}

/** Query keys shared by buyer and seller pages. */
export const qk = {
  health: ["health"] as const,
  seller: (s: string) => ["seller", s] as const,
  product: (s: string, p: string) => ["product", s, p] as const,
  negotiation: (id: string) => ["negotiation", id] as const,
  quote: (id: string) => ["quote", id] as const,
  deal: (id: string) => ["deal", id] as const,
  usage: (id: string) => ["usage", id] as const,
  review: ["review"] as const,
  me: ["me"] as const,
  meWallet: ["me", "wallet"] as const,
  meNegotiations: ["me", "negotiations"] as const,
  meDeals: ["me", "deals"] as const,
  meActivity: ["me", "activity"] as const,
  market: ["market"] as const,
  marketSellers: ["market", "sellers"] as const,
  balances: (address: string) => ["balances", address.toLowerCase()] as const,
  record: (id: string) => ["record", id] as const,
  payOrder: (id: string) => ["pay-order", id] as const,
  paymentSettings: ["sell", "payment-settings"] as const,
  orders: (q = "") => ["sell", "orders", q] as const,
  order: (id: string) => ["sell", "order", id] as const,
};
