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

### Rehearsing an escrow migration

The same setup rehearses moving to a redeployed DealEscrow while a deal stays open on the old one (done on 2026-12-12 for the Arc mainnet migration below; logs kept outside the repo):

1. Deploy escrow A as above, start the API with `ESCROW_ADDRESS=<A>`, then fund a deal and leave it open: run `testnet-demo.ts` and stop it (Ctrl-C) once it logs `provisioned; deposit on chain`. Note the deal id it printed.
2. To exercise the startup backfill as well, clear the column the way a pre-migration row has it: `psql $DATABASE_URL -c 'update deals set escrow_address = null'`. Stop the API.
3. Deploy again with the same command. `deployments/31337.json` now names B as `dealEscrow` and lists A in `previousDealEscrows`.
4. Start the API with `ESCROW_ADDRESS=<B> ESCROW_PREVIOUS_ADDRESSES=<A>`. The log shows `[escrows] recorded the escrow on 1 earlier deal(s)`, and the reconciler watches both escrows.
5. Run `testnet-demo.ts` again without `DEAL_ID`. The new deal is signed, funded, settled and refunded on B.
6. Finish the old deal with `DEAL_ID=<deal id> npx tsx scripts/testnet-demo.ts`. Its settlement, close and refund go to A, and the reconciler records their events from A.
7. `npx tsx scripts/escrow-status.ts` (with the same env) prints `earlier escrows drained`.
8. Afterwards delete `deployments/31337.json` and run `git checkout contracts/deployments/latest.json`.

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

### Escrow migration: the fixed DealEscrow on Arc mainnet

