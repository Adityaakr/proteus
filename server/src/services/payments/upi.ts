/**
 * UPI payment requests to the seller's own UPI ID. Pure: builds the `upi://pay` link (NPCI's UPI linking
 * specification) that a phone opens in any UPI app, and that a desktop page shows as a QR code. The amount, the payee
 * and a short reference are prefilled; the buyer only approves it in their own app, and the money goes straight to
 * the seller's bank account.
 *
 * There is no callback for a payment to a UPI ID: the buyer reports the UTR (the 12-digit UPI reference their app
 * shows) and the seller confirms receipt after checking their bank app. A connected gateway confirms by webhook.
 */
import { randomBytes } from "node:crypto";
import { fromPaise } from "@proteus/domain";
import { HttpError } from "../../lib/http";

export interface UpiRequest {
  /** The seller's UPI ID, e.g. "shoonya@okhdfcbank". */
  vpa: string;
  /** The payee name the buyer's app shows. */
  name: string;
  /** Paise. */
  amount: bigint;
  /** Short reference, also the note, so it shows in the seller's bank statement. */
  reference: string;
  /** Up to 50 characters of note; the reference is put first. */
  note?: string;
}

/** `upi://pay?pa=…&pn=…&am=…&cu=INR&tn=…&tr=…`. Values are percent-encoded; the amount has two decimals. */
export function upiLink(r: UpiRequest): string {
  if (r.amount <= 0n) throw new HttpError(400, "a UPI request needs an amount above zero");
  const note = `${r.reference}${r.note ? ` ${r.note}` : ""}`.replace(/\s+/g, " ").slice(0, 50).trim();
  const q: [string, string][] = [
    ["pa", r.vpa],
    ["pn", r.name.slice(0, 60)],
    ["am", fromPaise(r.amount)],
    ["cu", "INR"],
    ["tn", note],
    ["tr", r.reference],
  ];
  return `upi://pay?${q.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&")}`;
}

/** Reads back the fields of a UPI link (tests and the pay page's copy-the-details fallback). */
export function parseUpiLink(link: string): Record<string, string> {
  if (!link.startsWith("upi://pay?")) throw new Error("not a UPI pay link");
  return Object.fromEntries(link.slice("upi://pay?".length).split("&").map((kv) => {
    const [k, v = ""] = kv.split("=") as [string, string?];
    return [k, decodeURIComponent(v)];
  }));
}

const REF_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I: read aloud and typed by hand

/** A payment reference like "PRT-7K3M9QX2": unambiguous characters, 40 bits of randomness. */
export function newPaymentReference(): string {
  const b = randomBytes(8);
  let s = "";
  for (let i = 0; i < 8; i++) s += REF_ALPHABET[b[i]! % REF_ALPHABET.length];
  return `PRT-${s}`;
}

/**
 * A payment reference a buyer reports: the UPI UTR / RRN (12 digits), a NEFT or IMPS UTR (16 or 22 characters), or a
 * gateway or overseas transfer id. Letters and digits only, 6 to 40 characters, returned upper-cased.
 */
export function parseBuyerReference(v: unknown): string {
  const s = typeof v === "string" ? v.trim().replace(/[\s-]/g, "") : "";
  if (!/^[A-Za-z0-9]{6,40}$/.test(s)) throw new HttpError(400, "Enter the payment reference your app or bank shows: the 12-digit UPI reference (UTR), or the transfer id.");
  return s.toUpperCase();
}
