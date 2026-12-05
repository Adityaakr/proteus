# Seller API reference · Proteus AI docs

Source: <https://app.proteus.co.in/docs/seller-api-reference> · facts as of 2026-11-22 · all docs: <https://app.proteus.co.in/docs.md>

_Every /api/v1/seller endpoint: what it needs, what it takes, what it returns. Each one has a Send button that calls the sandbox._

For developers calling the seller API. Each endpoint lists its permission, parameters, an example request and response, and its errors. Money is micro-USDC as a string (`6600000` is $6.60).

Paths are relative to the [base URL](https://app.proteus.co.in/docs/seller-api#seller-api-envs). Examples use `base` and `headers` from [quickstart step 1](https://app.proteus.co.in/docs/seller-api#seller-api-quickstart). Try it sends the request from your browser to the sandbox with its public key: reads return demo data, writes are dry runs.

| Method | Path | Permission | What it does |
|---|---|---|---|
| `GET` | [`/me`](https://app.proteus.co.in/docs/seller-api-reference#seller-api-get-me) | Any key | The key's seller, name, environment and permissions |
| `GET` | [`/products`](https://app.proteus.co.in/docs/seller-api-reference#seller-api-get-products) | Any key | Your products with public tiers, endpoint and docs links |
| `POST` | [`/products`](https://app.proteus.co.in/docs/seller-api-reference#seller-api-post-products) | `products:write` | Add a product you deliver yourself, priced in USD or INR |
| `PATCH` | [`/products/:id/tiers`](https://app.proteus.co.in/docs/seller-api-reference#seller-api-patch-products-id-tiers) | `products:write` | Replace a product's public price tiers (in USD or INR) |
| `PATCH` | [`/products/:id/floor`](https://app.proteus.co.in/docs/seller-api-reference#seller-api-patch-products-id-floor) | `products:write` | Set the lowest price per unit, in USD and/or INR |
| `PATCH` | [`/products/:id/listing`](https://app.proteus.co.in/docs/seller-api-reference#seller-api-patch-products-id-listing) | `products:write` | List or unlist a product in the market |
| `GET` | [`/deals`](https://app.proteus.co.in/docs/seller-api-reference#seller-api-get-deals) | `deals:read` | Your deals, newest first, with balances |
| `GET` | [`/deals/:id`](https://app.proteus.co.in/docs/seller-api-reference#seller-api-get-deals-id) | `deals:read` | One deal: terms, balances, usage and transactions |
| `POST` | [`/deals/:id/deliveries`](https://app.proteus.co.in/docs/seller-api-reference#seller-api-post-deals-id-deliveries) | `deliveries:write` | Record delivered units with proof (a signed receipt) |
| `POST` | [`/deals/:id/order-updates`](https://app.proteus.co.in/docs/seller-api-reference#seller-api-post-deals-id-order-updates) | `deliveries:write` | Post an order status update the buyer sees |
| `GET` | [`/usage`](https://app.proteus.co.in/docs/seller-api-reference#seller-api-get-usage) | `usage:read` | Metered requests and delivery totals |
| `GET` | [`/payments`](https://app.proteus.co.in/docs/seller-api-reference#seller-api-get-payments) | `payments:read` | Funded, settled, refunded and held totals |
| `GET` | [`/quotes`](https://app.proteus.co.in/docs/seller-api-reference#seller-api-get-quotes) | `quotes:read` | Offers your agent quoted to buyers, newest first |
| `GET` | [`/orders`](https://app.proteus.co.in/docs/seller-api-reference#seller-api-get-orders) | `orders:read` | Orders paid to you directly (rupees or from abroad), newest first |
| `GET` | [`/orders/:id`](https://app.proteus.co.in/docs/seller-api-reference#seller-api-get-orders-id) | `orders:read` | One order: buyer, each payment request and the audit trail |
| `POST` | [`/orders/:id/payments/:requestId/confirm`](https://app.proteus.co.in/docs/seller-api-reference#seller-api-post-orders-id-payments-requestid-confirm) | `orders:write` | Mark a direct payment as received |

<a id="seller-api-get-me"></a>

### Retrieve the key

`GET /me` · Permission: any valid key · Returns `200`

The seller this key belongs to, with the key's name, environment and permissions, and its currency: the display currency buyers see first and the dated rate rupee prices convert at (`null` when none). Works with any valid key: use it to check a key before anything else.

```bash
curl https://ai.proteus.co.in/api/v1/seller/me \
  -H "Authorization: Bearer $PROTEUS_SELLER_KEY"
```

```ts
const me = await fetch(`${base}/me`, { headers })
  .then((r) => r.json());
```

Response `200`:

```json
{
  "orgId": "org_…",
  "key": {
    "id": "key_…",
    "name": "Order sync",
    "env": "test",
    "scopes": ["deals:read", "deliveries:write"]
  },
  "network": "testnet",
  "currency": {
    "display": "INR",
    "mode": "fixed",
    "rate": { "currency": "INR", "perUsd": "92.68", "asOf": "2026-11-20", "kind": "fixed", "source": "Seller's fixed rate" },
    "reference": { "perUsd": "92.68", "asOf": "2026-11-20", "kind": "reference", … }
  }
}
```

| Status | When |
|---|---|
| `401` | The key is missing, unknown, revoked, expired or from the other environment. |

<a id="seller-api-get-products"></a>

### List products

`GET /products` · Permission: any valid key · Returns `200`

Your products, newest first, with the public price tiers buyers see, the service endpoint and the product's docs page. Each tier also has its prepaid total in micro-USDC and `inr`: the rupee price you set (`stated: true`), or the USDC converted at your rate for display (`stated: false`), or `null` without a rate. `floor` is your lowest price per unit in each currency. Works with any valid key.

```bash
curl https://ai.proteus.co.in/api/v1/seller/products \
  -H "Authorization: Bearer $PROTEUS_SELLER_KEY"
```

```ts
const { products } = await fetch(`${base}/products`, { headers })
  .then((r) => r.json());
```

Response `200`:

```json
{
  "products": [{
    "id": "prd_…",
    "slug": "custom-tees",
    "name": "Custom oversized tees",
    "active": true,
    "unitLabel": "tee",
    "tiers": [{
      "id": "starter",
      "name": "Starter",
      "includedUnits": "1",
      "unitPriceUsd": "$6.60",
      "prepaidTotalUsd": "$6.60",
      "prepaidTotal": "6600000",
      "includes": [],
      "inr": { "unitPrice": "612.00", "prepaidTotal": "612.00", "stated": true }
    }],
    "currency": { "display": "INR", "rate": { "perUsd": "92.68", "asOf": "2026-11-20", … } },
    "floor": { "floorUnitPriceUsd": null, "floorUnitPriceInr": "550.00" },
    "payPerCallUsd": null,
    "endpoint": "https://…/api/services/custom-tees/execute",
    "docsUrl": "https://…/docs/your-store/custom-tees"
  }]
}
```

| Status | When |
|---|---|
| `401` | The key is missing, unknown, revoked, expired or from the other environment. |

<a id="seller-api-post-products"></a>

### Add a product

`POST /products` · Permission: `products:write` · Returns `201`

Adds a product you deliver yourself (goods or offline work), lists it in the market and returns it as `GET /products` shows it. Price tiers work exactly as in `PATCH /products/:id/tiers`: dollars (`unitPriceUsd`) or rupees (`unitPriceInr`, converted at your rate). Your agent negotiates at most `maxDiscountPercent` below list and never below a floor you set; tune everything else in the dashboard. Buyers pay you in rupees, from abroad or in USDC, as your payment settings allow.

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `name` | body | string | Yes | 2 to 80 characters. |
| `unitLabel` | body | string | Yes | What you count: `tee`, `box`, `hour`. Up to 30 characters. |
| `description` | body | string | Yes | What one unit is, as buyers read it, 5 to 300 characters. |
| `tiers` | body | array | Yes | 1 to 6 tiers with `name`, `includedUnits`, and `unitPriceUsd` or `unitPriceInr`, as in `PATCH /products/:id/tiers`. |
| `maxUnitsPerDeal` | body | string | No | The most units one order may cover. 10000 when omitted. |
| `termDays` | body | integer | No | Days you have to deliver, 1 to 365. 30 when omitted. |
| `refundPolicy` | body | string | No | 5 to 500 characters, shown to buyers. |
| `maxDiscountPercent` | body | integer | No | How far below list your agent may go, 0 to 50. 10 when omitted. |
| `floorUnitPriceUsd` | body | string | No | The lowest price per unit in dollars, as in `PATCH /products/:id/floor`. |
| `floorUnitPriceInr` | body | string | No | The lowest price per unit in rupees (needs a rate). |
| `summary` | body | string | No | One line for the market listing, up to 160 characters. |

```bash
curl -X POST https://ai.proteus.co.in/api/v1/seller/products \
  -H "Authorization: Bearer $PROTEUS_SELLER_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Custom oversized tee",
    "unitLabel": "tee",
    "description": "One printed oversized tee, delivered in India",
    "tiers": [
      {
        "name": "Single",
        "includedUnits": "1",
        "unitPriceInr": "1050"
      },
      {
        "name": "Bulk",
        "includedUnits": "50",
        "unitPriceInr": "900"
      }
    ],
    "maxUnitsPerDeal": "500",
    "termDays": 14
  }'
```

```ts
const product = await fetch(`${base}/products`, {
  method: "POST",
  headers: { ...headers, "Content-Type": "application/json" },
  body: JSON.stringify({
    name: "Custom oversized tee",
    unitLabel: "tee",
    description: "One printed oversized tee, delivered in India",
    tiers: [
      {
        name: "Single",
        includedUnits: "1",
        unitPriceInr: "1050"
      },
      {
        name: "Bulk",
        includedUnits: "50",
        unitPriceInr: "900"
      }
    ],
    maxUnitsPerDeal: "500",
    termDays: 14
  }),
}).then((r) => r.json());
```

Response `201`:

```json
{
  "id": "prod_…",
  "slug": "custom-oversized-tee",
  "name": "Custom oversized tee",
  "active": true,
  "unitLabel": "tee",
  "tiers": [
    { "name": "Single", "unitPriceUsd": "$11.33", "inr": { "unitPrice": "1050.00", "stated": true }, … },
    { "name": "Bulk", "unitPriceUsd": "$9.72", "inr": { "unitPrice": "900.00", "stated": true }, … }
  ],
  …
}
```

| Status | When |
|---|---|
| `400` | A field breaks a rule above; the message names it. |
| `401` | The key is missing, unknown, revoked, expired or from the other environment. |
| `403` | The key lacks `products:write`. |
| `409` | A price or floor is in rupees and you have not set a rate (`details.code` is `rate_required`). |

<a id="seller-api-patch-products-id-tiers"></a>

### Replace price tiers

`PATCH /products/:id/tiers` · Permission: `products:write` · Returns `200`

Replaces every public price tier of a product and returns the product. Price each tier in dollars (`unitPriceUsd`) or in rupees (`unitPriceInr`, once you have set a rate under Settings, Currency): a rupee price is kept as you set it and, whenever buyers see it, an offer's rupee total is converted to USDC once at your current rate, rounded up to the cent, so the rupee price holds when the rate moves. New offers use the new prices; an offer already made in an open negotiation can still be quoted at its old price (unless the rate moved since, for a rupee price), and deals already signed keep theirs.

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | Yes | The product's `id` (`prd_…`) from `GET /products`, not its slug. |
| `tiers` | body | array | Yes | 1 to 6 tiers. They are sorted by `includedUnits`. |
| `tiers[].name` | body | string | Yes | Shown to buyers; up to 40 characters are kept. |
| `tiers[].includedUnits` | body | string | Yes | A whole number from 1, at most the product's units per deal. Each tier needs its own quantity. |
| `tiers[].unitPriceUsd` | body | string | No | Dollars per unit, more than 0: up to 7 digits before the point and 6 after, e.g. `"6.60"`. Each tier needs this or `unitPriceInr`, not both. |
| `tiers[].unitPriceInr` | body | string | No | Rupees per unit, more than 0, up to two decimals, e.g. `"1050"`. Converted at your rate: ₹1,050 at ₹92.68/$ is 11.33 USDC. |
| `tiers[].includes` | body | string[] | No | Up to 8 short lines (60 characters each) listing what the tier includes. |

```bash
curl -X PATCH https://ai.proteus.co.in/api/v1/seller/products/PRODUCT_ID/tiers \
  -H "Authorization: Bearer $PROTEUS_SELLER_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "tiers": [
      {
        "name": "Starter",
        "includedUnits": "1",
        "unitPriceUsd": "6.60"
      },
      {
        "name": "Bulk",
        "includedUnits": "100",
        "unitPriceUsd": "6.50"
      }
    ]
  }'
```

```ts
const product = await fetch(`${base}/products/${productId}/tiers`, {
  method: "PATCH",
  headers: { ...headers, "Content-Type": "application/json" },
  body: JSON.stringify({
    tiers: [
      {
        name: "Starter",
        includedUnits: "1",
        unitPriceUsd: "6.60"
      },
      {
        name: "Bulk",
        includedUnits: "100",
        unitPriceUsd: "6.50"
      }
    ]
  }),
}).then((r) => r.json());
```

Response `200`:

```json
{
  "id": "prd_…",
  "slug": "custom-tees",
  "active": true,
  "tiers": [
    { "name": "Starter", "unitPriceUsd": "$6.60", … },
    { "name": "Bulk", "unitPriceUsd": "$6.50", … }
  ],
  …
}
```

| Status | When |
|---|---|
| `400` | A tier breaks a rule above; the message names the tier and the rule. |
| `401` | The key is missing, unknown, revoked, expired or from the other environment. |
| `403` | The key lacks `products:write`. |
| `404` | No product with this id belongs to your seller. |
| `409` | A tier is priced in rupees and you have not set a rate (`details.code` is `rate_required`). |

<a id="seller-api-patch-products-id-floor"></a>

### Set the floor

`PATCH /products/:id/floor` · Permission: `products:write` · Returns `200`

Sets the lowest price per unit your agent may offer, in dollars and/or rupees, and returns the product. A rupee floor is checked exactly against every offer's USDC at your current rate, so the agent never goes below it when the rate moves. Each call is a new cost-model version: offers made under the old floor can no longer be quoted.

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | Yes | The product's `id` (`prd_…`) from `GET /products`, not its slug. |
| `floorUnitPriceUsd` | body | string | null | No | Dollars per unit, more than 0. `null` removes the dollar floor; omitted keeps it. |
| `floorUnitPriceInr` | body | string | null | No | Rupees per unit, more than 0, up to two decimals. Needs a rate. `null` removes the rupee floor; omitted keeps it. |

```bash
curl -X PATCH https://ai.proteus.co.in/api/v1/seller/products/PRODUCT_ID/floor \
  -H "Authorization: Bearer $PROTEUS_SELLER_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "floorUnitPriceInr": "850"
  }'
```

```ts
const product = await fetch(`${base}/products/${productId}/floor`, {
  method: "PATCH",
  headers: { ...headers, "Content-Type": "application/json" },
  body: JSON.stringify({
    floorUnitPriceInr: "850"
  }),
}).then((r) => r.json());
```

Response `200`:

```json
{
  "id": "prd_…",
  "slug": "custom-tees",
  "floor": { "floorUnitPriceUsd": null, "floorUnitPriceInr": "850.00" },
  …
}
```

| Status | When |
|---|---|
| `400` | Neither field was sent, or a value breaks a rule above. |
| `401` | The key is missing, unknown, revoked, expired or from the other environment. |
| `403` | The key lacks `products:write`. |
| `404` | No product with this id belongs to your seller. |
| `409` | A rupee floor was sent and you have not set a rate (`details.code` is `rate_required`). |

<a id="seller-api-patch-products-id-listing"></a>

### List or unlist a product

`PATCH /products/:id/listing` · Permission: `products:write` · Returns `200`

Shows a product in the market or hides it, and returns the product. Hidden products keep their existing deals and keys working.

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | Yes | The product's `id` (`prd_…`) from `GET /products`, not its slug. |
| `active` | body | boolean | Yes | `true` lists the product, `false` hides it. |

```bash
curl -X PATCH https://ai.proteus.co.in/api/v1/seller/products/PRODUCT_ID/listing \
  -H "Authorization: Bearer $PROTEUS_SELLER_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "active": false
  }'
```

```ts
const product = await fetch(`${base}/products/${productId}/listing`, {
  method: "PATCH",
  headers: { ...headers, "Content-Type": "application/json" },
  body: JSON.stringify({
    active: false
  }),
}).then((r) => r.json());
```

Response `200`:

```json
{ "id": "prd_…", "slug": "custom-tees", "active": false, … }
```

| Status | When |
|---|---|
| `400` | `active` is not `true` or `false`. |
| `401` | The key is missing, unknown, revoked, expired or from the other environment. |
| `403` | The key lacks `products:write`. |
| `404` | No product with this id belongs to your seller. |

<a id="seller-api-get-deals"></a>

### List deals

`GET /deals` · Permission: `deals:read` · Returns `200`

Your newest 200 deals with their balances in micro-USDC. `chainStatus` is the deal's status as Proteus last reconciled it from the escrow contract (`awaiting_funding`, `funding_pending`, `funded`, `active`, `disputed` or `closed`); `status` is the same, except `settled` once the whole deposit is paid out.

```bash
curl https://ai.proteus.co.in/api/v1/seller/deals \
  -H "Authorization: Bearer $PROTEUS_SELLER_KEY"
```

```ts
const { deals } = await fetch(`${base}/deals`, { headers })
  .then((r) => r.json());
```

Response `200`:

```json
{
  "deals": [{
    "id": "deal_…",
    "publicId": "d_…",
    "status": "active",
    "chainStatus": "active",
    "buyerAddress": "0x…",
    "deposit": "6600000",
    "settled": "0",
    "refunded": "0",
    "remaining": "6600000",
    "balancesSource": "chain",
    "fundingTxHash": "0x…",
    "createdAt": "2026-11-20T10:00:00.000Z"
  }]
}
```

| Status | When |
|---|---|
| `401` | The key is missing, unknown, revoked, expired or from the other environment. |
| `403` | The key lacks `deals:read`. |

<a id="seller-api-get-deals-id"></a>

### Retrieve a deal

`GET /deals/:id` · Permission: `deals:read` · Returns `200`

One deal: its signed terms and hash, balances, funding transaction, usage so far and every transaction on Arc.

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | Yes | The deal's `id` (`deal_…`) from `GET /deals`, not its public id (`d_…`). |

```bash
curl https://ai.proteus.co.in/api/v1/seller/deals/DEAL_ID \
  -H "Authorization: Bearer $PROTEUS_SELLER_KEY"
```

```ts
const deal = await fetch(`${base}/deals/DEAL_ID`, { headers })
  .then((r) => r.json());
```

Response `200`:

```json
{
  "id": "deal_…",
  "publicId": "d_…",
  "status": "active",
  "chainStatus": "active",
  "terms": { … },
  "termsHash": "0x…",
  "buyerAddress": "0x…",
  "sellerPayee": "0x…",
  "funding": {
    "txHash": "0x…",
    "status": "confirmed",
    "explorerUrl": "https://…"
  },
  "balances": {
    "deposit": "6600000",
    "settled": "0",
    "refunded": "0",
    "remaining": "6600000",
    "source": "chain"
  },
  …
}
```

| Status | When |
|---|---|
| `401` | The key is missing, unknown, revoked, expired or from the other environment. |
| `403` | The key lacks `deals:read`. |
| `404` | No deal with this id belongs to your seller. |

<a id="seller-api-post-deals-id-deliveries"></a>

### Record a delivery

`POST /deals/:id/deliveries` · Permission: `deliveries:write` · Returns `201`

Records delivered units with proof as a receipt signed by your seller signer. The buyer countersigns the running total, and only then does the escrow pay. Sending the same `requestId` again returns the first receipt instead of recording twice.

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | Yes | The deal's `id` (`deal_…`) from `GET /deals`, not its public id (`d_…`). |
| `requestId` | body | string | Yes | Your idempotency key: 4 to 80 letters, digits, `.`, `_`, `:` or `-`. |
| `units` | body | integer | Yes | Units delivered in this batch, 1 to 1,000,000. The running total must fit the agreement and the prepaid balance. |
| `note` | body | string | Yes | What was delivered, 3 to 2000 characters. The buyer sees it on the receipt. |
| `proofUrl` | body | string | No | An https link to proof: tracking page, signed delivery note or shared folder. |

```bash
curl -X POST https://ai.proteus.co.in/api/v1/seller/deals/DEAL_ID/deliveries \
  -H "Authorization: Bearer $PROTEUS_SELLER_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "requestId": "order-1042-shipped",
    "units": 1,
    "note": "Shipped by courier",
    "proofUrl": "https://track.example/1042"
  }'
```

```ts
const receipt = await fetch(`${base}/deals/${dealId}/deliveries`, {
  method: "POST",
  headers: { ...headers, "Content-Type": "application/json" },
  body: JSON.stringify({
    requestId: "order-1042-shipped",
    units: 1,
    note: "Shipped by courier",
    proofUrl: "https://track.example/1042"
  }),
}).then((r) => r.json());
```

Response `201`:

```json
{
  "requestId": "order-1042-shipped",
  "status": "delivered",
  "billable": true,
  "units": 1,
  "receipt": {
    "digest": "0x…",
    "sellerSignature": "0x…",
    "at": "2026-11-20T10:00:00.000Z"
  },
  "deal": {
    "cumulativeUnits": "1",
    "cumulativeCharged": "6600000",
    "remaining": "0"
  },
  …
}
```

| Status | When |
|---|---|
| `400` | A field breaks a rule above. |
| `401` | The key is missing, unknown, revoked, expired or from the other environment. |
| `403` | The key lacks `deliveries:write`. |
| `404` | No deal with this id belongs to your seller. |
| `409` | The deal is not funded or active, or the units would exceed the agreement or the prepaid balance. |

<a id="seller-api-post-deals-id-order-updates"></a>

### Post an order update

`POST /deals/:id/order-updates` · Permission: `deliveries:write` · Returns `201`

Posts a status to the buyer's order page and alerts the buyer on the channels they chose. For goods and other work you deliver yourself.

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | Yes | The deal's `id` (`deal_…`) from `GET /deals`, not its public id (`d_…`). |
| `status` | body | string | Yes | One of `accepted`, `in_production`, `shipped`, `out_for_delivery`, `delayed` or `note`. |
| `note` | body | string | No | Up to 1000 characters; anything longer is cut. Required, at least 2 characters, for `delayed` (why, and the new date) and for `note`. |
| `trackingUrl` | body | string | No | An https tracking link. |

```bash
curl -X POST https://ai.proteus.co.in/api/v1/seller/deals/DEAL_ID/order-updates \
  -H "Authorization: Bearer $PROTEUS_SELLER_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "status": "shipped",
    "note": "Two boxes by courier",
    "trackingUrl": "https://track.example/1042"
  }'
```

```ts
const update = await fetch(`${base}/deals/${dealId}/order-updates`, {
  method: "POST",
  headers: { ...headers, "Content-Type": "application/json" },
  body: JSON.stringify({
    status: "shipped",
    note: "Two boxes by courier",
    trackingUrl: "https://track.example/1042"
  }),
}).then((r) => r.json());
```

Response `201`:

```json
{ "id": "du_…", "status": "shipped", "label": "Shipped" }
```

| Status | When |
|---|---|
| `400` | Unknown status, a missing note, or a tracking link that is not https. |
| `401` | The key is missing, unknown, revoked, expired or from the other environment. |
| `403` | The key lacks `deliveries:write`. |
| `404` | No deal with this id belongs to your seller. |
| `409` | The deal is not funded or active. |

<a id="seller-api-get-usage"></a>

### List usage

`GET /usage` · Permission: `usage:read` · Returns `200`

Totals over, and the list of, your newest 300 metered requests and delivery reports, each with its deal, units, running charge and whether its receipt is signed.

```bash
curl https://ai.proteus.co.in/api/v1/seller/usage \
  -H "Authorization: Bearer $PROTEUS_SELLER_KEY"
```

```ts
const { totals, requests } = await fetch(`${base}/usage`, { headers })
  .then((r) => r.json());
```

Response `200`:

```json
{
  "totals": {
    "requests": 12,
    "delivered": 11,
    "handoff": 0,
    "failed": 1,
    "billableUnits": 11,
    "avgLatencyMs": 840
  },
  "requests": [{
    "requestId": "order-1042-shipped",
    "dealId": "deal_…",
    "dealPublicId": "d_…",
    "productName": "Custom oversized tees",
    "status": "delivered",
    "billable": true,
    "units": 1,
    "cumulativeCharged": "6600000",
    "signed": true,
    "at": "2026-11-20T10:00:00.000Z",
    …
  }]
}
```

| Status | When |
|---|---|
| `401` | The key is missing, unknown, revoked, expired or from the other environment. |
| `403` | The key lacks `usage:read`. |

<a id="seller-api-get-payments"></a>

### Retrieve payments

`GET /payments` · Permission: `payments:read` · Returns `200`

Money across all your deals, in micro-USDC: funded, settled to you, delivered but not yet settled, still held for buyers, and refunded.

```bash
curl https://ai.proteus.co.in/api/v1/seller/payments \
  -H "Authorization: Bearer $PROTEUS_SELLER_KEY"
```

```ts
const payments = await fetch(`${base}/payments`, { headers })
  .then((r) => r.json());
```

Response `200`:

```json
{
  "funded": "13200000",
  "settled": "6600000",
  "earnedUnsettled": "0",
  "liability": "6600000",
  "refunded": "0",
  "reconciliation": {
    "lastRunAt": "2026-11-20T10:00:00.000Z",
    "discrepancies": []
  },
  "labels": {
    "network": "testnet",
    "note": "Deposits are customer liabilities until …"
  }
}
```

| Status | When |
|---|---|
| `401` | The key is missing, unknown, revoked, expired or from the other environment. |
| `403` | The key lacks `payments:read`. |

<a id="seller-api-get-quotes"></a>

### List quotes

`GET /quotes` · Permission: `quotes:read` · Returns `200`

Your newest 200 quotes: the offers your agent made, newest first, with the product, tier, units, the USDC total in micro-USDC and the rupee total when the offer has one (`localPrice`). `dealId` is set once a buyer accepted it in USDC, `order` once a buyer chose to pay you directly; `offerUrl` is the page to send a buyer.

```bash
curl https://ai.proteus.co.in/api/v1/seller/quotes \
  -H "Authorization: Bearer $PROTEUS_SELLER_KEY"
```

```ts
const { quotes } = await fetch(`${base}/quotes`, { headers })
  .then((r) => r.json());
```

Response `200`:

```json
{
  "quotes": [{
    "id": "q_…",
    "negotiationId": "neg_…",
    "status": "approved",
    "product": "Custom tees",
    "tier": "Bulk",
    "units": "70",
    "prepaidTotal": "485550000",
    "localPrice": { "currency": "INR", "total": "45000.00", "stated": true, "rate": { "perUsd": "92.68", … } },
    "expiresAt": "2026-11-21T10:00:00.000Z",
    "dealId": null,
    "order": { "id": "ord_…", "status": "awaiting_payment", "currency": "INR" },
    "offerUrl": "https://…/pay/offer/q_…"
  }]
}
```

| Status | When |
|---|---|
| `401` | The key is missing, unknown, revoked, expired or from the other environment. |
| `403` | The key lacks `quotes:read`. |

<a id="seller-api-get-orders"></a>

### List orders

`GET /orders` · Permission: `orders:read` · Returns `200`

Orders buyers pay you directly, newest first: rupees to your UPI ID or your own Razorpay or Cashfree account, or from abroad through your own collection link. Proteus never holds this money. Amounts are in the order's currency's smallest unit: paise for `INR`, cents for `USD`. `needsAction` is true when a buyer reported a payment you have not confirmed yet. Add `?q=` to search by buyer, product, status or payment reference.

```bash
curl https://ai.proteus.co.in/api/v1/seller/orders \
  -H "Authorization: Bearer $PROTEUS_SELLER_KEY"
```

```ts
const { orders } = await fetch(`${base}/orders`, { headers })
  .then((r) => r.json());
```

Response `200`:

```json
{
  "orders": [{
    "id": "ord_…",
    "publicId": "pay_…",
    "quoteId": "q_…",
    "status": "awaiting_payment",
    "currency": "INR",
    "total": "4500000",
    "totalText": "₹45,000",
    "paid": "0",
    "buyerName": "Asha Rao",
    "summary": { "product": "Custom tees", "tier": "Bulk", "units": "70", "unitLabel": "tee" },
    "needsAction": true,
    "createdAt": "2026-11-20T10:00:00.000Z",
    …
  }]
}
```

| Status | When |
|---|---|
| `401` | The key is missing, unknown, revoked, expired or from the other environment. |
| `403` | The key lacks `orders:read`. |

<a id="seller-api-get-orders-id"></a>

### Retrieve an order

`GET /orders/:id` · Permission: `orders:read` · Returns `200`

One order: the buyer's name and contact details, the pay page to send them (`payPage`), each payment request (the whole amount, or an advance and then the balance) with its reference, status and the payment reference the buyer reported, and the audit trail of who did what.

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | Yes | The order's `id` (`ord_…`) from `GET /orders`, not its public pay-page id (`pay_…`). |

```bash
curl https://ai.proteus.co.in/api/v1/seller/orders/ORDER_ID \
  -H "Authorization: Bearer $PROTEUS_SELLER_KEY"
```

```ts
const order = await fetch(`${base}/orders/ORDER_ID`, { headers })
  .then((r) => r.json());
```

Response `200`:

```json
{
  "id": "ord_…",
  "publicId": "pay_…",
  "status": "part_paid",
  "currency": "INR",
  "total": "4500000",
  "paid": "2250000",
  "buyer": { "name": "Asha Rao", "email": "asha@example.com" },
  "payPage": "https://…/pay/pay_…",
  "requests": [
    { "id": "preq_…", "kind": "advance", "amount": "2250000", "reference": "PRT-7K3M9QX2", "status": "paid", "paidVia": "upi", … },
    { "id": "preq_…", "kind": "balance", "amount": "2250000", "status": "reported", "buyerReference": "412345678901", … }
  ],
  "audit": [{ "at": "…", "actor": "buyer", "event": "payment_reported", … }],
  …
}
```

| Status | When |
|---|---|
| `401` | The key is missing, unknown, revoked, expired or from the other environment. |
| `403` | The key lacks `orders:read`. |
| `404` | No order with this id belongs to your seller. |

<a id="seller-api-post-orders-id-payments-requestid-confirm"></a>

### Confirm a payment

`POST /orders/:id/payments/:requestId/confirm` · Permission: `orders:write` · Returns `200`

Marks one payment request as received, once you see the money in your bank, UPI app or gateway dashboard, and returns the order. The confirmation names this key in the audit trail and sends `payment_confirmed` to your webhook. Payments through your connected Razorpay or Cashfree account confirm themselves from the gateway's signed webhook. Confirming an already paid request changes nothing.

| Parameter | In | Type | Required | Description |
|---|---|---|---|---|
| `id` | path | string | Yes | The order's `id` (`ord_…`) from `GET /orders`, not its public pay-page id (`pay_…`). |
| `requestId` | path | string | Yes | The payment request's `id` (`preq_…`) from `GET /orders/:id`. |
| `via` | body | string | Yes | How it reached you: `upi`, `bank`, `cash`, `card`, `international` or `other`. |
| `note` | body | string | No | Up to 300 characters for your records. |

```bash
curl -X POST https://ai.proteus.co.in/api/v1/seller/orders/ORDER_ID/payments/REQUEST_ID/confirm \
  -H "Authorization: Bearer $PROTEUS_SELLER_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "via": "upi",
    "note": "Seen in the bank app"
  }'
```

```ts
const order = await fetch(`${base}/orders/${orderId}/payments/${requestId}/confirm`, {
  method: "POST",
  headers: { ...headers, "Content-Type": "application/json" },
  body: JSON.stringify({
    via: "upi",
    note: "Seen in the bank app"
  }),
}).then((r) => r.json());
```

Response `200`:

```json
{
  "id": "ord_…",
  "status": "paid",
  "paidText": "₹45,000",
  "requests": [{ "id": "preq_…", "status": "paid", "paidVia": "upi", "confirmedBy": "api:key_…", … }],
  …
}
```

| Status | When |
|---|---|
| `400` | `via` is missing or not one of the values above. |
| `401` | The key is missing, unknown, revoked, expired or from the other environment. |
| `403` | The key lacks `orders:write`. |
| `404` | No such order or payment request for your seller. |
| `409` | The payment request or order was cancelled. |
