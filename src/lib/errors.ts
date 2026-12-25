/**
 * Maps database errors raised as "CODE: message" to safe, friendly text.
 * Unknown errors never leak internal details to users.
 */
const FRIENDLY: Record<string, string> = {
  NOT_BOOKABLE: "This facility is included with your visit, so there is nothing to book.",
  INVALID_PROMO: "That promo code can't be used for this booking.",
  SLOT_TAKEN: "Sorry, that time was just taken. Please choose another date or time.",
  POOL_UNAVAILABLE: "That facility is not available on the selected date.",
  CAPACITY_EXCEEDED: "The number of guests is above this facility's limit.",
  DATE_NOT_ALLOWED: "That date can't be booked.",
  INVALID_PERIOD: "That booking period isn't available.",
  INVALID_INPUT: "Some details are invalid. Please check the form.",
  INVALID_RANGE: "Please choose a shorter date range.",
  DUPLICATE_REQUEST: "This booking was already submitted.",
  NOT_FOUND: "We couldn't find a booking with those details.",
  NOT_ALLOWED: "This action isn't allowed right now.",
  PERMISSION_DENIED: "You don't have permission to do that.",
  OVERPAYMENT: "The amount is more than the remaining balance.",
  OVERREFUND: "The refund is more than the amount paid.",
  ALREADY_REVIEWED: "This payment has already been reviewed.",
  INVALID_TRANSITION: "The booking can't move to that status.",
  FEE_NOT_PAID: "The deposit hasn't been verified yet.",
  MAINTENANCE_CONFLICT: "This period overlaps existing bookings.",
  TOTAL_BELOW_PAID: "The new total is lower than what was already paid.",
  IMMUTABLE_RECORD: "This record can't be changed.",
  ALREADY_INITIALIZED: "The system has already been set up.",
};

export interface FriendlyError {
  code: string;
  message: string;
}

export function parseDbError(error: unknown): FriendlyError {
  const raw =
    typeof error === "object" && error !== null && "message" in error
      ? String((error as { message: unknown }).message)
      : typeof error === "string"
        ? error
        : "";
  const match = /^([A-Z_]{4,}):\s*(.*)$/s.exec(raw.trim());
  if (match) {
    const [, code, detail] = match;
    if (code in FRIENDLY) {
      // Database detail text is authored by us (never user data) and is more specific.
      const message = detail && detail.length < 300 ? capitalize(detail) : FRIENDLY[code];
      return { code, message: message.endsWith(".") ? message : `${message}.` };
    }
  }
  if (/permission denied|row-level security/i.test(raw)) {
    return { code: "PERMISSION_DENIED", message: FRIENDLY.PERMISSION_DENIED };
  }
  return { code: "UNKNOWN", message: "Something went wrong. Please try again." };
}

function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
