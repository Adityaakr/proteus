/**
 * Which payment methods a seller takes, and the checks behind the settings form. Pure: no database, chain or network.
 *
 * - Rupees (INR) go to the seller's own UPI ID, or through the seller's own Razorpay or Cashfree account. Proteus shows
 *   the payment request and records who confirmed it; it never receives or holds the money.
 * - International buyers pay through the seller's own collection account (a gateway's international link, PayPal,
 *   Skydo or bank details), shown on the pay page.
 * - USDC stays as it was: terms signed by both sides and the prepaid amount in the escrow contract on Arc. It needs a
 *   payee wallet; a seller without one is offered rupees and international methods only.
 *
 * A seller from before payment methods existed (`payments` null) keeps exactly its old behaviour: USDC only.
 */
import type { OrgPayments } from "../../db/schema";
import { HttpError } from "../../lib/http";

export type Region = OrgPayments["region"];
export type GatewayProvider = "razorpay" | "cashfree";
export const GATEWAY_PROVIDERS: GatewayProvider[] = ["razorpay", "cashfree"];

/** What a new seller takes until it changes it: rupees for Indian businesses, USDC for everyone else. */
export function defaultPayments(region: Region): OrgPayments {
  return region === "IN"
    ? { region, inr: { enabled: true, advancePct: 100 }, usdc: { enabled: false }, international: { enabled: false } }
    : { region, inr: { enabled: false, advancePct: 100 }, usdc: { enabled: true }, international: { enabled: false } };
}

/** The stored settings, with a legacy seller (null) read as USDC only. */
export function paymentsOf(org: { payments: OrgPayments | null; payeeAddress: string | null }): OrgPayments {
  if (org.payments) return org.payments;
  return { region: "GLOBAL", inr: { enabled: false, advancePct: 100 }, usdc: { enabled: Boolean(org.payeeAddress) }, international: { enabled: false } };
}

export interface AcceptedMethods {
  /** Rupees can be paid now: rupees are on and there is a UPI ID or a connected gateway to pay to. */
  inr: boolean;
  /** The UPI part of rupees: the seller's UPI ID is set. */
  upi: boolean;
  /** Connected gateways buyers can pay through (card, UPI, netbanking on the seller's own account). */
  gateways: GatewayProvider[];
  /** USDC escrow: on, with a payee wallet, on a deployment with the escrow contract. */
  usdc: boolean;
  /** Why USDC is not available, in words a buyer can read, when it is not. */
  usdcReason: string | null;
  /** Overseas buyers can pay through the seller's own collection link or instructions. */
  international: boolean;
}

/** What buyers of this seller can pay with right now. */
export function acceptedMethods(org: { payments: OrgPayments | null; payeeAddress: string | null }, gateways: GatewayProvider[], escrow: boolean): AcceptedMethods {
  const p = paymentsOf(org);
  const upi = Boolean(p.inr.enabled && p.inr.upiVpa);
  const gw = p.inr.enabled ? gateways : [];
  const usdcOn = p.usdc.enabled;
  const usdc = usdcOn && Boolean(org.payeeAddress) && escrow;
  const usdcReason = usdc ? null : !usdcOn ? "This seller does not take USDC. Pay in rupees or through the seller's international payment option." : !org.payeeAddress ? "This seller has not finished setting up USDC payments yet." : "USDC payments are not available on this deployment.";
  const intl = Boolean(p.international.enabled && (p.international.url || p.international.instructions));
  return { inr: upi || gw.length > 0, upi, gateways: gw, usdc, usdcReason, international: intl };
}

/* ---------------------------------------------------------------- settings input */

/**
 * A UPI ID (virtual payment address): "name@bank". NPCI allows letters, digits, dot, hyphen and underscore before the
 * handle and letters after it. Returned lower-cased (UPI IDs are case-insensitive).
 */
export function parseUpiVpa(v: unknown): string {
  const s = typeof v === "string" ? v.trim() : "";
  if (!/^[A-Za-z0-9._-]{2,256}@[A-Za-z][A-Za-z0-9.]{1,63}$/.test(s)) throw new HttpError(400, "Enter your UPI ID like shoonya@okhdfcbank (the part after @ is your bank or UPI app).");
  return s.toLowerCase();
}

