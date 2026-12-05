import type { AcceptedMethods } from "../lib/types";

/**
 * What the seller must still do so buyers can pay, from what buyers can actually use now (not from the stored
 * settings): nothing works yet, or rupees are on without a UPI ID or gateway. Null when there is nothing to do.
 */
export function payoutNotice(v: { payments: { inr: { enabled: boolean } }; accepted: Pick<AcceptedMethods, "inr" | "usdc" | "international"> }): { title: string; text: string } | null {
  const a = v.accepted;
  if (!a.inr && !a.usdc && !a.international) {
    return { title: "Buyers can't pay you yet", text: v.payments.inr.enabled ? "Add your UPI ID, or finish setting up USDC, in Seller settings." : "Finish setting up USDC, or add another way to get paid, in Seller settings." };
  }
  if (v.payments.inr.enabled && !a.inr) {
    return { title: "Add your UPI ID to accept rupees", text: `${a.usdc ? "Buyers can pay you in USDC now. " : ""}Add your UPI ID in Seller settings so they can pay in rupees too.` };
  }
  return null;
}
