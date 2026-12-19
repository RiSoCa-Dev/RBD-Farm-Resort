"use client";
import { useState } from "react";
import { Pencil } from "lucide-react";
import { updateCustomer } from "@/server/actions/customers";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { TextAreaField, TextField } from "@/components/ui/fields";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

export function CustomerEditDialog({ customer }: { customer: { id: string; full_name: string; mobile: string; email: string; notes: string } }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title="Edit customer"
      trigger={
        <Button size="sm" variant="outline">
          <Pencil /> Edit
        </Button>
      }
    >
      <ActionForm action={updateCustomer} onSuccess={() => setOpen(false)} className="grid gap-4">
        <input type="hidden" name="id" value={customer.id} />
        <TextField name="fullName" label="Full name" defaultValue={customer.full_name} required />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField name="mobile" label="Mobile" defaultValue={customer.mobile} inputMode="tel" required />
          <TextField name="email" label="Email" type="email" defaultValue={customer.email} required />
        </div>
        <TextAreaField name="notes" label="Internal notes" rows={4} defaultValue={customer.notes} hint="Only staff can see these notes." />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <SubmitButton pendingText="Saving…">Save</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}
