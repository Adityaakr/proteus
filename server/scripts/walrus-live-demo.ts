/**
 * Buyer-side deal on a running Proteus AI API, then waits for the Walrus proof and re-checks it.
 *   API_URL=https://... BUYER_PRIVATE_KEY=0x... [INVITE_CODE=...] [SELLER=lumen-voice PRODUCT=callback-booking] \
 *     npx tsx scripts/walrus-live-demo.ts
 * Steps: negotiate -> quote -> buyer signs Terms -> accept (seller countersigns) -> approve USDC -> relayer funds
 * escrow on Arc -> the server writes the policy revision and deal dossier to Walrus -> re-check. Nothing is simulated.
 */
import { createPublicClient, createWalletClient, http, parseAbi, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { ARC_MIN_BASE_FEE_WEI, TERMS_TYPES, domain, hashTerms } from "@proteus/domain";

const API = process.env.API_URL ?? "http://localhost:8787";
const RPC = process.env.ARC_RPC_URL ?? "https://rpc.testnet.arc.io";
const SELLER = process.env.SELLER ?? "lumen-voice";
const PRODUCT = process.env.PRODUCT ?? "callback-booking";
const buyer = privateKeyToAccount(process.env.BUYER_PRIVATE_KEY as Hex);
const pub = createPublicClient({ transport: http(RPC) });
const chainId = await pub.getChainId();
const chain = { id: chainId, name: "arc", nativeCurrency: { name: "USDC", symbol: "USDC", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } } as const;
const wallet = createWalletClient({ account: buyer, chain, transport: http(RPC) });
const usdc = "0x3600000000000000000000000000000000000000" as Address;
const log = (...a: unknown[]) => console.log(new Date().toISOString().slice(11, 19), ...a);
let negKey = "";

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (process.env.INVITE_CODE) headers["x-invite-code"] = process.env.INVITE_CODE;
  if (negKey && path.startsWith("/api/negotiations/")) headers["x-negotiation-key"] = negKey;
  const res = await fetch(API + path, { ...init, headers });
  const text = await res.text();
  if (!res.ok) throw new Error(`${init.method ?? "GET"} ${path} -> ${res.status}: ${text.slice(0, 300)}`);
  return JSON.parse(text) as T;
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Offer = { candidateId: string; units: string; prepaidTotal: string; status: string; tierName: string };
const health = await api<{ escrowAddress: Address; chainId: number }>("/api/health");
if (health.chainId !== chainId) throw new Error("chain mismatch");
const escrow = health.escrowAddress;

const neg = await api<{ id: string; buyerKey: string }>("/api/negotiations", { method: "POST", body: JSON.stringify({ sellerSlug: SELLER, productSlug: PRODUCT, buyerAddress: buyer.address }) });
negKey = neg.buyerKey;
const n1 = await api<{ offers: Offer[]; turns: { content: string }[] }>(`/api/negotiations/${neg.id}/messages`, { method: "POST", body: JSON.stringify({ content: "We are a small clinic. We want to try callback booking with the smallest trial first. What is the cheapest option?" }) });
log("agent:", n1.turns.at(-1)!.content.split("\n")[0]);
const offer = n1.offers.filter((o) => o.status === "eligible").sort((a, b) => (BigInt(a.prepaidTotal) < BigInt(b.prepaidTotal) ? -1 : 1))[0];
if (!offer) throw new Error("no eligible offer");
log("accepting", offer.tierName, offer.units, "units for", offer.prepaidTotal, "micro-USDC");

const quote = await api<{ id: string }>(`/api/negotiations/${neg.id}/quotes`, { method: "POST", body: JSON.stringify({ candidateId: offer.candidateId }) });
const q = await api<{ terms: Record<string, string> }>(`/api/quotes/${quote.id}?buyer=${buyer.address}`);
const terms = Object.fromEntries(Object.entries(q.terms).map(([k, v]) => [k, /^\d+$/.test(v) ? BigInt(v) : v])) as never;
const signature = await buyer.signTypedData({ domain: domain(chainId, escrow), types: TERMS_TYPES, primaryType: "Terms", message: terms });
const deal = await api<{ id: string; publicId: string; termsHash: string }>(`/api/quotes/${quote.id}/accept`, { method: "POST", body: JSON.stringify({ buyerAddress: buyer.address, buyerSignature: signature }) });
if (deal.termsHash.toLowerCase() !== hashTerms(chainId, escrow, terms).toLowerCase()) throw new Error("terms hash mismatch");
log("deal", deal.id, deal.publicId, "termsHash", deal.termsHash);

const prepaid = BigInt(q.terms.prepaid!);
const block = await pub.getBlock();
const base = block.baseFeePerGas ?? ARC_MIN_BASE_FEE_WEI;
const fees = { maxFeePerGas: (base < ARC_MIN_BASE_FEE_WEI ? ARC_MIN_BASE_FEE_WEI : base) * 2n, maxPriorityFeePerGas: 1_000_000_000n };
const approveTx = await wallet.writeContract({ address: usdc, abi: parseAbi(["function approve(address,uint256) returns (bool)"]), functionName: "approve", args: [escrow, prepaid], ...fees });
await pub.waitForTransactionReceipt({ hash: approveTx });
log("approve tx", approveTx);
const funded = await api<{ funding: { txHash: string } }>(`/api/deals/${deal.id}/funding-intent`, { method: "POST", body: "{}" });
log("fund tx", funded.funding.txHash);

type Proof = { status: string; dossier: { blobId: string; url: string; entryId: number; revisionId: number } | null; policy: { version: number; blobId: string | null; revisionId: number | null } | null; arc: { fundingTxUrl: string | null } };
let proof: Proof | undefined;
for (let i = 0; i < 80; i++) {
  proof = await api<Proof>(`/api/review/${deal.publicId}/walrus`);
  if (proof.status === "stored") break;
  await wait(5000);
}
log("walrus", JSON.stringify(proof));
const check = await api<{ ok: boolean; termsHashMatches: boolean; sellerSignatureValid: boolean; recomputedTermsHash: string }>(`/api/review/${deal.publicId}/walrus/recheck`, { method: "POST" });
log("recheck", JSON.stringify(check));
log("record page", `${API}/records/${deal.publicId}`);
log("deal page", `${API}/app/deals/${deal.id}`);
