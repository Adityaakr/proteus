/**
 * A seller's "How you get paid" settings: which methods buyers can use, the seller's UPI ID, its own Razorpay or
 * Cashfree account, its international collection link, and USDC. Gateway secrets are sealed with the seller's data
 * key and never returned, logged or put in an error message.
 */
import { randomBytes } from "node:crypto";
import { HttpError } from "../../lib/http";
import { id } from "../../lib/ids";
import type { PaymentDeps } from "./deps";
import { DRIVERS, gatewayMode, type GatewayCreds } from "./gateways";
import { GATEWAY_PROVIDERS, acceptedMethods, applyPaymentsPatch, paymentsOf, type GatewayProvider, type PaymentsPatch } from "./methods";
import type { GatewayRow, OrgRow } from "./store";

export const isProvider = (p: string): p is GatewayProvider => (GATEWAY_PROVIDERS as string[]).includes(p);

export async function loadOrg(deps: PaymentDeps, orgId: string): Promise<OrgRow> {
  const org = await deps.store.org(orgId);
  if (!org) throw new HttpError(404, "seller not found");
  return org;
}

/** The URL a seller pastes into its gateway's webhook settings. The token in it is random and names this connection. */
export const webhookUrlOf = (deps: Pick<PaymentDeps, "origin">, g: Pick<GatewayRow, "provider" | "webhookToken">) => `${deps.origin}/api/payments/webhooks/${g.provider}/${g.webhookToken}`;

/** What the settings page shows about a connection. Never the secrets: only that they are set, and the key's last 4. */
function gatewayView(deps: PaymentDeps, g: GatewayRow) {
  return {
    provider: g.provider,
    mode: g.mode,
    keyId: g.provider === "razorpay" ? g.keyId : `…${g.keyId.slice(-4)}`,
    webhookUrl: webhookUrlOf(deps, g),
    webhookSecretSet: g.provider === "cashfree" || Boolean(g.webhookSecretEnc),
    connectedAt: g.updatedAt,
  };
}

export async function paymentSettingsView(deps: PaymentDeps, orgId: string) {
  const org = await loadOrg(deps, orgId);
  const gws = await deps.store.gateways(orgId);
  const payments = paymentsOf(org);
  return {
    payments,
    /** Null: a seller from before payment methods existed, read as USDC only until it saves. */
    configured: Boolean(org.payments),
    accepted: acceptedMethods(org, gws.map((g) => g.provider as GatewayProvider), deps.escrow),
    gateways: gws.map((g) => gatewayView(deps, g)),
    payee: org.payeeAddress,
    escrow: deps.escrow,
    network: deps.network,
    /** Which gateway keys this deployment takes: test keys on testnet, live keys on mainnet. */
    gatewayMode: deps.network === "mainnet" ? "live" : "test",
  };
}

/**
 * Saves the settings. Turning USDC on needs a payout wallet: the seller's own, or the owner's primary linked wallet
 * (the site makes the owner an embedded wallet first when it has none). 409 `wallet_required` otherwise. A save that
 * does not turn USDC on never needs one, so a seller can take rupees before its wallet exists.
 */
export async function savePaymentSettings(deps: PaymentDeps, orgId: string, userId: string | null, body: PaymentsPatch) {
  const org = await loadOrg(deps, orgId);
  const gws = await deps.store.gateways(orgId);
  const next = applyPaymentsPatch(paymentsOf(org), body, { gateways: gws.map((g) => g.provider as GatewayProvider) });
  let wallet: { payeeAddress: string; ownerAddress?: string } | undefined;
  if (next.usdc.enabled && !org.payeeAddress) {
    const w = userId ? await deps.primaryWallet(userId) : undefined;
    // Only a save that turns USDC on needs the wallet now. USDC is on by default, so a save that only touches rupees
    // or the international link goes through without one; buyers are offered USDC once a wallet is linked.
    if (w) wallet = { payeeAddress: w, ...(org.ownerAddress ? {} : { ownerAddress: w }) };
    else if (body?.usdc?.enabled === true) throw new HttpError(409, "USDC payments need a wallet to receive them. Create one, then turn USDC on again.", { code: "wallet_required" });
  }
  await deps.store.setOrgPayments(orgId, next, wallet);
  return paymentSettingsView(deps, orgId);
}

