"use client";
import { Search } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { TextField } from "@/components/ui/fields";
import { lookupBooking } from "@/server/actions/public";

export function LookupForm({ reference }: { reference?: string }) {
  return (
    <ActionForm action={lookupBooking} className="grid gap-4">
      <TextField name="reference" label="Booking reference" placeholder="RBD-AB12CD34" defaultValue={reference} autoCapitalize="characters" required />
      <TextField name="email" label="Email used for the booking" type="email" autoComplete="email" required />
      <SubmitButton pendingText="Searching…" className="w-full">
        <Search /> Find my booking
      </SubmitButton>
    </ActionForm>
  );
}
