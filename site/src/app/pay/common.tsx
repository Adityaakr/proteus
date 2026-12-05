import type { ReactNode } from "react";
import { Wordmark } from "../layouts/Wordmark";
import type { BuyerDetails } from "../lib/types";
import "../app.css";
import p from "./pay.module.css";

/** The frame of a public pay page: no sign-in, no app chrome. */
export function PayFrame({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div data-app className={p.page}>
      <a href="#pay-main" className="app-skip-link">Skip to content</a>
      <header className={p.top}>
        <Wordmark />
        {aside}
      </header>
      <main id="pay-main" tabIndex={-1} className={p.main}>
        {children}
      </main>
    </div>
  );
}

/** The buyer's details, remembered in this browser so the next order is quicker. */
const KEY = "proteus:pay:buyer";
export function savedBuyer(): BuyerDetails {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as BuyerDetails | null;
    return v && typeof v.name === "string" ? v : { name: "" };
  } catch {
    return { name: "" };
  }
}
export function saveBuyer(b: BuyerDetails) {
  try {
    localStorage.setItem(KEY, JSON.stringify(b));
  } catch {
    /* ignore */
  }
}

export const INTL_LABELS: Record<string, string> = { razorpay: "Razorpay", cashfree: "Cashfree", paypal: "PayPal", skydo: "Skydo", wise: "Wise", bank: "bank transfer", other: "the seller's payment link" };
export const GATEWAY_LABELS: Record<string, string> = { razorpay: "Razorpay", cashfree: "Cashfree" };

export function when(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  } catch {
    return iso;
  }
}
