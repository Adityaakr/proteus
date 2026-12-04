import { z } from "zod";

/** Zod schemas for API payloads shared by server and web. Money crosses the wire as decimal strings or micro strings. */

export const MicroString = z.string().regex(/^\d+$/, "integer micro-USDC string");
export const AddressSchema = z.string().regex(/^0x[0-9a-fA-F]{40}$/);
export const HexSchema = z.string().regex(/^0x[0-9a-fA-F]*$/);

export const NetworkLabel = z.enum(["sandbox", "testnet", "mainnet", "illustrative"]);
export type NetworkLabel = z.infer<typeof NetworkLabel>;

export const StartNegotiationBody = z.object({
  sellerSlug: z.string().min(1),
  productSlug: z.string().min(1),
  buyerAddress: AddressSchema.optional(),
  /** Optional buyer-agent mandate, micro-USDC cap. */
  mandateCap: MicroString.optional(),
  /** Started from a seller's store page: "open" greets for the whole store, "continue" picks up a store conversation. */
  store: z.enum(["open", "continue"]).optional(),
  /** The currency the buyer reads prices in; the agent quotes in it. Default: the seller's display currency. */
  currency: z.enum(["USD", "INR"]).optional(),
});

export const MessageBody = z.object({
  content: z.string().min(1).max(4000),
  /** The buyer switched currency: this reply and later ones quote in it. */
  currency: z.enum(["USD", "INR"]).optional(),
});

/** A rupee amount: digits with up to two decimals ("45000", "1299.50"). */
export const InrString = z.string().regex(/^\d{1,12}(\.\d{1,2})?$/, "rupee amount, up to two decimals");

export const ConsultBody = z.object({
  content: z.string().min(1).max(4000),
  /** The product the conversation is on, if any; an open question then leaves it out of the recommendation. */
  current: z.string().min(1).max(200).optional(),
});

export const CounterBody = z.object({
  candidateId: z.string().min(1),
  targetTotal: MicroString.optional(),
  /** Or the total in rupees; converted at the seller's rate (rounded up to the cent) and kept as the offer's rupee total. */
  targetTotalInr: InrString.optional(),
  targetUnits: z.string().regex(/^\d+$/).optional(),
  currency: z.enum(["USD", "INR"]).optional(),
});

export const AcceptBody = z.object({
  buyerAddress: AddressSchema,
  /** Buyer's EIP-712 signature over Terms. */
  buyerSignature: HexSchema,
});

export const UsageAckBody = z.object({
  /** Buyer's EIP-712 signature over Acceptance. */
  buyerSignature: HexSchema,
  cumulativeUnits: z.string().regex(/^\d+$/),
  cumulativeAmount: MicroString,
  receiptsRoot: HexSchema,
  nonce: z.string().regex(/^\d+$/),
  expiry: z.string().regex(/^\d+$/),
});

export const ServiceExecuteBody = z.object({
  /** Canonical client request id; retries with the same id never double-charge. */
  requestId: z.string().min(8).max(128),
  /** Free-form per product: the seller's request spec defines the keys. `question` stays for the first-party adapters. */
  input: z.object({ orderId: z.string().optional(), email: z.string().optional(), question: z.string().max(4000).optional() }).catchall(z.unknown()),
});

export const ApprovalDecisionBody = z.object({
  decision: z.enum(["approve", "decline"]),
  reason: z.string().max(500).optional(),
  /** Owner wallet signature over the decision digest. */
  ownerSignature: HexSchema.optional(),
});

export const PolicyUpdateBody = z.object({
  minMarginBps: z.number().int().min(0).max(10000).optional(),
  maxDiscountBps: z.number().int().min(0).max(10000).optional(),
  approvalThreshold: MicroString.optional(),
  prepaidMinimum: MicroString.optional(),
  availableCapacityUnits: z.string().regex(/^\d+$/).optional(),
  quoteTtlSeconds: z.number().int().min(60).max(7 * 86400).optional(),
  /**
   * How the agent negotiates inside these limits (see NegotiationStyle in concession.ts). Each field is optional and
   * keeps its current value when omitted; null resets the whole object to the defaults.
   */
  negotiation: z
    .object({
      acceptWithinBps: z.number().int().min(0).max(2000).optional(),
      smallOrderTotal: MicroString.optional(),
      uncommittedShareBps: z.number().int().min(0).max(10000).optional(),
      stepBps: z.number().int().min(1000).max(9000).optional(),
      minMoveBps: z.number().int().min(0).max(2000).optional(),
      closeWithinBps: z.number().int().min(0).max(1000).optional(),
      stallRounds: z.number().int().min(1).max(10).optional(),
      maxRounds: z.number().int().min(2).max(30).optional(),
      offerTtlSeconds: z.number().int().min(300).max(30 * 86400).optional(),
    })
    .strict()
    .nullable()
    .optional(),
});

export const CostUpdateBody = z.object({
  variableCostPerUnit: MicroString,
  directCostPerDeal: MicroString.optional(),
  txCostBps: z.number().int().min(0).max(10000).optional(),
  /** Lowest price per unit (micro-USDC). Omitted keeps the current floor; null removes it. */
  floorUnitPrice: MicroString.nullable().optional(),
  /** Lowest price per unit in rupees ("850"), checked at the seller's current rate. Omitted keeps it; null removes it. */
  floorUnitPriceInr: InrString.nullable().optional(),
});

export type StartNegotiationBody = z.infer<typeof StartNegotiationBody>;
export type MessageBody = z.infer<typeof MessageBody>;
export type CounterBody = z.infer<typeof CounterBody>;
export type AcceptBody = z.infer<typeof AcceptBody>;
export type UsageAckBody = z.infer<typeof UsageAckBody>;
export type ServiceExecuteBody = z.infer<typeof ServiceExecuteBody>;
export type ApprovalDecisionBody = z.infer<typeof ApprovalDecisionBody>;
export type PolicyUpdateBody = z.infer<typeof PolicyUpdateBody>;
export type CostUpdateBody = z.infer<typeof CostUpdateBody>;
