"use client";
import { useState } from "react";
import { Pencil, ShieldCheck, UserPlus } from "lucide-react";
import { inviteStaffUser, saveEmployee, updateUserRoles } from "@/server/actions/staff";
import { ActionForm, SubmitButton, useFieldError } from "@/components/ui/action-form";
import { SelectField, TextAreaField, TextField } from "@/components/ui/fields";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/form";

export const POSITIONS = ["Administrator", "Resort Manager", "Receptionist", "Cashier", "Maintenance Staff", "Resort Staff"];
export const ROLES: [string, string, string][] = [
  ["super_admin", "Super Admin", "Full access, including users, settings and audit logs."],
  ["manager", "Manager", "Bookings, approvals, pools, customers, expenses, reports, content."],
  ["receptionist", "Receptionist", "Create and manage bookings, check-ins, customers."],
  ["cashier", "Cashier", "Record and verify payments, refunds, expenses, financial reports."],
  ["staff", "Staff", "View the calendar and bookings only."],
];

export interface EmployeeValue {
  id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  position: string;
  employment_status: string;
  date_hired: string | null;
  notes: string;
  profile_id: string | null;
}

export function EmployeeDialog({ employee, accounts }: { employee?: EmployeeValue; accounts: { id: string; label: string }[] }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      wide
      title={employee ? "Edit employee" : "Add an employee"}
      description="Employee records are separate from login accounts. Link one if this person uses the admin."
      trigger={employee ? <Button size="sm" variant="ghost" aria-label={`Edit ${employee.full_name}`}><Pencil /></Button> : <Button variant="book"><UserPlus /> Add employee</Button>}
    >
      <ActionForm action={saveEmployee} onSuccess={() => setOpen(false)} className="grid gap-4 sm:grid-cols-2">
        {employee ? <input type="hidden" name="id" value={employee.id} /> : null}
        <TextField name="fullName" label="Full name" defaultValue={employee?.full_name} required />
        <SelectField name="position" label="Position" defaultValue={employee?.position ?? "Resort Staff"}>
          {POSITIONS.map((p) => <option key={p} value={p}>{p}</option>)}
        </SelectField>
        <TextField name="phone" label="Phone" defaultValue={employee?.phone ?? ""} inputMode="tel" />
        <TextField name="email" label="Email" type="email" defaultValue={employee?.email ?? ""} />
        <SelectField name="employmentStatus" label="Status" defaultValue={employee?.employment_status ?? "active"}>
          <option value="active">Active</option>
          <option value="on_leave">On leave</option>
          <option value="inactive">Inactive</option>
          <option value="terminated">Terminated</option>
        </SelectField>
        <TextField name="dateHired" label="Date hired" type="date" defaultValue={employee?.date_hired ?? ""} />
        <SelectField name="profileId" label="Linked login account" defaultValue={employee?.profile_id ?? ""} className="sm:col-span-2">
          <option value="">No login account</option>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
        </SelectField>
        <TextAreaField name="notes" label="Notes" rows={2} defaultValue={employee?.notes} className="sm:col-span-2" />
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <SubmitButton>Save</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

function RolesError() {
  const e = useFieldError("roles");
  return e ? <p className="text-sm text-danger">{e}</p> : null;
}

function RoleChecks({ selected, allowSuper }: { selected: string[]; allowSuper: boolean }) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-sm font-semibold text-forest">Roles</legend>
      {ROLES.filter(([k]) => allowSuper || k !== "super_admin").map(([key, label, hint]) => (
        <label key={key} className="flex items-start gap-3 rounded-xl border border-line p-3 text-sm">
          <Checkbox name="roles" value={key} defaultChecked={selected.includes(key)} className="mt-0.5" />
          <span><strong className="text-forest">{label}</strong><span className="block text-slate">{hint}</span></span>
        </label>
      ))}
      <RolesError />
    </fieldset>
  );
}

export function InviteUserDialog({ allowSuper }: { allowSuper: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      wide
      title="Add a staff account"
      description="Leave the password blank to email an invitation link. Each person gets their own login: never share accounts."
      trigger={<Button variant="book"><UserPlus /> Add staff account</Button>}
    >
      <ActionForm action={inviteStaffUser} onSuccess={() => setOpen(false)} className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField name="fullName" label="Full name" required />
          <TextField name="email" label="Email" type="email" required />
        </div>
        <TextField
          name="password"
          label="Temporary password (optional)"
          type="password"
          autoComplete="new-password"
          hint="At least 10 characters with upper and lower case letters and a number. Ask them to change it after signing in."
        />
        <RoleChecks selected={["receptionist"]} allowSuper={allowSuper} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <SubmitButton pendingText="Creating…">Create account</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

export function RolesDialog({ userId, name, roles, allowSuper }: { userId: string; name: string; roles: string[]; allowSuper: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title={`Roles for ${name}`}
      description="Removing all roles removes admin access. Changes take effect on their next page load."
      trigger={<Button size="sm" variant="outline"><ShieldCheck /> Roles</Button>}
    >
      <ActionForm action={updateUserRoles} onSuccess={() => setOpen(false)} className="grid gap-4">
        <input type="hidden" name="userId" value={userId} />
        <RoleChecks selected={roles} allowSuper={allowSuper || roles.includes("super_admin")} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <SubmitButton>Save roles</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}