/** The payee name buyers see in their UPI app: the business name as the bank knows it. */
export function parseUpiName(v: unknown): string {
  const s = typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "";
  if (s.length < 2 || s.length > 60 || /[<>&"]/.test(s)) throw new HttpError(400, "Enter the name buyers see when they pay you by UPI, 2 to 60 characters.");
  return s;
}

/** How much of an order is asked up front: a whole percent from 1 to 100 (100: the whole order at once). */
export function parseAdvancePct(v: unknown): number {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  if (!Number.isInteger(n) || n < 1 || n > 100) throw new HttpError(400, "The advance is a whole percent from 1 to 100 (100 asks for the whole order at once).");
  return n;
}

/** A link a buyer can open: https only, no credentials. */
export function parseHttpsLink(v: unknown, what: string): string {
  const s = typeof v === "string" ? v.trim() : "";
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    throw new HttpError(400, `${what} must be a full https link.`);
  }
  if (u.protocol !== "https:" || u.username || u.password || s.length > 500) throw new HttpError(400, `${what} must be an https link without a password, up to 500 characters.`);
  return u.toString();
}

const INTL_PROVIDERS = ["razorpay", "cashfree", "paypal", "skydo", "wise", "bank", "other"] as const;

export interface PaymentsPatch {
  region?: unknown;
  inr?: { enabled?: unknown; upiVpa?: unknown; upiName?: unknown; advancePct?: unknown } | null;
  usdc?: { enabled?: unknown } | null;
  international?: { enabled?: unknown; provider?: unknown; url?: unknown; instructions?: unknown } | null;
}

/**
 * Applies a settings change to the current settings. Omitted fields keep their value; an empty UPI ID, link or note
 * removes it. Turning a method on needs what it pays to: a UPI ID or a connected gateway for rupees, a link or
 * instructions for international. USDC is checked by the caller (it needs a payee wallet).
 */
export function applyPaymentsPatch(cur: OrgPayments, body: PaymentsPatch, opts: { gateways: GatewayProvider[] }): OrgPayments {
  const b = body ?? {};
  const next: OrgPayments = { region: cur.region, inr: { ...cur.inr }, usdc: { ...cur.usdc }, international: { ...cur.international } };
  if (b.region !== undefined) {
    if (b.region !== "IN" && b.region !== "GLOBAL") throw new HttpError(400, "region must be IN (India) or GLOBAL (outside India)");
    next.region = b.region;
  }
  if (b.inr) {
    const i = b.inr;
    if (i.upiVpa !== undefined) {
      if (i.upiVpa === null || (typeof i.upiVpa === "string" && !i.upiVpa.trim())) delete next.inr.upiVpa;
      else next.inr.upiVpa = parseUpiVpa(i.upiVpa);
    }
    if (i.upiName !== undefined) {
      if (i.upiName === null || (typeof i.upiName === "string" && !i.upiName.trim())) delete next.inr.upiName;
      else next.inr.upiName = parseUpiName(i.upiName);
    }
    if (i.advancePct !== undefined) next.inr.advancePct = parseAdvancePct(i.advancePct);
    if (i.enabled !== undefined) {
      if (typeof i.enabled !== "boolean") throw new HttpError(400, "inr.enabled must be true or false");
      next.inr.enabled = i.enabled;
    }
  }
  if (next.inr.enabled && next.inr.upiVpa && !next.inr.upiName) throw new HttpError(400, "Add the name buyers see when they pay you by UPI.");
  if (b.usdc) {
    if (typeof b.usdc.enabled !== "boolean") throw new HttpError(400, "usdc.enabled must be true or false");
    next.usdc.enabled = b.usdc.enabled;
  }
  if (b.international) {
    const x = b.international;
    if (x.provider !== undefined) {
      if (x.provider === null || x.provider === "") delete next.international.provider;
      else if (typeof x.provider !== "string" || !(INTL_PROVIDERS as readonly string[]).includes(x.provider)) throw new HttpError(400, `international.provider must be one of ${INTL_PROVIDERS.join(", ")}`);
      else next.international.provider = x.provider;
    }
    if (x.url !== undefined) {
      if (x.url === null || (typeof x.url === "string" && !x.url.trim())) delete next.international.url;
      else next.international.url = parseHttpsLink(x.url, "The international payment link");
    }
    if (x.instructions !== undefined) {
      const s = typeof x.instructions === "string" ? x.instructions.trim() : "";
      if (x.instructions !== null && typeof x.instructions !== "string") throw new HttpError(400, "international.instructions must be text");
      if (s.length > 1000) throw new HttpError(400, "Keep the payment instructions under 1000 characters.");
      if (s) next.international.instructions = s;
      else delete next.international.instructions;
    }
    if (x.enabled !== undefined) {
      if (typeof x.enabled !== "boolean") throw new HttpError(400, "international.enabled must be true or false");
      next.international.enabled = x.enabled;
    }
  }
  if (next.inr.enabled && !next.inr.upiVpa && !opts.gateways.length && b.inr?.enabled === true) throw new HttpError(400, "Add your UPI ID, or connect Razorpay or Cashfree, so buyers have somewhere to pay you in rupees.");
  if (next.international.enabled && !next.international.url && !next.international.instructions) throw new HttpError(400, "Add the link or the instructions overseas buyers use to pay you.");
  if (!next.inr.enabled && !next.usdc.enabled && !next.international.enabled) throw new HttpError(400, "Keep at least one way for buyers to pay you.");
  return next;
}
