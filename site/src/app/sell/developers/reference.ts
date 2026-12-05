/**
 * The seller API reference, quickstart snippets, and which cards live on Developers versus Seller settings.
 * Plain data with no imports, so the pages render from it and tests check it (the server test checks the route table
 * against SELLER_API_REFERENCE so the docs never drift from the routes).
 */

export type ScopeId = "deals:read" | "usage:read" | "payments:read" | "products:write" | "deliveries:write" | "quotes:read" | "orders:read" | "orders:write";

export interface ApiRoute {
  method: "GET" | "POST" | "PATCH";
  path: string;
  /** null: any valid key. */
  scope: ScopeId | null;
  summary: string;
}

/** Paths are relative to /api. Keep in sync with SELLER_API in server/src/routes/developers.ts (a server test checks). */
export const SELLER_API_REFERENCE: ApiRoute[] = [
  { method: "GET", path: "/v1/seller/me", scope: null, summary: "The key's seller, name, environment and permissions" },
  { method: "GET", path: "/v1/seller/products", scope: null, summary: "Your products with public tiers, endpoint and docs links" },
  { method: "POST", path: "/v1/seller/products", scope: "products:write", summary: "Add a product you deliver yourself, priced in USD or INR" },
  { method: "PATCH", path: "/v1/seller/products/:id/tiers", scope: "products:write", summary: "Replace a product's public price tiers (in USD or INR)" },
  { method: "PATCH", path: "/v1/seller/products/:id/floor", scope: "products:write", summary: "Set the lowest price per unit, in USD and/or INR" },
  { method: "PATCH", path: "/v1/seller/products/:id/listing", scope: "products:write", summary: "List or unlist a product in the market" },
  { method: "GET", path: "/v1/seller/deals", scope: "deals:read", summary: "Your deals, newest first, with balances" },
  { method: "GET", path: "/v1/seller/deals/:id", scope: "deals:read", summary: "One deal: terms, balances, usage and transactions" },
  { method: "POST", path: "/v1/seller/deals/:id/deliveries", scope: "deliveries:write", summary: "Record delivered units with proof (a signed receipt)" },
  { method: "POST", path: "/v1/seller/deals/:id/order-updates", scope: "deliveries:write", summary: "Post an order status update the buyer sees" },
  { method: "GET", path: "/v1/seller/usage", scope: "usage:read", summary: "Metered requests and delivery totals" },
  { method: "GET", path: "/v1/seller/payments", scope: "payments:read", summary: "Funded, settled, refunded and held totals" },
  { method: "GET", path: "/v1/seller/quotes", scope: "quotes:read", summary: "Offers your agent quoted to buyers, newest first" },
  { method: "GET", path: "/v1/seller/orders", scope: "orders:read", summary: "Orders paid to you directly (rupees or from abroad), newest first" },
  { method: "GET", path: "/v1/seller/orders/:id", scope: "orders:read", summary: "One order: buyer, each payment request and the audit trail" },
  { method: "POST", path: "/v1/seller/orders/:id/payments/:requestId/confirm", scope: "orders:write", summary: "Mark a direct payment as received" },
];

/** Section ids, in page order. Seller settings keeps brand, payout and alerts; the technical cards moved to Developers. */
export const DEVELOPERS_SECTIONS = [
  { id: "keys", label: "API keys" },
  { id: "webhooks", label: "Webhooks" },
  { id: "endpoints", label: "Products & endpoints" },
  { id: "catalog-sync", label: "Catalog sync" },
  { id: "embed", label: "Website embed" },
  { id: "signer", label: "Signer & identity" },
  { id: "quickstart", label: "Quickstart & reference" },
] as const;

export const SETTINGS_SECTIONS = ["moved-to-developers", "payout", "currency", "alerts", "whatsapp", "brand", "org"] as const;

/** What moved from Seller settings to Developers, for the "Moved to Developers" pointer. */
export const MOVED_TO_DEVELOPERS = [
  { label: "Website embed code", anchor: "embed" },
  { label: "Webhook and signing secret", anchor: "webhooks" },
  { label: "Seller signer key", anchor: "signer" },
  { label: "Agent identity on Arc", anchor: "signer" },
] as const;

export const DEVELOPERS_PATH = "/app/sell/developers";

/**
 * The public seller API sandbox: a demo seller with fixed demo data on the Arc testnet deployment. Its key is published
 * on purpose: reads return demo records and writes are dry runs that store nothing. Keep in sync with
 * server/src/services/sandbox.ts (a server test checks).
 */
export const SANDBOX = {
  key: "psk_sandbox_demo_seller_testnet_read_only",
  path: "/api/v1/sandbox/seller",
  baseUrl: "https://ai.proteus.co.in/api/v1/sandbox/seller",
  readScopes: ["deals:read", "usage:read", "payments:read", "quotes:read", "orders:read"],
  ids: { product: "prd_sandbox_tees", deal: "deal_sandbox_active", settledDeal: "deal_sandbox_settled", closedDeal: "deal_sandbox_closed", order: "ord_sandbox_upi", orderRequest: "preq_sandbox_balance" },
} as const;

/** This deployment's origin in the browser (empty when rendered outside one). */
export const currentOrigin = () => (typeof window !== "undefined" ? window.location.origin : "");

export type SnippetLang = "bash" | "ts";

