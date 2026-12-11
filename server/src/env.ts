import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";
import { ARC_TESTNET_CHAIN_ID, ARC_TESTNET_RPC, ARC_TESTNET_USDC, networkOf, setDefaultChainId } from "@proteus/domain";
import { resolveWalrusSettings, WALRUS_NETWORKS, type WalrusSettings } from "./services/walrus-network";

// Load server/.env (untracked) when present. Secrets never live in the repo.
for (const p of [resolve(process.cwd(), ".env"), resolve(process.cwd(), "server/.env")]) {
  if (existsSync(p)) {
    try {
      process.loadEnvFile(p);
    } catch {
      /* ignore */
    }
    break;
  }
}

/** An empty line copied from .env.example ("FIRECRAWL_API_KEY=") means unset, not an invalid value. */
const unsetIfEmpty = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (v === "" ? undefined : v), schema);
const hex32 = z.string().regex(/^0x[0-9a-fA-F]{64}$/);
const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/);

const Env = z.object({
  NODE_ENV: z.string().default("development"),
  PORT: z.coerce.number().default(8787),
  WEB_ORIGIN: z.string().default("http://localhost:5174"),
  DATABASE_URL: z.string().default("postgres://localhost:5432/proteus"),
  SESSION_SECRET: z.string().min(16).default("dev-only-session-secret-change-me"),

  ARC_RPC_URL: z.string().default(ARC_TESTNET_RPC),
  CHAIN_ID: z.coerce.number().default(ARC_TESTNET_CHAIN_ID),
  USDC_ADDRESS: address.default(ARC_TESTNET_USDC),
  ESCROW_ADDRESS: address.optional(),
  /**
   * Earlier DealEscrow deployments on this chain, comma-separated. New deals always use ESCROW_ADDRESS; a deal signed
   * against an earlier escrow keeps funding, settling, refunding and reconciling there (see DEPLOYMENT.md, escrow migration).
   */
  ESCROW_PREVIOUS_ADDRESSES: unsetIfEmpty(
    z
      .string()
      .transform((s) => s.split(",").map((a) => a.trim()).filter(Boolean))
      .pipe(z.array(address))
      .optional(),
  ),

  /** Delegated seller signer for the sandbox seller (server-held, narrowly scoped: signs Terms and Delivery only). */
  SELLER_SIGNER_PRIVATE_KEY: hex32.optional(),
  /** viem fallback relayer; funds createAndFundDeal/settle/refund gas. */
  RELAYER_PRIVATE_KEY: hex32.optional(),
  /** Owner wallet for the real seller console session (SIWE). */
  OWNER_ADDRESS: address.optional(),

  CIRCLE_API_KEY: z.string().optional(),
  CIRCLE_ENTITY_SECRET: z.string().optional(),
  CIRCLE_WALLET_ID: z.string().optional(),
  CIRCLE_WALLET_ADDRESS: address.optional(),
  /** Circle user-controlled wallets app id (console > Wallets > User-controlled). With CIRCLE_API_KEY it enables Circle sign-in. */
  CIRCLE_APP_ID: z.string().optional(),
  /** Which sign-in the site offers: "privy" (email one-time code, the default) or "circle" (email OTP + Circle wallet). */
  AUTH_PROVIDER: z.enum(["privy", "circle"]).optional(),

  ANTHROPIC_API_KEY: z.string().optional(),
  ANTHROPIC_MODEL: z.string().default("claude-sonnet-5-5"),
  /** Solana RPC behind /api/solana-rpc (bridging from Solana). Defaults to the public endpoint for this network. */
  SOLANA_RPC_URL: z.string().url().optional(),
  OPENROUTER_API_KEY: z.string().optional(),
  /**
   * Sui Ed25519 key (suiprivkey1...) that pays SUI gas and WAL storage for Walrus deal proofs via Morse, on the Walrus
   * network below. Off when unset. Use a separate key per service: the mainnet one holds real SUI and WAL.
   */
  WALRUS_SUI_PRIVATE_KEY: unsetIfEmpty(z.string().startsWith("suiprivkey1").optional()),
  /** Walrus network for proofs. Unset: follows CHAIN_ID (Arc mainnet → Walrus mainnet, Arc testnet → Walrus testnet). */
  WALRUS_NETWORK: unsetIfEmpty(z.enum(["testnet", "mainnet"]).optional()),
  /** Storage epochs per proof blob. Unset: 5 on testnet (1-day epochs), 26 on mainnet (14-day epochs, about a year). */
  WALRUS_EPOCHS: unsetIfEmpty(z.coerce.number().int().min(1).max(53).optional()),
  /** Deals and policy saves older than this when the queue first sees them are not written (each write spends WAL). */
  WALRUS_BACKFILL_HOURS: z.coerce.number().min(0).default(24),
  /** Walrus upload relay for proof blobs. Unset: the relay of the Walrus network above; "off": write to storage nodes directly. */
  WALRUS_UPLOAD_RELAY: unsetIfEmpty(z.string().optional()),
  /** Most MIST one upload may tip the relay. Unset: 10,000 on testnet (constant 105 tip), 10,000,000 on mainnet (40 MIST per KiB encoded). */
  WALRUS_MAX_TIP_MIST: unsetIfEmpty(z.coerce.number().int().min(0).optional()),
  OPENROUTER_MODEL: z.string().default("anthropic/claude-sonnet-4.5"),
  /** Optional. Lets the website importer render pages that need JavaScript through Firecrawl. Off when unset. */
  FIRECRAWL_API_KEY: unsetIfEmpty(z.string().min(8).optional()),
  /**
   * The website importer opens JavaScript-only sites in a real browser at BROWSER_CDP_URL: a Chrome DevTools URL that
   * carries its token, such as the browser service in browser/ on the private network
   * (ws://<service>.railway.internal:3000/?token=...) or a provider (wss://...). In production that is the only
   * browser; without it, production reads only the exact sources. In development "auto" (default) also uses headless
   * Chromium on this machine (`npx playwright install chromium`, or set BROWSER_EXECUTABLE_PATH). "off" never uses one.
   */
  IMPORTER_BROWSER: unsetIfEmpty(z.enum(["auto", "off"]).default("auto")),
  BROWSER_EXECUTABLE_PATH: unsetIfEmpty(z.string().optional()),
  BROWSER_CDP_URL: unsetIfEmpty(z.string().regex(/^wss?:\/\//, "a ws:// or wss:// Chrome DevTools URL").optional()),
  /** Google OAuth client (Web application) that lets a buyer connect its Google Calendar to a scheduling service. */
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),

  /** Privy: tokens are verified against the app's public JWKS; no app secret is needed for that. */
  PRIVY_APP_ID: z.string().default("cmvb0p1b901l50fl20lp1eths"),
  PRIVY_JWKS_URL: z.string().optional(),
  /** Dev only: `x-dev-user: <id>` header impersonates a user when set to "1". Never enable in production. */
  PRIVY_DEV_BYPASS: z.string().optional(),
  /** Notifications. Email needs an SMTP URL (smtps://user:pass@host:465); Telegram needs a bot token from @BotFather. */
  SMTP_URL: z.string().optional(),
  NOTIFY_FROM: z.string().default("Proteus AI <notifications@proteus.co.in>"),
  TELEGRAM_BOT_TOKEN: z.string().optional(),
  /** Dev only: let webhooks reach localhost/private addresses for local testing. Ignored in production. */
  NOTIFY_ALLOW_PRIVATE: z.string().optional(),
  /** Encrypts per-org seller signer keys at rest. */
  KEY_ENCRYPTION_SECRET: z.string().min(16).optional(),

  /** The other network's deployment of this product, shown as a switch in the app header (e.g. the mainnet URL on the testnet service). */
  PEER_NETWORK_URL: z.string().optional(),

  /** Invite gate: "1" requires a redeemed invite code for every signed-in account (default on in production). "0" opens the product. */
  INVITE_GATE: z.string().optional(),
  /** WhatsApp Cloud API (Meta app): the app secret signs webhooks; the verify token answers Meta's subscription check. */
  WHATSAPP_APP_SECRET: z.string().min(16).optional(),
  WHATSAPP_VERIFY_TOKEN: z.string().min(16).optional(),
  /** Embedded Signup (Meta's "Connect WhatsApp" popup): the Meta app id and the Facebook Login for Business configuration id. Both are public. */
  WHATSAPP_APP_ID: z.string().regex(/^\d{5,30}$/).optional(),
  WHATSAPP_SIGNUP_CONFIG_ID: z.string().regex(/^\d{5,30}$/).optional(),
  /** Graph API base including version. Version-sensitive: see developers.facebook.com/docs/whatsapp/cloud-api. */
  WHATSAPP_GRAPH_URL: z.string().url().default("https://graph.facebook.com/v27.0"),
  /** Days to keep buyer chats and order details after a negotiation goes quiet or its deal closes. Unset: never delete. */
  RETENTION_DAYS: z.coerce.number().int().min(7).max(3650).optional(),
  /** Keys the HMAC of invite codes at rest; falls back to SESSION_SECRET. Changing it invalidates every code. */
  INVITE_PEPPER: z.string().min(16).optional(),
  /** Bearer token for the admin routes that mint, list and revoke invites. Unset disables them. */
  ADMIN_TOKEN: z.string().min(32).optional(),

  /** Circle x402 facilitator (keyless trial for the exact scheme; API key once registered). */
  X402_FACILITATOR_URL: z.string().default("https://api.circle.com/v1/facilitator/x402"),
  X402_NETWORK: z.string().default("eip155:5042002"),

  /** Grace window after term end before unused funds are refundable (seconds). */
  DEAL_GRACE_SECONDS: z.coerce.number().default(3 * 86400),
  RECONCILE_INTERVAL_MS: z.coerce.number().default(10_000),
});

export const env = Env.parse(process.env);

// Seller signer keys are encrypted with KEY_ENCRYPTION_SECRET. Without it they fall back to SESSION_SECRET, which has a
// public default; on mainnet that is not acceptable, so refuse to start. Testnet keeps the fallback so existing keys stay readable.
if (!env.KEY_ENCRYPTION_SECRET) {
  if (networkOf(env.CHAIN_ID) === "mainnet") throw new Error("KEY_ENCRYPTION_SECRET is required on Arc mainnet: it encrypts every seller signer key.");
  if (env.NODE_ENV === "production") console.warn("[env] KEY_ENCRYPTION_SECRET is not set; seller signer keys are encrypted with SESSION_SECRET. Set it.");
}

setDefaultChainId(env.CHAIN_ID);

/**
 * Walrus settings for deal proofs. A relay that names the other network is a startup error when proofs are on; with
 * no WALRUS_SUI_PRIVATE_KEY nothing is written, so it only warns.
 */
function walrusSettings(): WalrusSettings {
  const input = { arcNetwork: networkOf(env.CHAIN_ID), WALRUS_NETWORK: env.WALRUS_NETWORK, WALRUS_UPLOAD_RELAY: env.WALRUS_UPLOAD_RELAY, WALRUS_EPOCHS: env.WALRUS_EPOCHS, WALRUS_MAX_TIP_MIST: env.WALRUS_MAX_TIP_MIST };
  try {
    return resolveWalrusSettings(input);
  } catch (e) {
    if (env.WALRUS_SUI_PRIVATE_KEY) throw e;
    console.warn(`[env] ${(e as Error).message} (ignored: WALRUS_SUI_PRIVATE_KEY is not set)`);
    const network = input.WALRUS_NETWORK ?? input.arcNetwork;
    return { network, info: WALRUS_NETWORKS[network], uploadRelay: WALRUS_NETWORKS[network].uploadRelay, maxTipMist: WALRUS_NETWORKS[network].maxTipMist, epochs: env.WALRUS_EPOCHS ?? WALRUS_NETWORKS[network].defaultEpochs };
  }
}
export const walrus = walrusSettings();

export const features = {
  /** "testnet" or "mainnet", from CHAIN_ID. Every label, explorer link and Circle chain code follows it. */
  network: networkOf(env.CHAIN_ID),
  openrouter: Boolean(env.OPENROUTER_API_KEY),
  walrus: Boolean(env.WALRUS_SUI_PRIVATE_KEY),
  firecrawl: Boolean(env.FIRECRAWL_API_KEY),
  /** Which browser the website importer may use: a cloud one (BROWSER_CDP_URL), one on this server, or none. */
  importerBrowser: env.IMPORTER_BROWSER === "off" ? ("off" as const) : env.BROWSER_CDP_URL ? ("cloud" as const) : env.NODE_ENV === "production" ? ("off" as const) : ("local" as const),
  anthropic: Boolean(env.ANTHROPIC_API_KEY),
  privyDevBypass: env.PRIVY_DEV_BYPASS === "1" && env.NODE_ENV !== "production",
  circle: Boolean(env.CIRCLE_API_KEY && env.CIRCLE_ENTITY_SECRET && env.CIRCLE_WALLET_ID),
  circleAuth: Boolean(env.CIRCLE_API_KEY && env.CIRCLE_APP_ID),
  /** Circle email sign-in creates a wallet on this chain; a TEST key cannot do that on mainnet (Circle refuses), so email is hidden there until a LIVE key is set. */
  circleEmail: Boolean(env.CIRCLE_API_KEY && env.CIRCLE_APP_ID) && !(networkOf(env.CHAIN_ID) === "mainnet" && env.CIRCLE_API_KEY!.startsWith("TEST_API_KEY")),
  /**
   * How people sign in: Privy email by default (no wallet, PIN or seed phrase; an embedded wallet is made only when
   * someone pays or takes USDC). AUTH_PROVIDER=circle keeps the older Circle email + PIN sign-in. Wallet sign-in works
   * with either.
   */
  authProvider: (env.AUTH_PROVIDER ?? "privy") as "privy" | "circle",
  viemRelayer: Boolean(env.RELAYER_PRIVATE_KEY),
  escrow: Boolean(env.ESCROW_ADDRESS),
  sellerSigner: Boolean(env.SELLER_SIGNER_PRIVATE_KEY),
  whatsapp: Boolean(env.WHATSAPP_APP_SECRET && env.WHATSAPP_VERIFY_TOKEN),
  googleCalendar: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
  inviteGate: env.INVITE_GATE ? env.INVITE_GATE === "1" : env.NODE_ENV === "production",
  admin: Boolean(env.ADMIN_TOKEN),
};
