"use client";
import { Search } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { TextField } from "@/components/ui/fields";
import { lookupBooking } from "@/server/actions/public";

export function LookupForm({ reference }: { reference?: string }) {
  return (
    <ActionForm action={lookupBooking} className="grid gap-4">
      <TextField name="reference" label="Booking reference" placeholder="RBD-2026-000001" defaultValue={reference} autoCapitalize="characters" autoComplete="off" spellCheck={false} required />
      <TextField name="code" label="Verification code" placeholder="A1B2C-3D4E5" autoCapitalize="characters" autoComplete="off" spellCheck={false} hint="It's on your voucher and in your confirmation email." required />
      <SubmitButton pendingText="Searching" size="lg" className="w-full">
        <Search /> Find my booking
      </SubmitButton>
    </ActionForm>
  );
}
