import { z } from "zod";
import { isIsoDate } from "./dates.ts";
import { pesoAmount } from "./validation.ts";

/**
 * What staff may change in each price, schedule and website list. Keys are the
 * database columns; anything not listed here is dropped before saving.
 */
const text = (max: number, min = 0) => z.string().trim().min(min, min ? "This is required." : undefined).max(max).default("");
const check = z.union([z.literal("on"), z.literal("true")]).optional().transform(Boolean);
const uuid = z.uuid("Choose one.");
const blank = z.literal("").transform(() => null);
const optional = <T extends z.ZodType>(type: T) => z.union([blank, type]).optional().transform((v) => v ?? null);
const date = z.string().refine(isIsoDate, "Choose a valid date.");
const time = z.string().transform((v) => v.slice(0, 5)).pipe(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a time."));
const int = (min: number, max: number) => z.coerce.number("Enter a number.").int("Use a whole number.").min(min).max(max);
const days = z.array(int(0, 6)).transform((v) => (v.length && v.length < 7 ? v : null));
const order = z.union([z.literal("").transform(() => 0), int(0, 999)]).default(0);
const peso = pesoAmount({ allowZero: true });
const base = { is_active: check, sort_order: order };
const range = (from: string, to: string) => ({
  check: (v: Record<string, unknown>) => !v[from] || !v[to] || String(v[to]) >= String(v[from]),
  error: { message: "This must be on or after the start date.", path: [to] },
});
const promoDates = range("start_date", "end_date");
const noticeDates = range("starts_on", "ends_on");

export const CATALOG = {
  price_packages: {
    permission: "pools.manage",
    schema: z
      .object({ pool_id: uuid, name: text(80, 2), description: text(400), hours: z.coerce.number("Enter the hours.").min(0.5, "At least half an hour.").max(24), price: peso, min_guests: optional(int(1, 500)), max_guests: optional(int(1, 500)), ...base })
      .refine((v) => !v.min_guests || !v.max_guests || v.max_guests >= v.min_guests, { message: "This must be at least the smaller number.", path: ["max_guests"] })
      .transform(({ hours, ...r }) => ({ ...r, duration_minutes: Math.round(hours * 60) })),
  },
  facility_addons: { permission: "pools.manage", schema: z.object({ pool_id: uuid, name: text(80, 2), description: text(300), price: peso, ...base }) },
  booking_periods: {
    permission: "pools.manage",
    schema: z.object({ pool_id: uuid, name: text(60, 2), start_time: time, end_time: time, capacity: optional(int(1, 1000)), ...base }).transform((r) => ({ ...r, kind: "slot" })),
  },
  special_dates: {
    permission: "pools.manage",
    duplicate: "There is already an entry for this facility and date. Edit that one instead.",
    schema: z
      .object({ pool_id: optional(uuid), special_date: date, is_closed: check, open_time: optional(time), close_time: optional(time), capacity: optional(int(1, 1000)), note: text(200) })
      .refine((v) => Boolean(v.open_time) === Boolean(v.close_time), { message: "Set both times, or neither.", path: ["close_time"] }),
  },
  pricing_rules: {
    permission: "pools.manage",
    schema: z
      .object({
        name: text(80, 2),
        pool_id: optional(uuid),
        target: z.enum(["base", "child", "extra_hour", "extra_guest"]).default("base"),
        mode: z.enum(["fixed", "percent"]),
        amount: z.string().trim(),
        package_id: optional(uuid),
        period_id: optional(uuid),
        days_of_week: days,
        start_date: optional(date),
        end_date: optional(date),
        holidays_only: check,
        priority: z.union([z.literal("").transform(() => 10), int(0, 1000)]),
        is_active: check,
      })
      .refine(promoDates.check, promoDates.error)
      .refine((v) => v.mode === "percent" || v.pool_id, { message: "Choose a facility for a fixed price.", path: ["pool_id"] })
      .transform(({ amount, ...r }, ctx) => {
        if (r.mode === "percent") {
          const percent = Number(amount);
          if (amount !== "" && percent >= -100 && percent <= 500) return { ...r, percent, price: 0 };
          ctx.addIssue({ code: "custom", message: "Enter a percentage, such as 20 or -10.", path: ["amount"] });
          return z.NEVER;
        }
        const price = peso.safeParse(amount);
        if (price.success) return { ...r, percent: null, price: price.data };
        ctx.addIssue({ code: "custom", message: "Enter a valid peso amount.", path: ["amount"] });
        return z.NEVER;
      }),
  },
  promotions: {
    permission: "pools.manage",
    duplicate: "Another promotion already uses this code.",
    schema: z
      .object({
        name: text(80, 2),
        description: text(300),
        code: optional(z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3,20}$/, "Use 3 to 20 letters and numbers.")),
        pool_id: optional(uuid),
        kind: z.enum(["percent", "amount"]),
        value: pesoAmount(),
        min_subtotal: z.union([z.literal("").transform(() => "0"), peso]),
        start_date: optional(date),
        end_date: optional(date),
        days_of_week: days,
        max_uses: optional(int(1, 100000)),
        is_active: check,
      })
      .refine(promoDates.check, promoDates.error)
      .refine((v) => v.kind === "amount" || Number(v.value) <= 100, { message: "A percentage can't be over 100.", path: ["value"] }),
  },
  announcements: {
    permission: "content.manage",
    schema: z
      .object({ title: text(120, 2), body: text(600), link: optional(z.string().trim().regex(/^(\/(?!\/)|https:\/\/)/, "Start with https:// or /")), starts_on: optional(date), ends_on: optional(date), ...base })
      .refine(noticeDates.check, noticeDates.error),
  },
  testimonials: { permission: "content.manage", schema: z.object({ author: text(80, 2), quote: text(600, 5), detail: text(80), is_placeholder: check, ...base }) },
  faqs: { permission: "content.manage", schema: z.object({ question: text(200, 5), answer: text(1500, 2), ...base }) },
} as const satisfies Record<string, { permission: "pools.manage" | "content.manage"; schema: z.ZodType; duplicate?: string }>;

export type CatalogTable = keyof typeof CATALOG;
export const isCatalogTable = (v: string): v is CatalogTable => Object.hasOwn(CATALOG, v);
