// Check a Proteus AI deal proof without Proteus: only a Walrus aggregator and Arc testnet's public RPC.
//   npm i viem && node walrus-check.mjs [blobId]
// Fetches the deal dossier from Walrus, takes the buyer wallet (redacted in the blob) from the DealFunded event of the
// funding transaction on Arc, recomputes the EIP-712 terms hash and recovers the seller's signature over those terms.
import { createPublicClient, decodeEventLog, hashTypedData, http, isAddressEqual, parseAbiItem, recoverTypedDataAddress } from "viem";

const BLOB = process.argv[2] ?? "xvNftWHLjRNmQDkaP80XRdCX7cOJmiVGoUBxfrNb2qw";
const AGGREGATOR = "https://aggregator.walrus-testnet.walrus.space";
const arc = createPublicClient({ transport: http("https://rpc.testnet.arc.io") });
const DealFunded = parseAbiItem("event DealFunded(uint256 indexed dealId, address indexed buyer, address indexed seller, address payee, uint256 deposit, bytes32 termsHash, uint64 end, uint64 grace)");
const FIELDS = [["dealId", "uint256"], ["buyer", "address"], ["seller", "address"], ["payee", "address"], ["usdc", "address"], ["productId", "bytes32"], ["unitNum", "uint256"], ["unitDen", "uint256"], ["maxUnits", "uint256"], ["prepaid", "uint256"], ["start", "uint64"], ["end", "uint64"], ["grace", "uint64"], ["publicTermsHash", "bytes32"], ["nonce", "uint256"], ["expiry", "uint64"]];
const TERMS_TYPES = { Terms: FIELDS.map(([name, type]) => ({ name, type })) };
const toBigInts = (t) => Object.fromEntries(FIELDS.map(([name, type]) => [name, type.startsWith("uint") ? BigInt(t[name]) : t[name]]));

const blob = await (await fetch(`${AGGREGATOR}/v1/blobs/${BLOB}`)).json();
const receipt = await arc.getTransactionReceipt({ hash: blob.escrow.fundingTx });
const log = receipt.logs.find((l) => l.address.toLowerCase() === blob.escrow.contract.toLowerCase());
const { args } = decodeEventLog({ abi: [DealFunded], data: log.data, topics: log.topics });

const message = { ...toBigInts(blob.terms), buyer: args.buyer };
const domain = { name: "ProteusDealEscrow", version: "1", chainId: blob.network.arcChainId, verifyingContract: blob.escrow.contract };
const hash = hashTypedData({ domain, types: TERMS_TYPES, primaryType: "Terms", message });
const signer = await recoverTypedDataAddress({ domain, types: TERMS_TYPES, primaryType: "Terms", message, signature: blob.signatures.seller });

console.log({
  arcTxStatus: receipt.status,
  dealFundedTermsHash: args.termsHash,
  blobTermsHash: blob.termsHash,
  recomputedTermsHash: hash,
  hashMatches: hash === blob.termsHash.toLowerCase() && hash === args.termsHash.toLowerCase(),
  sellerSignerRecovered: signer,
  signatureValid: isAddressEqual(signer, blob.signatures.sellerSigner),
});
