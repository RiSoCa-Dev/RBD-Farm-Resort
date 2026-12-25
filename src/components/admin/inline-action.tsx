"use client";
import * as React from "react";
import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import type { ActionState } from "@/lib/utils";

/**
 * A one-button server action (remove, toggle, archive...). With `confirm`, it
 * asks in a dialog first.
 */
export function InlineAction({
  action,
  fields,
  children,
  variant = "ghost",
  size = "sm",
  confirm,
  className,
  ariaLabel,
  disabled,
}: {
  action: (prev: ActionState, form: FormData) => Promise<ActionState>;
  fields: Record<string, string>;
  children: React.ReactNode;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  confirm?: { title: string; description: string; confirmLabel: string };
  className?: string;
  ariaLabel?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const hidden = Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />);
  if (!confirm) {
    return (
      <ActionForm action={action} showMessage={false} className={className ?? "inline"}>
        {hidden}
        <SubmitButton disabled={disabled} variant={variant} size={size} aria-label={ariaLabel}>{children}</SubmitButton>
      </ActionForm>
    );
  }
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title={confirm.title}
      description={confirm.description}
      trigger={<Button variant={variant} size={size} className={className} aria-label={ariaLabel}>{children}</Button>}
    >
      <ActionForm action={action} onSuccess={() => setOpen(false)} className="flex justify-end gap-2">
        {hidden}
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
        <SubmitButton variant="danger">{confirm.confirmLabel}</SubmitButton>
      </ActionForm>
    </Dialog>
  );
}
