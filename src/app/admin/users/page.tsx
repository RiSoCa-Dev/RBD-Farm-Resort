import type { Metadata } from "next";
import Link from "next/link";
import { Search, UserCheck, UserX } from "lucide-react";
import { ROLE_LABEL, requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { sanitizeSearch } from "@/server/admin-data";
import { setUserActive } from "@/server/actions/staff";
import { PageHeader } from "@/components/admin/page-header";
import { InlineAction } from "@/components/admin/inline-action";
import { InviteUserDialog, RolesDialog } from "@/components/admin/staff-forms";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardBody, CardHeader, EmptyState } from "@/components/ui/card";
import { Input } from "@/components/ui/form";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { formatDate } from "@/lib/format";
import { cn, firstParam } from "@/lib/utils";
import type { AppRole } from "@/types";

export const metadata: Metadata = { title: "Users & Permissions" };

interface Profile {
  id: string;
  full_name: string;
  email: string | null;
  is_active: boolean;
  created_at: string;
}

export default async function UsersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const me = await requirePermission("users.manage", "/admin/users");
  const sp = await searchParams;
  const view = firstParam(sp.view) === "all" ? "all" : "staff";
  const q = sanitizeSearch(firstParam(sp.q));
  const supabase = await createClient();
  const isSuper = me.roles.includes("super_admin");

  const [{ data: roleRows }, { data: matrix }, { data: perms }] = await Promise.all([
    supabase.from("user_roles").select("user_id, role"),
    supabase.from("role_permissions").select("role, permission_key"),
    supabase.from("permissions").select("key, module, description").order("module"),
  ]);
  const rolesByUser = new Map<string, AppRole[]>();
  for (const r of roleRows ?? []) rolesByUser.set(r.user_id as string, [...(rolesByUser.get(r.user_id as string) ?? []), r.role as AppRole]);

  let query = supabase.from("profiles").select("id, full_name, email, is_active, created_at").order("full_name").limit(200);
  if (view === "staff") query = query.in("id", [...rolesByUser.keys(), "00000000-0000-0000-0000-000000000000"]);
  if (q) query = query.or(`full_name.ilike.%${q}%,email.ilike.%${q}%`);
  const { data: profileData } = await query;
  const profiles = (profileData ?? []) as Profile[];
  const roleOrder: AppRole[] = ["super_admin", "manager", "receptionist", "cashier", "staff"];
  const has = new Set((matrix ?? []).map((m) => `${m.role}:${m.permission_key}`));

  return (
    <>
      <PageHeader title="Users & Permissions" description="Staff logins and what each role can do. All role changes are logged." actions={<InviteUserDialog allowSuper={isSuper} />} />
      <Card className="mb-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
          <div className="flex gap-1">
            {[["staff", "Staff accounts"], ["all", "All accounts"]].map(([k, l]) => (
              <Link key={k} href={`?view=${k}`} className={cn("rounded-full px-3 py-1.5 text-sm font-semibold", view === k ? "bg-forest text-white" : "text-slate hover:text-forest")}>{l}</Link>
            ))}
          </div>
          <form className="flex gap-2" role="search">
            <input type="hidden" name="view" value={view} />
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-slate" aria-hidden="true" />
              <Input name="q" defaultValue={q} placeholder="Name or email" className="pl-9" aria-label="Search accounts" />
            </div>
            <Button type="submit" variant="primary" size="icon" aria-label="Search"><Search /></Button>
          </form>
        </div>
        {profiles.length === 0 ? (
          <EmptyState title="No accounts found" />
        ) : (
          <Table>
            <thead><tr><Th>Name</Th><Th>Roles</Th><Th>Status</Th><Th>Since</Th><Th /></tr></thead>
            <tbody>
              {profiles.map((p) => {
                const roles = rolesByUser.get(p.id) ?? [];
                const self = p.id === me.id;
                const canTouch = isSuper || !roles.includes("super_admin");
                return (
                  <Tr key={p.id} className={p.is_active ? undefined : "opacity-60"}>
                    <Td>
                      <p className="font-semibold text-forest">{p.full_name || "—"} {self ? <Badge tone="sky">You</Badge> : null}</p>
                      <p className="text-xs text-slate">{p.email}</p>
                    </Td>
                    <Td>
                      <div className="flex flex-wrap gap-1">
                        {roles.length ? roles.map((r) => <Badge key={r} tone={r === "super_admin" ? "gold" : "blue"}>{ROLE_LABEL[r]}</Badge>) : <span className="text-xs text-slate">Customer account</span>}
                      </div>
                    </Td>
                    <Td>{p.is_active ? <Badge tone="green">Active</Badge> : <Badge tone="red">Deactivated</Badge>}</Td>
                    <Td className="text-xs text-slate">{formatDate(p.created_at)}</Td>
                    <Td className="whitespace-nowrap text-right">
                      {canTouch ? (
                        <div className="flex justify-end gap-1">
                          <RolesDialog userId={p.id} name={p.full_name || p.email || "user"} roles={roles} allowSuper={isSuper} />
                          {!self ? (
                            p.is_active ? (
                              <InlineAction
                                action={setUserActive}
                                fields={{ userId: p.id, active: "false" }}
                                confirm={{ title: `Deactivate ${p.full_name || p.email}?`, description: "They will lose access to the admin immediately. You can reactivate them later.", confirmLabel: "Deactivate" }}
                              >
                                <UserX /> Deactivate
                              </InlineAction>
                            ) : (
                              <InlineAction action={setUserActive} fields={{ userId: p.id, active: "true" }}><UserCheck /> Reactivate</InlineAction>
                            )
                          ) : null}
                        </div>
                      ) : null}
                    </Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>

      <Card>
        <CardHeader title="Role permissions" description="Permissions are enforced by the database on every request, not only hidden in the menu." />
        <CardBody className="p-0">
          <Table>
            <thead>
              <tr>
                <Th>Permission</Th>
                {roleOrder.map((r) => <Th key={r} className="text-center">{ROLE_LABEL[r]}</Th>)}
              </tr>
            </thead>
            <tbody>
              {(perms ?? []).map((p) => (
                <Tr key={p.key as string}>
                  <Td className="text-xs"><span className="font-medium text-ink">{p.description as string}</span><span className="block font-mono text-[11px] text-slate">{p.key as string}</span></Td>
                  {roleOrder.map((r) => (
                    <Td key={r} className="text-center">{has.has(`${r}:${p.key}`) ? <span className="text-success" aria-label="Allowed">●</span> : <span className="text-line" aria-label="Not allowed">○</span>}</Td>
                  ))}
                </Tr>
              ))}
            </tbody>
          </Table>
        </CardBody>
      </Card>
    </>
  );
}
