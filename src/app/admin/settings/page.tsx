import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, Circle } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getSettingsMap, sv } from "@/server/settings-admin";
import { toggleSetupItem } from "@/server/actions/settings";
import { emailConfigured } from "@/lib/email";
import { PageHeader } from "@/components/admin/page-header";
import { BookingSettingsForm, GcashForm } from "@/components/admin/settings-forms";
import { InlineAction } from "@/components/admin/inline-action";
import { Badge, Card, CardBody, CardHeader } from "@/components/ui/card";
import { formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Settings" };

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
  const gcash = (s["booking.gcash"] ?? { account_name: "", account_number: "", qr_image_url: null }) as { account_name: string; account_number: string; qr_image_url: string | null };

  return (
    <>
      <PageHeader title="Settings" description="Business rules for bookings and payments. Website text and photos live in Website Content." />
      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <div className="grid content-start gap-6">
          <Card>
            <CardHeader title="Booking & payment rules" />
            <CardBody>
              <BookingSettingsForm
                value={{
                  mode: sv(s, "booking.mode", "whole_day"),
                  reservationFee: num("booking.reservation_fee", 1000),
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
          <Card>
            <CardHeader title="GCash receiving account" description="Required before customers can pay by GCash." action={gcash.account_number ? <Badge tone="green">Set up</Badge> : <Badge tone="amber">Not set</Badge>} />
            <CardBody><GcashForm value={gcash} /></CardBody>
          </Card>
          <Card>
            <CardHeader title="System" />
            <CardBody className="grid gap-2 text-sm">
              <p>Time zone: <strong>{sv(s, "system.timezone", "Asia/Manila")}</strong> · Currency: <strong>{sv(s, "system.currency", "PHP")}</strong></p>
              <p>
                Email sending: {emailConfigured() ? <Badge tone="green">Configured</Badge> : <Badge tone="amber">Not configured</Badge>}{" "}
                <span className="text-slate">Set RESEND_API_KEY and EMAIL_FROM on the server. Until then, emails are logged as skipped and customers rely on the tracking page.</span>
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
              <li key={i.key} className="flex items-start gap-3 rounded-xl p-2 hover:bg-pale/60">
                {i.confirmed_at ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" /> : <Circle className="mt-0.5 size-5 shrink-0 text-slate" />}
                <div className="flex-1 text-sm">
                  <Link href={i.link} className="font-semibold text-navy hover:text-royal hover:underline">{i.label}</Link>
                  <p className="text-slate">{i.description}</p>
                  {i.confirmed_at ? <p className="text-xs text-success">Confirmed by {i.confirmer?.full_name || "staff"} · {formatDateTime(i.confirmed_at)}</p> : null}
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
