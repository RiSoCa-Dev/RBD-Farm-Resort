import { z } from "zod";
import { isIsoDate } from "./dates.ts";
import { parseCentavos, centavosToDecimal } from "./money.ts";

const name = z.string().trim().min(2, "Please enter a full name.").max(120, "Name is too long.");
export const mobile = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s\-()]/g, ""))
  .refine((v) => /^(\+?63|0)9\d{9}$/.test(v) || /^\+?\d{10,13}$/.test(v), "Enter a valid mobile number, e.g. 0917 123 4567.");
export const email = z.string().trim().toLowerCase().max(160).pipe(z.email("Enter a valid email address."));
const isoDate = z.string().refine(isIsoDate, "Choose a valid date.");
const uuid = z.uuid("Invalid selection.");

/** Peso amount as a decimal string with 2 decimals, validated without floats. */
export const pesoAmount = (opts: { min?: number; allowZero?: boolean } = {}) =>
  z
    .union([z.string(), z.number()])
    .transform((v, ctx) => {
      const c = parseCentavos(v);
      if (c === null) {
        ctx.addIssue({ code: "custom", message: "Enter a valid peso amount (up to 2 decimals)." });
        return z.NEVER;
      }
      if (!opts.allowZero && c <= 0) {
        ctx.addIssue({ code: "custom", message: "Amount must be greater than zero." });
        return z.NEVER;
      }
      if (opts.min !== undefined && c < opts.min * 100) {
        ctx.addIssue({ code: "custom", message: `Amount must be at least ₱${opts.min}.` });
        return z.NEVER;
      }
      return centavosToDecimal(c);
    });

const optionalEmail = z.union([z.literal("").transform(() => null), email]).nullable().default(null);
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a start time.");
const count = (max: number) => z.coerce.number().int("Use a whole number.").min(0).max(max);

/** The guest's choices. Prices are deliberately absent: the database calculates every total. */
export const selectionSchema = z
  .object({
    date: isoDate,
    end_date: isoDate.optional(),
    period_id: uuid.optional(),
    package_id: uuid.optional(),
    start_time: clock.optional(),
    extra_hours: count(16).optional(),
    adults: z.coerce.number().int().min(1, "At least one adult is needed.").max(500),
    children: count(500).optional(),
    toddlers: count(100).optional(),
    addon_ids: z.array(uuid).max(20).optional(),
    cottages: count(200).optional(),
    promo_code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3,20}$/, "That promo code doesn't look right.").optional(),
  })
  .strip();

export const PAYMENT_METHODS = ["gcash", "maya", "bank_transfer", "cash"] as const;

export const bookingRequestSchema = z.object({
  facilityId: uuid,
  selection: selectionSchema,
  fullName: name,
  mobile,
  email: optionalEmail,
  eventType: z.string().trim().max(80).default(""),
  setupRequirements: z.string().trim().max(1000, "Please keep this under 1000 characters.").default(""),
  specialRequests: z.string().trim().max(1000, "Please keep requests under 1000 characters.").default(""),
  paymentMethod: z.enum(PAYMENT_METHODS, { message: "Choose a payment method." }),
  idempotencyKey: uuid,
  acceptTerms: z.literal(true, { message: "Please accept the booking terms." }),
});
export type BookingRequest = z.infer<typeof bookingRequestSchema>;

export const staffBookingSchema = z.object({
  facilityId: uuid,
  selection: selectionSchema,
  fullName: name,
  mobile,
  email: optionalEmail,
  eventType: z.string().trim().max(80).default(""),
  setupRequirements: z.string().trim().max(1000).default(""),
  specialRequests: z.string().trim().max(1000).default(""),
  internalNotes: z.string().trim().max(4000).default(""),
  source: z.enum(["walk_in", "phone", "admin"]),
  paymentMethod: z.enum(["gcash", "maya", "cash", "bank_transfer", "other"]),
});

export const REFERENCE = /^RBD-(\d{4}-\d{6}|[A-Z0-9]{8})$/;

/** Reference plus the verification code. Bookings made before codes existed can use the email instead. */
export const guestLookupSchema = z.object({
  reference: z.string().trim().toUpperCase().regex(REFERENCE, "Booking references look like RBD-2026-000001."),
  code: z
    .string()
    .trim()
    .refine((v) => /^[0-9A-Fa-f]{10}$/.test(v.replace(/[\s-]/g, "")) || z.email().safeParse(v).success, "Enter the 10-character verification code from your confirmation."),
});

