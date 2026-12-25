import { NextResponse, type NextRequest } from "next/server";
import { getSessionUser, type SessionUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { listBookings, sanitizeSearch } from "@/server/admin-data";
import { toCsv } from "@/lib/csv";
import { isIsoDate, resortToday } from "@/lib/dates";
import { BOOKING_STATUS, PAYMENT_KIND, PAYMENT_METHOD, PAYMENT_STATE, PAYMENT_STATUS } from "@/lib/format";
import type { PermissionKey } from "@/types";

/**
 * CSV exports. Every export checks a permission and reads through the
 * signed-in user's session, so RLS applies as well. Exports are logged.
 */
const PERMISSION: Record<string, PermissionKey> = {
  bookings: "bookings.view",
  payments: "payments.view",
  expenses: "expenses.view",
  customers: "customers.export",
  report: "reports.financial",
};
const MAX_ROWS = 5000;

export async function GET(request: NextRequest, { params }: { params: Promise<{ kind: string }> }) {
  const { kind } = await params;
  const permission = PERMISSION[kind];
  if (!permission) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const user = await getSessionUser();
  if (!user?.isStaff || !user.permissions.has(permission)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const sp = request.nextUrl.searchParams;
  const from = isIsoDate(sp.get("from")) ? sp.get("from")! : undefined;
  const to = isIsoDate(sp.get("to")) ? sp.get("to")! : undefined;
  let csv: string;
  try {
    csv = await build(kind, sp, from, to, user);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Export failed" }, { status: 400 });
  }

  const supabase = await createClient();
  const rowCount = Math.max(0, csv.split("\r\n").length - 2);
  await supabase.rpc("log_export", { p_kind: kind, p_rows: rowCount, p_filters: Object.fromEntries(sp.entries()) });

  const filename = `rbd-${kind}-${from ?? "all"}${to ? `-to-${to}` : ""}-${resortToday()}.csv`;
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}

async function build(kind: string, sp: URLSearchParams, from: string | undefined, to: string | undefined, user: SessionUser): Promise<string> {
  const supabase = await createClient();
  switch (kind) {
    case "bookings": {
      const withContact = user.permissions.has("customers.view");
      const { rows } = await listBookings({
        q: sp.get("q") ?? undefined,
        status: sp.get("status") ?? undefined,
        pool: sp.get("pool") ?? undefined,
        payment: sp.get("payment") ?? undefined,
        cancel: sp.get("cancel") ?? undefined,
        from,
        to,
        pageSize: MAX_ROWS,
      });
      return toCsv(
        ["Reference", "Date", "Check-out", "Schedule", "Facility", "Guest", ...(withContact ? ["Mobile", "Email"] : []), "Guests", "Status", "Source", "Total", "Paid", "Balance", "Payment state", "Created"],
        rows.map((r) => [
          r.reference,
          r.booking_date,
          r.end_date && r.end_date > r.booking_date ? r.end_date : "",
          r.schedule_label ?? r.booking_periods?.name,
          r.pools?.name,
          r.contact_name ?? r.customers?.full_name,
          ...(withContact ? [r.customers?.mobile, r.customers?.email] : []),
          r.guests,
          BOOKING_STATUS[r.status].label,
          r.source,
          Number(r.total_amount),
          r.balance?.net_paid ?? 0,
          r.balance?.balance_due ?? Number(r.total_amount),
          r.balance ? PAYMENT_STATE[r.balance.payment_state].label : "",
          r.created_at,
        ]),
      );
    }
    case "payments": {
      let q = supabase
        .from("payments")
        .select("reference, amount, method, kind, status, external_reference, paid_at, submitted_by_customer, verified_at, bookings(reference, customers(full_name)), receipts(receipt_number)")
        .order("paid_at", { ascending: false })
        .limit(MAX_ROWS);
      const status = sp.get("status");
      if (status && status in PAYMENT_STATUS) q = q.eq("status", status);
      const method = sp.get("method");
      if (method && method in PAYMENT_METHOD) q = q.eq("method", method);
      if (from) q = q.gte("paid_at", `${from}T00:00:00+08:00`);
      if (to) q = q.lte("paid_at", `${to}T23:59:59.999+08:00`);
      const { data, error } = await q;
      if (error) throw new Error("Could not load payments.");
      type P = { reference: string; amount: number; method: keyof typeof PAYMENT_METHOD; kind: keyof typeof PAYMENT_KIND; status: keyof typeof PAYMENT_STATUS; external_reference: string | null; paid_at: string; submitted_by_customer: boolean; verified_at: string | null; bookings: { reference: string; customers: { full_name: string } | null } | null; receipts: { receipt_number: string } | { receipt_number: string }[] | null };
      return toCsv(
        ["Payment", "Booking", "Customer", "Type", "Method", "Amount", "Status", "External reference", "Paid at", "Verified at", "Receipt", "Online submission"],
        ((data ?? []) as unknown as P[]).map((p) => [
          p.reference,
          p.bookings?.reference,
          p.bookings?.customers?.full_name,
          PAYMENT_KIND[p.kind],
          PAYMENT_METHOD[p.method],
          Number(p.amount),
          PAYMENT_STATUS[p.status].label,
          p.external_reference,
          p.paid_at,
          p.verified_at,
          Array.isArray(p.receipts) ? p.receipts[0]?.receipt_number : p.receipts?.receipt_number,
          p.submitted_by_customer ? "yes" : "no",
        ]),
      );
    }
    case "expenses": {
      let q = supabase
        .from("expenses")
        .select("expense_date, title, vendor, amount, payment_method, status, void_reason, description, expense_categories(name)")
        .order("expense_date", { ascending: false })
        .limit(MAX_ROWS);
      if (from) q = q.gte("expense_date", from);
      if (to) q = q.lte("expense_date", to);
      const category = sp.get("category");
      if (category && /^[0-9a-f-]{36}$/.test(category)) q = q.eq("category_id", category);
      const method = sp.get("method");
      if (method && /^[a-z_]{2,20}$/.test(method)) q = q.eq("payment_method", method);
      const { data, error } = await q;
      if (error) throw new Error("Could not load expenses.");
      type E = { expense_date: string; title: string; vendor: string; amount: number; payment_method: string; status: string; void_reason: string | null; description: string; expense_categories: { name: string } | null };
      return toCsv(
        ["Date", "Title", "Category", "Vendor", "Amount", "Paid via", "Status", "Void reason", "Notes"],
        ((data ?? []) as unknown as E[]).map((e) => [e.expense_date, e.title, e.expense_categories?.name, e.vendor, Number(e.amount), e.payment_method, e.status, e.void_reason, e.description]),
      );
    }
    case "customers": {
      let q = supabase.from("customers").select("full_name, mobile, email, created_at").order("created_at", { ascending: false }).limit(MAX_ROWS);
      const search = sanitizeSearch(sp.get("q") ?? undefined);
      if (search) q = q.or(`full_name.ilike.%${search}%,email.ilike.%${search}%,mobile.ilike.%${search}%`);
      const { data, error } = await q;
      if (error) throw new Error("Could not load customers.");
      return toCsv(["Name", "Mobile", "Email", "Customer since"], (data ?? []).map((c) => [c.full_name, c.mobile, c.email, c.created_at]));
    }
    case "report": {
      if (!from || !to) throw new Error("Choose a date range.");
      const { data, error } = await supabase.rpc("financial_report", { p_from: from, p_to: to });
      if (error || !data) throw new Error("Could not build the report.");
      const r = data as { totals: Record<string, number>; series: Record<string, number | string>[] };
      const summary = Object.entries(r.totals).map(([k, v]) => [k.replace(/_/g, " "), Number(v)]);
      const lines = toCsv(["Metric", "Value"], summary);
      const series = toCsv(
        ["Period", "Received", "Refunds", "Expenses", "Net", "Booking sales", "Bookings"],
        r.series.map((s) => [String(s.bucket), Number(s.received), Number(s.refunds), Number(s.expenses), Number(s.net), Number(s.sales), Number(s.bookings)]),
      );
      return lines + "\r\n" + series.replace(/^\uFEFF/, "");
    }
  }
  throw new Error("Unknown export");
}
