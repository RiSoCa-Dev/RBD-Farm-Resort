import type { CatalogField } from "@/components/admin/catalog-editor";

/** Shared field lists for the admin list editors. */
export const ACTIVE: CatalogField = { name: "is_active", label: "Turned on", type: "check", initial: true };
export const ORDER: CatalogField = { name: "sort_order", label: "Display order", type: "number", initial: "0" };
export const NAME: CatalogField = { name: "name", label: "Name" };
export const DAYS: CatalogField = { name: "days_of_week", label: "Days (none means every day)", type: "days" };

export const option = (r: { id: string; name: string }) => ({ value: r.id, label: r.name });

export const ruleFields = (facilities: { id: string; name: string }[] | null, packages: { id: string; name: string }[], sessions: { id: string; name: string }[]): CatalogField[] => [
  { ...NAME, placeholder: "Weekend rate" },
  ...(facilities ? [{ name: "pool_id", label: "Facility", type: "select" as const, options: [{ value: "", label: "All facilities" }, ...facilities.map(option)] }] : []),
  { name: "target", label: "Changes the", type: "select", options: [{ value: "base", label: "Main price" }, { value: "child", label: "Child price" }, { value: "extra_hour", label: "Extra hour price" }, { value: "extra_guest", label: "Additional guest price" }] },
  { name: "mode", label: "How", type: "select", options: [{ value: "fixed", label: "Set a new price (₱)" }, { value: "percent", label: "Raise or lower by %" }] },
  { name: "amount", label: "Price or percentage", type: "money", hint: "For a percentage, use 20 to raise or -10 to lower." },
  ...(packages.length ? [{ name: "package_id", label: "Package", type: "select" as const, options: [{ value: "", label: "All packages" }, ...packages.map(option)] }] : []),
  ...(sessions.length ? [{ name: "period_id", label: "Session", type: "select" as const, options: [{ value: "", label: "All sessions" }, ...sessions.map(option)] }] : []),
  DAYS,
  { name: "start_date", label: "From (optional)", type: "date" },
  { name: "end_date", label: "Until (optional)", type: "date" },
  { name: "priority", label: "Priority", type: "number", initial: "10", hint: "If two rules match, the higher number wins." },
  { name: "holidays_only", label: "Only on holidays", type: "check" },
  ACTIVE,
];