/* ---------------------------------------------------------------- example builders */

const KEY_VAR = "PROTEUS_SELLER_KEY";
const AUTH = `-H "Authorization: Bearer $${KEY_VAR}"`;

/** A JSON value as a TypeScript object literal: identifier keys unquoted, indented by `pad`. */
export function tsLiteral(value: unknown, pad = ""): string {
  return JSON.stringify(value, null, 2)
    .replace(/"([A-Za-z_$][\w$]*)":/g, "$1:")
    .split("\n")
    .map((line, i) => (i ? pad + line : line))
    .join("\n");
}

/** A request as curl. GETs stay on one line plus the key; bodies are pretty JSON so no line runs off the block. */
export function curlOf(method: string, url: string, body?: unknown): string {
  if (method === "GET" || body === undefined) return `curl ${url} \\\n  ${AUTH}`;
  const json = JSON.stringify(body, null, 2).split("\n").map((l, i) => (i ? "  " + l : l)).join("\n");
  return `curl -X ${method} ${url} \\\n  ${AUTH} \\\n  -H "Content-Type: application/json" \\\n  -d '${json}'`;
}

/** The same request with fetch. Assumes `base` and `headers` from quickstart step 1; `result` names the parsed JSON. */
export function fetchOf(method: string, path: string, result: string, body?: unknown): string {
  if (method === "GET" || body === undefined) return `const ${result} = await fetch(\`\${base}${path}\`, { headers })\n  .then((r) => r.json());`;
  return `const ${result} = await fetch(\`\${base}${path}\`, {\n  method: "${method}",\n  headers: { ...headers, "Content-Type": "application/json" },\n  body: JSON.stringify(${tsLiteral(body, "  ")}),\n}).then((r) => r.json());`;
}

/** Example bodies for the write endpoints. Each one passes the API's own checks (a server test runs them). */
export const EXAMPLE_BODIES = {
  tiers: { tiers: [{ name: "Starter", includedUnits: "1", unitPriceUsd: "6.60" }, { name: "Bulk", includedUnits: "100", unitPriceUsd: "6.50" }] },
  /** The same tiers priced in rupees: converted at the seller's rate (Settings, Currency), the rupee price kept. */
  tiersInr: { tiers: [{ name: "Single", includedUnits: "1", unitPriceInr: "1050" }, { name: "Bulk", includedUnits: "50", unitPriceInr: "900" }] },
  floor: { floorUnitPriceInr: "850" },
  listing: { active: false },
  delivery: { requestId: "order-1042-shipped", units: 1, note: "Shipped by courier", proofUrl: "https://track.example/1042" },
  orderUpdate: { status: "shipped", note: "Two boxes by courier", trackingUrl: "https://track.example/1042" },
  /** A product the seller delivers itself, priced in rupees at its rate (dollars work the same with unitPriceUsd). */
  product: { name: "Custom oversized tee", unitLabel: "tee", description: "One printed oversized tee, delivered in India", tiers: [{ name: "Single", includedUnits: "1", unitPriceInr: "1050" }, { name: "Bulk", includedUnits: "50", unitPriceInr: "900" }], maxUnitsPerDeal: "500", termDays: 14 },
  confirm: { via: "upi", note: "Seen in the bank app" },
} as const;

/** Quickstart steps for the seller API, as curl and TypeScript. `base` is the API base URL, e.g. https://host/api/v1/seller. */
export function quickstartSnippets(base: string, env: "test" | "live") {
  return [
    {
      id: "verify",
      title: "1. Check the key",
      route: "GET /v1/seller/me",
      body: "Send the key as a bearer token. The answer names the key, its environment and its permissions.",
      bash: `export ${KEY_VAR}=psk_${env}_…\n\ncurl ${base}/me \\\n  ${AUTH}`,
      ts: `const base = "${base}";\nconst headers = { Authorization: \`Bearer \${process.env.${KEY_VAR}}\` };\n\nconst me = await fetch(\`\${base}/me\`, { headers }).then((r) => r.json());\nconsole.log(me.key.scopes); // ["deals:read", …]`,
    },
    {
      id: "product",
      title: "2. Add a product",
      route: "POST /v1/seller/products",
      body: "Needs `products:write`. Push a product from your own system, priced in rupees (`unitPriceInr`, at your exchange rate) or dollars (`unitPriceUsd`). Your deal agent starts selling it at once; tune its rules later in the dashboard.",
      bash: curlOf("POST", `${base}/products`, EXAMPLE_BODIES.product),
      ts: fetchOf("POST", "/products", "product", EXAMPLE_BODIES.product),
    },
    {
      id: "orders",
      title: "3. Read orders",
      route: "GET /v1/seller/orders",
      body: "Needs `orders:read`. Orders buyers pay you directly, in rupees (UPI or your own Razorpay or Cashfree) or from abroad. Amounts are paise for INR and cents for USD: `4500000` is ₹45,000. `needsAction` means a buyer reported paying.",
      bash: curlOf("GET", `${base}/orders`),
      ts: `const { orders } = await fetch(\`\${base}/orders\`, { headers }).then((r) => r.json());\nfor (const o of orders) console.log(o.publicId, o.status, o.totalText, o.needsAction);`,
    },
    {
      id: "confirm",
      title: "4. Confirm a payment",
      route: "POST /v1/seller/orders/:id/payments/:requestId/confirm",
      body: "Needs `orders:write`. Once the money is in your account (your bank or UPI app shows the reference), mark it received. Gateway payments confirm on their own. Confirming twice changes nothing.",
      bash: curlOf("POST", `${base}/orders/ORDER_ID/payments/REQUEST_ID/confirm`, EXAMPLE_BODIES.confirm),
      ts: fetchOf("POST", "/orders/${orderId}/payments/${requestId}/confirm", "order", EXAMPLE_BODIES.confirm),
    },
    {
      id: "deals",
      title: "5. Read your USDC deals",
      route: "GET /v1/seller/deals",
      body: "Needs `deals:read`. Deals buyers prepay in USDC escrow. Amounts are micro-USDC strings: `6600000` is $6.60.",
      bash: curlOf("GET", `${base}/deals`),
      ts: `const { deals } = await fetch(\`\${base}/deals\`, { headers }).then((r) => r.json());\nfor (const d of deals) console.log(d.publicId, d.status, d.settled, d.remaining);`,
    },
    {
      id: "deliver",
      title: "6. Report a delivery",
      route: "POST /v1/seller/deals/:id/deliveries",
      body: "Needs `deliveries:write`. Records delivered units on a USDC deal as a signed receipt the buyer then countersigns. The same `requestId` never records twice, so retries are safe.",
      bash: curlOf("POST", `${base}/deals/DEAL_ID/deliveries`, EXAMPLE_BODIES.delivery),
      ts: fetchOf("POST", "/deals/${dealId}/deliveries", "receipt", EXAMPLE_BODIES.delivery),
    },
  ];
}

