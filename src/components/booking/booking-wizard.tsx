"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, Banknote, ChevronUp, Landmark, Loader2, Smartphone, Tag, WifiOff, X } from "lucide-react";
import { AvailabilityCalendar } from "@/components/booking/availability-calendar";
import { PartyFields, ScheduleFields } from "@/components/booking/reservation-fields";
import { ResortImage } from "@/components/shared/resort-image";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Textarea } from "@/components/ui/form";
import { Sheet } from "@/components/ui/sheet";
import { useQuote, type QuoteState } from "@/hooks/use-quote";
import { useOnline } from "@/hooks/use-online";
import { EMPTY_DRAFT, isWalkIn, scheduleComplete, toSelection, type Draft, type Way } from "@/lib/draft";
import { bookingChoices } from "@/lib/facilities";
import { PAYMENT_METHOD, formatDate, peso } from "@/lib/format";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import type { FacilityAddon, Pool, PricePackage } from "@/types";

type Method = "gcash" | "maya" | "bank_transfer" | "cash";

interface Props {
  facilities: Pool[];
  packages: PricePackage[];
  addons: FacilityAddon[];
  methods: Method[];
  depositPercent: number;
  feeRefundable: boolean;
  holdHours: number;
  cashHoldHours: number;
  lastDay: string;
  provisional: boolean;
  initial: { facility?: string; way?: Way; date?: string; packageId?: string };
  prefill: { fullName: string; email: string };
}

interface Contact {
  fullName: string;
  mobile: string;
  email: string;
  eventType: string;
  setup: string;
  requests: string;
}

const STEPS = ["Facility", "Date", "Time", "Guests", "Summary", "Payment", "Done"] as const;
const TITLES = ["What would you like to book?", "Choose a date", "Choose a time", "Who's coming?", "Check your booking", "How would you like to pay?"];
const EVENT_TYPES = ["Birthday", "Family reunion", "Wedding", "Baptism", "Company outing", "Other"];
const STORE = "rbd-booking-draft";

const METHOD_INFO: Record<Method, { icon: typeof Smartphone; text: string }> = {
  gcash: { icon: Smartphone, text: "Send the deposit with GCash, then upload your receipt." },
  maya: { icon: Smartphone, text: "Send the deposit with Maya, then upload your receipt." },
  bank_transfer: { icon: Landmark, text: "Transfer the deposit, then upload your receipt." },
  cash: { icon: Banknote, text: "Pay when you arrive. Our team confirms your request first." },
};

const scheduleTitle = (f: Pool | undefined, way: Way) => (f?.kind === "room" ? "How many nights?" : f && isWalkIn(f.kind, way) ? "Choose a session" : TITLES[2]);

export function BookingWizard(props: Props) {
  // The saved draft lives in the browser only, so render the form after hydration.
  const ready = useSyncExternalStore(() => () => undefined, () => true, () => false);
  if (!ready) return <WizardSkeleton />;
  return <Wizard {...props} />;
}

export function WizardSkeleton() {
  return (
    <div className="space-y-4" aria-hidden="true">
      <div className="skeleton h-2 w-full" />
      <div className="skeleton h-9 w-2/3" />
      <div className="grid gap-4 sm:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton h-52" />
        ))}
      </div>
    </div>
  );
}

function loadDraft(): { facilityId: string; draft: Draft; contact: Contact } | null {
  try {
    const raw = sessionStorage.getItem(STORE);
    return raw ? (JSON.parse(raw) as { facilityId: string; draft: Draft; contact: Contact }) : null;
  } catch {
    return null;
  }
}

