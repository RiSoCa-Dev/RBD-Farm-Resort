import { formatDate } from "@/lib/format";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export interface RuleSummary {
  name: string;
  period_id: string | null;
  days_of_week: number[] | null;
  start_date: string | null;
  end_date: string | null;
  holidays_only: boolean;
  priority: number;
}

export function describeRule(r: RuleSummary, periodName: Map<string, string>): string {
  const parts: string[] = [];
  if (r.holidays_only) parts.push("Holidays");
  if (r.days_of_week?.length) parts.push(r.days_of_week.map((d) => DAYS[d]).join(", "));
  if (r.start_date || r.end_date) parts.push(`${r.start_date ? formatDate(r.start_date) : "…"} – ${r.end_date ? formatDate(r.end_date) : "…"}`);
  if (r.period_id) parts.push(periodName.get(r.period_id) ?? "One period");
  parts.push(`priority ${r.priority}`);
  return parts.join(" · ") || "Every day";
}
