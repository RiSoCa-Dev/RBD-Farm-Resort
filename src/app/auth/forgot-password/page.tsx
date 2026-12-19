"use client";
import Link from "next/link";
import { Mail } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { TextField } from "@/components/ui/fields";
import { FormMessage } from "@/components/ui/form";
import { requestPasswordReset } from "@/server/actions/auth";

export default function ForgotPasswordPage() {
  return (
    <>
      <h1 className="text-3xl font-semibold text-navy">Reset your password</h1>
      <p className="mt-2 text-sm text-slate">We&apos;ll email you a secure link to choose a new password.</p>
      <ActionForm action={requestPasswordReset} className="mt-8 space-y-4">
        {(state) => (
          <>
            {state?.ok ? <FormMessage state={state} /> : null}
            <TextField name="email" label="Email" type="email" autoComplete="email" required />
            <SubmitButton className="w-full" size="lg" pendingText="Sending…">
              <Mail /> Send reset link
            </SubmitButton>
          </>
        )}
      </ActionForm>
      <p className="mt-6 text-center text-sm">
        <Link href="/auth/login" className="font-medium text-royal hover:underline">Back to sign in</Link>
      </p>
    </>
  );
}