The fixed escrow is deployed on Arc mainnet at `0xb82d45fA8b8514152659A0712e9267D7691eff36` (tx [`0xcca69367…3ecc9`](https://explorer.arc.io/tx/0xcca69367bf1c71a4520002a7bfc6137c0ac03b1cdfc3dbc05d9d7cf0b7c3ecc9), block 35859215, 2026-12-11; owner and arbiter `0x86448dad5b26285379fc7cee260362a5f4f174d5`). Its runtime bytecode matches the current build of `DealEscrow.sol` apart from immutables. `contracts/deployments/5042.json` records it as `dealEscrow`, with the earlier escrow in `previousDealEscrows`.

The earlier mainnet escrow `0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46` (deployed 2026-10-17) runs the code from before the Olympix pre-scan fixes of 2026-12-09 (commit a766a57): the escrow cannot be a party, a deposit is credited only if the full amount arrived, and `refundUnused` closes a fully settled deal. Its on-chain bytecode still contains the removed `NothingToRefund` error. A contract cannot be upgraded in place, so new deals move to a fresh deployment while deals signed against the old one finish there. Their EIP-712 signatures name the old contract as `verifyingContract`, so they cannot move.

How the API handles it:
- `deals.escrow_address` records the escrow every deal was signed against. On startup, rows from before the column get it filled in by matching their `termsHash` against `ESCROW_ADDRESS` and `ESCROW_PREVIOUS_ADDRESSES`. The match is exact because the hash commits to the escrow.
- New quotes and deals use `ESCROW_ADDRESS`. Funding, settlement, refunds, seller close, disputes, permits and usage signatures for an existing deal go to that deal's escrow. The relayer refuses any escrow that is not configured.
- The reconciler scans logs of every escrow that still has an open deal. The old one drops out once its last deal closes. On the old code a fully settled deal stays `Funded` with nothing left; `scripts/escrow-status.ts` counts it as finished.
- `/api/health` lists `previousEscrowAddresses`, and the MCP server accepts a deal's escrow only if it is listed there.
- The DealEscrow ABI in `server/src/chain/abi.ts` keeps `NothingToRefund` so that reverts from the old escrow still decode.

ProteusPolicyRegistry (`0x376dFc4f1D356E78cc46983478A0F2e12CA7C84B`) stays. Its source has not changed since the commit that deployed it (bb143ff, 2026-10-22), and its runtime bytecode on chain is byte-identical to the current build.

Funding: none left. The deployment used 2,089,906 gas, paid by the deployer `0x86448dad5b26285379fc7cee260362a5f4f174d5`. The relayer needs nothing extra.

Steps, after the PR that adds `escrow_address` is merged and deployed:
1. Let the mainnet service redeploy with the new code. Leave `ESCROW_ADDRESS` on the old escrow for now. The deploy log should show `[escrows] recorded the escrow on N earlier deal(s)`, and `/api/health` should show `"previousEscrowAddresses":[]`.
2. Verify the source of the deployed escrow on explorer.arc.io. Do not deploy again:
   `cd contracts && ESCROW_ADDRESS=0xb82d45fA8b8514152659A0712e9267D7691eff36 pnpm verify:mainnet`
   (For a future migration, deploy with `USDC_ADDRESS=0x3600000000000000000000000000000000000000 DEPLOYER_PRIVATE_KEY=<deployer key> pnpm deploy:mainnet`. Then run `git checkout deployments/latest.json` to keep the testnet record there, and commit `deployments/5042.json`, which lists the replaced escrow in `previousDealEscrows`.)
3. On the mainnet Railway service, set both variables in one change so the service restarts once: `ESCROW_ADDRESS=0xb82d45fA8b8514152659A0712e9267D7691eff36` and `ESCROW_PREVIOUS_ADDRESSES=0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46`. The log should read `[reconciler] ... against 0xb82d45fA… (and earlier escrows with open deals: 0x5085…)`.
4. Check: `/api/health` shows both addresses. `cd server && railway run --service <mainnet service> npx tsx scripts/escrow-status.ts` (with `DATABASE_URL` set to the database's public URL if the private one is not reachable from your machine) lists the deals still on the old escrow and the USDC it holds. Run one small real loop (`scripts/mainnet-loop.ts`); its transactions must go to `0xb82d45fA8b8514152659A0712e9267D7691eff36`.
5. Keep the old address in `ESCROW_PREVIOUS_ADDRESSES` while `escrow-status.ts` reports deals still running there. It is harmless to keep it longer: pages and records of old deals use the address recorded on their rows.

A buyer who opened an offer before step 3 and signs it after gets "buyer signature does not match the quoted terms" and has to reload the offer, which then names the new escrow.

### Walrus deal proofs on mainnet

The Walrus network follows `CHAIN_ID`: the mainnet service writes deal proofs to Walrus mainnet through `https://upload-relay.mainnet.walrus.space`, and links go to `https://aggregator.walrus-mainnet.walrus.space` and `suiscan.xyz/mainnet`. The testnet service stays on Walrus testnet. There is no network override. Until the Walrus mainnet wallet is funded, leave `WALRUS_SUI_PRIVATE_KEY` unset on the mainnet service, which turns proofs off. The other settings are `WALRUS_EPOCHS` (default 26 on mainnet, about a year of 14-day epochs; 5 on testnet) and `WALRUS_UPLOAD_RELAY`. A relay URL that names the other network stops the service at startup. Check for that if the mainnet service was created by copying the testnet variables: leave `WALRUS_UPLOAD_RELAY` unset. Rows written before the switch are marked as testnet and keep their testnet links. A deal or policy first written on testnet starts a new entry in the mainnet publications, and its record names the testnet blob as `previous`.

Cost per proof, from the live Walrus mainnet system object on 2026-12-12 (`npx tsx server/scripts/walrus-cost.ts mainnet`, read-only):
- Prices: 1000 shards, storage 116,356 FROST per MiB per epoch, write 211,557 FROST per MiB, Sui reference gas price 100 MIST, relay tip 40 MIST per KiB of encoded size.
- Encoded size: a deal dossier is about 4 KB and a policy revision about 0.8 KB. Both encode to 63 MiB, because the per-shard metadata dominates, so every proof costs the same.
- WAL: 63 × 116,356 × epochs + 63 × 211,557 FROST, which is 0.204 WAL at 26 epochs (0.050 WAL at 5 epochs).
- SUI: a new entry takes 2 transactions and a revision 3, each about 1,000 computation units plus 3.0M MIST net storage (measured on 50 Walrus testnet transactions). With the tip that is 0.009 to 0.012 SUI per proof. The wallet also has to cover a register_blob gas budget of about 0.12 SUI before the rebate comes back.
- A deal is usually written three times (funded, settled, final), plus one policy revision per product version.

| Proofs | WAL (26 epochs) | SUI |
| --- | --- | --- |
| first check, ~10 | 2.1 (send 3) | 0.3 (send 0.5) |
| ~1,000 | 204 (send 210) | 12 (send 12.5) |

Steps:
1. Make a dedicated Sui Ed25519 key for the mainnet service. Do not reuse the testnet key. For example: `npx tsx -e 'import {Ed25519Keypair} from "@mysten/sui/keypairs/ed25519"; const k=Ed25519Keypair.generate(); console.log(k.toSuiAddress()); console.error(k.getSecretKey())'` in `server/` prints the address on stdout and the secret on stderr.
2. Send SUI and WAL on Sui mainnet to that address, in the amounts above.
3. On the mainnet service, set `WALRUS_SUI_PRIVATE_KEY=<suiprivkey1...>`. Leave `WALRUS_UPLOAD_RELAY` unset.
4. `cd server && railway run --service <mainnet service> npx tsx scripts/walrus-status.ts` should print `network Walrus mainnet` and the balances. The first funded deal creates the two publications (`proteus-policies@mainnet` and `proteus-deals@mainnet` rows in `walrus_publications`), and its Verify panel then reads "stored on Walrus mainnet".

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

Web: any static host (`pnpm --filter proteus-site build` → `site/dist`), with `/api` proxied to the API. API + reconciler: one long-running Node 22 process (Railway, Fly, Render) with Postgres. Keep `server/.env` out of git; use the host's secret manager. For mainnet, follow the Arc mainnet section above.