/** Verifying X-Proteus-Signature on a webhook receiver (Node). */
export const WEBHOOK_VERIFY_TS = `import { createHmac, timingSafeEqual } from "node:crypto";

// header: the X-Proteus-Signature value, "t=<unix>,v1=<hex>"; rawBody: the request body exactly as received.
export function verifyProteus(header: string, rawBody: string, secret: string, toleranceSec = 300) {
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=") as [string, string]));
  const t = Number(parts.t);
  if (!t || Math.abs(Date.now() / 1000 - t) > toleranceSec) return false;
  const expected = createHmac("sha256", secret).update(\`\${t}.\${rawBody}\`).digest("hex");
  return parts.v1?.length === expected.length && timingSafeEqual(Buffer.from(parts.v1), Buffer.from(expected));
}`;

export const ERRORS_REFERENCE = [
  { status: "401", meaning: "Missing, unknown, revoked or expired key, or a key from the other environment (test keys only work on testnet, live keys only on mainnet)." },
  { status: "403", meaning: "The key lacks the permission this endpoint needs. The body names it in details.required." },
  { status: "404", meaning: "The deal or product is not yours, or does not exist." },
  { status: "400 / 409", meaning: "The request was refused; the error field says why in plain words." },
];

/* ---------------------------------------------------------------- public docs (/docs/seller-api and friends) */

/** The public docs pages for the seller API, linked from the Developers page. */
export const SELLER_API_DOCS = { guide: "/docs/seller-api", reference: "/docs/seller-api-reference", webhooks: "/docs/seller-webhooks" } as const;

/** Key permissions as the dashboard shows them. Keep in sync with SCOPE_INFO in server/src/services/api-keys.ts (a server test checks). */
export const SCOPES_REFERENCE: { id: ScopeId; label: string; description: string }[] = [
  { id: "deals:read", label: "Read deals", description: "List deals and read one deal's terms, balances and status." },
  { id: "usage:read", label: "Read usage", description: "Metered requests, delivered units and receipts." },
  { id: "payments:read", label: "Read payments", description: "Funded, settled, refunded and held totals." },
  { id: "products:write", label: "Write products and prices", description: "Add products, change public price tiers and list or unlist a product." },
  { id: "deliveries:write", label: "Write delivery reports", description: "Record delivered units with proof and post order updates." },
  { id: "quotes:read", label: "Read quotes", description: "List the offers your agent quoted to buyers, with their status." },
  { id: "orders:read", label: "Read orders", description: "List orders paid to you directly (rupees or abroad) with each payment and its audit trail." },
  { id: "orders:write", label: "Confirm payments", description: "Mark a direct payment as received once it reached your account." },
];

/** Key rules. Keep in sync with server/src/services/api-keys.ts (a server test checks the overlap hours). */
export const KEY_RULES = { overlapDefaultHours: 24, overlapMaxHours: 72, maxWorkingKeys: 20, nameMaxChars: 60 } as const;

/**
 * Webhook events and the fields in each event's `data`. Keep in sync with WEBHOOK_EVENTS in server/src/services/notify.ts
 * (a server test checks the events and titles); the fields come from where each event is queued.
 */
