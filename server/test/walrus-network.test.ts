/**
 * The Walrus network for deal proofs follows the deployment: Arc mainnet → Walrus mainnet (mainnet relay, mainnet tip
 * cap, about a year of storage), Arc testnet → Walrus testnet. A relay from the other network is refused, and stored
 * rows keep linking to the network they were written on.
 */
import { describe, expect, it } from "vitest";
import { WalrusClient } from "@mysten/walrus";
import { SuiGrpcClient } from "@mysten/sui/grpc";
import { blobUrlOn, proofCost, resolveWalrusSettings, rowNetwork, suiscanObjectOn, WALRUS_NETWORKS } from "../src/services/walrus-network";

describe("Walrus network switch", () => {
  it("follows the Arc network by default", () => {
    const main = resolveWalrusSettings({ arcNetwork: "mainnet" });
    expect(main.network).toBe("mainnet");
    expect(main.uploadRelay).toBe("https://upload-relay.mainnet.walrus.space");
    expect(main.maxTipMist).toBe(10_000_000);
    expect(main.epochs).toBe(26);
    expect(main.info.aggregator).toBe("https://aggregator.walrus-mainnet.walrus.space");

    const test = resolveWalrusSettings({ arcNetwork: "testnet" });
    expect(test.network).toBe("testnet");
    expect(test.uploadRelay).toBe("https://upload-relay.testnet.walrus.space");
    expect(test.maxTipMist).toBe(10_000);
    expect(test.epochs).toBe(5);
  });

  it("WALRUS_EPOCHS overrides the storage period; the network and tip cap stay with CHAIN_ID", () => {
    const s = resolveWalrusSettings({ arcNetwork: "mainnet", WALRUS_EPOCHS: 3 });
    expect(s).toMatchObject({ network: "mainnet", uploadRelay: WALRUS_NETWORKS.mainnet.uploadRelay, epochs: 3, maxTipMist: 10_000_000 });
  });

  it("an empty relay setting means the network default, \"off\" means direct writes", () => {
    expect(resolveWalrusSettings({ arcNetwork: "mainnet", WALRUS_UPLOAD_RELAY: " " }).uploadRelay).toBe(WALRUS_NETWORKS.mainnet.uploadRelay);
    expect(resolveWalrusSettings({ arcNetwork: "mainnet", WALRUS_UPLOAD_RELAY: "off" }).uploadRelay).toBeUndefined();
    expect(resolveWalrusSettings({ arcNetwork: "mainnet", WALRUS_UPLOAD_RELAY: "https://relay.example.com" }).uploadRelay).toBe("https://relay.example.com");
  });

  it("refuses a relay that belongs to the other network", () => {
    // The mainnet service was created with the testnet service's variables, so a leftover testnet relay is the likely mistake.
    expect(() => resolveWalrusSettings({ arcNetwork: "mainnet", WALRUS_UPLOAD_RELAY: "https://upload-relay.testnet.walrus.space" })).toThrow(/testnet relay but proofs go to Walrus mainnet/);
    expect(() => resolveWalrusSettings({ arcNetwork: "testnet", WALRUS_UPLOAD_RELAY: "https://upload-relay.mainnet.walrus.space" })).toThrow(/mainnet relay/);
    expect(() => resolveWalrusSettings({ arcNetwork: "testnet", WALRUS_UPLOAD_RELAY: "https://upload-relay.testnet.walrus.space" })).not.toThrow();
  });

  it("links follow the row's network; rows from before the switch are testnet", () => {
    expect(rowNetwork(null)).toBe("testnet");
    expect(rowNetwork("testnet")).toBe("testnet");
    expect(rowNetwork("mainnet")).toBe("mainnet");
    expect(blobUrlOn("mainnet", "abc")).toBe("https://aggregator.walrus-mainnet.walrus.space/v1/blobs/abc");
    expect(blobUrlOn(rowNetwork(null), "abc")).toBe("https://aggregator.walrus-testnet.walrus.space/v1/blobs/abc");
    expect(suiscanObjectOn("mainnet", "0x1")).toBe("https://suiscan.xyz/mainnet/object/0x1");
  });
});

describe("cost of one proof", () => {
  // Live Walrus mainnet system object, 2026-12-12 (scripts/walrus-cost.ts): 1000 shards, 116,356 FROST/MiB/epoch
  // storage, 211,557 FROST/MiB write; relay tip 40 MIST/KiB of encoded size; reference gas price 100 MIST.
  const prices = { nShards: 1000, storagePricePerUnit: 116_356n, writePricePerUnit: 211_557n };

  // The oracle is @mysten/walrus itself: WalrusClient.storageCost is what the SDK charges when it registers a blob.
  // Only its system state read is replaced, with the same prices, so no network is touched.
  const sdk = new WalrusClient({ network: "mainnet", suiClient: new SuiGrpcClient({ network: "mainnet", baseUrl: "http://127.0.0.1:1" }) });
  Object.assign(sdk, {
    systemState: async () => ({ committee: { n_shards: prices.nShards }, storage_price_per_unit_size: prices.storagePricePerUnit.toString(), write_price_per_unit_size: prices.writePricePerUnit.toString() }),
  });

  it.each([1, 800, 4000, 400_000, 2_000_000])("WAL for a %i byte blob matches the SDK's storageCost", async (bytes) => {
    const sdkCost = await sdk.storageCost(bytes, 26);
    const c = proofCost({ bytes, epochs: 26, prices, gasMist: 0n });
    expect(c.storageFrost).toBe(sdkCost.storageCost);
    expect(c.writeFrost).toBe(sdkCost.writeCost);
    expect(c.walFrost).toBe(sdkCost.totalCost);
  });

  it("a 4 KB dossier for 26 epochs costs about 0.204 WAL and 0.012 SUI on mainnet", () => {
    const c = proofCost({ bytes: 4000, epochs: 26, prices, tip: { perKibMist: 40 }, gasMist: 3n * 3_100_000n });
    expect(Number(c.walFrost) / 1e9).toBeCloseTo(0.2039, 3);
    expect(Number(c.suiMist) / 1e9).toBeCloseTo(0.0119, 3);
  });

  it("a constant tip (testnet) is charged as is", () => {
    expect(proofCost({ bytes: 4000, epochs: 5, prices, tip: { constMist: 105 }, gasMist: 0n }).tipMist).toBe(105n);
    expect(proofCost({ bytes: 4000, epochs: 5, prices, gasMist: 0n }).tipMist).toBe(0n);
  });
});
