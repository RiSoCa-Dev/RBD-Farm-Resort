"use client";
import { useState } from "react";
import { Ban, CalendarCheck2, CheckCheck, CircleCheck, DoorOpen, Pencil, ReceiptText, RotateCcw, ThumbsDown, UserX } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { SelectField, TextAreaField, TextField } from "@/components/ui/fields";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { changeBookingStatus, updateBooking } from "@/server/actions/bookings";
import { createRefund, recordPayment } from "@/server/actions/payments";
import { PAYMENT_KIND, PAYMENT_METHOD, peso } from "@/lib/format";
import type { BookingPeriod, Pool } from "@/types";

export const ICON = { confirmed: CircleCheck, awaiting_payment: CalendarCheck2, rejected: ThumbsDown, cancelled: Ban, checked_in: DoorOpen, completed: CheckCheck, no_show: UserX };

export function StatusAction({
  bookingId,
  to,
  label,
  variant = "outline",
  description,
  reasonLabel,
  reasonRequired = false,
}: {
  bookingId: string;
  to: keyof typeof ICON;
  label: string;
  variant?: ButtonProps["variant"];
  description: string;
  reasonLabel?: string;
  reasonRequired?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const Icon = ICON[to];
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title={label}
      description={description}
      trigger={
        <Button variant={variant} size="sm">
          <Icon /> {label}
        </Button>
      }
    >
      <ActionForm action={changeBookingStatus} onSuccess={() => setOpen(false)} className="space-y-4">
        <input type="hidden" name="bookingId" value={bookingId} />
        <input type="hidden" name="status" value={to} />
        {reasonLabel ? <TextAreaField name="reason" label={reasonLabel} rows={3} required={reasonRequired} /> : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Close</Button>
          <SubmitButton variant={variant === "danger-outline" ? "danger" : "primary"} pendingText="Saving…">{label}</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

export function EditBookingDialog({
  booking,
  pools,
  periods,
  canDiscount,
}: {
  booking: { id: string; pool_id: string; period_id: string; booking_date: string; guests: number; special_requests: string; internal_notes: string; discount: number };
  pools: Pool[];
  periods: BookingPeriod[];
  canDiscount: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      wide
      title="Edit reservation"
      description="Changing the pool, date or period re-checks availability and re-quotes the price."
      trigger={
        <Button variant="outline" size="sm">
          <Pencil /> Edit
        </Button>
      }
    >
      <ActionForm action={updateBooking} onSuccess={() => setOpen(false)} className="grid gap-4 sm:grid-cols-2">
        <input type="hidden" name="bookingId" value={booking.id} />
        <SelectField name="poolId" label="Pool" defaultValue={booking.pool_id}>
          {pools.filter((p) => p.is_active && !p.is_archived).map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </SelectField>
        <TextField name="date" label="Date" type="date" defaultValue={booking.booking_date} />
        <SelectField name="periodId" label="Period" defaultValue={booking.period_id}>
          {periods.map((p) => (
            <option key={p.id} value={p.id} disabled={!p.is_active && p.id !== booking.period_id}>{p.name}</option>
          ))}
        </SelectField>
        <TextField name="guests" label="Guests" type="number" min={1} defaultValue={booking.guests} />
        {canDiscount ? (
          <TextField name="discount" label="Discount (₱)" inputMode="decimal" defaultValue={booking.discount.toFixed(2)} />
        ) : (
          <input type="hidden" name="discount" value={booking.discount.toFixed(2)} />
        )}
        <TextField name="reason" label="Reason for change (logged)" />
        <TextAreaField name="specialRequests" label="Special requests" rows={2} defaultValue={booking.special_requests} className="sm:col-span-2" />
        <TextAreaField name="internalNotes" label="Internal notes" rows={3} defaultValue={booking.internal_notes} className="sm:col-span-2" />
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <SubmitButton pendingText="Saving…">Save changes</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

export function RecordPaymentDialog({ bookingId, balance, canVerify }: { bookingId: string; balance: number; canVerify: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title="Record a payment"
      description={canVerify ? "Payments you record are marked verified and a receipt is issued." : "Your payment will be sent to a cashier for verification."}
      trigger={
        <Button size="sm" variant="primary" disabled={balance <= 0}>
          <ReceiptText /> Record payment
        </Button>
      }
    >
      <ActionForm action={recordPayment} onSuccess={() => setOpen(false)} className="grid gap-4 sm:grid-cols-2">
        <input type="hidden" name="bookingId" value={bookingId} />
        <TextField name="amount" label="Amount (₱)" inputMode="decimal" defaultValue={balance.toFixed(2)} hint={`Remaining: ${peso(balance)}`} />
        <SelectField name="method" label="Method" defaultValue="cash">
          {Object.entries(PAYMENT_METHOD).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </SelectField>
        <SelectField name="kind" label="Payment type" defaultValue="balance">
          {Object.entries(PAYMENT_KIND).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </SelectField>
        <TextField name="externalReference" label="Reference no. (GCash/bank)" />
        <TextAreaField name="notes" label="Notes" rows={2} className="sm:col-span-2" />
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <SubmitButton pendingText="Recording…">Record payment</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

export function RefundDialog({ bookingId, netPaid, payments, feeRefundable }: { bookingId: string; netPaid: number; payments: { id: string; label: string }[]; feeRefundable: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title="Record a refund"
      description={`Up to ${peso(netPaid)} can be refunded.${feeRefundable ? "" : " Note: the reservation fee is set as non-refundable in your policy."}`}
      trigger={
        <Button size="sm" variant="outline" disabled={netPaid <= 0}>
          <RotateCcw /> Refund
        </Button>
      }
    >
      <ActionForm action={createRefund} onSuccess={() => setOpen(false)} className="grid gap-4 sm:grid-cols-2">
        <input type="hidden" name="bookingId" value={bookingId} />
        <TextField name="amount" label="Refund amount (₱)" inputMode="decimal" />
        <SelectField name="method" label="Refunded via" defaultValue="cash">
          {Object.entries(PAYMENT_METHOD).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </SelectField>
        <SelectField name="paymentId" label="Original payment (optional)" defaultValue="" className="sm:col-span-2">
          <option value="">Not linked</option>
          {payments.map((p) => (
            <option key={p.id} value={p.id}>{p.label}</option>
          ))}
        </SelectField>
        <TextField name="externalReference" label="Reference no." />
        <TextAreaField name="reason" label="Reason" rows={2} required className="sm:col-span-2" />
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <SubmitButton variant="danger" pendingText="Saving…">Record refund</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}