export const WEBHOOK_EVENTS_REFERENCE: { event: string; title: string; data: string }[] = [
  { event: "deal_funded", title: "A buyer funded a deal", data: "deal, amountUsdc (the deposit), txHash, explorer, link" },
  { event: "usage_settled", title: "Delivered usage was settled to you", data: "deal, amountUsdc (paid to you), txHash, explorer, link" },
  { event: "refund_issued", title: "Unused balance was refunded to a buyer", data: "deal, amountUsdc (refunded), txHash, explorer, link" },
  { event: "dispute_opened", title: "A buyer opened a dispute", data: "deal, txHash, explorer, link" },
  { event: "dispute_resolved", title: "A dispute was resolved", data: "deal, toSellerUsdc, toBuyerUsdc, txHash, explorer, link" },
  { event: "approval_required", title: "An offer needs your approval", data: "product, tier, units, amountUsdc, link" },
  { event: "order_details", title: "A buyer sent order details", data: "deal, product, link" },
  { event: "whatsapp_human", title: "A WhatsApp buyer asked for a person", data: "channel, link" },
  { event: "custom_request", title: "A buyer sent a custom request", data: "product, link" },
  { event: "order_created", title: "A buyer placed an order to pay you directly", data: "orderId, order (its public id), quoteId, product, tier, units, currency, total (paise or cents), amountText, firstAmount, firstAmountText, method, link" },
  { event: "payment_reported", title: "A buyer says they paid: check and confirm", data: "orderId, order, quoteId, product, currency, total, requestId, reference, amount, amountText, link" },
  { event: "payment_confirmed", title: "A payment to you was confirmed", data: "orderId, order, quoteId, product, currency, total, requestId, amount, amountText, via (upi, bank, razorpay, cashfree, …), orderStatus, link" },
];

export interface ApiParam {
  name: string;
  in: "path" | "body";
  type: string;
  required: boolean;
  description: string;
}

export interface EndpointExample {
  method: ApiRoute["method"];
  path: string;
  /** A short name, as a heading: "Record a delivery". */
  title: string;
  /** One or two sentences: what it does and anything to know before calling it. */
  description: string;
  /** The HTTP status of a successful call. */
  status: 200 | 201;
  params: ApiParam[];
  /** The example body (also the try-it default), or null when the endpoint takes none. */
  example: Record<string, unknown> | null;
  /** Statuses this endpoint can answer besides success, and when. */
  errors: { status: string; when: string }[];
  bash: string;
  ts: string;
  /** A trimmed sample response. */
  response: string;
}

const ID_PRODUCT: ApiParam = { name: "id", in: "path", type: "string", required: true, description: "The product's `id` (`prd_…`) from `GET /products`, not its slug." };
const ID_DEAL: ApiParam = { name: "id", in: "path", type: "string", required: true, description: "The deal's `id` (`deal_…`) from `GET /deals`, not its public id (`d_…`)." };
const ID_ORDER: ApiParam = { name: "id", in: "path", type: "string", required: true, description: "The order's `id` (`ord_…`) from `GET /orders`, not its public pay-page id (`pay_…`)." };
const E401 = { status: "401", when: "The key is missing, unknown, revoked, expired or from the other environment." };
const e403 = (scope: ScopeId) => ({ status: "403", when: `The key lacks \`${scope}\`.` });

/**
 * Every seller API route with its parameters, errors, a curl and a TypeScript example and a sample response. The
 * TypeScript assumes `base` and `headers` from quickstart step 1. `base` is the API base URL, e.g.
 * https://host/api/v1/seller. Parameters and errors follow server/src/services/seller-api-rules.ts.
 */
