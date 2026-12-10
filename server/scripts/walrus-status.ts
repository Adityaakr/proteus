/** Prints the Walrus proof wallet (Sui testnet) and its SUI / WAL balances. `npx tsx scripts/walrus-status.ts` */
import { env } from "../src/env";
import { SuiGrpcClient } from "@mysten/sui/grpc";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { morseConfig } from "@arcadiasystems/morse-sdk";

const key = env.WALRUS_SUI_PRIVATE_KEY;
if (!key) throw new Error("WALRUS_SUI_PRIVATE_KEY is not set");
const config = morseConfig({ network: "testnet" });
const client = new SuiGrpcClient({ network: "testnet", baseUrl: config.rpcUrl });
const address = Ed25519Keypair.fromSecretKey(key).toSuiAddress();
const { balances } = await client.listBalances({ owner: address });
console.log("address", address);
for (const b of balances) console.log(b.coinType.split("::").pop(), (Number(b.balance) / 1e9).toFixed(4));
if (!balances.length) console.log("no balances yet: fund with https://faucet.sui.io then swap at https://stake-wal.wal.app/?network=testnet");
