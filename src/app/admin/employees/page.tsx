import type { Metadata } from "next";
import { Mail, Phone, Users } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/admin/page-header";
import { EmployeeDialog, type EmployeeValue } from "@/components/admin/staff-forms";
import { Badge, Card, EmptyState } from "@/components/ui/card";
import { Select } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { formatDate, type Tone } from "@/lib/format";
import { POSITIONS } from "@/lib/staff-options";
import { firstParam } from "@/lib/utils";

export const metadata: Metadata = { title: "Employees" };
const STATUS: Record<string, [string, Tone]> = { active: ["Active", "green"], on_leave: ["On leave", "amber"], inactive: ["Inactive", "slate"], terminated: ["Terminated", "red"] };

export default async function EmployeesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePermission("employees.view", "/admin/employees");
  const sp = await searchParams;
  const position = firstParam(sp.position);
  const status = firstParam(sp.status);
  const supabase = await createClient();
  let query = supabase.from("employees").select("*").order("full_name");
  if (position && POSITIONS.includes(position)) query = query.eq("position", position);
  if (status && status in STATUS) query = query.eq("employment_status", status);
  const [{ data }, { data: profiles }] = await Promise.all([query, supabase.from("profiles").select("id, full_name, email").order("full_name").limit(500)]);
  const employees = (data ?? []) as EmployeeValue[];
  const accounts = (profiles ?? []).map((p) => ({ id: p.id as string, label: `${p.full_name || "—"} (${p.email ?? ""})` }));
  const accountName = new Map(accounts.map((a) => [a.id, a.label]));
  const canManage = user.permissions.has("employees.manage");

  return (
    <>
      <PageHeader title="Employees" description="Resort staff records. Login access is managed under Users and roles." actions={canManage ? <EmployeeDialog accounts={accounts} /> : null} />
      <Card>
        <form className="flex flex-wrap gap-3 border-b border-line p-4">
          <Select name="position" defaultValue={position ?? ""} aria-label="Position" className="w-52">
            <option value="">All positions</option>
            {POSITIONS.map((p) => <option key={p} value={p}>{p}</option>)}
          </Select>
          <Select name="status" defaultValue={status ?? ""} aria-label="Status" className="w-44">
            <option value="">All statuses</option>
            {Object.entries(STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
          </Select>
          <Button type="submit" variant="primary">Filter</Button>
        </form>
        {employees.length === 0 ? (
          <EmptyState icon={<Users />} title="No employees yet" description="Add the resort's staff to keep their details in one place." />
        ) : (
          <Table>
            <thead><tr><Th>Name</Th><Th>Position</Th><Th>Contact</Th><Th>Hired</Th><Th>Status</Th><Th>Login</Th><Th /></tr></thead>
            <tbody>
              {employees.map((e) => (
                <Tr key={e.id}>
                  <Td className="font-semibold text-forest">{e.full_name}</Td>
                  <Td className="text-sm">{e.position}</Td>
                  <Td className="text-xs">
                    {e.phone ? <a href={`tel:${e.phone}`} className="flex items-center gap-1 hover:text-palm"><Phone className="size-3" /> {e.phone}</a> : null}
                    {e.email ? <a href={`mailto:${e.email}`} className="flex items-center gap-1 hover:text-palm"><Mail className="size-3" /> {e.email}</a> : null}
                  </Td>
                  <Td className="text-xs">{e.date_hired ? formatDate(e.date_hired) : "—"}</Td>
                  <Td><Badge tone={STATUS[e.employment_status]?.[1] ?? "slate"}>{STATUS[e.employment_status]?.[0] ?? e.employment_status}</Badge></Td>
                  <Td className="text-xs text-slate">{e.profile_id ? accountName.get(e.profile_id) ?? "Linked" : "—"}</Td>
                  <Td className="text-right">{canManage ? <EmployeeDialog employee={e} accounts={accounts} /> : null}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
