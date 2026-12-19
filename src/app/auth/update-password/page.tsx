"use client";
import Link from "next/link";
import { KeyRound } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { TextField } from "@/components/ui/fields";
import { FormMessage } from "@/components/ui/form";
import { updatePassword } from "@/server/actions/auth";

export default function UpdatePasswordPage() {
  return (
    <>
      <h1 className="text-3xl font-semibold text-navy">Choose a new password</h1>
      <ActionForm action={updatePassword} className="mt-8 space-y-4" resetOnSuccess>
        {(state) => (
          <>
            {state?.ok ? (
              <>
                <FormMessage state={state} />
                <Link href="/auth/login" className="block text-center text-sm font-medium text-royal hover:underline">Continue</Link>
              </>
            ) : null}
            <TextField name="password" label="New password" type="password" autoComplete="new-password" required hint="At least 10 characters with upper and lower case letters and a number." />
            <TextField name="confirm" label="Confirm password" type="password" autoComplete="new-password" required />
            <SubmitButton className="w-full" size="lg" pendingText="Saving…">
              <KeyRound /> Update password
            </SubmitButton>
          </>
        )}
      </ActionForm>
    </>
  );
}
