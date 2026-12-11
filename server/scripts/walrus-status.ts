/**
 * Prints the Walrus proof wallet and its SUI / WAL balances on the Walrus network this service writes to (WALRUS_NETWORK,
 * or the one that follows CHAIN_ID). Read-only. `npx tsx scripts/walrus-status.ts`
 */
import { env, walrus } from "../src/env";
import { SuiGrpcClient } from "@mysten/sui/grpc";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { morseConfig } from "@arcadiasystems/morse-sdk";

const key = env.WALRUS_SUI_PRIVATE_KEY;
if (!key) throw new Error("WALRUS_SUI_PRIVATE_KEY is not set");
const config = morseConfig({ network: walrus.network });
const client = new SuiGrpcClient({ network: walrus.network, baseUrl: config.rpcUrl });
const address = Ed25519Keypair.fromSecretKey(key).toSuiAddress();
const { balances } = await client.listBalances({ owner: address });
console.log("network", walrus.info.label, "| relay", walrus.uploadRelay ?? "off (direct to nodes)", "| epochs per blob", walrus.epochs, "| max tip", walrus.maxTipMist, "MIST");
console.log("address", address);
for (const b of balances) console.log(b.coinType.split("::").pop(), (Number(b.balance) / 1e9).toFixed(4));
if (!balances.length)
  console.log(walrus.network === "testnet" ? "no balances yet: fund with https://faucet.sui.io then swap at https://stake-wal.wal.app/?network=testnet" : "no balances yet: send SUI and WAL on Sui mainnet to this address (see DEPLOYMENT.md, Walrus mainnet)");
