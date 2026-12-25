import { createHmac, timingSafeEqual } from "node:crypto";
import { centavosToDecimal } from "../../lib/money.ts";
import type { PaymentMethod } from "@/types";
import type { PaymentProvider } from "./provider.ts";

const MAX_AGE_SECONDS = 300;

/** Header format: t=<timestamp>,te=<test signature>,li=<live signature>. Signed text: "<timestamp>.<raw body>". */
export function verifyPaymongoSignature(rawBody: string, header: string | null, secret: string, live: boolean, now = Date.now()): boolean {
  const parts = Object.fromEntries((header ?? "").split(",").map((p) => [p.slice(0, p.indexOf("=")).trim(), p.slice(p.indexOf("=") + 1).trim()]));
  const given = live ? parts.li : parts.te;
  if (!parts.t || !given || !/^[0-9a-f]{64}$/i.test(given)) return false;
  if (!(Math.abs(now / 1000 - Number(parts.t)) <= MAX_AGE_SECONDS)) return false;
  const expected = createHmac("sha256", secret).update(`${parts.t}.${rawBody}`).digest();
  return timingSafeEqual(expected, Buffer.from(given, "hex"));
}

const METHODS: Record<string, PaymentMethod> = { gcash: "gcash", paymaya: "maya" };

interface PaymongoEvent {
  data?: {
    id?: string;
    attributes?: {
      type?: string;
      data?: { attributes?: { reference_number?: string | null; payments?: { id?: string; attributes?: { amount?: number; currency?: string; status?: string; source?: { type?: string } } }[] } };
    };
  };
}

/**
 * PayMongo Checkout. Off until PAYMONGO_WEBHOOK_SECRET is set. PAYMONGO_LIVE
 * must be "true" for live payments, so test events can never confirm a real booking.
 */
export const paymongo: PaymentProvider = {
  id: "paymongo",
  configured: () => Boolean(process.env.PAYMONGO_WEBHOOK_SECRET),
  verify: (rawBody, headers) =>
    verifyPaymongoSignature(rawBody, headers.get("paymongo-signature"), process.env.PAYMONGO_WEBHOOK_SECRET ?? "", process.env.PAYMONGO_LIVE === "true"),
  parse(rawBody) {
    const event = (JSON.parse(rawBody) as PaymongoEvent).data;
    const session = event?.attributes?.data?.attributes;
    const payment = session?.payments?.find((p) => p.attributes?.status === "paid");
    const amount = payment?.attributes?.amount;
    if (event?.attributes?.type !== "checkout_session.payment.paid" || !event.id || !payment?.id || payment.attributes?.currency !== "PHP" || !Number.isInteger(amount)) return null;
    return {
      eventId: event.id,
      eventType: event.attributes.type,
      reference: session?.reference_number ?? null,
      amount: centavosToDecimal(amount as number),
      method: METHODS[payment.attributes.source?.type ?? ""] ?? "other",
      externalReference: payment.id,
    };
  },
};
