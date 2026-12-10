/**
 * Re-saves a product's current cost model and policy unchanged, as the dashboard does: a new cost version (fresh for
 * 30 days) and a new policy version (published to Walrus by the running server). Append-only; no value changes.
 *   npx tsx scripts/refresh-pricing.ts <sellerSlug> <productSlug>
 */
import { loadProductBySlugs } from "../src/services/catalog";
import { updateCost, updatePolicy } from "../src/services/product-rules";

const [seller, product] = process.argv.slice(2);
if (!seller || !product) throw new Error("usage: refresh-pricing.ts <sellerSlug> <productSlug>");
const lp = await loadProductBySlugs(seller, product);
const c = lp.costRow;
await updateCost(lp, { variableCostPerUnit: c.variableCostPerUnit.toString(), directCostPerDeal: c.directCostPerDeal.toString(), txCostBps: c.txCostBps });
await updatePolicy(await loadProductBySlugs(seller, product), {});
const after = await loadProductBySlugs(seller, product);
console.log(`${seller}/${product}: cost v${c.version} -> v${after.costRow.version} fresh until ${after.costRow.freshUntil.toISOString()}, policy v${lp.policyRow.version} -> v${after.policyRow.version}`);
process.exit(0);
