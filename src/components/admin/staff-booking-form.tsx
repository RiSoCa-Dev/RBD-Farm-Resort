"use client";
import { useState } from "react";
import { CalendarPlus } from "lucide-react";
import { ReservationEditor } from "@/components/admin/reservation-editor";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { SelectField, TextAreaField, TextField } from "@/components/ui/fields";
import { EMPTY_DRAFT } from "@/lib/draft";
import { isBookable } from "@/lib/facilities";
import { PAYMENT_METHOD } from "@/lib/format";
import { createStaffBooking } from "@/server/actions/bookings";
import type { BookingCatalog } from "@/server/public-data";
import type { FacilityKind } from "@/types";

export function StaffBookingForm({ catalog, today, initial, idempotencyKey }: { catalog: BookingCatalog; today: string; initial: { facility?: string; date?: string }; idempotencyKey: string }) {
  const open = catalog.facilities.filter((f) => isBookable(f) && f.is_active);
  const [kind, setKind] = useState<FacilityKind | undefined>((open.find((f) => f.id === initial.facility) ?? open[0])?.kind);
  return (
    <ActionForm action={createStaffBooking} className="grid gap-8 xl:grid-cols-[1.2fr_1fr]">
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <ReservationEditor catalog={catalog} today={today} facilityId={initial.facility} initial={{ ...EMPTY_DRAFT, date: initial.date ?? today }} onFacilityChange={(f) => setKind(f?.kind)} />
      <div className="grid content-start gap-4">
        <TextField name="fullName" label="Guest's full name" autoComplete="off" required />
        <TextField name="mobile" label="Mobile number" type="tel" autoComplete="off" required />
        <TextField name="email" label="Email (optional)" type="email" autoComplete="off" hint="Needed only for email updates." />
        {kind === "event_area" ? (
          <>
            <TextField name="eventType" label="Type of event" placeholder="Birthday, reunion, seminar" />
            <TextAreaField name="setupRequirements" label="Setup needed" rows={2} />
          </>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField name="source" label="Booked through" defaultValue="walk_in">
            <option value="walk_in">Walk-in</option>
            <option value="phone">Phone or message</option>
            <option value="admin">Other</option>
          </SelectField>
          <SelectField name="paymentMethod" label="Will pay with" defaultValue="cash">
            {Object.entries(PAYMENT_METHOD).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </SelectField>
        </div>
        <TextAreaField name="specialRequests" label="Special requests" rows={2} />
        <TextAreaField name="internalNotes" label="Internal notes (staff only)" rows={2} />
        <SubmitButton variant="book" size="lg" pendingText="Creating"><CalendarPlus /> Create booking</SubmitButton>
      </div>
    </ActionForm>
  );
}
