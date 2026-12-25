import { formatDate, peso } from "./format";
import type { Promotion } from "@/types";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const RULE_TARGET = { base: "Main price", child: "Child price", extra_hour: "Extra hour", extra_guest: "Additional guest" } as const;

export interface PricingRule {
  id: string;
  name: string;
  pool_id: string | null;
  period_id: string | null;
  package_id: string | null;
  target: keyof typeof RULE_TARGET;
  mode: "fixed" | "percent";
  percent: number | null;
  price: number;
  days_of_week: number[] | null;
  start_date: string | null;
  end_date: string | null;
  holidays_only: boolean;
  priority: number;
  is_active: boolean;
}

export const when = (r: { days_of_week: number[] | null; start_date: string | null; end_date: string | null; holidays_only?: boolean }) => {
  const parts: string[] = [];
  if (r.holidays_only) parts.push("holidays");
  if (r.days_of_week?.length) parts.push(r.days_of_week.map((d) => DAYS[d]).join(", "));
  if (r.start_date && r.end_date) parts.push(`${formatDate(r.start_date)} to ${formatDate(r.end_date)}`);
  else if (r.start_date) parts.push(`from ${formatDate(r.start_date)}`);
  else if (r.end_date) parts.push(`until ${formatDate(r.end_date)}`);
  return parts.join(", ") || "every day";
};

export const ruleValue = (r: PricingRule) => (r.mode === "percent" ? `${Number(r.percent) > 0 ? "+" : ""}${Number(r.percent)}%` : peso(r.price));
export const promoValue = (p: Promotion) => (p.kind === "percent" ? `${Number(p.value)}% off` : `${peso(p.value)} off`);
