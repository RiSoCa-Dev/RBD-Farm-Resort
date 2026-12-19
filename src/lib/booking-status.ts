import type { BookingStatus } from "@/types";

export type StatusTarget = "confirmed" | "awaiting_payment" | "rejected" | "cancelled" | "checked_in" | "completed" | "no_show";
type Variant = "outline" | "success" | "danger-outline";

/** Which status buttons to show for a booking, given the user's permissions. The database re-checks everything. */
export function statusActions(status: BookingStatus, perms: { approve: boolean; manage: boolean }) {
  const actions: { to: StatusTarget; label: string; variant: Variant; description: string; reasonLabel?: string; reasonRequired?: boolean }[] = [];
  const open = ["pending", "awaiting_payment", "payment_verification"].includes(status);
  if (perms.approve && status === "pending")
    actions.push({ to: "awaiting_payment", label: "Approve request", variant: "outline", description: "Accept the request and wait for the reservation fee." });
  if (perms.approve && open)
    actions.push({
      to: "confirmed",
      label: "Confirm",
      variant: "success",
      description: "Confirm the reservation. If the reservation fee isn't verified yet, an override reason is required and will be logged.",
      reasonLabel: "Override reason (only if the fee isn't verified)",
    });
  if (perms.manage && status === "confirmed")
    actions.push({ to: "checked_in", label: "Check in", variant: "success", description: "Mark the guests as arrived. Only possible on the booking date." });
  if (perms.manage && status === "checked_in")
    actions.push({ to: "completed", label: "Complete", variant: "success", description: "Close the booking after the guests leave." });
  if (perms.manage && status === "confirmed")
    actions.push({ to: "no_show", label: "No-show", variant: "outline", description: "Guests did not arrive. Only possible after the start time.", reasonLabel: "Note (optional)" });
  if (perms.approve && open)
    actions.push({ to: "rejected", label: "Reject", variant: "danger-outline", description: "Reject this reservation and release the date.", reasonLabel: "Reason", reasonRequired: true });
  if (perms.approve && (open || status === "confirmed"))
    actions.push({ to: "cancelled", label: "Cancel", variant: "danger-outline", description: "Cancel this reservation and release the date. Record any refund separately.", reasonLabel: "Reason", reasonRequired: true });
  return actions;
}
