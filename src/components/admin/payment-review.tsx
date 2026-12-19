"use client";
import { useState } from "react";
import { CircleCheck, CircleX } from "lucide-react";
import { reviewPayment } from "@/server/actions/payments";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { TextAreaField } from "@/components/ui/fields";
import { Button } from "@/components/ui/button";

/**
 * Approve or reject a pending payment. The staff member must confirm they
 * checked the money actually arrived: a screenshot alone is not proof.
 */
export function PaymentReview({ paymentId, amountLabel }: { paymentId: string; amountLabel: string }) {
  const [decision, setDecision] = useState<"approve" | "reject" | null>(null);
  const [checked, setChecked] = useState(false);

  if (!decision) {
    return (
      <div className="flex flex-wrap gap-2">
        <Button variant="success" onClick={() => setDecision("approve")}>
          <CircleCheck /> Verify payment
        </Button>
        <Button variant="danger-outline" onClick={() => setDecision("reject")}>
          <CircleX /> Reject
        </Button>
      </div>
    );
  }

  return (
    <ActionForm action={reviewPayment} className="grid gap-4">
      <input type="hidden" name="paymentId" value={paymentId} />
      <input type="hidden" name="decision" value={decision} />
      {decision === "approve" ? (
        <label className="flex items-start gap-3 rounded-xl border border-line bg-pale/60 p-3 text-sm text-ink">
          <input type="checkbox" className="mt-1 size-4 accent-royal" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
          <span>
            I confirmed that <strong>{amountLabel}</strong> was actually received in the resort&apos;s GCash, bank or cash drawer, and the reference number matches.
          </span>
        </label>
      ) : null}
      <TextAreaField
        name="note"
        label={decision === "approve" ? "Note (optional)" : "Reason for rejection (sent to the customer)"}
        rows={3}
        required={decision === "reject"}
      />
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" onClick={() => setDecision(null)}>Back</Button>
        {decision === "approve" ? (
          <SubmitButton variant="success" disabled={!checked} pendingText="Verifying…">Confirm verification</SubmitButton>
        ) : (
          <SubmitButton variant="danger" pendingText="Rejecting…">Reject payment</SubmitButton>
        )}
      </div>
    </ActionForm>
  );
}
