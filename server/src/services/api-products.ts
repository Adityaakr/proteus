/**
 * Adding a product through the seller API (POST /v1/seller/products): a business pushes its catalogue from its own
 * system without opening the dashboard. The product is one the seller delivers itself (goods or offline work), priced
 * in dollars or rupees; the negotiation rules take safe defaults the seller can tune later in the dashboard.
 */
import { fromMicro } from "@proteus/domain";
import { eq } from "drizzle-orm";
import { db, schema } from "../db";
import { HttpError } from "../lib/http";
import { createProduct, type ProductCreateInput } from "./accounts";
import { hasOwnRate, orgFx } from "./currency";
import { parseNewProduct, type NewProduct } from "./seller-api-rules";

/** The create input for a checked API product. Costs are zero (unknown); the agent discounts at most `maxDiscountBps`. */
export function apiProductInput(p: NewProduct): ProductCreateInput {
  return {
    name: p.name,
    unitLabel: p.unitLabel,
    billableUnit: p.billableUnit,
    ...(p.summary ? { summary: p.summary } : {}),
    capabilities: [],
    supportedIntegrations: [],
    tiers: p.tiers.map((t) => ({ id: t.id, name: t.name, includedUnits: t.includedUnits, unitPriceUsd: "0", unitPrice: t.unitPrice, ...(t.unitPriceInr ? { unitPriceInr: t.unitPriceInr } : {}), includes: t.includes })),
    maxUnitsPerDeal: p.maxUnitsPerDeal,
    termDays: p.termDays,
    refundPolicy: p.refundPolicy,
    cost: { variableCostPerUnitUsd: "0", directCostPerDealUsd: "0", txCostBps: 0, ...(p.floor.usd ? { floorUnitPriceUsd: fromMicro(p.floor.usd) } : {}), ...(p.floor.inr ? { floorUnitPriceInrPaise: p.floor.inr } : {}) },
    policy: { minMarginBps: 0, maxDiscountBps: p.maxDiscountBps, approvalThresholdUsd: "1000000", prepaidMinimumUsd: "0", availableCapacityUnits: "1000000000", quoteTtlSeconds: 86400 },
    sellerDelivered: true,
  };
}

/** Checks the body (rupee prices convert at the seller's own rate) and creates the product. Returns its id. */
export async function createApiProduct(orgId: string, body: unknown): Promise<string> {
  const [org] = await db.select().from(schema.orgs).where(eq(schema.orgs.id, orgId));
  if (!org) throw new HttpError(404, "seller not found");
  const fx = hasOwnRate(org.currency) ? await orgFx(org) : undefined;
  return createProduct(orgId, apiProductInput(parseNewProduct(body, fx)));
}
