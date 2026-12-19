"use client";
import * as React from "react";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { useFieldError } from "@/components/ui/action-form";

/** Form fields that pick up server-side validation errors from ActionForm. */
export function TextField({
  name,
  label,
  hint,
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { name: string; label: React.ReactNode; hint?: React.ReactNode }) {
  const error = useFieldError(name);
  const id = props.id ?? `f-${name}`;
  return (
    <Field label={label} htmlFor={id} error={error} hint={hint} className={className}>
      <Input id={id} name={name} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} {...props} />
    </Field>
  );
}

export function TextAreaField({
  name,
  label,
  hint,
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { name: string; label: React.ReactNode; hint?: React.ReactNode }) {
  const error = useFieldError(name);
  const id = props.id ?? `f-${name}`;
  return (
    <Field label={label} htmlFor={id} error={error} hint={hint} className={className}>
      <Textarea id={id} name={name} aria-invalid={Boolean(error)} {...props} />
    </Field>
  );
}

export function SelectField({
  name,
  label,
  hint,
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & { name: string; label: React.ReactNode; hint?: React.ReactNode }) {
  const error = useFieldError(name);
  const id = props.id ?? `f-${name}`;
  return (
    <Field label={label} htmlFor={id} error={error} hint={hint} className={className}>
      <Select id={id} name={name} aria-invalid={Boolean(error)} {...props}>
        {children}
      </Select>
    </Field>
  );
}