function Wizard(props: Props) {
  const { facilities, packages, addons, methods } = props;
  const router = useRouter();
  const choicesOpen = bookingChoices(facilities, packages);
  const online = useOnline();
  const [start] = useState(() => {
    const saved = loadDraft();
    const wanted = facilities.find((f) => f.slug === props.initial.facility || f.id === props.initial.facility);
    const blank: Contact = { fullName: props.prefill.fullName, mobile: "", email: props.prefill.email, eventType: "", setup: "", requests: "" };
    const ways = choicesOpen.filter((c) => c.facility.id === wanted?.id);
    const choice = ways.find((c) => c.way === props.initial.way) ?? (ways.length === 1 ? ways[0] : undefined);
    if (choice && wanted) {
      const keep = saved?.facilityId === wanted.id && saved.draft.way === choice.way ? { ...EMPTY_DRAFT, ...saved.draft } : freshDraft(choice, packages);
      const draft = { ...keep, date: props.initial.date ?? keep.date, packageId: props.initial.packageId ?? keep.packageId };
      return { facilityId: wanted.id, draft, contact: saved?.contact ?? blank, step: props.initial.date ? 2 : 1 };
    }
    if (!wanted && saved && facilities.some((f) => f.id === saved.facilityId)) return { facilityId: saved.facilityId, draft: { ...EMPTY_DRAFT, ...saved.draft }, contact: { ...blank, ...saved.contact }, step: 0 };
    // The public pool can be booked two ways, so the guest chooses first.
    return { facilityId: "", draft: { ...EMPTY_DRAFT, date: props.initial.date ?? "" }, contact: blank, step: 0 };
  });
  const [facilityId, setFacilityId] = useState(start.facilityId);
  const [choices, setDraft] = useState<Draft>(start.draft);
  const [contact, setContact] = useState<Contact>(start.contact);
  const [step, setStep] = useState(start.step);
  const [direction, setDirection] = useState(1);
  const [method, setMethod] = useState<Method | "">(methods.length === 1 ? methods[0] : "");
  const [accept, setAccept] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sheet, setSheet] = useState(false);
  const attempt = useRef<{ key: string; payload: string } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  const facility = facilities.find((f) => f.id === facilityId);
  const own = packages.filter((p) => p.pool_id === facilityId);
  const chosen = choicesOpen.find((c) => c.facility.id === facilityId && (c.facility.kind !== "public_pool" || c.way === choices.way));
  // With a single package there is nothing to choose, so it is already picked.
  const draft = !choices.packageId && own.length === 1 ? { ...choices, packageId: own[0].id } : choices;
  const selection = facility ? toSelection(facility, draft) : null;
  const quoteState = useQuote(facility?.id, selection);
  const { quote, error: quoteError, loading: quoting } = quoteState;

  useEffect(() => {
    try {
      sessionStorage.setItem(STORE, JSON.stringify({ facilityId, draft: choices, contact }));
    } catch {
      // Private browsing: the draft simply isn't remembered.
    }
  }, [facilityId, choices, contact]);

  useEffect(() => {
    if (!moved.current) return;
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [step]);

  const patch = useCallback((p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p })), []);
  const go = (to: number) => {
    moved.current = true;
    setDirection(to > step ? 1 : -1);
    setErrors({});
    setSubmitError(null);
    setStep(to);
  };

  function validateGuests() {
    const e: Record<string, string> = {};
    if (contact.fullName.trim().length < 2) e.fullName = "Please enter your full name.";
    const mobile = contact.mobile.replace(/[\s\-()]/g, "");
    if (!/^\+?\d{10,13}$/.test(mobile)) e.mobile = "Enter a valid mobile number, e.g. 0917 123 4567.";
    if (contact.email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(contact.email.trim())) e.email = "Enter a valid email address, or leave it blank.";
    if (facility?.kind === "event_area" && contact.eventType.trim().length < 2) e.eventType = "Tell us what kind of event it is.";
    if (draft.adults < 1) e.guests = "Enter how many guests are coming.";
    setErrors(e);
    if (Object.keys(e).length) {
      haptic("error");
      requestAnimationFrame(() => document.getElementById(Object.keys(e)[0])?.focus());
      return false;
    }
    return true;
  }

  async function submit() {
    if (!facility || !selection) return;
    const e: Record<string, string> = {};
    if (!method) e.paymentMethod = "Choose how you'd like to pay.";
    if (!accept) e.acceptTerms = "Please accept the booking terms to continue.";
    setErrors(e);
    if (Object.keys(e).length) return haptic("error");
    const body = {
      facilityId: facility.id,
      selection,
      fullName: contact.fullName,
      mobile: contact.mobile,
      email: contact.email,
      eventType: facility.kind === "event_area" ? contact.eventType : "",
      setupRequirements: facility.kind === "event_area" ? contact.setup : "",
      specialRequests: contact.requests,
      paymentMethod: method,
      acceptTerms: true,
    };
    // Retrying the same details reuses the same key, so a lost connection can never book twice.
    const payload = JSON.stringify(body);
    if (attempt.current?.payload !== payload) attempt.current = { key: crypto.randomUUID(), payload };
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch("/api/bookings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, idempotencyKey: attempt.current.key }) });
      const json = (await res.json()) as { reference?: string; token?: string | null; error?: string; code?: string; fields?: Record<string, string> };
      if (!res.ok || !json.reference) {
        haptic("error");
        setSubmitError(json.error ?? "We couldn't complete your booking. Please try again.");
        if (json.fields) setErrors(json.fields);
        if (json.code === "SLOT_TAKEN" || json.code === "CAPACITY_EXCEEDED") {
          attempt.current = null;
          moved.current = true;
          setDirection(-1);
          setDraft((d) => ({ ...d, startTime: "", periodId: "" }));
          setStep(facility.kind === "room" ? 1 : 2);
        }
        setSubmitting(false);
        return;
      }
      haptic("success");
      try {
        sessionStorage.removeItem(STORE);
      } catch {
        // Nothing stored.
      }
      router.push(json.token ? `/my-bookings/${json.reference}?t=${json.token}&new=1` : `/my-bookings?reference=${json.reference}`);
    } catch {
      haptic("error");
      setSubmitError("We lost the connection before the resort answered. Reconnect and tap again: you won't be booked twice.");
      setSubmitting(false);
    }
  }

  const canContinue =
    step === 0 ? Boolean(chosen) : step === 1 ? Boolean(draft.date) : step === 2 ? Boolean(facility && scheduleComplete(facility, draft)) && !quoteError : step === 3 ? !quoteError || Boolean(draft.promoCode) : step === 4 ? Boolean(quote?.available) && !quoteError && !quoting : true;

  function next() {
    haptic();
    if (step === 3 && !validateGuests()) return;
    if (step === 5) return void submit();
    go(step + 1);
  }

  const showTotal = Boolean(quote && step >= 2);
  const isRoomConflict = step === 1 && submitError;

  return (
    <div className="grid gap-10 pb-32 lg:grid-cols-[1fr_360px] lg:pb-0">
      <div className="min-w-0">
        <nav aria-label="Booking progress" className="mb-6">
          <ol className="flex gap-1.5">
            {STEPS.map((label, i) => (
              <li key={label} className="flex-1" aria-current={i === step ? "step" : undefined}>
                <span className="block h-1.5 overflow-hidden rounded-full bg-line">
                  <motion.span className="block h-full origin-left rounded-full bg-palm" initial={false} animate={{ scaleX: i <= step ? 1 : 0 }} transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }} />
                </span>
                <span className={cn("mt-1.5 hidden text-xs font-medium sm:block", i === step ? "text-forest" : "text-slate")}>{label}</span>
              </li>
            ))}
          </ol>
          <p className="mt-2 text-sm text-slate sm:hidden">
            Step {step + 1} of {STEPS.length}: {STEPS[step]}
          </p>
        </nav>

        <h2 ref={heading} tabIndex={-1} className="text-3xl text-forest outline-none sm:text-4xl">
          {step === 2 ? scheduleTitle(facility, draft.way) : TITLES[step]}
        </h2>
        {!online ? (
          <p role="status" className="mt-4 flex items-center gap-2 rounded-xl bg-warning-50 px-4 py-3 text-sm font-medium text-warning">
            <WifiOff className="size-4 shrink-0" /> You&apos;re offline. Your choices are kept, and you can finish once you reconnect.
          </p>
        ) : null}
        {isRoomConflict || (step === 2 && submitError) ? <p role="alert" className="mt-4 rounded-xl bg-danger-50 px-4 py-3 text-sm font-medium text-danger">{submitError}</p> : null}

        <AnimatePresence mode="wait" initial={false} custom={direction}>
          <motion.div
            key={step}
            initial={{ opacity: 0, x: direction * 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: direction * -16 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            className="mt-6"
          >
            {step === 0 ? (
              <div className="grid gap-4 sm:grid-cols-2">
                {choicesOpen.length === 0 ? <p className="text-slate">Online booking isn&apos;t open yet. Please contact us.</p> : null}
                {choicesOpen.map((c) => {
                  const picked = chosen?.key === c.key;
                  return (
                    <button
                      key={c.key}
                      type="button"
                      aria-pressed={picked}
                      onClick={() => {
                        haptic();
                        if (!picked) {
                          setFacilityId(c.facility.id);
                          setDraft({ ...freshDraft(c, packages), date: facilityId ? "" : choices.date });
                        }
                        go(1);
                      }}
                      className={cn("group flex overflow-hidden rounded-[var(--radius-card)] border-2 bg-white text-left shadow-soft transition-shadow hover:shadow-lift sm:flex-col", picked ? "border-forest" : "border-transparent")}
                    >
                      <span className="relative w-32 shrink-0 sm:aspect-[16/10] sm:w-full">
                        <ResortImage src={c.facility.main_image_url} alt="" fill sizes="(min-width: 640px) 33vw, 130px" className="object-cover" />
                      </span>
                      <span className="flex-1 p-4">
                        <span className="block font-display text-xl text-forest">{c.title}</span>
                        <span className="mt-1 block text-sm text-slate">{c.text}</span>
                        <span className="mt-2 block text-sm text-slate">
                          <span className="font-semibold text-palm">{c.price.amount}</span> {c.price.unit}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : null}

            {step === 1 && facility ? (
              <AvailabilityCalendar
                facilityId={facility.id}
                exclusive={facility.kind === "public_pool" && draft.way === "exclusive"}
                value={draft.date || undefined}
                nights={facility.kind === "room" ? draft.nights : undefined}
                lastDay={props.lastDay}
                onChange={(date) => patch({ date, periodId: "", startTime: "" })}
              />
            ) : null}

            {step === 2 && facility ? <ScheduleFields facility={facility} packages={packages} addons={addons} draft={draft} onChange={patch} /> : null}

            {step === 3 && facility ? (
              <form
                id="guest-form"
                noValidate
                className="space-y-8"
                onSubmit={(e) => {
                  e.preventDefault();
                  next();
                }}
              >
                <div>
                  <PartyFields facility={facility} packages={packages} addons={addons} draft={draft} onChange={patch} />
                  {errors.guests ? <p role="alert" className="mt-2 text-sm font-medium text-danger">{errors.guests}</p> : null}
                </div>
                {facility.kind === "event_area" ? (
                  <div className="grid gap-4">
                    <Field label="Type of event" htmlFor="eventType" error={errors.eventType}>
                      <Input id="eventType" list="event-types" value={contact.eventType} maxLength={80} placeholder="Birthday, reunion, wedding" aria-invalid={Boolean(errors.eventType)} onChange={(e) => setContact({ ...contact, eventType: e.target.value })} />
                      <datalist id="event-types">{EVENT_TYPES.map((t) => <option key={t} value={t} />)}</datalist>
                    </Field>
                    <Field label="Setup requirements (optional)" htmlFor="setup">
                      <Textarea id="setup" rows={3} maxLength={1000} value={contact.setup} placeholder="Table layout, sound system, cake table" onChange={(e) => setContact({ ...contact, setup: e.target.value })} />
                    </Field>
                  </div>
                ) : null}
                <div className="grid gap-4 sm:grid-cols-2">
                  <h3 className="font-sans text-lg font-semibold text-forest sm:col-span-2">Your contact details</h3>
                  <Field label="Full name" htmlFor="fullName" error={errors.fullName} className="sm:col-span-2">
                    <Input id="fullName" autoComplete="name" value={contact.fullName} aria-invalid={Boolean(errors.fullName)} onChange={(e) => setContact({ ...contact, fullName: e.target.value })} />
                  </Field>
                  <Field label="Mobile number" htmlFor="mobile" error={errors.mobile}>
                    <Input id="mobile" type="tel" inputMode="tel" autoComplete="tel" placeholder="0917 123 4567" value={contact.mobile} aria-invalid={Boolean(errors.mobile)} onChange={(e) => setContact({ ...contact, mobile: e.target.value })} />
                  </Field>
                  <Field label="Email (optional)" htmlFor="email" error={errors.email} hint="For your confirmation and updates.">
                    <Input id="email" type="email" autoComplete="email" value={contact.email} aria-invalid={Boolean(errors.email)} onChange={(e) => setContact({ ...contact, email: e.target.value })} />
                  </Field>
                  <Field label="Special requests (optional)" htmlFor="requests" className="sm:col-span-2">
                    <Textarea id="requests" rows={3} maxLength={1000} value={contact.requests} onChange={(e) => setContact({ ...contact, requests: e.target.value })} />
                  </Field>
                </div>
                <button type="submit" className="hidden" tabIndex={-1}>Continue</button>
              </form>
            ) : null}

            {step === 4 && facility ? (
              <div className="space-y-6">
                <div className="rounded-[var(--radius-card)] border border-line bg-white p-5 shadow-soft">
                  <dl className="grid gap-4 text-sm sm:grid-cols-2">
                    <Detail label="Facility" value={chosen?.title ?? facility.name} onEdit={() => go(0)} />
                    <Detail label="Date" value={formatDate(draft.date, "long")} onEdit={() => go(1)} />
                    <Detail label={facility.kind === "room" ? "Stay" : "Schedule"} value={quote?.label ?? "Checking"} onEdit={() => go(2)} />
                    <Detail label="Guests" value={partyText(draft, facility)} onEdit={() => go(3)} />
                    <Detail label="Name" value={contact.fullName} onEdit={() => go(3)} />
                    <Detail label="Mobile" value={contact.mobile} onEdit={() => go(3)} />
                    {contact.eventType && facility.kind === "event_area" ? <Detail label="Event" value={contact.eventType} onEdit={() => go(3)} /> : null}
                  </dl>
                </div>
                <div className="rounded-[var(--radius-card)] border border-line bg-white p-5 shadow-soft">
                  <PriceBreakdown state={quoteState} />
                  <PromoField value={draft.promoCode} error={draft.promoCode ? quoteError : null} applied={Boolean(quote?.promo_code)} onApply={(promoCode) => patch({ promoCode })} />
                </div>
                {quoteError && !draft.promoCode ? <p role="alert" className="rounded-xl bg-danger-50 px-4 py-3 text-sm font-medium text-danger">{quoteError}</p> : null}
                {props.provisional ? <p className="text-sm text-slate">These are provisional rates. The resort will confirm the final amount with you.</p> : null}
              </div>
            ) : null}

            {step === 5 && quote ? (
              <div className="space-y-6">
                <fieldset>
                  <legend className="sr-only">Payment method</legend>
                  <div className="grid gap-3">
                    {methods.map((m) => {
                      const { icon: Icon, text } = METHOD_INFO[m];
                      return (
                        <label key={m} className={cn("flex cursor-pointer items-center gap-4 rounded-2xl border-2 bg-white p-4 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-aqua-700", method === m ? "border-forest bg-palm/5" : "border-line")}>
                          <input type="radio" name="method" className="sr-only" checked={method === m} onChange={() => { haptic(); setMethod(m); }} />
                          <Icon className="size-6 shrink-0 text-bronze" aria-hidden="true" />
                          <span>
                            <span className="block font-semibold text-forest">{m === "cash" ? "Pay at the resort" : PAYMENT_METHOD[m]}</span>
                            <span className="block text-sm text-slate">{text}</span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  {errors.paymentMethod ? <p role="alert" className="mt-2 text-sm font-medium text-danger">{errors.paymentMethod}</p> : null}
                </fieldset>
                <div className="rounded-2xl bg-ivory p-5 text-sm leading-relaxed text-ink">
                  {method === "cash" ? (
                    <p>We hold your slot for up to {props.cashHoldHours} hours while our team reviews the request. It isn&apos;t a confirmed booking until we confirm it.</p>
                  ) : (
                    <p>
                      Your deposit is <strong>{peso(quote.deposit)}</strong> and the balance of {peso(quote.balance)} is paid at the resort. After you continue, we hold your slot for {props.holdHours} hours and show where to send the deposit. Staff check every payment by hand.
                    </p>
                  )}
                </div>
                <div>
                  <label className="flex min-h-11 items-start gap-3 text-sm text-ink">
                    <Checkbox checked={accept} onChange={(e) => setAccept(e.target.checked)} className="mt-0.5 size-5" aria-invalid={Boolean(errors.acceptTerms)} />
                    <span>
                      I agree to the <Link href="/policies" target="_blank" className="font-medium text-palm underline">booking terms and cancellation policy</Link>
                      {!props.feeRefundable ? ", including that the deposit is non-refundable" : ""}.
                    </span>
                  </label>
                  {errors.acceptTerms ? <p role="alert" className="mt-1 text-sm font-medium text-danger">{errors.acceptTerms}</p> : null}
                </div>
                {submitError ? <p role="alert" className="rounded-xl bg-danger-50 px-4 py-3 text-sm font-medium text-danger">{submitError}</p> : null}
              </div>
            ) : null}
          </motion.div>
        </AnimatePresence>

        {/* Actions: fixed within thumb reach on phones, inline on larger screens. */}
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-paper/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur-md lg:static lg:mt-8 lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
          {showTotal && quote ? (
            <button type="button" onClick={() => setSheet(true)} className="mb-2 flex min-h-11 w-full items-center justify-between rounded-xl px-1 text-left lg:hidden">
              <span className="text-sm text-slate">
                {facility?.name}, {formatDate(draft.date, "short")}
              </span>
              <span className="flex items-center gap-1.5 text-lg font-semibold tabular-nums text-forest">
                {peso(quote.total, { whole: true })}
                <ChevronUp className="size-4 text-slate" aria-hidden="true" />
                <span className="sr-only">, view price details</span>
              </span>
            </button>
          ) : null}
          <div className="flex gap-3">
            {step > 0 ? (
              <Button type="button" variant="outline" size="lg" className="px-5" onClick={() => go(step - 1)} disabled={submitting}>
                <ArrowLeft /> <span className="max-sm:sr-only">Back</span>
              </Button>
            ) : null}
            {step > 0 || chosen ? (
              <Button type="button" variant={step === 5 ? "book" : "primary"} size="lg" className="flex-1 lg:ml-auto lg:flex-none" onClick={next} disabled={!canContinue || submitting || (step === 5 && !online)}>
                {submitting ? <Loader2 className="animate-spin" /> : null}
                {step === 5 ? (submitting ? "Reserving your slot" : method === "cash" ? "Send booking request" : "Reserve and pay deposit") : "Continue"}
                {step < 5 ? <ArrowRight /> : null}
              </Button>
            ) : null}
          </div>
          {(step === 2 || step === 3) && quoteError && !draft.promoCode ? <p role="alert" className="mt-2 text-sm font-medium text-danger">{quoteError}</p> : null}
        </div>
      </div>

      <aside className="hidden lg:sticky lg:top-28 lg:block lg:self-start" aria-label="Booking summary">
        <div className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-white shadow-soft">
          {facility ? (
            <div className="relative aspect-[16/9]">
              <ResortImage src={facility.main_image_url} alt="" fill sizes="360px" className="object-cover" />
            </div>
          ) : null}
          <div className="p-5">
            <p className="font-display text-2xl text-forest">{chosen?.title ?? "Your booking"}</p>
            <p className="mt-1 text-sm text-slate">
              {draft.date ? formatDate(draft.date, "long") : "Choose a facility and date to see your total."}
              {quote && step >= 2 ? <span className="block">{quote.label}</span> : null}
            </p>
            {quote && step >= 2 ? <div className="mt-4 border-t border-line pt-4"><PriceBreakdown state={quoteState} /></div> : null}
          </div>
        </div>
      </aside>

      <Sheet open={sheet} onOpenChange={setSheet} title="Price details" description={facility && quote ? `${facility.name}, ${formatDate(draft.date)}` : undefined}>
        <PriceBreakdown state={quoteState} />
      </Sheet>
    </div>
  );
}

/** Starting choices for a facility, with a sensible group size. */
function freshDraft(c: { facility: Pool; way: Way }, packages: PricePackage[]): Draft {
  const pack = packages.find((p) => p.pool_id === c.facility.id);
  const group = c.way === "exclusive" ? (pack?.min_guests ?? c.facility.capacity_min) : 1;
  return { ...EMPTY_DRAFT, way: c.way, adults: c.facility.kind === "event_area" ? 30 : Math.max(2, group) };
}

function partyText(d: Draft, f: Pool) {
  if (f.kind === "event_area") return `${d.adults} expected`;
  return [`${d.adults} ${d.adults === 1 ? "adult" : "adults"}`, d.children ? `${d.children} ${d.children === 1 ? "child" : "children"}` : "", d.toddlers ? `${d.toddlers} aged ${f.free_child_age} and below` : "", d.cottages && isWalkIn(f.kind, d.way) ? `${d.cottages} ${d.cottages === 1 ? "cottage" : "cottages"}` : ""].filter(Boolean).join(", ");
}

function Detail({ label, value, onEdit }: { label: string; value: string; onEdit: () => void }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <dt className="text-slate">{label}</dt>
        <dd className="mt-0.5 break-words font-semibold text-forest">{value}</dd>
      </div>
      <button type="button" onClick={onEdit} className="-my-1 min-h-9 shrink-0 px-1 font-medium text-palm underline-offset-4 hover:underline">
        Edit<span className="sr-only"> {label}</span>
      </button>
    </div>
  );
}

export function PriceBreakdown({ state }: { state: QuoteState }) {
  const { quote, loading } = state;
  if (!quote) return <p className="text-sm text-slate">Your total appears here once you choose a schedule.</p>;
  return (
    <dl className={cn("space-y-2 text-sm transition-opacity", loading && "opacity-50")} aria-busy={loading}>
      {quote.items.map((i, n) => (
        <div key={n} className="flex justify-between gap-4">
          <dt className="text-slate">
            {i.description}
            {i.quantity > 1 ? ` × ${i.quantity}` : ""}
          </dt>
          <dd className="font-medium tabular-nums text-forest">{Number(i.amount) === 0 ? "Free" : peso(i.amount)}</dd>
        </div>
      ))}
      {quote.discount > 0 ? (
        <div className="flex justify-between gap-4 text-success">
          <dt>{quote.promo_name ?? "Discount"}</dt>
          <dd className="font-medium tabular-nums">-{peso(quote.discount)}</dd>
        </div>
      ) : null}
      <div className="flex items-baseline justify-between gap-4 border-t border-line pt-3">
        <dt className="font-semibold text-forest">Total</dt>
        <dd className="text-2xl font-semibold tabular-nums text-forest">{peso(quote.total)}</dd>
      </div>
      <div className="flex justify-between gap-4">
        <dt className="text-slate">Deposit ({Number(quote.deposit_percent)}%)</dt>
        <dd className="font-medium tabular-nums text-forest">{peso(quote.deposit)}</dd>
      </div>
      <div className="flex justify-between gap-4">
        <dt className="text-slate">Balance at the resort</dt>
        <dd className="font-medium tabular-nums text-forest">{peso(quote.balance)}</dd>
      </div>
    </dl>
  );
}

function PromoField({ value, error, applied, onApply }: { value: string; error: string | null; applied: boolean; onApply: (code: string) => void }) {
  const [text, setText] = useState(value);
  const [open, setOpen] = useState(Boolean(value));
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-3 flex min-h-11 items-center gap-2 text-sm font-medium text-palm">
        <Tag className="size-4" /> Add a promo code
      </button>
    );
  return (
    <div className="mt-4 border-t border-line pt-4">
      <Field label="Promo code" htmlFor="promo" error={error ?? undefined} hint={applied ? "Code applied." : undefined}>
        <div className="flex gap-2">
          <Input id="promo" value={text} autoCapitalize="characters" autoComplete="off" maxLength={20} onChange={(e) => setText(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} />
          {value ? (
            <Button type="button" variant="outline" aria-label="Remove promo code" onClick={() => { setText(""); onApply(""); setOpen(false); }} className="h-12 sm:h-11"><X /></Button>
          ) : (
            <Button type="button" variant="outline" disabled={text.length < 3} onClick={() => onApply(text)} className="h-12 sm:h-11">Apply</Button>
          )}
        </div>
      </Field>
    </div>
  );
}
