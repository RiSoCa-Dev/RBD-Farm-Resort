import type { Metadata } from "next";
import { Download, FileText, Receipt, Search } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { sanitizeSearch } from "@/server/admin-data";
import { resolveRange, resortToday } from "@/lib/dates";
import { PageHeader } from "@/components/admin/page-header";
import { Pagination } from "@/components/admin/pagination";
import { RangeFilter } from "@/components/admin/range-filter";
import { HorizontalMoneyBars } from "@/components/admin/charts";
import { CategoryDialog, ExpenseDialog, VoidExpenseDialog, type ExpenseFormValue } from "@/components/admin/expense-forms";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardBody, CardHeader, EmptyState, Stat } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { formatDate, peso } from "@/lib/format";
import { EXPENSE_METHODS } from "@/lib/staff-options";
import { firstParam } from "@/lib/utils";

export const metadata: Metadata = { title: "Expenses" };

interface Row extends ExpenseFormValue {
  status: "active" | "voided";
  void_reason: string | null;
  created_at: string;
  expense_categories: { name: string } | null;
  recorder: { full_name: string } | null;
}

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePermission("expenses.view", "/admin/expenses");
  const sp = await searchParams;
  const range = resolveRange(firstParam(sp.range) ?? "month", firstParam(sp.from), firstParam(sp.to));
  const category = firstParam(sp.category);
  const method = firstParam(sp.method);
  const showVoided = firstParam(sp.voided) === "1";
  const q = sanitizeSearch(firstParam(sp.q));
  const page = Math.max(1, Number(firstParam(sp.page) ?? 1) || 1);
  const pageSize = 30;
  const supabase = await createClient();

  const { data: catData } = await supabase.from("expense_categories").select("id, name, is_active").order("sort_order").order("name");
  const categories = (catData ?? []) as { id: string; name: string; is_active: boolean }[];

  let query = supabase
    .from("expenses")
    .select(
      "id, title, category_id, amount, expense_date, payment_method, vendor, description, receipt_path, status, void_reason, created_at, expense_categories(name), recorder:profiles!expenses_recorded_by_fkey(full_name)",
      { count: "exact" },
    )
    .gte("expense_date", range.from)
    .lte("expense_date", range.to);
  let totals = supabase.from("expenses").select("amount, category_id, expense_categories(name)").eq("status", "active").gte("expense_date", range.from).lte("expense_date", range.to);
  if (category) {
    query = query.eq("category_id", category);
    totals = totals.eq("category_id", category);
  }
  if (method && method in EXPENSE_METHODS) {
    query = query.eq("payment_method", method);
    totals = totals.eq("payment_method", method);
  }
  if (q) {
    query = query.or(`title.ilike.%${q}%,vendor.ilike.%${q}%`);
    totals = totals.or(`title.ilike.%${q}%,vendor.ilike.%${q}%`);
  }
  if (!showVoided) query = query.eq("status", "active");

  const [{ data, count }, { data: totalRows }] = await Promise.all([
    query.order("expense_date", { ascending: false }).order("created_at", { ascending: false }).range((page - 1) * pageSize, page * pageSize - 1),
    totals,
  ]);
  const rows = (data ?? []) as unknown as Row[];
  const sum = (totalRows ?? []).reduce((s, r) => s + Number(r.amount), 0);
  const byCat = new Map<string, number>();
  for (const r of (totalRows ?? []) as unknown as { amount: number; expense_categories: { name: string } | null }[]) {
    const k = r.expense_categories?.name ?? "Other";
    byCat.set(k, (byCat.get(k) ?? 0) + Number(r.amount));
  }
  const catSeries = [...byCat.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
  const canManage = user.permissions.has("expenses.manage");
  const canVoid = user.permissions.has("expenses.void");
  const activeCats = categories.filter((c) => c.is_active);
  const today = resortToday();
  const filterParams = { range: range.preset, from: range.preset === "custom" ? range.from : undefined, to: range.preset === "custom" ? range.to : undefined, category, method, q: q || undefined, voided: showVoided ? "1" : undefined };
  const exportQs = new URLSearchParams(Object.entries({ from: range.from, to: range.to, category, method }).filter(([, v]) => v) as [string, string][]).toString();

  return (
    <>
      <PageHeader
        title="Expenses"
        description="Record what the resort spends. Expenses are never deleted; mistakes are voided with a reason."
        actions={
          <>
            <Button asChild variant="outline">
              <a href={`/api/admin/export/expenses?${exportQs}`}><Download /> Export CSV</a>
            </Button>
            {canManage ? <CategoryDialog categories={categories} /> : null}
            {canManage ? <ExpenseDialog categories={activeCats} today={today} /> : null}
          </>
        }
      />
      <div className="mb-4">
        <RangeFilter preset={range.preset} from={range.from} to={range.to} />
      </div>
      <div className="mb-6 grid gap-4 lg:grid-cols-[1fr_1.4fr]">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
          <Stat label={`Total expenses · ${formatDate(range.from)} – ${formatDate(range.to)}`} value={peso(sum)} icon={<Receipt />} accent />
          <Stat label="Entries" value={String(totalRows?.length ?? 0)} hint="Active (non-voided) entries in range" />
        </div>
        <Card>
          <CardHeader title="By category" />
          <CardBody>{catSeries.length ? <HorizontalMoneyBars data={catSeries} /> : <p className="text-sm text-slate">No expenses in this range.</p>}</CardBody>
        </Card>
      </div>
      <Card>
        <form className="grid gap-3 border-b border-line p-4 md:grid-cols-[1fr_200px_180px_auto_auto]" role="search">
          <input type="hidden" name="range" value={range.preset} />
          {range.preset === "custom" ? (
            <>
              <input type="hidden" name="from" value={range.from} />
              <input type="hidden" name="to" value={range.to} />
            </>
          ) : null}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-slate" aria-hidden="true" />
            <Input name="q" defaultValue={q} placeholder="Title or vendor" className="pl-9" aria-label="Search expenses" />
          </div>
          <Select name="category" defaultValue={category ?? ""} aria-label="Category">
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </Select>
          <Select name="method" defaultValue={method ?? ""} aria-label="Payment method">
            <option value="">All methods</option>
            {Object.entries(EXPENSE_METHODS).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </Select>
          <label className="flex items-center gap-2 text-sm text-slate">
            <input type="checkbox" name="voided" value="1" defaultChecked={showVoided} className="size-4 accent-palm" /> Show voided
          </label>
          <Button type="submit" variant="primary"><Search /> Filter</Button>
        </form>
        {rows.length === 0 ? (
          <EmptyState icon={<Receipt />} title="No expenses found" description="Change the date range or add an expense." />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Date</Th>
                <Th>Expense</Th>
                <Th>Category</Th>
                <Th>Paid via</Th>
                <Th className="text-right">Amount</Th>
                <Th>Receipt</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <Tr key={e.id} className={e.status === "voided" ? "opacity-60" : undefined}>
                  <Td className="text-xs">{formatDate(e.expense_date)}</Td>
                  <Td>
                    <p className={e.status === "voided" ? "font-semibold line-through" : "font-semibold text-forest"}>{e.title}</p>
                    <p className="text-xs text-slate">{[e.vendor, e.recorder?.full_name ? `by ${e.recorder.full_name}` : ""].filter(Boolean).join(" · ")}</p>
                    {e.status === "voided" ? <Badge tone="red" className="mt-1">Voided: {e.void_reason}</Badge> : null}
                  </Td>
                  <Td className="text-xs">{e.expense_categories?.name}</Td>
                  <Td className="text-xs">{EXPENSE_METHODS[e.payment_method] ?? e.payment_method}</Td>
                  <Td className="text-right font-semibold tabular-nums">{peso(e.amount)}</Td>
                  <Td>
                    {e.receipt_path ? (
                      <a
                        href={`/api/admin/files?bucket=expense-receipts&path=${encodeURIComponent(e.receipt_path)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-palm hover:underline"
                      >
                        <FileText className="size-3.5" /> View
                      </a>
                    ) : (
                      <span className="text-xs text-slate">—</span>
                    )}
                  </Td>
                  <Td className="whitespace-nowrap text-right">
                    {e.status === "active" && canManage ? <ExpenseDialog categories={activeCats} today={today} expense={e} /> : null}
                    {e.status === "active" && canVoid ? <VoidExpenseDialog id={e.id} title={e.title} /> : null}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
        <Pagination page={page} pageSize={pageSize} count={count ?? 0} params={filterParams} />
      </Card>
    </>
  );
}
