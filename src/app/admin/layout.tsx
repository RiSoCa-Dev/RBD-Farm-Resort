import type { Metadata } from "next";
import { AdminShell, type NavItem } from "@/components/admin/admin-shell";
import { ROLE_LABEL, requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { PermissionKey } from "@/types";

export const metadata: Metadata = { title: { default: "Admin", template: "%s · RBD Farm and Resort Admin" }, robots: { index: false, follow: false } };

const NAV: (NavItem & { permission: PermissionKey | PermissionKey[] })[] = [
  { href: "/admin", label: "Overview", icon: "overview", permission: "dashboard.view" },
  { href: "/admin/check-in", label: "Check-in", icon: "checkin", permission: "checkin.manage" },
  { href: "/admin/bookings", label: "Bookings", icon: "bookings", permission: "bookings.view" },
  { href: "/admin/calendar", label: "Calendar", icon: "calendar", permission: "calendar.view" },
  { href: "/admin/pools", label: "Facilities", icon: "pools", permission: ["pools.manage", "maintenance.manage"] },
  { href: "/admin/customers", label: "Customers", icon: "customers", permission: "customers.view" },
  { href: "/admin/payments", label: "Payments", icon: "payments", permission: "payments.view" },
  { href: "/admin/expenses", label: "Expenses", icon: "expenses", permission: "expenses.view" },
  { href: "/admin/reports", label: "Reports", icon: "reports", permission: "reports.view" },
  { href: "/admin/employees", label: "Employees", icon: "employees", permission: "employees.view" },
  { href: "/admin/content", label: "Website content", icon: "content", permission: "content.manage" },
  { href: "/admin/notifications", label: "Notifications", icon: "notifications", permission: "notifications.view" },
  { href: "/admin/users", label: "Users and roles", icon: "users", permission: "users.manage" },
  { href: "/admin/activity", label: "Activity log", icon: "activity", permission: "audit.view" },
  { href: "/admin/settings", label: "Settings", icon: "settings", permission: "settings.manage" },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireStaff();
  const nav = NAV.filter((n) => (Array.isArray(n.permission) ? n.permission : [n.permission]).some((p) => user.permissions.has(p))).map(
    ({ href, label, icon }) => ({ href, label, icon }),
  );

  let unread = 0;
  if (user.permissions.has("notifications.view")) {
    const supabase = await createClient();
    const since = daysAgoIso(30);
    const [{ count: total }, { count: read }] = await Promise.all([
      supabase.from("notifications").select("id", { count: "exact", head: true }).gte("created_at", since),
      supabase.from("notification_reads").select("notification_id", { count: "exact", head: true }).gte("read_at", since),
    ]);
    unread = Math.max(0, (total ?? 0) - (read ?? 0));
  }

  return (
    <AdminShell nav={nav} unread={unread} user={{ name: user.fullName, email: user.email, roles: user.roles.map((r) => ROLE_LABEL[r]).join(", ") }}>
      {children}
    </AdminShell>
  );
}

function daysAgoIso(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString();
}
