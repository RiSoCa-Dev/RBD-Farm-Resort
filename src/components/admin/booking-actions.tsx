"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Ban, CalendarCheck2, CheckCheck, CircleCheck, Copy, DoorOpen, KeyRound, Pencil, ReceiptText, RotateCcw, ThumbsDown, UserX } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { SelectField, TextAreaField, TextField } from "@/components/ui/fields";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ReservationEditor } from "@/components/admin/reservation-editor";
import { fromSelection } from "@/lib/draft";
import { changeBookingStatus, reissueAccess, updateBooking } from "@/server/actions/bookings";
import { createRefund, recordPayment } from "@/server/actions/payments";
import { PAYMENT_KIND, PAYMENT_METHOD, peso } from "@/lib/format";
import type { BookingCatalog } from "@/server/public-data";
import type { Selection } from "@/types";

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
          <SubmitButton variant={variant === "danger-outline" ? "danger" : "primary"} pendingText="Saving">{label}</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

export function EditBookingDialog({
  booking,
  catalog,
  today,
  canDiscount,
}: {
  booking: {
    id: string;
    pool_id: string;
    status: string;
    booking_date: string;
    guests: number;
    selection: Partial<Selection> | null;
    event_type: string | null;
    setup_requirements: string | null;
    special_requests: string;
    internal_notes: string;
    discount: number;
  };
  catalog: BookingCatalog;
  today: string;
  canDiscount: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [reschedule, setReschedule] = useState(false);
  const isEvent = Boolean(booking.event_type) || catalog.facilities.find((f) => f.id === booking.pool_id)?.kind === "event_area";
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setReschedule(false);
      }}
      wide
      title="Edit booking"
      description="Changing the schedule or guests checks availability and works out the price again."
      trigger={
        <Button variant="outline" size="sm">
          <Pencil /> Edit
        </Button>
      }
    >
      <ActionForm action={updateBooking} onSuccess={() => { setOpen(false); setReschedule(false); }} className="grid gap-4 sm:grid-cols-2">
        <input type="hidden" name="bookingId" value={booking.id} />
        <input type="hidden" name="reschedule" value={reschedule ? "1" : ""} />
        {booking.status !== "checked_in" ? (
          reschedule ? (
            <div className="space-y-4 rounded-2xl bg-ivory/70 p-4 sm:col-span-2">
              <ReservationEditor editing={booking.id} catalog={catalog} today={today} facilityId={booking.pool_id} initial={fromSelection(booking.selection ?? { date: booking.booking_date, adults: booking.guests })} />
              <Button type="button" variant="ghost" size="sm" onClick={() => setReschedule(false)}>Keep the current schedule</Button>
            </div>
          ) : (
            <Button type="button" variant="outline" className="sm:col-span-2" onClick={() => setReschedule(true)}>
              <CalendarCheck2 /> Change schedule, guests or extras
            </Button>
          )
        ) : null}
        {isEvent ? (
          <>
            <TextField name="eventType" label="Type of event" defaultValue={booking.event_type ?? ""} />
            <TextAreaField name="setupRequirements" label="Setup needed" rows={2} defaultValue={booking.setup_requirements ?? ""} />
          </>
        ) : null}
        {canDiscount ? <TextField name="discount" label="Discount (₱)" inputMode="decimal" placeholder={booking.discount.toFixed(2)} hint="Leave blank to keep the calculated discount." /> : null}
        <TextField name="reason" label="Reason for change (logged)" />
        <TextAreaField name="specialRequests" label="Special requests" rows={2} defaultValue={booking.special_requests} className="sm:col-span-2" />
        <TextAreaField name="internalNotes" label="Internal notes" rows={3} defaultValue={booking.internal_notes} className="sm:col-span-2" />
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <SubmitButton pendingText="Saving">Save changes</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

/** For guests who lost their voucher or code. */
export function ReissueAccessDialog({ bookingId }: { bookingId: string }) {
  const [open, setOpen] = useState(false);
  const [access, setAccess] = useState<{ code: string; link: string } | null>(null);
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setAccess(null);
      }}
      title="New verification code"
      description={access ? "Give these to the guest now. They are shown only once." : "Use this if the guest lost their code. The old code and voucher link stop working. Their QR code stays the same."}
      trigger={
        <Button variant="outline" size="sm">
          <KeyRound /> New code
        </Button>
      }
    >
      {access ? (
        <div className="space-y-4">
          <p className="rounded-xl bg-ivory p-4 text-center font-mono text-2xl font-semibold tracking-wider text-forest">{access.code}</p>
          <p className="break-all rounded-xl border border-line p-3 text-sm text-slate">{access.link}</p>
          <Button className="w-full" onClick={() => navigator.clipboard.writeText(access.link).then(() => toast.success("Link copied."), () => toast.error("Couldn't copy. Select the link instead."))}>
            <Copy /> Copy link
          </Button>
        </div>
      ) : (
        <ActionForm action={reissueAccess} successToast={false} onSuccess={(s) => setAccess(s.data as { code: string; link: string })} className="flex justify-end gap-2">
          <input type="hidden" name="bookingId" value={bookingId} />
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <SubmitButton pendingText="Creating">Create new code</SubmitButton>
        </ActionForm>
      )}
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
          <SubmitButton pendingText="Recording">Record payment</SubmitButton>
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
      description={`Up to ${peso(netPaid)} can be refunded.${feeRefundable ? "" : " Note: the deposit is set as non-refundable in your policy."}`}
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
          <SubmitButton variant="danger" pendingText="Saving">Record refund</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}