/** Opens a stored connection's credentials. Only the payment services call this, for one request at a time. */
export async function credsOf(deps: PaymentDeps, g: GatewayRow): Promise<GatewayCreds> {
  return {
    provider: g.provider as GatewayProvider,
    mode: g.mode as GatewayCreds["mode"],
    keyId: g.keyId,
    secret: await deps.sealer.openText(g.orgId, g.secretEnc),
    webhookSecret: g.webhookSecretEnc ? await deps.sealer.openText(g.orgId, g.webhookSecretEnc) : null,
  };
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/**
 * Connects the seller's own Razorpay or Cashfree account with its API keys. The keys are checked with a read on the
 * gateway before they are kept. Test keys on the testnet deployment, live keys on mainnet, so a sandbox payment can
 * never mark a real order paid. Saving again replaces the keys and keeps the webhook URL.
 */
export async function connectGateway(deps: PaymentDeps, orgId: string, provider: string, body: { keyId?: unknown; secret?: unknown; webhookSecret?: unknown; mode?: unknown }) {
  if (!isProvider(provider)) throw new HttpError(404, "unknown payment gateway");
  await loadOrg(deps, orgId);
  const keyId = str(body?.keyId);
  const secret = str(body?.secret);
  const webhookSecret = str(body?.webhookSecret);
  if (!/^[A-Za-z0-9_.:-]{6,120}$/.test(keyId)) throw new HttpError(400, provider === "razorpay" ? "Enter your Razorpay key id (rzp_test_… or rzp_live_…)." : "Enter your Cashfree app id.");
  if (secret.length < 8 || secret.length > 300 || /\s/.test(secret)) throw new HttpError(400, provider === "razorpay" ? "Enter your Razorpay key secret." : "Enter your Cashfree secret key.");
  if (provider === "razorpay" && (webhookSecret.length < 6 || webhookSecret.length > 200)) throw new HttpError(400, "Enter the webhook secret you set on your Razorpay webhook (Razorpay Dashboard, Webhooks), so Proteus can check each payment message really came from Razorpay.");
  const mode = gatewayMode(provider, keyId, body?.mode);
  const want = deps.network === "mainnet" ? "live" : "test";
  if (mode !== want) throw new HttpError(400, want === "test" ? "This is the test site: connect your gateway's test (sandbox) keys here. Use live keys on the live site." : "This is the live site: connect your gateway's live (production) keys. Try test keys on the test site.");
  const creds: GatewayCreds = { provider, mode, keyId, secret, webhookSecret: webhookSecret || null };
  await DRIVERS[provider].check(creds, deps.fetch);
  const existing = (await deps.store.gateways(orgId)).find((g) => g.provider === provider);
  const now = deps.now();
  await deps.store.saveGateway({
    id: existing?.id ?? id("pgw"),
    orgId,
    provider,
    mode,
    keyId,
    secretEnc: await deps.sealer.text(orgId, secret),
    webhookSecretEnc: webhookSecret ? await deps.sealer.text(orgId, webhookSecret) : null,
    webhookToken: existing?.webhookToken ?? randomBytes(18).toString("base64url"),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  });
  return paymentSettingsView(deps, orgId);
}

export async function disconnectGateway(deps: PaymentDeps, orgId: string, provider: string) {
  if (!isProvider(provider)) throw new HttpError(404, "unknown payment gateway");
  await deps.store.deleteGateway(orgId, provider);
  return paymentSettingsView(deps, orgId);
}
