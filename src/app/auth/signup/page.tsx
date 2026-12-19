"use client";
import Link from "next/link";
import { UserPlus } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { TextField } from "@/components/ui/fields";
import { FormMessage } from "@/components/ui/form";
import { signUp } from "@/server/actions/auth";

export default function SignupPage() {
  return (
    <>
      <h1 className="text-3xl font-semibold text-navy">Create your account</h1>
      <p className="mt-2 text-sm text-slate">Keep all your RBD Farms bookings in one place.</p>
      <ActionForm action={signUp} className="mt-8 space-y-4" resetOnSuccess>
        {(state) => (
          <>
            {state?.ok ? <FormMessage state={state} /> : null}
            <TextField name="fullName" label="Full name" autoComplete="name" required />
            <TextField name="email" label="Email" type="email" autoComplete="email" required />
            <TextField name="password" label="Password" type="password" autoComplete="new-password" hint="At least 10 characters with upper and lower case letters and a number." required />
            <SubmitButton className="w-full" size="lg" pendingText="Creating…">
              <UserPlus /> Create account
            </SubmitButton>
          </>
        )}
      </ActionForm>
      <p className="mt-6 text-center text-sm text-slate">
        Already registered? <Link href="/auth/login" className="font-medium text-royal hover:underline">Sign in</Link>
      </p>
    </>
  );
}
