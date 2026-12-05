/**
 * What the payment services need from the outside world, in one place: storage, sealing, seller notifications, the
 * network, the clock and an HTTP client for the seller's gateway. Production wires Postgres, the vault and fetch
 * (dbPaymentDeps); tests pass the memory store and a fake fetch, so no test reaches a gateway or places a payment.
 */
import type { FxRate } from "@proteus/domain";
import { and, eq } from "drizzle-orm";
import { db, schema } from "../../db";
import { env, features } from "../../env";
import { orgFx } from "../currency";
import { enqueue, type NotifyEvent } from "../notify";
import type { FetchLike } from "./gateways";
import { dbPaymentStore, vaultSealer, type OrgRow, type PaymentStore, type Sealer } from "./store";

export interface PaymentDeps {
  store: PaymentStore;
  sealer: Sealer;
  notify(orgId: string, event: NotifyEvent, dedupeKey: string, payload: Record<string, unknown>): Promise<void>;
  fetch: FetchLike;
  now(): Date;
  /** The site's public origin, e.g. https://ai.proteus.co.in: pay pages, seller links and gateway webhook URLs. */
  origin: string;
  network: "testnet" | "mainnet";
  /** Whether the escrow contract is configured here (USDC deals need it). */
  escrow: boolean;
  /** The rupee rate for a seller: its own fixed rate, or the reference rate. */
  fx(org: OrgRow): Promise<FxRate | undefined>;
  /** The owner's primary linked wallet, lower-cased, if any. */
  primaryWallet(userId: string): Promise<string | undefined>;
}

export function dbPaymentDeps(): PaymentDeps {
  return {
    store: dbPaymentStore,
    sealer: vaultSealer,
    notify: (orgId, event, key, payload) => enqueue(orgId, event, key, payload).catch((e) => console.warn(`[payments] notify ${event}: ${(e as Error).message}`)),
    fetch: (url, init) => fetch(url, init),
    now: () => new Date(),
    origin: env.WEB_ORIGIN.replace(/\/$/, ""),
    network: features.network,
    escrow: features.escrow,
    fx: (org) => orgFx(org),
    async primaryWallet(userId) {
      const [w] = await db.select({ address: schema.walletLinks.address }).from(schema.walletLinks).where(and(eq(schema.walletLinks.userId, userId), eq(schema.walletLinks.primary, true)));
      return w?.address.toLowerCase();
    },
  };
}