export function endpointExamples(base: string): EndpointExample[] {
  const get = (path: string, result: string) => ({ bash: curlOf("GET", `${base}${path}`), ts: fetchOf("GET", path, result) });
  const write = (method: string, curlPath: string, tsPath: string, result: string, body: Record<string, unknown>) => ({ bash: curlOf(method, `${base}${curlPath}`, body), ts: fetchOf(method, tsPath, result, body) });
  return [
    {
      method: "GET", path: "/v1/seller/me", title: "Retrieve the key", status: 200, example: null, params: [],
      description: "The seller this key belongs to, with the key's name, environment and permissions, and its currency: the display currency buyers see first and the dated rate rupee prices convert at (`null` when none). Works with any valid key: use it to check a key before anything else.",
      errors: [E401],
      ...get("/me", "me"),
      response: `{\n  "orgId": "org_…",\n  "key": {\n    "id": "key_…",\n    "name": "Order sync",\n    "env": "test",\n    "scopes": ["deals:read", "deliveries:write"]\n  },\n  "network": "testnet",\n  "currency": {\n    "display": "INR",\n    "mode": "fixed",\n    "rate": { "currency": "INR", "perUsd": "92.68", "asOf": "2026-11-20", "kind": "fixed", "source": "Seller's fixed rate" },\n    "reference": { "perUsd": "92.68", "asOf": "2026-11-20", "kind": "reference", … }\n  }\n}`,
    },
    {
      method: "GET", path: "/v1/seller/products", title: "List products", status: 200, example: null, params: [],
      description: "Your products, newest first, with the public price tiers buyers see, the service endpoint and the product's docs page. Each tier also has its prepaid total in micro-USDC and `inr`: the rupee price you set (`stated: true`), or the USDC converted at your rate for display (`stated: false`), or `null` without a rate. `floor` is your lowest price per unit in each currency. Works with any valid key.",
      errors: [E401],
      ...get("/products", "{ products }"),
      response: `{\n  "products": [{\n    "id": "prd_…",\n    "slug": "custom-tees",\n    "name": "Custom oversized tees",\n    "active": true,\n    "unitLabel": "tee",\n    "tiers": [{\n      "id": "starter",\n      "name": "Starter",\n      "includedUnits": "1",\n      "unitPriceUsd": "$6.60",\n      "prepaidTotalUsd": "$6.60",\n      "prepaidTotal": "6600000",\n      "includes": [],\n      "inr": { "unitPrice": "612.00", "prepaidTotal": "612.00", "stated": true }\n    }],\n    "currency": { "display": "INR", "rate": { "perUsd": "92.68", "asOf": "2026-11-20", … } },\n    "floor": { "floorUnitPriceUsd": null, "floorUnitPriceInr": "550.00" },\n    "payPerCallUsd": null,\n    "endpoint": "https://…/api/services/custom-tees/execute",\n    "docsUrl": "https://…/docs/your-store/custom-tees"\n  }]\n}`,
    },
    {
      method: "POST", path: "/v1/seller/products", title: "Add a product", status: 201, example: { ...EXAMPLE_BODIES.product },
      description: "Adds a product you deliver yourself (goods or offline work), lists it in the market and returns it as `GET /products` shows it. Price tiers work exactly as in `PATCH /products/:id/tiers`: dollars (`unitPriceUsd`) or rupees (`unitPriceInr`, converted at your rate). Your agent negotiates at most `maxDiscountPercent` below list and never below a floor you set; tune everything else in the dashboard. Buyers pay you in rupees, from abroad or in USDC, as your payment settings allow.",
      params: [
        { name: "name", in: "body", type: "string", required: true, description: "2 to 80 characters." },
        { name: "unitLabel", in: "body", type: "string", required: true, description: "What you count: `tee`, `box`, `hour`. Up to 30 characters." },
        { name: "description", in: "body", type: "string", required: true, description: "What one unit is, as buyers read it, 5 to 300 characters." },
        { name: "tiers", in: "body", type: "array", required: true, description: "1 to 6 tiers with `name`, `includedUnits`, and `unitPriceUsd` or `unitPriceInr`, as in `PATCH /products/:id/tiers`." },
        { name: "maxUnitsPerDeal", in: "body", type: "string", required: false, description: "The most units one order may cover. 10000 when omitted." },
        { name: "termDays", in: "body", type: "integer", required: false, description: "Days you have to deliver, 1 to 365. 30 when omitted." },
        { name: "refundPolicy", in: "body", type: "string", required: false, description: "5 to 500 characters, shown to buyers." },
        { name: "maxDiscountPercent", in: "body", type: "integer", required: false, description: "How far below list your agent may go, 0 to 50. 10 when omitted." },
        { name: "floorUnitPriceUsd", in: "body", type: "string", required: false, description: "The lowest price per unit in dollars, as in `PATCH /products/:id/floor`." },
        { name: "floorUnitPriceInr", in: "body", type: "string", required: false, description: "The lowest price per unit in rupees (needs a rate)." },
        { name: "summary", in: "body", type: "string", required: false, description: "One line for the market listing, up to 160 characters." },
      ],
      errors: [{ status: "400", when: "A field breaks a rule above; the message names it." }, E401, e403("products:write"), { status: "409", when: "A price or floor is in rupees and you have not set a rate (`details.code` is `rate_required`)." }],
      ...write("POST", "/products", "/products", "product", EXAMPLE_BODIES.product),
      response: `{\n  "id": "prod_…",\n  "slug": "custom-oversized-tee",\n  "name": "Custom oversized tee",\n  "active": true,\n  "unitLabel": "tee",\n  "tiers": [\n    { "name": "Single", "unitPriceUsd": "$11.33", "inr": { "unitPrice": "1050.00", "stated": true }, … },\n    { "name": "Bulk", "unitPriceUsd": "$9.72", "inr": { "unitPrice": "900.00", "stated": true }, … }\n  ],\n  …\n}`,
    },
    {
      method: "PATCH", path: "/v1/seller/products/:id/tiers", title: "Replace price tiers", status: 200, example: { ...EXAMPLE_BODIES.tiers },
      description: "Replaces every public price tier of a product and returns the product. Price each tier in dollars (`unitPriceUsd`) or in rupees (`unitPriceInr`, once you have set a rate under Settings, Currency): a rupee price is kept as you set it and, whenever buyers see it, an offer's rupee total is converted to USDC once at your current rate, rounded up to the cent, so the rupee price holds when the rate moves. New offers use the new prices; an offer already made in an open negotiation can still be quoted at its old price (unless the rate moved since, for a rupee price), and deals already signed keep theirs.",
      params: [
        ID_PRODUCT,
        { name: "tiers", in: "body", type: "array", required: true, description: "1 to 6 tiers. They are sorted by `includedUnits`." },
        { name: "tiers[].name", in: "body", type: "string", required: true, description: "Shown to buyers; up to 40 characters are kept." },
        { name: "tiers[].includedUnits", in: "body", type: "string", required: true, description: "A whole number from 1, at most the product's units per deal. Each tier needs its own quantity." },
        { name: "tiers[].unitPriceUsd", in: "body", type: "string", required: false, description: "Dollars per unit, more than 0: up to 7 digits before the point and 6 after, e.g. `\"6.60\"`. Each tier needs this or `unitPriceInr`, not both." },
        { name: "tiers[].unitPriceInr", in: "body", type: "string", required: false, description: "Rupees per unit, more than 0, up to two decimals, e.g. `\"1050\"`. Converted at your rate: ₹1,050 at ₹92.68/$ is 11.33 USDC." },
        { name: "tiers[].includes", in: "body", type: "string[]", required: false, description: "Up to 8 short lines (60 characters each) listing what the tier includes." },
      ],
      errors: [{ status: "400", when: "A tier breaks a rule above; the message names the tier and the rule." }, E401, e403("products:write"), { status: "404", when: "No product with this id belongs to your seller." }, { status: "409", when: "A tier is priced in rupees and you have not set a rate (`details.code` is `rate_required`)." }],
      ...write("PATCH", "/products/PRODUCT_ID/tiers", "/products/${productId}/tiers", "product", EXAMPLE_BODIES.tiers),
      response: `{\n  "id": "prd_…",\n  "slug": "custom-tees",\n  "active": true,\n  "tiers": [\n    { "name": "Starter", "unitPriceUsd": "$6.60", … },\n    { "name": "Bulk", "unitPriceUsd": "$6.50", … }\n  ],\n  …\n}`,
    },
    {
      method: "PATCH", path: "/v1/seller/products/:id/floor", title: "Set the floor", status: 200, example: { ...EXAMPLE_BODIES.floor },
      description: "Sets the lowest price per unit your agent may offer, in dollars and/or rupees, and returns the product. A rupee floor is checked exactly against every offer's USDC at your current rate, so the agent never goes below it when the rate moves. Each call is a new cost-model version: offers made under the old floor can no longer be quoted.",
      params: [
        ID_PRODUCT,
        { name: "floorUnitPriceUsd", in: "body", type: "string | null", required: false, description: "Dollars per unit, more than 0. `null` removes the dollar floor; omitted keeps it." },
        { name: "floorUnitPriceInr", in: "body", type: "string | null", required: false, description: "Rupees per unit, more than 0, up to two decimals. Needs a rate. `null` removes the rupee floor; omitted keeps it." },
      ],
      errors: [{ status: "400", when: "Neither field was sent, or a value breaks a rule above." }, E401, e403("products:write"), { status: "404", when: "No product with this id belongs to your seller." }, { status: "409", when: "A rupee floor was sent and you have not set a rate (`details.code` is `rate_required`)." }],
      ...write("PATCH", "/products/PRODUCT_ID/floor", "/products/${productId}/floor", "product", EXAMPLE_BODIES.floor),
      response: `{\n  "id": "prd_…",\n  "slug": "custom-tees",\n  "floor": { "floorUnitPriceUsd": null, "floorUnitPriceInr": "850.00" },\n  …\n}`,
    },
    {
      method: "PATCH", path: "/v1/seller/products/:id/listing", title: "List or unlist a product", status: 200, example: { ...EXAMPLE_BODIES.listing },
      description: "Shows a product in the market or hides it, and returns the product. Hidden products keep their existing deals and keys working.",
      params: [ID_PRODUCT, { name: "active", in: "body", type: "boolean", required: true, description: "`true` lists the product, `false` hides it." }],
      errors: [{ status: "400", when: "`active` is not `true` or `false`." }, E401, e403("products:write"), { status: "404", when: "No product with this id belongs to your seller." }],
      ...write("PATCH", "/products/PRODUCT_ID/listing", "/products/${productId}/listing", "product", EXAMPLE_BODIES.listing),
      response: `{ "id": "prd_…", "slug": "custom-tees", "active": false, … }`,
    },
    {
      method: "GET", path: "/v1/seller/deals", title: "List deals", status: 200, example: null, params: [],
      description: "Your newest 200 deals with their balances in micro-USDC. `chainStatus` is the deal's status as Proteus last reconciled it from the escrow contract (`awaiting_funding`, `funding_pending`, `funded`, `active`, `disputed` or `closed`); `status` is the same, except `settled` once the whole deposit is paid out.",
      errors: [E401, e403("deals:read")],
      ...get("/deals", "{ deals }"),
      response: `{\n  "deals": [{\n    "id": "deal_…",\n    "publicId": "d_…",\n    "status": "active",\n    "chainStatus": "active",\n    "buyerAddress": "0x…",\n    "deposit": "6600000",\n    "settled": "0",\n    "refunded": "0",\n    "remaining": "6600000",\n    "balancesSource": "chain",\n    "fundingTxHash": "0x…",\n    "createdAt": "2026-11-20T10:00:00.000Z"\n  }]\n}`,
    },
    {
      method: "GET", path: "/v1/seller/deals/:id", title: "Retrieve a deal", status: 200, example: null, params: [ID_DEAL],
      description: "One deal: its signed terms and hash, balances, funding transaction, usage so far and every transaction on Arc.",
      errors: [E401, e403("deals:read"), { status: "404", when: "No deal with this id belongs to your seller." }],
      ...get("/deals/DEAL_ID", "deal"),
      response: `{\n  "id": "deal_…",\n  "publicId": "d_…",\n  "status": "active",\n  "chainStatus": "active",\n  "terms": { … },\n  "termsHash": "0x…",\n  "buyerAddress": "0x…",\n  "sellerPayee": "0x…",\n  "funding": {\n    "txHash": "0x…",\n    "status": "confirmed",\n    "explorerUrl": "https://…"\n  },\n  "balances": {\n    "deposit": "6600000",\n    "settled": "0",\n    "refunded": "0",\n    "remaining": "6600000",\n    "source": "chain"\n  },\n  …\n}`,
    },
    {
      method: "POST", path: "/v1/seller/deals/:id/deliveries", title: "Record a delivery", status: 201, example: { ...EXAMPLE_BODIES.delivery },
      description: "Records delivered units with proof as a receipt signed by your seller signer. The buyer countersigns the running total, and only then does the escrow pay. Sending the same `requestId` again returns the first receipt instead of recording twice.",
      params: [
        ID_DEAL,
        { name: "requestId", in: "body", type: "string", required: true, description: "Your idempotency key: 4 to 80 letters, digits, `.`, `_`, `:` or `-`." },
        { name: "units", in: "body", type: "integer", required: true, description: "Units delivered in this batch, 1 to 1,000,000. The running total must fit the agreement and the prepaid balance." },
        { name: "note", in: "body", type: "string", required: true, description: "What was delivered, 3 to 2000 characters. The buyer sees it on the receipt." },
        { name: "proofUrl", in: "body", type: "string", required: false, description: "An https link to proof: tracking page, signed delivery note or shared folder." },
      ],
      errors: [{ status: "400", when: "A field breaks a rule above." }, E401, e403("deliveries:write"), { status: "404", when: "No deal with this id belongs to your seller." }, { status: "409", when: "The deal is not funded or active, or the units would exceed the agreement or the prepaid balance." }],
      ...write("POST", "/deals/DEAL_ID/deliveries", "/deals/${dealId}/deliveries", "receipt", EXAMPLE_BODIES.delivery),
      response: `{\n  "requestId": "order-1042-shipped",\n  "status": "delivered",\n  "billable": true,\n  "units": 1,\n  "receipt": {\n    "digest": "0x…",\n    "sellerSignature": "0x…",\n    "at": "2026-11-20T10:00:00.000Z"\n  },\n  "deal": {\n    "cumulativeUnits": "1",\n    "cumulativeCharged": "6600000",\n    "remaining": "0"\n  },\n  …\n}`,
    },
    {
      method: "POST", path: "/v1/seller/deals/:id/order-updates", title: "Post an order update", status: 201, example: { ...EXAMPLE_BODIES.orderUpdate },
      description: "Posts a status to the buyer's order page and alerts the buyer on the channels they chose. For goods and other work you deliver yourself.",
      params: [
        ID_DEAL,
        { name: "status", in: "body", type: "string", required: true, description: "One of `accepted`, `in_production`, `shipped`, `out_for_delivery`, `delayed` or `note`." },
        { name: "note", in: "body", type: "string", required: false, description: "Up to 1000 characters; anything longer is cut. Required, at least 2 characters, for `delayed` (why, and the new date) and for `note`." },
        { name: "trackingUrl", in: "body", type: "string", required: false, description: "An https tracking link." },
      ],
      errors: [{ status: "400", when: "Unknown status, a missing note, or a tracking link that is not https." }, E401, e403("deliveries:write"), { status: "404", when: "No deal with this id belongs to your seller." }, { status: "409", when: "The deal is not funded or active." }],
      ...write("POST", "/deals/DEAL_ID/order-updates", "/deals/${dealId}/order-updates", "update", EXAMPLE_BODIES.orderUpdate),
      response: `{ "id": "du_…", "status": "shipped", "label": "Shipped" }`,
    },
    {
      method: "GET", path: "/v1/seller/usage", title: "List usage", status: 200, example: null, params: [],
      description: "Totals over, and the list of, your newest 300 metered requests and delivery reports, each with its deal, units, running charge and whether its receipt is signed.",
      errors: [E401, e403("usage:read")],
      ...get("/usage", "{ totals, requests }"),
      response: `{\n  "totals": {\n    "requests": 12,\n    "delivered": 11,\n    "handoff": 0,\n    "failed": 1,\n    "billableUnits": 11,\n    "avgLatencyMs": 840\n  },\n  "requests": [{\n    "requestId": "order-1042-shipped",\n    "dealId": "deal_…",\n    "dealPublicId": "d_…",\n    "productName": "Custom oversized tees",\n    "status": "delivered",\n    "billable": true,\n    "units": 1,\n    "cumulativeCharged": "6600000",\n    "signed": true,\n    "at": "2026-11-20T10:00:00.000Z",\n    …\n  }]\n}`,
    },
    {
      method: "GET", path: "/v1/seller/payments", title: "Retrieve payments", status: 200, example: null, params: [],
      description: "Money across all your deals, in micro-USDC: funded, settled to you, delivered but not yet settled, still held for buyers, and refunded.",
      errors: [E401, e403("payments:read")],
      ...get("/payments", "payments"),
      response: `{\n  "funded": "13200000",\n  "settled": "6600000",\n  "earnedUnsettled": "0",\n  "liability": "6600000",\n  "refunded": "0",\n  "reconciliation": {\n    "lastRunAt": "2026-11-20T10:00:00.000Z",\n    "discrepancies": []\n  },\n  "labels": {\n    "network": "testnet",\n    "note": "Deposits are customer liabilities until …"\n  }\n}`,
    },
    {
      method: "GET", path: "/v1/seller/quotes", title: "List quotes", status: 200, example: null, params: [],
      description: "Your newest 200 quotes: the offers your agent made, newest first, with the product, tier, units, the USDC total in micro-USDC and the rupee total when the offer has one (`localPrice`). `dealId` is set once a buyer accepted it in USDC, `order` once a buyer chose to pay you directly; `offerUrl` is the page to send a buyer.",
      errors: [E401, e403("quotes:read")],
      ...get("/quotes", "{ quotes }"),
      response: `{\n  "quotes": [{\n    "id": "q_…",\n    "negotiationId": "neg_…",\n    "status": "approved",\n    "product": "Custom tees",\n    "tier": "Bulk",\n    "units": "70",\n    "prepaidTotal": "485550000",\n    "localPrice": { "currency": "INR", "total": "45000.00", "stated": true, "rate": { "perUsd": "92.68", … } },\n    "expiresAt": "2026-11-21T10:00:00.000Z",\n    "dealId": null,\n    "order": { "id": "ord_…", "status": "awaiting_payment", "currency": "INR" },\n    "offerUrl": "https://…/pay/offer/q_…"\n  }]\n}`,
    },
    {
      method: "GET", path: "/v1/seller/orders", title: "List orders", status: 200, example: null, params: [],
      description: "Orders buyers pay you directly, newest first: rupees to your UPI ID or your own Razorpay or Cashfree account, or from abroad through your own collection link. Proteus never holds this money. Amounts are in the order's currency's smallest unit: paise for `INR`, cents for `USD`. `needsAction` is true when a buyer reported a payment you have not confirmed yet. Add `?q=` to search by buyer, product, status or payment reference.",
      errors: [E401, e403("orders:read")],
      ...get("/orders", "{ orders }"),
      response: `{\n  "orders": [{\n    "id": "ord_…",\n    "publicId": "pay_…",\n    "quoteId": "q_…",\n    "status": "awaiting_payment",\n    "currency": "INR",\n    "total": "4500000",\n    "totalText": "₹45,000",\n    "paid": "0",\n    "buyerName": "Asha Rao",\n    "summary": { "product": "Custom tees", "tier": "Bulk", "units": "70", "unitLabel": "tee" },\n    "needsAction": true,\n    "createdAt": "2026-11-20T10:00:00.000Z",\n    …\n  }]\n}`,
    },
    {
      method: "GET", path: "/v1/seller/orders/:id", title: "Retrieve an order", status: 200, example: null, params: [ID_ORDER],
      description: "One order: the buyer's name and contact details, the pay page to send them (`payPage`), each payment request (the whole amount, or an advance and then the balance) with its reference, status and the payment reference the buyer reported, and the audit trail of who did what.",
      errors: [E401, e403("orders:read"), { status: "404", when: "No order with this id belongs to your seller." }],
      ...get("/orders/ORDER_ID", "order"),
      response: `{\n  "id": "ord_…",\n  "publicId": "pay_…",\n  "status": "part_paid",\n  "currency": "INR",\n  "total": "4500000",\n  "paid": "2250000",\n  "buyer": { "name": "Asha Rao", "email": "asha@example.com" },\n  "payPage": "https://…/pay/pay_…",\n  "requests": [\n    { "id": "preq_…", "kind": "advance", "amount": "2250000", "reference": "PRT-7K3M9QX2", "status": "paid", "paidVia": "upi", … },\n    { "id": "preq_…", "kind": "balance", "amount": "2250000", "status": "reported", "buyerReference": "412345678901", … }\n  ],\n  "audit": [{ "at": "…", "actor": "buyer", "event": "payment_reported", … }],\n  …\n}`,
    },
    {
      method: "POST", path: "/v1/seller/orders/:id/payments/:requestId/confirm", title: "Confirm a payment", status: 200, example: { ...EXAMPLE_BODIES.confirm },
      description: "Marks one payment request as received, once you see the money in your bank, UPI app or gateway dashboard, and returns the order. The confirmation names this key in the audit trail and sends `payment_confirmed` to your webhook. Payments through your connected Razorpay or Cashfree account confirm themselves from the gateway's signed webhook. Confirming an already paid request changes nothing.",
      params: [
        ID_ORDER,
        { name: "requestId", in: "path", type: "string", required: true, description: "The payment request's `id` (`preq_…`) from `GET /orders/:id`." },
        { name: "via", in: "body", type: "string", required: true, description: "How it reached you: `upi`, `bank`, `cash`, `card`, `international` or `other`." },
        { name: "note", in: "body", type: "string", required: false, description: "Up to 300 characters for your records." },
      ],
      errors: [{ status: "400", when: "`via` is missing or not one of the values above." }, E401, e403("orders:write"), { status: "404", when: "No such order or payment request for your seller." }, { status: "409", when: "The payment request or order was cancelled." }],
      ...write("POST", "/orders/ORDER_ID/payments/REQUEST_ID/confirm", "/orders/${orderId}/payments/${requestId}/confirm", "order", EXAMPLE_BODIES.confirm),
      response: `{\n  "id": "ord_…",\n  "status": "paid",\n  "paidText": "₹45,000",\n  "requests": [{ "id": "preq_…", "status": "paid", "paidVia": "upi", "confirmedBy": "api:key_…", … }],\n  …\n}`,
    },
  ];
}
