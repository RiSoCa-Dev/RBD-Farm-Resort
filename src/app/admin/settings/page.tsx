import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, Circle } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getSettingsMap, sv } from "@/server/settings-admin";
import { toggleSetupItem } from "@/server/actions/settings";
import { emailConfigured } from "@/lib/email";
import { PageHeader } from "@/components/admin/page-header";
import { AccountForm, BookingSettingsForm, type AccountValue } from "@/components/admin/settings-forms";
import { InlineAction } from "@/components/admin/inline-action";
import { Badge, Card, CardBody, CardHeader } from "@/components/ui/card";
import { formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Settings" };

const ACCOUNTS = [
  { method: "gcash", key: "booking.gcash", title: "GCash account", description: "Needed before guests can pay by GCash." },
  { method: "maya", key: "booking.maya", title: "Maya account", description: "Needed before guests can pay by Maya." },
  { method: "bank_transfer", key: "booking.bank", title: "Bank account", description: "Needed before guests can pay by bank transfer." },
] as const;

export default async function SettingsPage() {
  await requirePermission("settings.manage", "/admin/settings");
  const supabase = await createClient();
  const [s, { data: items }] = await Promise.all([
    getSettingsMap(),
    supabase.from("setup_items").select("key, label, description, link, confirmed_at, confirmer:profiles!setup_items_confirmed_by_fkey(full_name)").order("sort_order"),
  ]);
  const setup = (items ?? []) as unknown as { key: string; label: string; description: string; link: string; confirmed_at: string | null; confirmer: { full_name: string } | null }[];
  const done = setup.filter((i) => i.confirmed_at).length;
  const num = (k: string, d: number) => (Number.isFinite(Number(s[k])) ? Number(s[k]) : d);
  const accounts = ACCOUNTS.map((a) => ({ ...a, value: { account_name: "", account_number: "", qr_image_url: null, ...((s[a.key] ?? {}) as Partial<AccountValue>) } }));

  return (
    <>
      <PageHeader title="Settings" description="Rules for bookings and payments. Website text and photos are in Website content." />
      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <div className="grid content-start gap-6">
          <Card>
            <CardHeader title="Booking and payment rules" />
            <CardBody>
              <BookingSettingsForm
                value={{
                  depositPercent: num("booking.deposit_percent", 30),
                  cashHoldHours: num("booking.cash_hold_hours", 24),
                  paymentNote: sv(s, "booking.payment_note"),
                  provisionalRates: s["pricing.provisional"] !== false,
                  feeRefundable: s["booking.fee_refundable"] === true,
                  holdHours: num("booking.hold_hours", 24),
                  minNoticeHours: num("booking.min_notice_hours", 2),
                  maxAdvanceDays: num("booking.max_advance_days", 180),
                  methods: (s["booking.payment_methods"] ?? []) as string[],
                  allowFullPayment: s["booking.allow_full_payment"] !== false,
                  allowCustomerCancellation: s["booking.allow_customer_cancellation"] !== false,
                  cancellationCutoffHours: num("booking.cancellation_cutoff_hours", 48),
                  autoConfirm: s["booking.auto_confirm_on_payment"] !== false,
                  notifyEmail: sv(s, "system.notify_email"),
                }}
              />
            </CardBody>
          </Card>
          {accounts.map((a) => (
            <Card key={a.method}>
              <CardHeader title={a.title} description={a.description} action={a.value.account_number ? <Badge tone="green">Set up</Badge> : <Badge tone="amber">Not set</Badge>} />
              <CardBody><AccountForm method={a.method} value={a.value} /></CardBody>
            </Card>
          ))}
          <Card>
            <CardHeader title="System" />
            <CardBody className="grid gap-2 text-sm">
              <p>Time zone: <strong>{sv(s, "system.timezone", "Asia/Manila")}</strong>. Currency: <strong>{sv(s, "system.currency", "PHP")}</strong>.</p>
              <p>
                Email sending: {emailConfigured() ? <Badge tone="green">Configured</Badge> : <Badge tone="amber">Not configured</Badge>}{" "}
                <span className="text-slate">{emailConfigured() ? "Guests get booking updates by email." : "Add RESEND_API_KEY and EMAIL_FROM on the server to send emails. Until then guests check their booking page."}</span>
              </p>
              <p className="text-slate">SMS notifications are not connected.</p>
            </CardBody>
          </Card>
        </div>
        <Card className="h-fit">
          <CardHeader title="Launch checklist" description={`${done} of ${setup.length} confirmed`} />
          <div className="mx-5 mt-4 h-2 overflow-hidden rounded-full bg-mist"><div className="h-full bg-gold" style={{ width: `${setup.length ? (done / setup.length) * 100 : 0}%` }} /></div>
          <ul className="grid gap-1 p-3">
            {setup.map((i) => (
              <li key={i.key} className="flex items-start gap-3 rounded-xl p-2 hover:bg-ivory/60">
                {i.confirmed_at ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" /> : <Circle className="mt-0.5 size-5 shrink-0 text-slate" />}
                <div className="flex-1 text-sm">
                  <Link href={i.link} className="font-semibold text-forest hover:text-palm hover:underline">{i.label}</Link>
                  <p className="text-slate">{i.description}</p>
                  {i.confirmed_at ? <p className="text-xs text-success">Confirmed by {i.confirmer?.full_name || "staff"}, {formatDateTime(i.confirmed_at)}</p> : null}
                </div>
                <InlineAction action={toggleSetupItem} fields={{ key: i.key, confirmed: i.confirmed_at ? "false" : "true" }}>
                  {i.confirmed_at ? "Undo" : "Mark done"}
                </InlineAction>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
