"use client";
import { saveBookingSettings, saveGcashSettings } from "@/server/actions/settings";
import { ActionForm, SubmitButton, useFieldError } from "@/components/ui/action-form";
import { SelectField, TextField } from "@/components/ui/fields";
import { Checkbox } from "@/components/ui/form";

export interface BookingSettingsValue {
  mode: string;
  reservationFee: number;
  feeRefundable: boolean;
  holdHours: number;
  minNoticeHours: number;
  maxAdvanceDays: number;
  methods: string[];
  allowFullPayment: boolean;
  allowCustomerCancellation: boolean;
  cancellationCutoffHours: number;
  autoConfirm: boolean;
  notifyEmail: string;
}

function MethodsError() {
  const error = useFieldError("methods");
  return error ? <p className="text-sm text-danger sm:col-span-2">{error}</p> : null;
}

function Toggle({ name, label, hint, defaultChecked }: { name: string; label: string; hint: string; defaultChecked: boolean }) {
  return (
    <label className="flex items-start gap-3 rounded-xl border border-line p-3 text-sm">
      <Checkbox name={name} defaultChecked={defaultChecked} className="mt-0.5" />
      <span><strong className="text-navy">{label}</strong><span className="block text-slate">{hint}</span></span>
    </label>
  );
}

export function BookingSettingsForm({ value }: { value: BookingSettingsValue }) {
  return (
    <ActionForm action={saveBookingSettings} className="grid gap-4 sm:grid-cols-2">
      <SelectField name="mode" label="Booking mode" defaultValue={value.mode} hint="Which booking periods customers can choose online.">
        <option value="whole_day">Whole day only</option>
        <option value="time_slot">Time slots only</option>
        <option value="both">Whole day and time slots</option>
      </SelectField>
      <TextField name="reservationFee" label="Reservation fee (₱)" inputMode="decimal" defaultValue={value.reservationFee.toFixed(2)} hint="Deducted from the total. Historical value ₱1,000 — please confirm." />
      <TextField name="holdHours" label="Payment window (hours)" type="number" min={1} max={168} defaultValue={value.holdHours} hint="Unpaid online reservations are released after this." />
      <TextField name="minNoticeHours" label="Minimum notice (hours)" type="number" min={0} defaultValue={value.minNoticeHours} />
      <TextField name="maxAdvanceDays" label="Book up to (days ahead)" type="number" min={1} defaultValue={value.maxAdvanceDays} />
      <TextField name="cancellationCutoffHours" label="Online cancellation closes (hours before)" type="number" min={0} defaultValue={value.cancellationCutoffHours} />
      <fieldset className="sm:col-span-2">
        <legend className="mb-2 text-sm font-semibold text-navy">Payment methods offered</legend>
        <div className="flex flex-wrap gap-5 text-sm">
          {[
            ["gcash", "GCash"],
            ["cash", "Cash at the resort"],
            ["bank_transfer", "Bank transfer"],
          ].map(([k, l]) => (
            <label key={k} className="flex items-center gap-2"><Checkbox name="methods" value={k} defaultChecked={value.methods.includes(k)} /> {l}</label>
          ))}
        </div>
      </fieldset>
      <MethodsError />
      <Toggle name="feeRefundable" label="Reservation fee is refundable" hint="Shown in policies and used as a warning when recording refunds." defaultChecked={value.feeRefundable} />
      <Toggle name="allowFullPayment" label="Allow paying in full online" hint="Customers can pay the whole amount instead of only the fee." defaultChecked={value.allowFullPayment} />
      <Toggle name="allowCustomerCancellation" label="Customers can cancel online" hint="Unpaid bookings cancel at once; paid ones become a request for staff." defaultChecked={value.allowCustomerCancellation} />
      <Toggle name="autoConfirm" label="Confirm automatically after verification" hint="When staff verify the reservation fee, the booking is confirmed." defaultChecked={value.autoConfirm} />
      <TextField name="notifyEmail" label="Staff alert email (optional)" type="email" defaultValue={value.notifyEmail} hint="Receives new-booking emails once email sending is configured." className="sm:col-span-2" />
      <div className="flex justify-end sm:col-span-2">
        <SubmitButton pendingText="Saving…">Save booking settings</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function GcashForm({ value }: { value: { account_name: string; account_number: string; qr_image_url: string | null } }) {
  return (
    <ActionForm action={saveGcashSettings} className="grid gap-4 sm:grid-cols-2">
      <TextField name="accountName" label="GCash account name" defaultValue={value.account_name} />
      <TextField name="accountNumber" label="GCash number" defaultValue={value.account_number} inputMode="tel" />
      <TextField name="qr" label={value.qr_image_url ? "Replace QR code" : "QR code image (optional)"} type="file" accept="image/png,image/jpeg,image/webp" className="sm:col-span-2" />
      {value.qr_image_url ? (
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><Checkbox name="removeQr" /> Remove the current QR code</label>
      ) : null}
      <p className="text-xs text-slate sm:col-span-2">
        Customers see these details only after they reserve. Double-check them: payments sent to a wrong number cannot be recovered by the system.
      </p>
      <div className="flex justify-end sm:col-span-2">
        <SubmitButton pendingText="Saving…">Save GCash details</SubmitButton>
      </div>
    </ActionForm>
  );
}
