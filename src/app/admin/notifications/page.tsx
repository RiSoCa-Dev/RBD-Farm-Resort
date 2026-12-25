import type { Metadata } from "next";
import Link from "next/link";
import { Bell, CheckCheck, Mail } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { markNotificationsRead } from "@/server/actions/staff";
import { emailConfigured } from "@/lib/email";
import { PageHeader } from "@/components/admin/page-header";
import { InlineAction } from "@/components/admin/inline-action";
import { Badge, Card, CardHeader, EmptyState } from "@/components/ui/card";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { formatDateTime, type Tone } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const user = await requirePermission("notifications.view", "/admin/notifications");
  const supabase = await createClient();
  const canDeliveries = user.permissions.has("audit.view");
  const [{ data: notes }, { data: reads }, deliveries] = await Promise.all([
    supabase.from("notifications").select("id, type, title, body, link, created_at").order("created_at", { ascending: false }).limit(100),
    supabase.from("notification_reads").select("notification_id").eq("user_id", user.id),
    canDeliveries
      ? supabase.from("notification_deliveries").select("id, channel, recipient, template, subject, status, error, created_at").order("created_at", { ascending: false }).limit(50)
      : Promise.resolve({ data: [] }),
  ]);
  const read = new Set((reads ?? []).map((r) => r.notification_id as string));
  const list = (notes ?? []) as { id: string; type: string; title: string; body: string; link: string | null; created_at: string }[];
  const unread = list.filter((n) => !read.has(n.id)).length;
  const deliveryTone: Record<string, Tone> = { sent: "green", failed: "red", skipped: "slate" };

  return (
    <>
      <PageHeader
        title="Notifications"
        description="In-app alerts for staff. They update live while the admin is open."
        actions={unread ? <InlineAction action={markNotificationsRead} fields={{}} variant="outline" size="md"><CheckCheck /> Mark all read</InlineAction> : null}
      />
      <Card className="mb-6">
        {list.length === 0 ? (
          <EmptyState icon={<Bell />} title="You're all caught up" />
        ) : (
          <ul className="divide-y divide-line">
            {list.map((n) => {
              const isRead = read.has(n.id);
              return (
                <li key={n.id} className={cn("flex items-start gap-3 px-5 py-4", !isRead && "bg-ivory/60")}>
                  <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", isRead ? "bg-line" : "bg-gold")} aria-hidden="true" />
                  <div className="flex-1">
                    <p className="font-semibold text-forest">{n.link ? <Link href={n.link} className="hover:text-palm hover:underline">{n.title}</Link> : n.title}</p>
                    {n.body ? <p className="text-sm text-slate">{n.body}</p> : null}
                    <p className="mt-1 text-xs text-slate">{formatDateTime(n.created_at)}</p>
                  </div>
                  {!isRead ? <InlineAction action={markNotificationsRead} fields={{ id: n.id }}>Mark read</InlineAction> : null}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      {canDeliveries ? (
        <Card>
          <CardHeader
            title="Email delivery log"
            description={emailConfigured() ? "Emails sent through the configured provider." : "Email sending is not configured, so customer emails are recorded as skipped. Customers can still see their status on the tracking page."}
            action={<Mail className="size-5 text-slate" />}
          />
          {(deliveries.data ?? []).length === 0 ? (
            <EmptyState title="No emails yet" />
          ) : (
            <Table>
              <thead><tr><Th>When</Th><Th>To</Th><Th>Email</Th><Th>Status</Th></tr></thead>
              <tbody>
                {((deliveries.data ?? []) as { id: string; recipient: string; template: string; subject: string | null; status: string; error: string | null; created_at: string }[]).map((d) => (
                  <Tr key={d.id}>
                    <Td className="text-xs">{formatDateTime(d.created_at)}</Td>
                    <Td className="text-xs">{d.recipient}</Td>
                    <Td className="text-xs">{d.subject ?? d.template}</Td>
                    <Td><Badge tone={deliveryTone[d.status] ?? "slate"}>{d.status}</Badge>{d.error ? <p className="mt-1 text-[11px] text-danger">{d.error}</p> : null}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      ) : null}
    </>
  );
}
