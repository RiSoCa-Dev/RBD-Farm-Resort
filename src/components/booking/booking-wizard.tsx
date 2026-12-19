"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Loader2, Ruler, ShieldCheck, Users } from "lucide-react";
import { AvailabilityCalendar } from "@/components/booking/availability-calendar";
import { ResortImage } from "@/components/shared/resort-image";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Textarea } from "@/components/ui/form";
import { formatDate, peso } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { AvailabilityCell, BookingPeriod, Pool } from "@/types";

interface Props {
  pools: Pool[];
  periods: BookingPeriod[];
  reservationFee: number;
  feeRefundable: boolean;
  holdHours: number;
  paymentMethods: string[];
  gcashReady: boolean;
  terms: string;
  initial: { poolId?: string; date?: string; periodId?: string };
  prefill: { fullName: string; email: string };
}

const STEPS = ["Pool", "Date", "Your details", "Review"] as const;

export function BookingWizard(props: Props) {
  const router = useRouter();
  const { pools, periods } = props;
  const initialPool = pools.find((p) => p.id === props.initial.poolId);
  const [step, setStep] = useState(initialPool ? 1 : 0);
  const [poolId, setPoolId] = useState(initialPool?.id ?? "");
  const [date, setDate] = useState(props.initial.date ?? "");
  const [periodId, setPeriodId] = useState(props.initial.periodId ?? "");
  const [dayCells, setDayCells] = useState<AvailabilityCell[]>([]);
  const [form, setForm] = useState({ fullName: props.prefill.fullName, mobile: "", email: props.prefill.email, guests: "", specialRequests: "" });
  const [paymentMethod, setPaymentMethod] = useState(props.gcashReady && props.paymentMethods.includes("gcash") ? "gcash" : "cash");
  const [accept, setAccept] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [quote, setQuote] = useState<{ key: string; price: number | null } | null>(null);
  const idempotencyKey = useRef<string>("");
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    idempotencyKey.current = crypto.randomUUID();
  }, []);

  const pool = pools.find((p) => p.id === poolId);
  const period = periods.find((p) => p.id === periodId);
  const quoteKey = `${poolId}|${date}|${periodId}`;
  const price = quote?.key === quoteKey ? quote.price : null;
  const fee = price === null ? props.reservationFee : Math.min(props.reservationFee, price);
  const methods = useMemo(
    () => props.paymentMethods.filter((m) => (m === "gcash" ? props.gcashReady : m === "cash")),
    [props.paymentMethods, props.gcashReady],
  );

  // Quote the real price (pricing rules live in the database).
  useEffect(() => {
    if (!poolId || !date || !periodId) return;
    const controller = new AbortController();
    const key = `${poolId}|${date}|${periodId}`;
    fetch(`/api/quote?pool=${poolId}&date=${date}&period=${periodId}`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { price: number } | null) => setQuote({ key, price: j ? j.price : null }))
      .catch(() => undefined);
    return () => controller.abort();
  }, [poolId, date, periodId]);

  useEffect(() => {
    headingRef.current?.focus();
  }, [step]);

  function validateDetails() {
    const e: Record<string, string> = {};
    if (form.fullName.trim().length < 2) e.fullName = "Please enter your full name.";
    const mobile = form.mobile.replace(/[\s\-()]/g, "");
    if (!/^\+?\d{10,13}$/.test(mobile)) e.mobile = "Enter a valid mobile number, e.g. 0917 123 4567.";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim())) e.email = "Enter a valid email address.";
    const guests = Number(form.guests);
    if (!Number.isInteger(guests) || guests < 1) e.guests = "Enter the number of guests.";
    else if (pool && guests > pool.capacity_max) e.guests = `${pool.name} allows up to ${pool.capacity_max} guests.`;
    if (form.specialRequests.length > 1000) e.specialRequests = "Please keep this under 1000 characters.";
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function submit() {
    if (!accept) {
      setErrors({ accept: "Please accept the reservation terms." });
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          poolId,
          periodId,
          date,
          guests: Number(form.guests),
          fullName: form.fullName,
          mobile: form.mobile,
          email: form.email,
          specialRequests: form.specialRequests,
          paymentMethod,
          idempotencyKey: idempotencyKey.current,
          acceptTerms: true,
        }),
      });
      const json = (await res.json()) as { reference?: string; token?: string | null; error?: string; code?: string; fields?: Record<string, string> };
      if (!res.ok || !json.reference) {
        setSubmitError(json.error ?? "We couldn't complete your booking. Please try again.");
        if (json.fields) setErrors(json.fields);
        if (json.code === "SLOT_TAKEN") {
          idempotencyKey.current = crypto.randomUUID();
          setStep(1);
          setPeriodId("");
        }
        return;
      }
      router.push(json.token ? `/track/${json.reference}?t=${json.token}&new=1` : `/track?reference=${json.reference}`);
    } catch {
      setSubmitError("Network error. Please check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const availablePeriods = dayCells.filter((c) => c.status === "available");

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
      <div>
        {/* Progress */}
        <ol className="mb-8 grid grid-cols-4 gap-2" aria-label="Booking progress">
          {STEPS.map((label, i) => (
            <li key={label} className="flex flex-col gap-2">
              <span className={cn("h-1.5 rounded-full transition-colors", i <= step ? "bg-royal" : "bg-line")} aria-hidden="true" />
              <span className={cn("text-xs font-semibold", i === step ? "text-royal" : i < step ? "text-navy" : "text-slate")} aria-current={i === step ? "step" : undefined}>
                {i < step ? <Check className="mr-1 inline size-3" aria-hidden="true" /> : null}
                {label}
              </span>
            </li>
          ))}
        </ol>

        <h2 ref={headingRef} tabIndex={-1} className="text-3xl font-semibold text-navy outline-none">
          {["Choose your pool", "Pick a date and period", "Tell us about your group", "Review and confirm"][step]}
        </h2>

        {/* Step 1: pool */}
        {step === 0 ? (
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            {pools.length === 0 ? <p className="text-slate">No pools are open for online booking yet.</p> : null}
            {pools.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setPoolId(p.id);
                  setPeriodId("");
                  setStep(1);
                }}
                aria-pressed={poolId === p.id}
                className={cn(
                  "group overflow-hidden rounded-2xl border-2 bg-white text-left shadow-soft transition-all hover:-translate-y-0.5 hover:shadow-lift",
                  poolId === p.id ? "border-sun" : "border-transparent",
                )}
              >
                <div className="relative aspect-[16/9]">
                  <ResortImage src={p.main_image_url} alt="" fill sizes="(min-width: 640px) 33vw, 100vw" className="object-cover" />
                </div>
                <div className="p-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-lg font-semibold text-navy">{p.name}</span>
                    <span className="font-bold text-royal">{peso(p.base_price, { whole: true })}</span>
                  </div>
                  <p className="mt-1 flex gap-4 text-xs text-slate">
                    <span className="flex items-center gap-1"><Users className="size-3.5" /> up to {p.capacity_max}</span>
                    <span className="flex items-center gap-1"><Ruler className="size-3.5" /> {p.depth_label}</span>
                  </p>
                </div>
              </button>
            ))}
          </div>
        ) : null}

        {/* Step 2: date + period */}
        {step === 1 && pool ? (
          <div className="mt-6 space-y-6">
            <AvailabilityCalendar
              poolId={pool.id}
              pools={[{ id: pool.id, name: pool.name }]}
              periods={periods.map((p) => ({ id: p.id, name: p.name }))}
              selectedDate={date || undefined}
              onSelectDate={(d, cells) => {
                setDate(d);
                setDayCells(cells);
                const open = cells.filter((c) => c.status === "available");
                setPeriodId(open.length === 1 ? open[0].period_id : open.some((c) => c.period_id === periodId) ? periodId : "");
              }}
            />
            {date ? (
              <fieldset>
                <legend className="mb-3 text-sm font-semibold text-navy">Booking period on {formatDate(date, "long")}</legend>
                {dayCells.length === 0 ? <p className="text-sm text-slate">Loading periods…</p> : null}
                <div className="grid gap-3 sm:grid-cols-2">
                  {dayCells.map((c) => {
                    const p = periods.find((x) => x.id === c.period_id);
                    const open = c.status === "available";
                    return (
                      <label
                        key={c.period_id}
                        className={cn(
                          "flex cursor-pointer items-center justify-between gap-3 rounded-xl border-2 bg-white p-4 transition",
                          periodId === c.period_id ? "border-sun bg-sun-100/40" : "border-line",
                          !open && "cursor-not-allowed opacity-50",
                        )}
                      >
                        <span className="flex items-center gap-3">
                          <input
                            type="radio"
                            name="period"
                            value={c.period_id}
                            checked={periodId === c.period_id}
                            disabled={!open}
                            onChange={() => setPeriodId(c.period_id)}
                            className="accent-royal"
                          />
                          <span className="text-sm font-semibold text-navy">{p?.name ?? "Period"}</span>
                        </span>
                        <span className="text-xs font-semibold text-slate">
                          {open ? "Available" : c.status === "maintenance" ? "Closed" : c.status === "booked" ? "Booked" : "Unavailable"}
                        </span>
                      </label>
                    );
                  })}
                </div>
                {availablePeriods.length === 0 && dayCells.length > 0 ? (
                  <p className="mt-3 text-sm text-danger">This date is fully booked. Please choose another date.</p>
                ) : null}
              </fieldset>
            ) : null}
            <div className="flex justify-between">
              <Button variant="ghost" onClick={() => setStep(0)}>
                <ArrowLeft /> Change pool
              </Button>
              <Button disabled={!date || !periodId} onClick={() => setStep(2)}>
                Continue <ArrowRight />
              </Button>
            </div>
          </div>
        ) : null}

        {/* Step 3: details */}
        {step === 2 ? (
          <form
            className="mt-6 grid gap-4 sm:grid-cols-2"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (validateDetails()) setStep(3);
            }}
          >
            <Field label="Full name" htmlFor="fullName" error={errors.fullName} className="sm:col-span-2">
              <Input id="fullName" autoComplete="name" value={form.fullName} aria-invalid={Boolean(errors.fullName)} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
            </Field>
            <Field label="Mobile number" htmlFor="mobile" error={errors.mobile}>
              <Input id="mobile" type="tel" inputMode="tel" autoComplete="tel" placeholder="0917 123 4567" value={form.mobile} aria-invalid={Boolean(errors.mobile)} onChange={(e) => setForm({ ...form, mobile: e.target.value })} />
            </Field>
            <Field label="Email address" htmlFor="email" error={errors.email} hint="We'll send your booking details here.">
              <Input id="email" type="email" autoComplete="email" value={form.email} aria-invalid={Boolean(errors.email)} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </Field>
            <Field label="Number of guests" htmlFor="guests" error={errors.guests} hint={pool ? `Recommended ${pool.capacity_min}–${pool.capacity_max} guests.` : undefined}>
              <Input id="guests" type="number" inputMode="numeric" min={1} max={pool?.capacity_max} value={form.guests} aria-invalid={Boolean(errors.guests)} onChange={(e) => setForm({ ...form, guests: e.target.value })} />
            </Field>
            <Field label="Special requests (optional)" htmlFor="specialRequests" error={errors.specialRequests} className="sm:col-span-2">
              <Textarea id="specialRequests" rows={3} placeholder="Birthday setup, arrival time, etc." value={form.specialRequests} onChange={(e) => setForm({ ...form, specialRequests: e.target.value })} />
            </Field>
            <div className="flex justify-between sm:col-span-2">
              <Button type="button" variant="ghost" onClick={() => setStep(1)}>
                <ArrowLeft /> Back
              </Button>
              <Button type="submit">
                Review booking <ArrowRight />
              </Button>
            </div>
          </form>
        ) : null}

        {/* Step 4: review */}
        {step === 3 && pool && period ? (
          <div className="mt-6 space-y-6">
            <div className="rounded-2xl border border-line bg-white p-5 shadow-soft">
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                {[
                  ["Pool", pool.name],
                  ["Date", formatDate(date, "long")],
                  ["Period", period.name],
                  ["Guests", form.guests],
                  ["Name", form.fullName],
                  ["Mobile", form.mobile],
                  ["Email", form.email],
                  ["Special requests", form.specialRequests || "None"],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-xs font-semibold uppercase tracking-wider text-slate">{k}</dt>
                    <dd className="mt-0.5 font-medium text-navy">{v}</dd>
                  </div>
                ))}
              </dl>
              <button type="button" onClick={() => setStep(2)} className="mt-4 text-sm font-semibold text-royal hover:underline">
                Edit details
              </button>
            </div>

            <fieldset>
              <legend className="mb-3 text-sm font-semibold text-navy">How will you pay the reservation fee?</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {methods.map((m) => (
                  <label key={m} className={cn("flex cursor-pointer gap-3 rounded-xl border-2 bg-white p-4", paymentMethod === m ? "border-sun bg-sun-100/40" : "border-line")}>
                    <input type="radio" name="method" value={m} checked={paymentMethod === m} onChange={() => setPaymentMethod(m)} className="mt-1 accent-royal" />
                    <span>
                      <span className="block font-semibold text-navy">{m === "gcash" ? "GCash" : "Cash at the resort"}</span>
                      <span className="block text-xs text-slate">
                        {m === "gcash" ? "Send the fee via GCash and upload your proof of payment on the next page." : "Pay in person. Your date is held until the payment window ends."}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            {props.terms ? (
              <div className="max-h-40 overflow-y-auto rounded-xl bg-mist p-4 text-xs leading-relaxed text-slate">{props.terms}</div>
            ) : null}
            <label className="flex items-start gap-3 text-sm text-ink">
              <Checkbox checked={accept} onChange={(e) => setAccept(e.target.checked)} className="mt-0.5" aria-invalid={Boolean(errors.accept)} />
              <span>
                I agree to the <Link href="/policies" target="_blank" className="text-royal underline">reservation terms and cancellation policy</Link>
                {props.reservationFee > 0 && !props.feeRefundable ? ", including that the reservation fee is non-refundable" : ""}.
              </span>
            </label>
            {errors.accept ? <p role="alert" className="text-xs font-medium text-danger">{errors.accept}</p> : null}
            {submitError ? <p role="alert" className="rounded-xl bg-danger-50 px-4 py-3 text-sm font-medium text-danger">{submitError}</p> : null}
            <div className="flex justify-between">
              <Button variant="ghost" onClick={() => setStep(2)}>
                <ArrowLeft /> Back
              </Button>
              <Button variant="book" size="lg" onClick={submit} disabled={submitting || price === null}>
                {submitting ? <Loader2 className="animate-spin" /> : <ShieldCheck />}
                {submitting ? "Reserving…" : "Confirm reservation"}
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Summary */}
      <aside className="lg:sticky lg:top-24 lg:self-start">
        <div className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-white shadow-soft">
          {pool ? (
            <div className="relative aspect-[16/9]">
              <ResortImage src={pool.main_image_url} alt="" fill sizes="340px" className="object-cover" />
            </div>
          ) : null}
          <div className="p-5">
            <p className="eyebrow">Booking summary</p>
            <dl className="mt-4 space-y-2 text-sm">
              <Row label="Pool" value={pool?.name ?? "—"} />
              <Row label="Date" value={date ? formatDate(date) : "—"} />
              <Row label="Period" value={period?.name ?? "—"} />
              <Row label="Guests" value={form.guests || "—"} />
            </dl>
            <div className="my-4 border-t border-dashed border-line" />
            <dl className="space-y-2 text-sm">
              <Row label="Total" value={price !== null ? peso(price) : pool && date && periodId ? "Calculating…" : "—"} strong />
              {props.reservationFee > 0 ? <Row label="Reservation fee (due now)" value={price !== null ? peso(fee) : "—"} highlight /> : null}
              {price !== null && props.reservationFee > 0 ? <Row label="Balance at the resort" value={peso(price - fee)} /> : null}
            </dl>
            <p className="mt-4 text-xs leading-relaxed text-slate">
              Your date is held for {props.holdHours} hours while you complete payment. Payments are verified by our staff before your booking is confirmed.
            </p>
          </div>
        </div>
      </aside>
    </div>
  );
}

function Row({ label, value, strong, highlight }: { label: string; value: React.ReactNode; strong?: boolean; highlight?: boolean }) {
  return (
    <div className={cn("flex justify-between gap-3", highlight && "rounded-lg bg-sun-100 px-2 py-1.5")}>
      <dt className="text-slate">{label}</dt>
      <dd className={cn("text-right font-semibold text-navy", strong && "text-base")}>{value}</dd>
    </div>
  );
}
