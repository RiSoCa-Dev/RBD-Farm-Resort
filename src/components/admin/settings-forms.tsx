"use client";
import { saveBookingSettings, savePayAccount } from "@/server/actions/settings";
import { ActionForm, SubmitButton, useFieldError } from "@/components/ui/action-form";
import { TextAreaField, TextField } from "@/components/ui/fields";
import { ResortImage } from "@/components/shared/resort-image";
import { Checkbox } from "@/components/ui/form";

export interface BookingSettingsValue {
  depositPercent: number;
  cashHoldHours: number;
  paymentNote: string;
  provisionalRates: boolean;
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
      <span><strong className="text-forest">{label}</strong><span className="block text-slate">{hint}</span></span>
    </label>
  );
}

export function BookingSettingsForm({ value }: { value: BookingSettingsValue }) {
  return (
    <ActionForm action={saveBookingSettings} className="grid gap-4 sm:grid-cols-2">
      <TextField name="depositPercent" label="Deposit (%)" type="number" min={0} max={100} step="any" defaultValue={value.depositPercent} hint="Part of the total guests pay to reserve. A facility can have its own." />
      <TextField name="holdHours" label="Payment window (hours)" type="number" min={1} max={168} defaultValue={value.holdHours} hint="Unpaid bookings are released after this." />
      <TextField name="cashHoldHours" label="Pay-at-resort window (hours)" type="number" min={1} max={168} defaultValue={value.cashHoldHours} hint="Cash requests are released if staff don't confirm in time." />
      <TextField name="minNoticeHours" label="Minimum notice (hours)" type="number" min={0} defaultValue={value.minNoticeHours} />
      <TextField name="maxAdvanceDays" label="Book up to (days ahead)" type="number" min={1} defaultValue={value.maxAdvanceDays} />
      <TextField name="cancellationCutoffHours" label="Online cancellation closes (hours before)" type="number" min={0} defaultValue={value.cancellationCutoffHours} />
      <fieldset className="sm:col-span-2">
        <legend className="mb-2 text-sm font-semibold text-forest">Payment methods offered</legend>
        <div className="flex flex-wrap gap-5 text-sm">
          {[
            ["gcash", "GCash"],
            ["maya", "Maya"],
            ["bank_transfer", "Bank transfer"],
            ["cash", "Cash at the resort"],
          ].map(([k, l]) => (
            <label key={k} className="flex items-center gap-2"><Checkbox name="methods" value={k} defaultChecked={value.methods.includes(k)} /> {l}</label>
          ))}
        </div>
      </fieldset>
      <MethodsError />
      <Toggle name="feeRefundable" label="Deposit is refundable" hint="Shown in policies and used as a warning when recording refunds." defaultChecked={value.feeRefundable} />
      <Toggle name="allowFullPayment" label="Allow paying in full online" hint="Customers can pay the whole amount instead of only the deposit." defaultChecked={value.allowFullPayment} />
      <Toggle name="allowCustomerCancellation" label="Customers can cancel online" hint="Unpaid bookings cancel at once; paid ones become a request for staff." defaultChecked={value.allowCustomerCancellation} />
      <Toggle name="autoConfirm" label="Confirm automatically after verification" hint="When staff verify the deposit, the booking is confirmed." defaultChecked={value.autoConfirm} />
      <Toggle name="provisionalRates" label="Show rates as provisional" hint="Adds a note that prices are not final. Turn off once you confirm every price." defaultChecked={value.provisionalRates} />
      <TextAreaField name="paymentNote" label="Payment instructions (optional)" rows={2} defaultValue={value.paymentNote} hint="Shown to guests on the payment step." className="sm:col-span-2" />
      <TextField name="notifyEmail" label="Staff alert email (optional)" type="email" defaultValue={value.notifyEmail} hint="Receives new-booking emails once email sending is configured." className="sm:col-span-2" />
      <div className="flex justify-end sm:col-span-2">
        <SubmitButton pendingText="Saving">Save booking settings</SubmitButton>
      </div>
    </ActionForm>
  );
}

export interface AccountValue {
  bank_name?: string;
  account_name: string;
  account_number: string;
  qr_image_url: string | null;
}

export function AccountForm({ method, value }: { method: "gcash" | "maya" | "bank_transfer"; value: AccountValue }) {
  const bank = method === "bank_transfer";
  return (
    <ActionForm action={savePayAccount} className="grid gap-4 sm:grid-cols-2">
      <input type="hidden" name="method" value={method} />
      {bank ? <TextField name="bankName" id={`${method}-bank`} label="Bank" defaultValue={value.bank_name} className="sm:col-span-2" /> : null}
      <TextField name="accountName" id={`${method}-name`} label="Account name" defaultValue={value.account_name} />
      <TextField name="accountNumber" id={`${method}-number`} label={bank ? "Account number" : "Mobile number"} defaultValue={value.account_number} inputMode="tel" />
      <TextField name="qr" id={`${method}-qr`} label={value.qr_image_url ? "Replace QR code" : "QR code image (optional)"} type="file" accept="image/png,image/jpeg,image/webp" className="sm:col-span-2" />
      {value.qr_image_url ? (
        <div className="flex items-center gap-4 sm:col-span-2">
          <ResortImage src={value.qr_image_url} alt="Current QR code" width={88} height={88} className="size-22 rounded-lg border border-line object-contain" />
          <label className="flex min-h-10 items-center gap-2 text-sm"><Checkbox name="removeQr" /> Remove this QR code</label>
        </div>
      ) : null}
      <p className="text-sm text-slate sm:col-span-2">Guests send money to this account, so check every digit. Leave it blank to turn the method off.</p>
      <div className="flex justify-end sm:col-span-2">
        <SubmitButton pendingText="Saving">Save account</SubmitButton>
      </div>
    </ActionForm>
  );
}
