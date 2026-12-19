"use client";
import { useEffect, useMemo, useState } from "react";
import { CalendarPlus } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { SelectField, TextAreaField, TextField } from "@/components/ui/fields";
import { Badge } from "@/components/ui/card";
import { createStaffBooking } from "@/server/actions/bookings";
import { peso } from "@/lib/format";
import type { AvailabilityCell, BookingPeriod, Pool } from "@/types";

export function StaffBookingForm({ pools, periods, today, initial }: { pools: Pool[]; periods: BookingPeriod[]; today: string; initial: { pool?: string; date?: string } }) {
  const active = pools.filter((p) => p.is_active && !p.is_archived);
  const [poolId, setPoolId] = useState(initial.pool && active.some((p) => p.id === initial.pool) ? initial.pool : (active[0]?.id ?? ""));
  const [date, setDate] = useState(initial.date ?? today);
  const [periodId, setPeriodId] = useState(periods.find((p) => p.is_active)?.id ?? "");
  const [status, setStatus] = useState<AvailabilityCell["status"] | "unknown">("unknown");
  const [price, setPrice] = useState<number | null>(null);
  const key = useMemo(() => (typeof crypto !== "undefined" ? crypto.randomUUID() : ""), []);
  const pool = active.find((p) => p.id === poolId);

  useEffect(() => {
    if (!poolId || !date || !periodId) return;
    const ctrl = new AbortController();
    fetch(`/api/admin/availability?pool=${poolId}&date=${date}&period=${periodId}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { status: AvailabilityCell["status"]; price: number } | null) => {
        setStatus(j?.status ?? "unknown");
        setPrice(j?.price ?? null);
      })
      .catch(() => undefined);
    return () => ctrl.abort();
  }, [poolId, date, periodId]);

  return (
    <ActionForm action={createStaffBooking} className="grid gap-5 lg:grid-cols-2">
      <input type="hidden" name="idempotencyKey" value={key} />
      <SelectField name="poolId" label="Pool" value={poolId} onChange={(e) => setPoolId(e.target.value)}>
        {active.map((p) => (
          <option key={p.id} value={p.id}>{p.name}{!p.is_published ? " (unpublished)" : ""} · up to {p.capacity_max} guests</option>
        ))}
      </SelectField>
      <TextField name="date" label="Booking date" type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} />
      <SelectField name="periodId" label="Period" value={periodId} onChange={(e) => setPeriodId(e.target.value)}>
        {periods.filter((p) => p.is_active).map((p) => (
          <option key={p.id} value={p.id}>{p.name}</option>
        ))}
      </SelectField>
      <div className="flex items-end gap-3 rounded-xl bg-pale px-4 py-3">
        <div className="text-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate">Availability</p>
          <div className="mt-1">
            {status === "available" ? <Badge tone="green">Available</Badge> : status === "booked" ? <Badge tone="red">Already booked</Badge> : status === "maintenance" ? <Badge tone="amber">Maintenance / blocked</Badge> : status === "past" ? <Badge tone="slate">Past</Badge> : <Badge>Checking…</Badge>}
          </div>
        </div>
        <div className="ml-auto text-right text-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate">Price</p>
          <p className="mt-1 font-bold text-navy">{price !== null ? peso(price) : "—"}</p>
        </div>
      </div>
      <TextField name="guests" label="Guests" type="number" min={1} max={pool?.capacity_max} required hint={pool ? `Maximum ${pool.capacity_max}` : undefined} />
      <SelectField name="source" label="Booking source" defaultValue="walk_in">
        <option value="walk_in">Walk-in</option>
        <option value="phone">Phone / message</option>
        <option value="admin">Other (admin)</option>
      </SelectField>
      <TextField name="fullName" label="Customer full name" required />
      <TextField name="mobile" label="Mobile number" type="tel" required />
      <TextField name="email" label="Email" type="email" required />
      <SelectField name="paymentMethod" label="Preferred payment" defaultValue="cash">
        <option value="cash">Cash</option>
        <option value="gcash">GCash</option>
        <option value="bank_transfer">Bank transfer</option>
        <option value="other">Other</option>
      </SelectField>
      <TextAreaField name="specialRequests" label="Special requests" rows={3} />
      <TextAreaField name="internalNotes" label="Internal notes (staff only)" rows={3} />
      <div className="lg:col-span-2">
        <SubmitButton variant="book" size="lg" pendingText="Creating…" disabled={status === "booked" || status === "maintenance"}>
          <CalendarPlus /> Create reservation
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
