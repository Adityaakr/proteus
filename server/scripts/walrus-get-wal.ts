/**
 * Swaps testnet SUI for testnet WAL (1:1) through Walrus's testnet exchange, for the Walrus proof key.
 *   npx tsx scripts/walrus-get-wal.ts [sui=0.5]
 * Testnet only: the exchange objects come from @mysten/walrus's testnet config.
 */
import { SuiGrpcClient } from "@mysten/sui/grpc";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { Transaction } from "@mysten/sui/transactions";
import { morseConfig } from "@arcadiasystems/morse-sdk";
import { env } from "../src/env";

const EXCHANGE = "0xf4d164ea2def5fe07dc573992a029e010dba09b1a8dcbc44c5c2e79567f39073";
const key = env.WALRUS_SUI_PRIVATE_KEY;
if (!key) throw new Error("WALRUS_SUI_PRIVATE_KEY is not set");
const amountMist = BigInt(Math.round(Number(process.argv[2] ?? "0.5") * 1e9));

const config = morseConfig({ network: "testnet" });
const client = new SuiGrpcClient({ network: "testnet", baseUrl: config.rpcUrl });
const keypair = Ed25519Keypair.fromSecretKey(key);
const owner = keypair.toSuiAddress();

const { object } = await client.getObject({ objectId: EXCHANGE });
const pkg = object.type.split("::")[0];

const tx = new Transaction();
tx.setSender(owner);
const [sui] = tx.splitCoins(tx.gas, [amountMist]);
const wal = tx.moveCall({ target: `${pkg}::wal_exchange::exchange_all_for_wal`, arguments: [tx.object(EXCHANGE), sui] });
tx.transferObjects([wal], owner);

const res = await client.signAndExecuteTransaction({ transaction: tx, signer: keypair });
const digest = (res as { digest?: string; Transaction?: { digest: string } }).digest ?? (res as { Transaction?: { digest: string } }).Transaction?.digest;
console.log("swap tx", digest, `https://suiscan.xyz/testnet/tx/${digest}`);
await client.waitForTransaction({ digest: digest! });
const { balances } = await client.listBalances({ owner });
for (const b of balances) console.log(b.coinType.split("::").pop(), (Number(b.balance) / 1e9).toFixed(4));
