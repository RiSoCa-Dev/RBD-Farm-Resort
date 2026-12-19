"use client";
import { useState } from "react";
import { XCircle } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { TextAreaField } from "@/components/ui/fields";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { requestCancellation } from "@/server/actions/public";

export function CancelBookingDialog({ reference, token, note }: { reference: string; token?: string; note: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title="Cancel this booking?"
      description={note}
      trigger={
        <Button variant="danger-outline" size="sm">
          <XCircle /> Cancel booking
        </Button>
      }
    >
      <ActionForm action={requestCancellation} onSuccess={() => setOpen(false)} className="space-y-4">
        <input type="hidden" name="reference" value={reference} />
        {token ? <input type="hidden" name="token" value={token} /> : null}
        <TextAreaField name="reason" label="Reason" rows={3} required />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
            Keep booking
          </Button>
          <SubmitButton variant="danger" pendingText="Submitting…">
            Confirm cancellation
          </SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}
