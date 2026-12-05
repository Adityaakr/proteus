# DEPLOYMENT

## Local

```bash
pnpm install
createdb proteus
cp .env.example server/.env
pnpm --filter @proteus/server keys:gen          # writes DEPLOYER / SELLER_SIGNER / RELAYER keys into server/.env, prints addresses
pnpm --filter @proteus/server db:push           # drizzle-kit push
pnpm --filter @proteus/server db:seed           # sandbox seller, product, cost model, policy, sample store
pnpm --filter @proteus/server dev               # API on :8787
pnpm --filter proteus-site dev                  # web on :5174 (proxies /api)
```

Contracts: `pnpm contracts:test` (Arc Foundry: install `arc-forge` per https://docs.arc.io/arc/tutorials/install-arc-foundry.md; on macOS it needs `brew install libusb`).

## Rehearsal on local Arc anvil (no funds needed)

```bash
arc-anvil --network arc --port 8545
cd contracts && USDC_ADDRESS=0x3600000000000000000000000000000000000000 DEPLOYER_PRIVATE_KEY=<anvil key 0> \
  arc-forge script script/Deploy.s.sol --rpc-url http://127.0.0.1:8545 --private-key <anvil key 0> --broadcast
createdb proteus_local
cd server && DATABASE_URL=postgres://localhost:5432/proteus_local PORT=8788 ARC_RPC_URL=http://127.0.0.1:8545 CHAIN_ID=31337 \
  ESCROW_ADDRESS=<deployed> SELLER_SIGNER_PRIVATE_KEY=<anvil key 3> RELAYER_PRIVATE_KEY=<anvil key 2> DEAL_GRACE_SECONDS=60 \
  sh -c 'npx drizzle-kit push --force && npx tsx scripts/seed.ts && npx tsx src/index.ts'
API_URL=http://localhost:8788 ARC_RPC_URL=http://127.0.0.1:8545 BUYER_PRIVATE_KEY=<anvil key 4> npx tsx scripts/testnet-demo.ts
```
Avoid anvil account 1 as the buyer: it is the blocklisted test address on Arc.

## Arc testnet

1. Fund the deployer and relayer addresses printed by `keys:gen` with Arc testnet USDC at https://faucet.circle.com (USDC is native gas on Arc; min base fee 20 gwei).
2. `cd contracts && source ../server/.env && USDC_ADDRESS=0x3600000000000000000000000000000000000000 pnpm deploy:testnet` → address in `contracts/deployments/latest.json`.
3. `ESCROW_ADDRESS=<address> pnpm verify:testnet` (Blockscout at https://explorer.testnet.arc.io).
4. Put `ESCROW_ADDRESS` in `server/.env`, restart the API, re-run `db:seed` if the seller signer changed.
5. Optional Circle relayer: set `CIRCLE_API_KEY` and `CIRCLE_ENTITY_SECRET`, run `npx tsx scripts/circle-wallet.ts` to create an `ARC-TESTNET` wallet and request faucet tokens; put the printed `CIRCLE_WALLET_ID` / `CIRCLE_WALLET_ADDRESS` in `server/.env`.
6. Run `API_URL=http://localhost:8787 BUYER_PRIVATE_KEY=<funded buyer> npx tsx scripts/testnet-demo.ts` and record the printed hashes in `docs/acceptance-report.md`.

## Arc mainnet (second deployment, same code)

Live: testnet at https://guild-site-production-b687.up.railway.app, mainnet at https://proteus-mainnet-production.up.railway.app, each with its own Postgres and `PEER_NETWORK_URL` pointing at the other.

Mainnet is chain 5042, RPC https://rpc.mainnet.arc.io, explorer https://explorer.arc.io, USDC at the same `0x3600…0000` interface. Gas is real USDC at about 20 gwei: the contract costs about 0.04 USDC to deploy and a full deal loop about 0.015 USDC.

1. Put about 10 USDC on Arc mainnet in the deployer address (bridge with CCTP, the Circle CLI `circle bridge transfer`, or an exchange that lists Arc). Move 2 USDC to the relayer.
2. `cd contracts && source ../server/.env && USDC_ADDRESS=0x3600000000000000000000000000000000000000 pnpm deploy:mainnet`, then `ESCROW_ADDRESS=<address> pnpm verify:mainnet`. The record lands in `contracts/deployments/5042.json`; `latest.json` is overwritten, so restore it from git if the testnet record should stay there.
3. Create a second Railway service from the same repo with its own Postgres and the same variables as the testnet one, changed as follows: `CHAIN_ID=5042`, `ARC_RPC_URL=https://rpc.mainnet.arc.io`, `ESCROW_ADDRESS=<mainnet address>`, `X402_NETWORK=eip155:5042`, `WEB_ORIGIN=<its own URL>`, `PEER_NETWORK_URL=<testnet URL>`. On the testnet service set `PEER_NETWORK_URL=<mainnet URL>`. The header then shows a switch between the two.
4. Mint invite codes on the mainnet service (its database is separate) and sign in there once with Circle; the Circle chain code becomes `ARC` automatically from `CHAIN_ID`.
5. Run one small real loop and record the hashes in the README with explorer.arc.io links.

## Hosting on Railway (site and API in one service)

The repo carries `railway.json` and `railpack.json`. One Railway service pointed at this repo builds the domain and server type checks plus the site (`pnpm --filter proteus-site build`), then starts with `pnpm --filter @proteus/server start:prod` (`scripts/start-prod.ts`): check the variables and print what is missing, wait for Postgres, push the Drizzle schema, bootstrap an empty market (`scripts/bootstrap.ts`), serve. A service without `DATABASE_URL` does not crash: it serves the site only and answers `/api` with a 503 that says what is missing; set `API_ORIGIN` to the API service's URL on it to forward `/api` there instead. The clean setup is still one service with the Postgres plugin. The API serves the built site from `site/dist` on the same origin, so there is no proxy and no second service. Health check: `/api/health`.

1. Create a Railway project with a **Postgres** plugin and **one** service from this GitHub repo (root directory `/`). If Railway offers one service per workspace package, keep only `@proteus/server` and delete the others; each extra one runs the same start command and crashes.
2. Service Settings → Networking → Generate Domain. The site is at `https://<domain>/`, the API at `https://<domain>/api/health`.
3. Variables: `DATABASE_URL` (reference the plugin), `NODE_ENV=production`, `WEB_ORIGIN=https://<domain>`, `SESSION_SECRET`, `KEY_ENCRYPTION_SECRET`, `ARC_RPC_URL`, `CHAIN_ID=5042002`, `USDC_ADDRESS`, `ESCROW_ADDRESS`, `DEPLOYER_PRIVATE_KEY`, `SELLER_SIGNER_PRIVATE_KEY`, `RELAYER_PRIVATE_KEY`, `OPENROUTER_API_KEY`, `PRIVY_APP_ID`, `ADMIN_TOKEN` (32+ random chars) and `INVITE_PEPPER` (32+ random chars). Leave `PRIVY_DEV_BYPASS` unset. Redeploy after setting them.
4. Sign-in. The default is Privy email (`AUTH_PROVIDER` unset or `privy`) on both testnet and mainnet: a one-time code by email, no wallet, PIN or seed phrase; an embedded wallet is made silently only when the account first takes or pays USDC. In the Privy dashboard for `PRIVY_APP_ID`: turn on Email login, turn on identity tokens (the API reads the verified email from them), set embedded wallets to be created manually (not on login), and add `https://<domain>` to the allowed origins. The site reads `PRIVY_APP_ID` from `/api/health`, so testnet and mainnet can use different Privy apps with no rebuild. Browser wallet sign-in keeps working for accounts that use it. Accounts are not merged by email: an account made earlier with Circle email sign-in stays separate from one made with Privy email.
   Circle sign-in (email OTP + Circle wallet on Arc) stays available with `AUTH_PROVIDER=circle`: in the Circle console create an API key, open Wallets > User-controlled and note the App ID, and under Settings configure SMTP (the OTP email needs your SMTP host, user, password and a template containing `{{ email.otp }}`). Set `CIRCLE_API_KEY` and `CIRCLE_APP_ID` on the service.
   Rupee payments need nothing on the service: each seller adds its own UPI ID, and optionally its own Razorpay or Cashfree keys, in Seller settings. Money goes straight to the seller; Proteus never receives it. Gateway keys are checked with the gateway, sealed with `KEY_ENCRYPTION_SECRET` under the seller's data key and never returned or logged. The testnet service accepts only test keys and the mainnet service only live keys. Each connection shows the seller a webhook URL (`https://<domain>/api/payments/webhooks/<razorpay|cashfree>/<token>`) to add in its gateway dashboard (Razorpay: event `payment_link.paid` with a webhook secret the seller chooses; Cashfree: payment link events, signed with the seller's secret key).
5. Invite codes: the product is invite-only in production (`INVITE_GATE` defaults to on). Mint codes against the hosted database with the admin route, which returns each code exactly once:
   `curl -X POST https://<domain>/api/admin/invites -H "authorization: Bearer $ADMIN_TOKEN" -H 'content-type: application/json' -d '{"count":100,"label":"launch"}'`
   `GET /api/admin/invites` lists status and who redeemed what; `POST /api/admin/invites/revoke {"invite":"<id or code>"}` revokes. From a shell with the database URL, `pnpm --filter @proteus/server exec tsx scripts/invites.ts generate 100 --label launch` does the same.
4. In the Privy dashboard, add `https://<domain>` to the app's allowed origins so login works there (see step 4 above for the other Privy settings).
6. Create your deal agent reads sites built with JavaScript in a headless browser. The browser runs as its own small service with no application secrets, so a hostile page never runs next to the database, the encryption key or the signer keys. The API image has no Chromium, and with `NODE_ENV=production` the API never starts a browser itself.
   1. **Create the browser service.** In the same Railway project, choose New, then GitHub Repo, and pick this repository.
      - Settings, Source: leave Root Directory empty (the build needs the whole repository).
      - Settings, Config-as-code: set the config file path to `/browser/railway.json`. It builds `browser/Dockerfile`: Debian's Chromium running as the non-root `node` user, with the Chromium sandbox on.
      - Settings, Networking: do not generate a public domain. The service is reached only over the private network, at `<service-name>.railway.internal`.
      - Variables: `BROWSER_TOKEN`, a random value of at least 24 characters (for example `openssl rand -hex 32`). Set no database URL and no keys. The service listens on `BROWSER_PORT` (default `3000`), not on Railway's `PORT`, so the URL below stays the same; if you set `BROWSER_PORT`, use that port in the URL.
      - If the logs show Chromium failing with a sandbox or namespace error, set `BROWSER_SANDBOX=off` on this service only.
   2. **Point the API at it.** On the API service, set `BROWSER_CDP_URL=ws://<service-name>.railway.internal:3000/?token=<the BROWSER_TOKEN value>`.
   - **What the browser service does:** each connection with the right token gets a fresh Chromium and its own egress proxy. The proxy allows https on port 443 only, checks the resolved address, refuses private, loopback, link-local and `*.railway.internal` targets, and keeps the per-read byte budget. A connection without the token gets `401`. The API still checks robots.txt, blocks images, media, trackers and WebSockets, and refuses private addresses for every request the remote page makes.
   - **Instead of the service:** `BROWSER_CDP_URL` may also be a provider's `wss://` Chrome DevTools URL (Browserless, Browserbase, Steel) that carries that provider's key. The browser then runs on the provider's network. `IMPORTER_BROWSER=off` never uses one.
   - **Without `BROWSER_CDP_URL`:** the importer still reads Shopify, WooCommerce and schema.org product data and says that no browser is available.
   - **Model:** `ANTHROPIC_API_KEY` (the deployment's existing key) lets it also read rendered page text with Claude. Without it, the browser still reads product cards, prices and product lists from the page layout.

## Hosting (earlier notes)

Web: any static host (`pnpm --filter proteus-site build` → `site/dist`), with `/api` proxied to the API. API + reconciler: one long-running Node 22 process (Railway, Fly, Render) with Postgres. Keep `server/.env` out of git; use the host's secret manager. Mainnet is off: `CHAIN_ID`, `USDC_ADDRESS` and the faucet references are testnet-only, and there is no mainnet config path.
