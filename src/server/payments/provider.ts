import type { PaymentMethod } from "@/types";

/** A confirmed payment reported by an online payment gateway. */
export interface GatewayPayment {
  eventId: string;
  eventType: string;
  /** The booking reference sent when the checkout was created. */
  reference: string | null;
  /** Pesos, as a decimal string. */
  amount: string;
  method: PaymentMethod;
  externalReference: string;
}

/**
 * One online payment gateway. Manual GCash, Maya and bank transfers don't use
 * this: staff check those by hand. Nothing here can mark a booking as paid
 * without a signed message from the gateway.
 */
export interface PaymentProvider {
  id: string;
  configured(): boolean;
  /** Checks the signature on the raw body. False means the message must be ignored. */
  verify(rawBody: string, headers: Headers): boolean;
  /** The payment in a verified message, or null for events we don't use. */
  parse(rawBody: string): GatewayPayment | null;
}