export const paymentSubmissionSchema = z.object({
  amount: pesoAmount(),
  kind: z.enum(["reservation_fee", "partial", "full", "balance"]),
  method: z.enum(["gcash", "maya", "bank_transfer"]),
  externalReference: z.string().trim().min(4, "Enter the transaction reference number.").max(80),
});

export const staffPaymentSchema = z.object({
  bookingId: uuid,
  amount: pesoAmount(),
  kind: z.enum(["reservation_fee", "partial", "full", "balance"]),
  method: z.enum(["gcash", "maya", "cash", "bank_transfer", "other"]),
  externalReference: z.string().trim().max(80).default(""),
  notes: z.string().trim().max(1000).default(""),
});

export const refundSchema = z.object({
  bookingId: uuid,
  paymentId: z.union([uuid, z.literal("")]).default(""),
  amount: pesoAmount(),
  method: z.enum(["gcash", "maya", "cash", "bank_transfer", "other"]),
  externalReference: z.string().trim().max(80).default(""),
  reason: z.string().trim().min(3, "Give a reason for the refund.").max(1000),
});

export const expenseSchema = z.object({
  title: z.string().trim().min(2, "Enter a title.").max(160),
  categoryId: uuid,
  amount: pesoAmount(),
  expenseDate: isoDate,
  paymentMethod: z.enum(["cash", "gcash", "bank_transfer", "check", "card", "other"]),
  vendor: z.string().trim().max(160).default(""),
  description: z.string().trim().max(2000).default(""),
});

const optionalPeso = z.union([z.literal("").transform(() => null), pesoAmount({ allowZero: true })]);
const optionalInt = (min: number, max: number) => z.union([z.literal("").transform(() => null), z.coerce.number().int().min(min).max(max)]);

export const facilitySchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    shortDescription: z.string().trim().max(240).default(""),
    description: z.string().trim().max(4000).default(""),
    highlights: z.string().transform((v) => v.split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 8)),
    capacityMin: z.coerce.number().int().min(1),
    capacityMax: z.coerce.number().int().min(1).max(500),
    depthLabel: z.string().trim().max(40).default(""),
    basePrice: pesoAmount({ allowZero: true }),
    cottagePrice: pesoAmount({ allowZero: true }),
    cottageCount: z.coerce.number("Enter a number.").int().min(0).max(200),
    childPrice: optionalPeso,
    freeChildAge: z.coerce.number().int().min(0).max(17),
    includedGuests: optionalInt(1, 500),
    extraGuestPrice: pesoAmount({ allowZero: true }),
    extraHourPrice: pesoAmount({ allowZero: true }),
    maxExtraHours: z.coerce.number().int().min(0).max(16),
    slotInterval: z.coerce.number().refine((v) => [15, 30, 60, 120].includes(v), "Choose an interval."),
    checkIn: clock,
    checkOut: clock,
    maxNights: z.coerce.number().int().min(1).max(60),
    depositPercent: z.union([z.literal("").transform(() => null), z.coerce.number().min(0).max(100)]),
    sortOrder: z.coerce.number().int().min(0).max(999).default(0),
    isActive: z.boolean(),
    isPublished: z.boolean(),
  })
  .refine((v) => v.capacityMax >= v.capacityMin, { message: "Maximum must be at least the minimum.", path: ["capacityMax"] });

export const employeeSchema = z.object({
  fullName: name,
  phone: z.string().trim().max(30).default(""),
  email: z.union([email, z.literal("")]).default(""),
  position: z.enum(["Administrator", "Resort Manager", "Receptionist", "Cashier", "Maintenance Staff", "Resort Staff"]),
  employmentStatus: z.enum(["active", "on_leave", "inactive", "terminated"]),
  dateHired: z.union([isoDate, z.literal("")]).default(""),
  notes: z.string().trim().max(2000).default(""),
});

export const staffUserSchema = z.object({
  fullName: name,
  email,
  roles: z.array(z.enum(["super_admin", "manager", "receptionist", "cashier", "staff"])).min(1, "Choose at least one role."),
});

export const passwordSchema = z
  .string()
  .min(10, "Use at least 10 characters.")
  .max(72)
  .refine((v) => /[a-z]/.test(v) && /[A-Z]/.test(v) && /\d/.test(v), "Use upper and lower case letters and a number.");

export const contactSchema = z.object({
  fullName: name,
  email,
  phone: z.string().trim().max(30).default(""),
  message: z.string().trim().min(5, "Please write a message.").max(3000),
});

/** Converts zod issues to a { field: message } map for forms. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_form";
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
