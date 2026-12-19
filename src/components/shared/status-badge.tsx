import { Badge } from "@/components/ui/card";
import { BOOKING_STATUS, PAYMENT_STATE, PAYMENT_STATUS } from "@/lib/format";
import type { BookingStatus, PaymentState, PaymentStatus } from "@/types";

export function BookingStatusBadge({ status }: { status: BookingStatus }) {
  const s = BOOKING_STATUS[status];
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const s = PAYMENT_STATUS[status];
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

export function PaymentStateBadge({ state }: { state: PaymentState }) {
  const s = PAYMENT_STATE[state];
  return <Badge tone={s.tone}>{s.label}</Badge>;
}
