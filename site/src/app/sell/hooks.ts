import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth, v1 } from "./v1";
import { qk } from "../lib/api";
import type { Me, ProductCreateBody } from "./types";
import type { PaymentRegion, SellerBrand } from "../lib/types";

/** The account's /api/me, and whether it has settled (loaded, or known to be unavailable). */
export function useMe(): { me: Me | undefined; ready: boolean } {
  const a = useAuth();
  const settled = a.meStatus === "ready" || a.meStatus === "unauthorized" || a.meStatus === "error" || (a.meStatus === "idle" && a.ready && !a.authenticated);
  return { me: a.me, ready: a.ready && (settled || Boolean(a.me)) };
}

export const useSigner = (enabled = true) => useQuery({ queryKey: ["sell", "signer"], queryFn: () => v1.app.signer(), retry: false, enabled });

export function useRevokeSigner() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => v1.app.revokeSigner(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["sell", "signer"] }),
  });
}

/** The name buyers see in their UPI app: the business name within what the server takes, else the UPI ID's own name. */
export function upiNameOf(businessName: string, upiVpa: string): string {
  const name = businessName.replace(/[<>&"]/g, "").replace(/\s+/g, " ").trim().slice(0, 60);
  return name.length >= 2 ? name : upiVpa.split("@")[0]!.slice(0, 60);
}

/**
 * POST /api/orgs when the user has no org yet (with where the business is), the UPI ID entered while onboarding when
 * the org takes rupees and has none saved yet (also on a retry after a partial failure), then POST /api/app/products.
 */
export function usePublishProduct() {
  const qc = useQueryClient();
  const { me, refetchMe, ensureWallet } = useAuth();
  return useMutation({
    mutationFn: async (v: { hasOrg: boolean; businessName: string; brand?: SellerBrand; region?: PaymentRegion; upiVpa?: string; body: ProductCreateBody }) => {
      const name = v.businessName.trim() || me?.org?.name || "";
      if (!v.hasOrg) {
        const org = await v1.createOrg({ name, ...(v.brand && Object.keys(v.brand).length ? { brand: v.brand } : {}), ...(v.region ? { region: v.region } : {}) });
        if (org.payments?.usdc.enabled && !org.payee) await linkUsdcPayee(ensureWallet).catch((e) => console.warn("[proteus] could not set up the USDC payout wallet", e));
      }
      const saved = v.hasOrg ? me?.org?.payments : undefined;
      const upiVpa = v.upiVpa?.trim();
      if (upiVpa && (saved ? saved.inr.enabled && !saved.inr.upiVpa : v.region === "IN")) await v1.app.savePaymentSettings({ inr: { upiVpa, upiName: upiNameOf(name, upiVpa) } });
      return v1.app.createProduct(v.body);
    },
    onSettled: () => {
      refetchMe();
      qc.invalidateQueries({ queryKey: ["me"] });
      qc.invalidateQueries({ queryKey: ["sell"] });
      qc.invalidateQueries({ queryKey: ["seller"] });
    },
  });
}

/** The account's own wallet (made silently for an email sign-in when it has none), made primary: the server records it as the USDC payee. */
async function linkUsdcPayee(ensureWallet: () => Promise<string>) {
  await v1.setPrimaryWallet(await ensureWallet());
}

/**
 * A seller that takes USDC but has no payout wallet yet gets one in the background. Tried once per visit; a failure is
 * logged and tried again on the next visit, and the Overview warns the seller while buyers cannot pay.
 */
export function useUsdcPayee() {
  const { me } = useMe();
  const { ensureWallet, refetchMe } = useAuth();
  const qc = useQueryClient();
  const org = me?.org;
  const need = Boolean(org && org.payments?.usdc.enabled && !org.payee);
  const tried = useRef(false);
  useEffect(() => {
    if (!need || tried.current) return;
    tried.current = true;
    linkUsdcPayee(ensureWallet)
      .then(() => {
        refetchMe();
        void qc.invalidateQueries({ queryKey: qk.paymentSettings });
      })
      .catch((e) => console.warn("[proteus] could not set up the USDC payout wallet", e));
  }, [need, ensureWallet, refetchMe, qc]);
}
