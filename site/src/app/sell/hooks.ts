import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth, v1 } from "./v1";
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
  const { me, refetchMe } = useAuth();
  return useMutation({
    mutationFn: async (v: { hasOrg: boolean; businessName: string; brand?: SellerBrand; region?: PaymentRegion; upiVpa?: string; body: ProductCreateBody }) => {
      const name = v.businessName.trim() || me?.org?.name || "";
      if (!v.hasOrg) await v1.createOrg({ name, ...(v.brand && Object.keys(v.brand).length ? { brand: v.brand } : {}), ...(v.region ? { region: v.region } : {}) });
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

/**
 * A seller that takes USDC but has no payout wallet yet gets one, silently: the account's own wallet (made for an email
 * sign-in when it has none), made primary so the server records it as the payee. Runs once per visit; failures wait
 * for Settings, where turning USDC on asks again.
 */
export function useUsdcPayee() {
  const { me } = useMe();
  const { ensureWallet, refetchMe } = useAuth();
  const org = me?.org;
  const need = Boolean(org && org.payments?.usdc.enabled && !org.payee);
  const tried = useRef(false);
  useEffect(() => {
    if (!need || tried.current) return;
    tried.current = true;
    ensureWallet()
      .then((address) => v1.setPrimaryWallet(address))
      .then(() => refetchMe())
      .catch(() => {});
  }, [need, ensureWallet, refetchMe]);
}
