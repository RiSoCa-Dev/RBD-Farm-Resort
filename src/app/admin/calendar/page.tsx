import type { Metadata } from "next";
import Link from "next/link";
import { CalendarPlus, ChevronLeft, ChevronRight, Wrench } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getAllPools } from "@/server/admin-data";
import { PageHeader } from "@/components/admin/page-header";
import { Card, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form";
import { BookingStatusBadge } from "@/components/shared/status-badge";
import { CancelMaintenanceButton, MaintenanceDialog } from "@/components/admin/maintenance-dialog";
import { addDays, addMonths, dayOfWeek, isIsoDate, monthGrid, resortToday, startOfMonth, toIsoDate } from "@/lib/dates";
import { formatDate, formatDateTime } from "@/lib/format";
import { cn, firstParam } from "@/lib/utils";
import type { BookingStatus } from "@/types";

export const metadata: Metadata = { title: "Booking calendar" };

interface Ev {
  id: string;
  reference: string;
  booking_date: string;
  status: BookingStatus;
  guests: number;
  pool_id: string;
  customers: { full_name: string } | null;
  booking_periods: { name: string } | null;
}
interface Mx {
  id: string;
  pool_id: string;
  kind: string;
  starts_at: string;
  ends_at: string;
  reason: string;
  conflict_resolution: string | null;
}

const STATUS_DOT: Partial<Record<BookingStatus, string>> = {
  confirmed: "bg-royal text-white",
  checked_in: "bg-success text-white",
  completed: "bg-slate/20 text-slate",
  pending: "bg-sun-100 text-gold-700",
  awaiting_payment: "bg-sun-100 text-gold-700",
  payment_verification: "bg-sky-100 text-royal-700",
};

export default async function CalendarPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePermission("calendar.view", "/admin/calendar");
  const sp = await searchParams;
  const today = resortToday();
  const view = (["month", "week", "day"] as const).find((v) => v === firstParam(sp.view)) ?? "month";
  const anchor = isIsoDate(firstParam(sp.date)) ? firstParam(sp.date)! : today;
  const poolFilter = firstParam(sp.pool) ?? "";

  let from: string, to: string;
  if (view === "month") {
    const grid = monthGrid(anchor);
    from = grid[0].date;
    to = grid[41].date;
  } else if (view === "week") {
    from = addDays(anchor, -dayOfWeek(anchor));
    to = addDays(from, 6);
  } else {
    from = to = anchor;
  }

  const supabase = await createClient();
  const pools = (await getAllPools()).filter((p) => !p.is_archived);
  let bq = supabase
    .from("bookings")
    .select("id, reference, booking_date, status, guests, pool_id, customers(full_name), booking_periods(name)")
    .gte("booking_date", from)
    .lte("booking_date", to)
    .in("status", ["pending", "awaiting_payment", "payment_verification", "confirmed", "checked_in", "completed"])
    .order("start_at");
  if (poolFilter) bq = bq.eq("pool_id", poolFilter);
  let mq = supabase
    .from("maintenance_schedules")
    .select("id, pool_id, kind, starts_at, ends_at, reason, conflict_resolution")
    .eq("status", "scheduled")
    .lt("starts_at", `${addDays(to, 1)}T00:00:00+08:00`)
    .gt("ends_at", `${from}T00:00:00+08:00`)
    .order("starts_at");
  if (poolFilter) mq = mq.eq("pool_id", poolFilter);
  const [{ data: bookings }, { data: maint }] = await Promise.all([bq, mq]);
  const events = (bookings ?? []) as unknown as Ev[];
  const blocks = (maint ?? []) as Mx[];
  const poolName = (id: string) => pools.find((p) => p.id === id)?.name ?? "Pool";
  const activePools = poolFilter ? pools.filter((p) => p.id === poolFilter) : pools.filter((p) => p.is_active);

  const eventsOn = (d: string) => events.filter((e) => e.booking_date === d);
  const blocksOn = (d: string) =>
    blocks.filter((m) => toIsoDate(new Date(m.starts_at)) <= d && toIsoDate(new Date(new Date(m.ends_at).getTime() - 1)) >= d);
  const fullyBooked = (d: string) => activePools.length > 0 && activePools.every((p) => eventsOn(d).some((e) => e.pool_id === p.id) || blocksOn(d).some((m) => m.pool_id === p.id));

  const step = (dir: number) => (view === "month" ? addMonths(anchor, dir) : addDays(anchor, dir * (view === "week" ? 7 : 1)));
  const link = (params: Record<string, string>) => {
    const q = new URLSearchParams({ view, date: anchor, ...(poolFilter ? { pool: poolFilter } : {}), ...params });
    return `/admin/calendar?${q.toString()}`;
  };
  const title =
    view === "month"
      ? new Intl.DateTimeFormat("en-PH", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${startOfMonth(anchor)}T00:00:00Z`))
      : view === "week"
        ? `${formatDate(from)} – ${formatDate(to)}`
        : formatDate(anchor, "long");

  return (
    <>
      <PageHeader
        title="Booking calendar"
        description="Reservations, maintenance and availability across all pools."
        actions={
          <>
            {user.permissions.has("maintenance.manage") ? <MaintenanceDialog pools={pools.map((p) => ({ id: p.id, name: p.name }))} defaultPool={poolFilter || undefined} defaultDate={anchor} /> : null}
            {user.permissions.has("bookings.manage") ? (
              <Button asChild variant="book">
                <Link href={`/admin/bookings/new?date=${anchor >= today ? anchor : today}${poolFilter ? `&pool=${poolFilter}` : ""}`}><CalendarPlus /> New reservation</Link>
              </Button>
            ) : null}
          </>
        }
      />
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
          <div className="flex items-center gap-2">
            <Link href={link({ date: step(-1) })} className="grid size-9 place-items-center rounded-full border border-line hover:border-royal" aria-label="Previous"><ChevronLeft className="size-4" /></Link>
            <Link href={link({ date: today })} className="rounded-full border border-line px-3 py-1.5 text-xs font-semibold hover:border-royal">Today</Link>
            <Link href={link({ date: step(1) })} className="grid size-9 place-items-center rounded-full border border-line hover:border-royal" aria-label="Next"><ChevronRight className="size-4" /></Link>
            <h2 className="ml-2 font-sans text-lg font-semibold text-navy">{title}</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <form className="flex gap-2">
              <input type="hidden" name="view" value={view} />
              <input type="hidden" name="date" value={anchor} />
              <Select name="pool" defaultValue={poolFilter} aria-label="Filter by pool" className="h-9 w-44">
                <option value="">All pools</option>
                {pools.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
              <Button type="submit" size="sm" variant="outline">Filter</Button>
            </form>
            <div className="flex rounded-full bg-mist p-1" role="group" aria-label="View">
              {(["month", "week", "day"] as const).map((v) => (
                <Link key={v} href={link({ view: v })} aria-current={view === v ? "true" : undefined} className={cn("rounded-full px-3 py-1 text-xs font-semibold capitalize", view === v ? "bg-white text-royal shadow-soft" : "text-slate")}>
                  {v}
                </Link>
              ))}
            </div>
          </div>
        </div>

        {view === "month" ? (
          <div className="overflow-x-auto">
            <div className="grid min-w-[760px] grid-cols-7 text-center text-xs font-semibold uppercase tracking-wider text-slate">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => <div key={d} className="border-b border-line py-2">{d}</div>)}
            </div>
            <div className="grid min-w-[760px] grid-cols-7">
              {monthGrid(anchor).map(({ date, inMonth }) => {
                const evs = eventsOn(date);
                const bl = blocksOn(date);
                return (
                  <div key={date} className={cn("min-h-32 border-b border-r border-line/70 p-1.5", !inMonth && "bg-mist/60", date === today && "bg-sun-100/40")}>
                    <div className="mb-1 flex items-center justify-between">
                      <Link href={link({ view: "day", date })} className={cn("grid size-7 place-items-center rounded-full text-xs font-semibold hover:bg-pale", date === today ? "bg-royal text-white hover:bg-royal" : inMonth ? "text-navy" : "text-slate/60")}>
                        {Number(date.slice(8))}
                      </Link>
                      {inMonth && fullyBooked(date) ? <span className="rounded-full bg-danger-50 px-1.5 text-[10px] font-bold text-danger">FULL</span> : null}
                    </div>
                    <ul className="space-y-1">
                      {bl.map((m) => (
                        <li key={m.id} className="truncate rounded-md bg-mist px-1.5 py-0.5 text-[11px] font-semibold text-slate [background-image:repeating-linear-gradient(45deg,transparent,transparent_4px,rgb(226_232_240)_4px,rgb(226_232_240)_6px)]" title={m.reason}>
                          <Wrench className="mr-0.5 inline size-3" /> {poolName(m.pool_id)}
                        </li>
                      ))}
                      {evs.slice(0, 4).map((e) => (
                        <li key={e.id}>
                          <Link href={`/admin/bookings/${e.id}`} className={cn("block truncate rounded-md px-1.5 py-0.5 text-[11px] font-semibold", STATUS_DOT[e.status] ?? "bg-mist")} title={`${e.customers?.full_name} · ${e.booking_periods?.name}`}>
                            {poolName(e.pool_id)} · {e.customers?.full_name}
                          </Link>
                        </li>
                      ))}
                      {evs.length > 4 ? <li><Link href={link({ view: "day", date })} className="text-[11px] font-semibold text-royal">+{evs.length - 4} more</Link></li> : null}
                    </ul>
                  </div>
                );
              })}
            </div>
          </div>
        ) : view === "week" ? (
          <div className="overflow-x-auto">
            <div className="grid min-w-[900px] grid-cols-7">
              {Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((date) => (
                <div key={date} className={cn("min-h-80 border-r border-line/70 p-2", date === today && "bg-sun-100/40")}>
                  <Link href={link({ view: "day", date })} className="block text-center">
                    <span className="block text-xs font-semibold uppercase text-slate">{formatDate(date, "short")}</span>
                  </Link>
                  <ul className="mt-2 space-y-1.5">
                    {blocksOn(date).map((m) => (
                      <li key={m.id} className="rounded-lg bg-mist p-2 text-xs text-slate"><Wrench className="mr-1 inline size-3" />{poolName(m.pool_id)}: {m.reason}</li>
                    ))}
                    {eventsOn(date).map((e) => (
                      <li key={e.id}>
                        <Link href={`/admin/bookings/${e.id}`} className={cn("block rounded-lg p-2 text-xs", STATUS_DOT[e.status] ?? "bg-mist")}>
                          <span className="block font-semibold">{poolName(e.pool_id)}</span>
                          <span className="block truncate">{e.customers?.full_name}</span>
                          <span className="block truncate opacity-80">{e.booking_periods?.name}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="grid gap-4 p-4 md:grid-cols-2 xl:grid-cols-3">
            {activePools.map((p) => {
              const evs = eventsOn(anchor).filter((e) => e.pool_id === p.id);
              const bl = blocksOn(anchor).filter((m) => m.pool_id === p.id);
              return (
                <div key={p.id} className="rounded-2xl border border-line p-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-sans font-semibold text-navy">{p.name}</h3>
                    {evs.length === 0 && bl.length === 0 ? <span className="text-xs font-semibold text-success">Available</span> : null}
                  </div>
                  <ul className="mt-3 space-y-2">
                    {bl.map((m) => (
                      <li key={m.id} className="rounded-xl bg-mist p-3 text-sm">
                        <p className="font-semibold text-navy"><Wrench className="mr-1 inline size-4" />{m.kind === "maintenance" ? "Maintenance" : "Blocked"}</p>
                        <p className="text-xs text-slate">{formatDateTime(m.starts_at)} – {formatDateTime(m.ends_at)}</p>
                        <p className="mt-1 text-xs">{m.reason}</p>
                      </li>
                    ))}
                    {evs.map((e) => (
                      <li key={e.id}>
                        <Link href={`/admin/bookings/${e.id}`} className="block rounded-xl border border-line p-3 hover:border-royal">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-navy">{e.customers?.full_name}</span>
                            <BookingStatusBadge status={e.status} />
                          </div>
                          <p className="text-xs text-slate">{e.reference} · {e.booking_periods?.name} · {e.guests} guests</p>
                        </Link>
                      </li>
                    ))}
                  </ul>
                  {evs.length === 0 && bl.length === 0 && user.permissions.has("bookings.manage") && anchor >= today ? (
                    <Link href={`/admin/bookings/new?pool=${p.id}&date=${anchor}`} className="mt-3 inline-block text-sm font-semibold text-royal hover:underline">+ Create reservation</Link>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
        <ul className="flex flex-wrap gap-4 border-t border-line px-4 py-3 text-xs text-slate">
          <li className="flex items-center gap-1.5"><span className="size-3 rounded bg-royal" />Confirmed</li>
          <li className="flex items-center gap-1.5"><span className="size-3 rounded bg-sun-100 ring-1 ring-gold/40" />Pending / awaiting payment</li>
          <li className="flex items-center gap-1.5"><span className="size-3 rounded bg-sky-100" />Payment verification</li>
          <li className="flex items-center gap-1.5"><span className="size-3 rounded bg-success" />Checked in</li>
          <li className="flex items-center gap-1.5"><span className="size-3 rounded bg-mist ring-1 ring-line" />Maintenance / blocked</li>
        </ul>
      </Card>

      {blocks.length ? (
        <Card className="mt-6">
          <CardHeader title="Maintenance & blocks in view" />
          <ul className="divide-y divide-line">
            {blocks.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                <div>
                  <p className="font-semibold text-navy">{poolName(m.pool_id)} · {m.kind === "maintenance" ? "Maintenance" : "Blocked"}</p>
                  <p className="text-xs text-slate">{formatDateTime(m.starts_at)} – {formatDateTime(m.ends_at)} · {m.reason}</p>
                  {m.conflict_resolution ? <p className="mt-1 text-xs text-warning">Conflict resolution: {m.conflict_resolution}</p> : null}
                </div>
                {user.permissions.has("maintenance.manage") ? <CancelMaintenanceButton id={m.id} /> : null}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </>
  );
}
