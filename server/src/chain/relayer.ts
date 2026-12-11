import { createWalletClient, encodeFunctionData, http, parseAbi, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { circleBlockchainFor } from "@proteus/domain";
import { env, features } from "../env";
import { dealEscrowAbi } from "./abi";
import { chain, feeParams, publicClient, usdcAddress } from "./client";
import { isKnownEscrow } from "./escrows";

/**
 * The relayer submits transactions whose authority comes entirely from signatures inside the calldata
 * (createAndFundDeal with buyer+seller sigs, settleAcceptedUsage with buyer+seller sigs) or that anyone
 * may call (refundUnused). It never holds buyer funds and cannot redirect payouts.
 *
 * Two implementations: Circle developer-controlled wallet (preferred when configured) and a viem
 * wallet with a server-held key. Which one ran is recorded on every chain_txs row.
 */
export interface Relayer {
  readonly kind: "circle" | "viem";
  readonly address: Address;
  /** `escrow` is the deal's own DealEscrow (chain/escrows dealEscrow): ESCROW_ADDRESS or one in ESCROW_PREVIOUS_ADDRESSES. */
  submit(escrow: Address, fn: "createAndFundDeal" | "settleAcceptedUsage" | "refundUnused", args: readonly unknown[]): Promise<{ txHash: Hex }>;
  /** Several calls in one transaction through Multicall3 (atomic unless a call allows failure). Targets: USDC and the known escrows only. */
  submitBatch(calls: readonly BatchCall[]): Promise<{ txHash: Hex }>;
}

export interface BatchCall {
  target: Address;
  allowFailure: boolean;
  callData: Hex;
}

/** Multicall3, deployed at its canonical address on Arc mainnet and testnet (checked with eth_getCode). */
export const MULTICALL3 = "0xcA11bde05977b3631167028862bE2a173976CA11" as Address;
export const multicall3Abi = parseAbi(["struct Call3 { address target; bool allowFailure; bytes callData; }", "struct Result { bool success; bytes returnData; }", "function aggregate3(Call3[] calls) payable returns (Result[] returnData)"]);

/** The relayer only batches calls into contracts whose authority is signature-based: USDC and the known escrows. */
function batchData(calls: readonly BatchCall[]): Hex {
  for (const c of calls) if (c.target.toLowerCase() !== usdcAddress.toLowerCase() && !isKnownEscrow(c.target)) throw new Error(`relayer batch target not allowed: ${c.target}`);
  return encodeFunctionData({ abi: multicall3Abi, functionName: "aggregate3", args: [calls] });
}

/** The relayer only calls a known escrow; anything else is a bug upstream, never a reason to send. */
function knownEscrow(escrow: Address): Address {
  if (!isKnownEscrow(escrow)) throw new Error(`relayer target is not a known escrow: ${escrow}`);
  return escrow;
}

export function relayerKind(): "circle" | "viem" | "none" {
  if (features.circle) return "circle";
  if (features.viemRelayer) return "viem";
  return "none";
}

let cached: Relayer | undefined;

export function getRelayer(): Relayer {
  if (cached) return cached;
  if (features.circle) cached = circleRelayer();
  else if (features.viemRelayer) cached = viemRelayer();
  else throw new Error("No relayer configured: set CIRCLE_* or RELAYER_PRIVATE_KEY");
  return cached;
}

function viemRelayer(): Relayer {
  const account = privateKeyToAccount(env.RELAYER_PRIVATE_KEY as Hex);
  const wallet = createWalletClient({ account, chain, transport: http(env.ARC_RPC_URL) });
  return {
    kind: "viem",
    address: account.address,
    async submit(escrow, fn, args) {
      const address = knownEscrow(escrow);
      return withRpcRetry(async () => {
        const fees = await feeParams();
        // Simulate first so a revert surfaces as a typed error instead of a dropped tx.
        const { request } = await publicClient.simulateContract({ address, abi: dealEscrowAbi, functionName: fn, args: args as never, account, ...fees });
        const txHash = await wallet.writeContract(request);
        return { txHash };
      });
    },
    async submitBatch(calls) {
      const data = batchData(calls);
      return withRpcRetry(async () => {
        const fees = await feeParams();
        await publicClient.call({ account, to: MULTICALL3, data });
        const gas = await publicClient.estimateGas({ account, to: MULTICALL3, data });
        const txHash = await wallet.sendTransaction({ account, chain, to: MULTICALL3, data, gas: (gas * 12n) / 10n, ...fees });
        return { txHash };
      });
    },
  };
}

function circleRelayer(): Relayer {
  // Lazy import so environments without Circle credentials never load the SDK.
  let clientPromise: Promise<ReturnType<typeof import("@circle-fin/developer-controlled-wallets")["initiateDeveloperControlledWalletsClient"]>> | undefined;
  const getClient = () => {
    clientPromise ??= import("@circle-fin/developer-controlled-wallets").then((m) => m.initiateDeveloperControlledWalletsClient({ apiKey: env.CIRCLE_API_KEY!, entitySecret: env.CIRCLE_ENTITY_SECRET! }));
    return clientPromise;
  };
  async function execute(contractAddress: Address, callData: Hex): Promise<{ txHash: Hex }> {
    const client = await getClient();
    // Simulate with the public client from the Circle wallet address to catch reverts before paying gas.
    await publicClient.call({ account: env.CIRCLE_WALLET_ADDRESS as Address, to: contractAddress, data: callData });
    const res = await client.createContractExecutionTransaction({
      walletId: env.CIRCLE_WALLET_ID!,
      contractAddress,
      callData,
      fee: { type: "level", config: { feeLevel: "HIGH" } },
    });
    const txId = res.data?.id;
    if (!txId) throw new Error("Circle: no transaction id returned");
    // Poll for the tx hash. Circle states: INITIATED, QUEUED, SENT, CONFIRMED, COMPLETE, FAILED, ...
    const deadline = Date.now() + 90_000;
    while (Date.now() < deadline) {
      const tx = await client.getTransaction({ id: txId });
      const t = tx.data?.transaction;
      if (t?.txHash) return { txHash: t.txHash as Hex };
      if (t?.state && ["FAILED", "DENIED", "CANCELLED"].includes(String(t.state))) throw new Error(`Circle transaction ${t.state}: ${String((t as { errorReason?: string }).errorReason ?? "")}`);
      await new Promise((r) => setTimeout(r, 2000));
    }
    throw new Error("Circle transaction did not return a hash in time");
  }
  return {
    kind: "circle",
    address: env.CIRCLE_WALLET_ADDRESS as Address,
    submit(escrow, fn, args) {
      return execute(knownEscrow(escrow), encodeFunctionData({ abi: dealEscrowAbi, functionName: fn, args: args as never }));
    },
    submitBatch(calls) {
      return execute(MULTICALL3, batchData(calls));
    },
  };
}

/** Circle chain code for the configured network. */
export const CIRCLE_BLOCKCHAIN = circleBlockchainFor(env.CHAIN_ID);

/**
 * Retries a relayed call when the RPC rate-limits it (HTTP 429 or JSON-RPC "limit exceeded"), with backoff.
 * Contract reverts and every other error surface immediately; nothing is retried that could double-submit,
 * because a rate-limited request was rejected before it reached the mempool.
 */
export async function withRpcRetry<T>(fn: () => Promise<T>, attempts = 4): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      const text = `${(e as Error)?.name ?? ""} ${(e as Error)?.message ?? ""} ${String((e as { cause?: unknown })?.cause ?? "")}`;
      const limited = /LimitExceeded|exceeds defined limit|429|Too Many Requests|rate limit/i.test(text);
      if (!limited || i >= attempts - 1) throw e;
      await new Promise((r) => setTimeout(r, 800 * 2 ** i + Math.floor(Math.random() * 300)));
    }
  }
}
