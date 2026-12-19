"use client";
import { LogIn } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { TextField } from "@/components/ui/fields";
import { signIn } from "@/server/actions/auth";

export function LoginForm({ next }: { next: string }) {
  return (
    <ActionForm action={signIn} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <TextField name="email" label="Email" type="email" autoComplete="email" required />
      <TextField name="password" label="Password" type="password" autoComplete="current-password" required />
      <SubmitButton className="w-full" size="lg" pendingText="Signing in…">
        <LogIn /> Sign in
      </SubmitButton>
    </ActionForm>
  );
}
