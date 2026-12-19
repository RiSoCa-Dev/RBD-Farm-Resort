"use client";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { TextAreaField, TextField } from "@/components/ui/fields";
import { submitContact } from "@/server/actions/public";
import { Send } from "lucide-react";

export function ContactForm() {
  return (
    <ActionForm action={submitContact} resetOnSuccess className="grid gap-4 sm:grid-cols-2">
      {(state) => (
        <>
          {state?.ok ? (
            <p role="status" className="rounded-xl bg-success-50 px-4 py-3 text-sm font-medium text-success sm:col-span-2">
              {state.message}
            </p>
          ) : null}
          <TextField name="fullName" label="Full name" autoComplete="name" required />
          <TextField name="email" label="Email" type="email" autoComplete="email" required />
          <TextField name="phone" label="Mobile (optional)" type="tel" autoComplete="tel" className="sm:col-span-2" />
          <TextAreaField name="message" label="Message" rows={5} required className="sm:col-span-2" />
          {/* Honeypot field for bots */}
          <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
          <div className="sm:col-span-2">
            <SubmitButton pendingText="Sending…">
              <Send /> Send message
            </SubmitButton>
          </div>
        </>
      )}
    </ActionForm>
  );
}
