/**
 * Escrow migration against deal rows. After a DealEscrow redeploy, ESCROW_ADDRESS is the new contract and the old one
 * is in ESCROW_PREVIOUS_ADDRESSES. A deal signed against the old escrow (its termsHash commits to that address, per the
 * EIP-712 domain in @proteus/domain hashTerms) keeps living there: the startup backfill records it on the row, the
 * escrow-status script reports it under the old escrow, and the arbiter's resolve-dispute script reads the balance from
 * and sends resolveDispute to the old escrow, never to ESCROW_ADDRESS.
 *
 * The database is an in-memory table that honours the drizzle filters these paths use (eq, isNull, inArray, and). The
 * chain is two fake escrows: the deal exists only on the old one, and the two have different arbiters, so any read or
 * write that goes to ESCROW_ADDRESS instead finds no balance and the wrong arbiter.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashTerms, type Terms } from "@proteus/domain";
import { privateKeyToAccount } from "viem/accounts";

const OLD = "0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46";
const NEW = "0x1111111111111111111111111111111111111111";
const CHAIN_ID = 5042002;

const h = vi.hoisted(() => {
  process.env.CHAIN_ID = "5042002";
  process.env.ESCROW_ADDRESS = "0x1111111111111111111111111111111111111111";
  process.env.ESCROW_PREVIOUS_ADDRESSES = "0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46";
  process.env.ARBITER_PRIVATE_KEY = `0x${"11".repeat(32)}`;
  type Row = Record<string, unknown>;
  return {
    rows: [] as Row[],
    updates: [] as Row[],
    /** Per escrow (lowercase address): arbiter, and per on-chain deal id: balances and status. */
    escrows: new Map<string, { arbiter: string; deals: Map<bigint, { balances: [bigint, bigint, bigint, bigint]; status: number }> }>(),
    reads: [] as { address: string; functionName: string }[],
    simulated: [] as { address: string; functionName: string; args: unknown[] }[],
    written: [] as unknown[],
  };
});

type Pred = (r: Record<string, unknown>) => boolean;
const PRED = Symbol.for("test.pred");

vi.mock("drizzle-orm", async () => {
  const real = await vi.importActual<typeof import("drizzle-orm")>("drizzle-orm");
  const key = (c: import("drizzle-orm").Column) => Object.entries(real.getTableColumns(c.table)).find(([, x]) => x === c)![0];
  const tag = <T extends object>(s: T, p: Pred) => Object.assign(s, { [PRED]: p });
  const sql = Object.assign((strings: TemplateStringsArray, ...params: unknown[]) => {
    const s = real.sql(strings, ...params);
    // escrow-status counts rows whose escrow_address is null with sql`${column} is null`.
    if (strings.join("?").trim() === "? is null" && real.is(params[0], real.Column)) return tag(s, (r) => r[key(params[0] as never)] == null);
    return s;
  }, real.sql);
  return {
    ...real,
    sql,
    eq: (c: never, v: unknown) => tag(real.eq(c, v), (r) => r[key(c)] === v),
    isNull: (c: never) => tag(real.isNull(c), (r) => r[key(c)] == null),
    inArray: (c: never, vs: unknown[]) => tag(real.inArray(c, vs), (r) => vs.includes(r[key(c)])),
    and: (...cs: { [PRED]?: Pred }[]) => tag(real.and(...(cs as never[]))!, (r) => cs.every((c) => c[PRED]!(r))),
  };
});

