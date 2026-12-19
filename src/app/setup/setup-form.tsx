"use client";
import { ShieldCheck } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { TextField } from "@/components/ui/fields";
import { createFirstAdmin } from "@/server/actions/setup";

export function SetupForm() {
  return (
    <ActionForm action={createFirstAdmin} className="space-y-4">
      <TextField name="token" label="Setup token" type="password" autoComplete="off" required />
      <TextField name="fullName" label="Your full name" autoComplete="name" required />
      <TextField name="email" label="Email" type="email" autoComplete="email" required />
      <TextField name="password" label="Password" type="password" autoComplete="new-password" required hint="At least 10 characters with upper and lower case letters and a number." />
      <SubmitButton className="w-full" size="lg" pendingText="Creating…">
        <ShieldCheck /> Create administrator
      </SubmitButton>
    </ActionForm>
  );
}
