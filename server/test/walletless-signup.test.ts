/**
 * Signing up without crypto: a Privy email sign-in becomes a Proteus session (the verified email kept from Privy's
 * identity token), and that account sets up a business with no wallet at all. Every business takes USDC, and an Indian
 * business takes rupees too; the owner's wallet, linked before or after, becomes its USDC payout wallet.
 */
import { exportJWK, generateKeyPair, SignJWT, createLocalJWKSet, type JWTVerifyGetKey } from "jose";
import { getTableColumns, type Table } from "drizzle-orm";
import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** One row list per table; filters are ignored (each table holds the one account's rows). */
const store = vi.hoisted(() => ({ rows: new Map<unknown, Record<string, unknown>[]>(), keys: null as null | { verify: unknown } }));

vi.mock("../src/db", async () => {
  const schema = await vi.importActual<typeof import("../src/db/schema")>("../src/db/schema");
  const rowsOf = (t: unknown) => store.rows.get(t) ?? store.rows.set(t, []).get(t)!;
  const withDefaults = (t: Table, row: Record<string, unknown>) => Object.fromEntries(Object.entries(getTableColumns(t)).map(([k, c]) => [k, row[k] ?? (c.notNull && c.dataType === "date" ? new Date() : c.hasDefault && typeof c.default !== "object" ? c.default : null)]));
  const chain = (result: () => unknown) => {
    const q: Record<string, unknown> = {};
    for (const m of ["where", "orderBy", "limit", "onConflictDoNothing", "onConflictDoUpdate"]) q[m] = () => q;
    q.returning = () => q;
    q.then = (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => Promise.resolve().then(result).then(ok, bad);
    return q;
  };
  const db = {
    select: () => ({ from: (t: Table) => chain(() => rowsOf(t).map((r) => ({ ...r }))) }),
    insert: (t: Table) => ({
      values: (v: Record<string, unknown>) => {
        const row = withDefaults(t, v);
        rowsOf(t).push(row);
        return chain(() => [row]);
      },
    }),
    update: (t: Table) => ({ set: (v: Record<string, unknown>) => chain(() => rowsOf(t).map((r) => Object.assign(r, v))) }),
    transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(db),
  };
  return { db, schema, sql: {} };
});
vi.mock("../src/chain/signer", () => ({ ensureOrgSigner: async () => ({ address: "0x2222222222222222222222222222222222222222" }) }));
// Privy's keys: a local key pair stands in for https://auth.privy.io/api/v1/apps/<app>/jwks.json.
vi.mock("../src/routes/auth", async () => {
  const real = await vi.importActual<typeof import("../src/routes/auth")>("../src/routes/auth");
  const keys = () => store.keys!.verify as JWTVerifyGetKey;
  return { ...real, verifyPrivyToken: (t: string) => real.verifyPrivyToken(t, keys()), privyIdentityEmail: (t: string, did: string) => real.privyIdentityEmail(t, did, keys()) };
});

const { env } = await import("../src/env");
const { schema } = await import("../src/db");
const { HttpError } = await import("../src/lib/http");
const real = await vi.importActual<typeof import("../src/routes/auth")>("../src/routes/auth");
const { circleAuthRoutes } = await import("../src/routes/circle-auth");
const { meRoutes } = await import("../src/routes/me");
const { acceptedMethods, paymentsOf } = await import("../src/services/payments/methods");
const { payoutNotice } = await import("../../site/src/app/seller/payoutNotice");

const { privateKey, publicKey } = await generateKeyPair("ES256");
const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "ES256" };
store.keys = { verify: createLocalJWKSet({ keys: [jwk] }) };
const sign = (claims: Record<string, unknown>, sub: string, aud = env.PRIVY_APP_ID) => new SignJWT(claims).setProtectedHeader({ alg: "ES256", kid: "k1" }).setIssuer("privy.io").setAudience(aud).setSubject(sub).setIssuedAt().setExpirationTime("1h").sign(privateKey);

const app = new Hono();
app.route("/api", circleAuthRoutes);
app.route("/api", meRoutes);
app.onError((err, c) => c.json({ error: err.message, details: (err as { details?: unknown }).details ?? null }, (err instanceof HttpError ? err.status : 500) as 500));
const send = (method: string) => (path: string, body: unknown, token?: string) => app.request(`/api${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
const post = send("POST");
const patch = send("PATCH");
const WALLET = "0xabcabcabcabcabcabcabcabcabcabcabcabcabca";
const signIn = async (did: string) => (await (await post("/auth/privy/session", { accessToken: await sign({}, did) })).json()) as { token: string; userId: string };
/** What a buyer of the seller's only org can pay with, on a deployment with the escrow contract and no gateway. */
const buyerMethods = () => acceptedMethods(store.rows.get(schema.orgs)![0] as never, [], true);

describe("Privy identity tokens", () => {
  it("give the verified email of the same user, and nothing else", async () => {
    const did = "did:privy:abc";
    const linked = JSON.stringify([{ type: "wallet", address: "0x1" }, { type: "email", address: "Owner@Shoonya.in", verified_at: 1 }]);
    expect(await real.privyIdentityEmail(await sign({ linked_accounts: linked }, did), did, store.keys!.verify as JWTVerifyGetKey)).toBe("owner@shoonya.in");
    expect(await real.privyIdentityEmail(await sign({ linked_accounts: [{ type: "phone", number: "+91" }] }, did), did, store.keys!.verify as JWTVerifyGetKey)).toBeUndefined();
    await expect(real.privyIdentityEmail(await sign({ linked_accounts: linked }, "did:privy:other"), did, store.keys!.verify as JWTVerifyGetKey)).rejects.toThrow(/another account/);
    await expect(real.privyIdentityEmail(await sign({ linked_accounts: linked }, did, "someone-elses-app"), did, store.keys!.verify as JWTVerifyGetKey)).rejects.toThrow();
  });
});

describe("walletless sign-up", () => {
  beforeEach(() => store.rows.clear());

  it("a Privy email sign-in becomes a session, and the business is set up without any wallet", async () => {
    const did = "did:privy:shoonya";
    const res = await post("/auth/privy/session", { accessToken: await sign({ sid: "s1" }, did), identityToken: await sign({ linked_accounts: JSON.stringify([{ type: "email", address: "owner@shoonya.in" }]) }, did) });
    expect(res.status).toBe(200);
    const session = (await res.json()) as { token: string; userId: string; email: string };
    expect(session.email).toBe("owner@shoonya.in");
    expect(res.headers.get("set-cookie")).toMatch(/proteus_auth=.*HttpOnly/i);
    expect(store.rows.get(schema.users)).toMatchObject([{ privyDid: did, email: "owner@shoonya.in" }]);

    const org = await post("/orgs", { name: "Shoonya Prints" }, session.token);
    expect(org.status).toBe(201);
    expect(await org.json()).toMatchObject({ name: "Shoonya Prints", payee: null, payments: { region: "IN", inr: { enabled: true }, usdc: { enabled: true } } });
    const [row] = store.rows.get(schema.orgs)!;
    expect(row).toMatchObject({ payeeAddress: null, ownerAddress: null, ownerUserId: session.userId });
    expect(store.rows.get(schema.walletLinks) ?? []).toEqual([]);
  });

  it("refuses a forged or foreign access token", async () => {
    expect((await post("/auth/privy/session", { accessToken: await sign({}, "did:privy:x", "someone-elses-app") })).status).toBe(401);
    expect((await post("/auth/privy/session", { accessToken: "x".repeat(40) })).status).toBe(401);
    expect(store.rows.get(schema.users) ?? []).toEqual([]);
  });

  it("a business outside India starts with USDC, using a wallet the owner already linked", async () => {
    const { token, userId } = await signIn("did:privy:global");
    store.rows.set(schema.walletLinks, [{ id: "wl_1", userId, address: WALLET, kind: "embedded", primary: true, proof: null, createdAt: new Date() }]);
    const org = await post("/orgs", { name: "Global Goods", region: "GLOBAL" }, token);
    expect(await org.json()).toMatchObject({ payee: WALLET, payments: { region: "GLOBAL", usdc: { enabled: true }, inr: { enabled: false } } });
    expect(buyerMethods()).toMatchObject({ usdc: true, inr: false });
  });

  for (const region of ["IN", "GLOBAL"] as const) {
    it(`a ${region} business signed up by email takes USDC once the owner's wallet is made, with no step in Settings`, async () => {
      const { token, userId } = await signIn(`did:privy:${region}`);
      const org = await post("/orgs", { name: "Shoonya Prints", region }, token);
      expect(await org.json()).toMatchObject({ payee: null, payments: { region, usdc: { enabled: true }, inr: { enabled: region === "IN" } } });
      expect(buyerMethods()).toMatchObject({ usdc: false, inr: false });
      // Until then the seller's Overview says buyers cannot pay, never that USDC works.
      const notice = () => payoutNotice({ payments: paymentsOf(store.rows.get(schema.orgs)![0] as never), accepted: buyerMethods() });
      expect(notice()?.title).toBe("Buyers can't pay you yet");
      // The site makes the owner's embedded wallet in the background, links it and makes it primary.
      store.rows.set(schema.walletLinks, [{ id: "wl_1", userId, address: WALLET, kind: "embedded", primary: false, proof: null, createdAt: new Date() }]);
      expect((await patch("/me/wallets/primary", { address: WALLET }, token)).status).toBe(200);
      expect(store.rows.get(schema.orgs)![0]).toMatchObject({ payeeAddress: WALLET, ownerAddress: WALLET });
      expect(buyerMethods()).toMatchObject({ usdc: true, usdcReason: null });
      if (region === "IN") expect(notice()).toMatchObject({ title: "Add your UPI ID to accept rupees", text: expect.stringMatching(/USDC now/) });
      else expect(notice()).toBeNull();
    });
  }
});