vi.mock("../src/db", async () => {
  const schema = await vi.importActual<typeof import("../src/db/schema")>("../src/db/schema");
  const { is, Column, getTableColumns } = await vi.importActual<typeof import("drizzle-orm")>("drizzle-orm");
  const tableRows = (t: unknown) => (t === schema.deals ? h.rows : []);
  const query = (t: unknown, run: (rows: Record<string, unknown>[]) => unknown) => {
    let pred: Pred = () => true;
    const q: Record<string, unknown> = {};
    q.where = (c: { [PRED]?: Pred }) => {
      if (!c[PRED]) throw new Error("test db: unsupported filter");
      pred = c[PRED];
      return q;
    };
    for (const m of ["orderBy", "limit"]) q[m] = () => q;
    q.then = (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => Promise.resolve().then(() => run(tableRows(t).filter(pred))).then(ok, bad);
    return q;
  };
  const db = {
    select: (fields?: Record<string, unknown>) => ({
      from: (t: import("drizzle-orm").Table) =>
        query(t, (rows) => {
          if (!fields) return rows.map((r) => ({ ...r }));
          const cols = Object.entries(getTableColumns(t));
          const keyOf = (c: unknown) => cols.find(([, x]) => x === c)![0];
          // A non-column field is the count(*) aggregate escrow-status selects.
          if (Object.values(fields).some((f) => !is(f, Column))) return [Object.fromEntries(Object.keys(fields).map((k) => [k, rows.length]))];
          return rows.map((r) => Object.fromEntries(Object.entries(fields).map(([k, c]) => [k, r[keyOf(c)]])));
        }),
    }),
    update: (t: unknown) => ({
      set: (v: Record<string, unknown>) => {
        const q = query(t, (rows) => {
          for (const r of rows) Object.assign(r, v), h.updates.push({ id: r.id, ...v });
          return rows.map((r) => ({ id: r.id }));
        });
        q.returning = () => q;
        return q;
      },
    }),
  };
  return { db, schema, sql: { end: async () => {} } };
});

vi.mock("../src/chain/client", async () => {
  const real = await vi.importActual<typeof import("../src/chain/client")>("../src/chain/client");
  const escrow = (address: string) => h.escrows.get(address.toLowerCase());
  const publicClient = {
    readContract: async ({ address, functionName, args }: { address: string; functionName: string; args?: unknown[] }) => {
      h.reads.push({ address, functionName });
      if (functionName === "balanceOf") return escrow(args![0] as string) ? 5_000_000n : 0n;
      const e = escrow(address);
      if (!e) throw new Error(`no contract at ${address}`);
      const d = args ? e.deals.get(args[0] as bigint) : undefined;
      if (functionName === "arbiter") return e.arbiter;
      if (functionName === "balances") return d?.balances ?? [0n, 0n, 0n, 0n];
      if (functionName === "getDeal") return { status: d?.status ?? 0 };
      throw new Error(`unexpected read ${functionName}`);
    },
    simulateContract: async (req: { address: string; functionName: string; args: unknown[] }) => {
      h.simulated.push({ address: req.address, functionName: req.functionName, args: req.args });
      return { request: req };
    },
    waitForTransactionReceipt: async () => ({ status: "success" }),
  };
  return { ...real, publicClient, feeParams: async () => ({ maxFeePerGas: 1n, maxPriorityFeePerGas: 1n }) };
});

vi.mock("viem", async () => {
  const real = await vi.importActual<typeof import("viem")>("viem");
  return { ...real, createWalletClient: () => ({ writeContract: async (req: unknown) => (h.written.push(req), `0x${"ab".repeat(32)}`) }) };
});

const terms = (dealId: bigint): Terms => ({
  dealId,
  buyer: "0x00000000000000000000000000000000000000b1",
  seller: "0x00000000000000000000000000000000000000c1",
  payee: "0x00000000000000000000000000000000000000d1",
  usdc: "0x3600000000000000000000000000000000000000",
  productId: `0x${"ab".repeat(32)}`,
  unitNum: 1n,
  unitDen: 1000n,
  maxUnits: 1000n,
  prepaid: 1_000_000n,
  start: 1_800_000_000n,
  end: 1_802_592_000n,
  grace: 259_200n,
  publicTermsHash: `0x${"cd".repeat(32)}`,
  nonce: dealId,
  expiry: 1_800_003_600n,
});
const stored = (t: Terms) => JSON.parse(JSON.stringify(t, (_, v) => (typeof v === "bigint" ? v.toString() : v)));
/** A deal row as the API stores it: escrow_address is null on rows from before that column existed. */
const deal = (id: string, dealId: bigint, signedOn: string, recorded: string | null, status = "funded") => ({
  id,
  status,
  dealIdOnchain: dealId,
  buyerAddress: "0x00000000000000000000000000000000000000b1",
  terms: stored(terms(dealId)),
  termsHash: hashTerms(CHAIN_ID, signedOn as `0x${string}`, terms(dealId)),
  escrowAddress: recorded,
});

const arbiter = privateKeyToAccount(`0x${"11".repeat(32)}`).address;
/** process.exit in a script under test ends the import instead of the test run. */
const exit = ((code?: number) => {
  throw Object.assign(new Error(`process.exit(${code})`), { exitCode: code });
}) as never;

beforeEach(() => {
  h.rows.length = h.updates.length = h.reads.length = h.simulated.length = h.written.length = 0;
  h.escrows.clear();
  // The deal is funded and disputed on the old escrow only; the new escrow has another arbiter and no such deal.
  h.escrows.set(OLD.toLowerCase(), { arbiter, deals: new Map([[42n, { balances: [1_000_000n, 200_000n, 0n, 0n], status: 2 }]]) });
  h.escrows.set(NEW.toLowerCase(), { arbiter: "0x00000000000000000000000000000000000000aa", deals: new Map() });
  vi.resetModules();
});
afterEach(() => vi.restoreAllMocks());

/** Runs a top-level-await script as `tsx scripts/<name>.ts ...args`; returns what it printed. */
async function runScript(name: string, args: string[] = []) {
  const argv = process.argv;
  process.argv = [argv[0]!, `scripts/${name}.ts`, ...args];
  const lines: string[] = [];
  vi.spyOn(console, "log").mockImplementation((...a: unknown[]) => void lines.push(a.map((x) => (typeof x === "string" ? x : JSON.stringify(x, (_, v) => (typeof v === "bigint" ? v.toString() : v)))).join(" ")));
  vi.spyOn(process, "exit").mockImplementation(exit);
  try {
    await import(`../scripts/${name}.ts`);
  } catch (e) {
    if ((e as { exitCode?: number }).exitCode !== 0) throw e;
  } finally {
    process.argv = argv;
  }
  return lines.join("\n");
}

describe("a deal signed against the earlier escrow", () => {
  it("resolves to that escrow from its row, or from its termsHash when the row predates escrow_address", async () => {
    const { dealEscrow, dealEscrowAddress } = await import("../src/chain/escrows");
    expect(dealEscrow(deal("legacy", 42n, OLD, null))).toBe(OLD);
    expect(dealEscrowAddress(deal("recorded", 42n, OLD, OLD))).toBe(OLD);
    expect(dealEscrow(deal("new", 43n, NEW, null))).toBe(NEW);
    // A recorded escrow the service does not know is refused rather than silently sent to ESCROW_ADDRESS.
    expect(() => dealEscrow(deal("stray", 44n, OLD, "0x2222222222222222222222222222222222222222"))).toThrow(/neither ESCROW_ADDRESS nor in ESCROW_PREVIOUS_ADDRESSES/);
  });

  it("gets the earlier escrow recorded by the startup backfill; unmatched rows stay null", async () => {
    h.rows.push(deal("legacy-old", 42n, OLD, null), deal("legacy-new", 43n, NEW, null), deal("recorded", 44n, NEW, NEW), { ...deal("unknown", 45n, "0x2222222222222222222222222222222222222222", null) });
    const { backfillDealEscrows } = await import("../src/chain/escrows");
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(await backfillDealEscrows()).toEqual({ filled: 2, unmatched: ["unknown"] });
    expect(Object.fromEntries(h.rows.map((r) => [r.id, r.escrowAddress]))).toEqual({ "legacy-old": OLD, "legacy-new": NEW, recorded: NEW, unknown: null });
    // A second start changes nothing.
    h.updates.length = 0;
    expect(await backfillDealEscrows()).toEqual({ filled: 0, unmatched: ["unknown"] });
    expect(h.updates).toEqual([]);
  });

  it("is reported by escrow-status under the earlier escrow, without writing to the database", async () => {
    h.rows.push(deal("legacy-old", 42n, OLD, null, "disputed"), deal("new-deal", 43n, NEW, NEW, "funded"));
    const out = await runScript("escrow-status");

    const sections = out.split("\n\n");
    const oldSection = sections.find((s) => s.includes(`${OLD}  earlier (ESCROW_PREVIOUS_ADDRESSES)`))!;
    const newSection = sections.find((s) => s.includes(`${NEW}  current (new deals)`))!;
    expect(oldSection).toMatch(/deals here: disputed 1/);
    expect(oldSection).toMatch(/legacy-old db disputed, chain Disputed, remaining 0\.8 USDC {2}<- still settling or refunding here/);
    expect(newSection).toMatch(/deals here: funded 1/);
    expect(newSection).not.toMatch(/legacy-old/);
    expect(out).toMatch(/1 deal\(s\) still running on earlier escrows: keep them in ESCROW_PREVIOUS_ADDRESSES; 1 deal row\(s\) still have no escrow recorded/);
    expect(h.reads.filter((r) => r.functionName === "balances" || r.functionName === "getDeal").map((r) => r.address)).toEqual([OLD, OLD]);
    expect(h.updates).toEqual([]);
  });

  it("signed on an escrow missing from ESCROW_PREVIOUS_ADDRESSES: not filed under ESCROW_ADDRESS, and not drained", async () => {
    const STRAY = "0x2222222222222222222222222222222222222222";
    const stray = deal("legacy-stray", 46n, STRAY, null, "funded");
    h.rows.push(stray, deal("new-deal", 43n, NEW, NEW, "funded"));
    const { dealEscrow, dealEscrowAddress } = await import("../src/chain/escrows");
    expect(dealEscrowAddress(stray)).toBeNull();
    expect(() => dealEscrow(stray)).toThrow(/deal escrow unknown/);

    const out = await runScript("escrow-status");
    const newSection = out.split("\n\n").find((s) => s.includes(`${NEW}  current (new deals)`))!;
    expect(newSection).toMatch(/deals here: funded 1$/m);
    expect(out).toMatch(/no known escrow[^\n]*\n {2}legacy-stray db funded/);
    expect(out).toMatch(/1 deal\(s\) still running on earlier escrows/);
    expect(out).not.toMatch(/earlier escrows drained/);
    expect(h.updates).toEqual([]);
  });

  it("is resolved by resolve-dispute on the earlier escrow, not ESCROW_ADDRESS", async () => {
    h.rows.push(deal("legacy-old", 42n, OLD, null, "disputed"));
    const out = await runScript("resolve-dispute", ["legacy-old", "0.3", "0.5"]);

    expect(out).toMatch(/"remaining":"800000"/);
    expect(h.reads.filter((r) => r.functionName === "arbiter" || r.functionName === "balances").map((r) => r.address)).toEqual([OLD, OLD]);
    expect(h.simulated).toEqual([{ address: OLD, functionName: "resolveDispute", args: [42n, 300_000n, 500_000n] }]);
    expect(h.written).toHaveLength(1);
    expect(out).toMatch(/resolveDispute tx 0x(ab){32}/);
  });

  it("is refused by resolve-dispute when the split exceeds the deal's unspent balance on its escrow", async () => {
    h.rows.push(deal("legacy-old", 42n, OLD, null, "disputed"));
    await expect(runScript("resolve-dispute", ["legacy-old", "0.5", "0.5"])).rejects.toThrow(/exceeds the unspent balance/);
    expect(h.simulated).toEqual([]);
  });
});
