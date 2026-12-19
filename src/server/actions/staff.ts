"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actionUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, isAdminClientConfigured } from "@/lib/supabase/admin";
import { parseDbError } from "@/lib/errors";
import { employeeSchema, fieldErrors, passwordSchema, staffUserSchema } from "@/lib/validation";
import { publicEnv } from "@/lib/env";
import { bool, str, type ActionState } from "@/lib/utils";

const DENIED: ActionState = { ok: false, message: "You don't have permission to do that." };
const uuid = z.uuid();

export async function saveEmployee(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("employees.manage"))) return DENIED;
  const id = str(form, "id");
  if (id && !uuid.safeParse(id).success) return { ok: false, message: "Invalid employee." };
  const parsed = employeeSchema.safeParse({
    fullName: str(form, "fullName"),
    phone: str(form, "phone"),
    email: str(form, "email"),
    position: str(form, "position"),
    employmentStatus: str(form, "employmentStatus"),
    dateHired: str(form, "dateHired"),
    notes: str(form, "notes"),
  });
  if (!parsed.success) return { ok: false, message: "Please check the highlighted fields.", errors: fieldErrors(parsed.error) };
  const e = parsed.data;
  const profileId = str(form, "profileId");
  const row = {
    full_name: e.fullName,
    phone: e.phone || null,
    email: e.email || null,
    position: e.position,
    employment_status: e.employmentStatus,
    date_hired: e.dateHired || null,
    notes: e.notes,
    profile_id: profileId && uuid.safeParse(profileId).success ? profileId : null,
  };
  const supabase = await createClient();
  const { error } = id ? await supabase.from("employees").update(row).eq("id", id) : await supabase.from("employees").insert(row);
  if (error) return { ok: false, message: error.code === "23505" ? "That login account is already linked to another employee." : parseDbError(error).message };
  revalidatePath("/admin/employees");
  return { ok: true, message: id ? "Employee updated." : "Employee added." };
}

/**
 * Creates a staff login. If a temporary password is given, the account is
 * created with it (share it privately; the user should change it). Otherwise
 * Supabase sends an invitation email with a link to set a password.
 * No default or shared credentials are ever created.
 */
export async function inviteStaffUser(_prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await actionUser("users.manage");
  if (!actor) return DENIED;
  if (!isAdminClientConfigured()) return { ok: false, message: "Staff invitations need SUPABASE_SECRET_KEY on the server." };
  const parsed = staffUserSchema.safeParse({ fullName: str(form, "fullName"), email: str(form, "email"), roles: form.getAll("roles").map(String) });
  if (!parsed.success) return { ok: false, message: "Please check the highlighted fields.", errors: fieldErrors(parsed.error) };
  const u = parsed.data;
  if (u.roles.includes("super_admin") && !actor.roles.includes("super_admin")) return { ok: false, message: "Only a Super Admin can create another Super Admin." };
  const tempPassword = str(form, "password");
  if (tempPassword) {
    const pw = passwordSchema.safeParse(tempPassword);
    if (!pw.success) return { ok: false, message: "Please check the password.", errors: { password: pw.error.issues[0]?.message ?? "Invalid password." } };
  }

  const admin = createAdminClient();
  let userId: string | undefined;
  if (tempPassword) {
    const { data, error } = await admin.auth.admin.createUser({ email: u.email, password: tempPassword, email_confirm: true, user_metadata: { full_name: u.fullName } });
    if (error) return { ok: false, message: /already/i.test(error.message) ? "An account with this email already exists." : "The account could not be created." };
    userId = data.user?.id;
  } else {
    const { data, error } = await admin.auth.admin.inviteUserByEmail(u.email, {
      data: { full_name: u.fullName },
      redirectTo: `${publicEnv.siteUrl}/auth/callback?next=/auth/update-password`,
    });
    if (error) return { ok: false, message: /already/i.test(error.message) ? "An account with this email already exists." : `The invitation could not be sent: ${error.message}` };
    userId = data.user?.id;
  }
  if (!userId) return { ok: false, message: "The account could not be created." };

  // Assign roles as the acting admin so the database checks permissions and logs it.
  const supabase = await createClient();
  const { error: roleError } = await supabase.rpc("set_user_roles", { p_user_id: userId, p_roles: u.roles });
  if (roleError) {
    await admin.auth.admin.deleteUser(userId).catch(() => undefined);
    return { ok: false, message: parseDbError(roleError).message };
  }
  revalidatePath("/admin/users");
  return { ok: true, message: tempPassword ? "Staff account created. Share the temporary password privately." : "Invitation sent. They'll set their own password from the email." };
}

export async function updateUserRoles(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("users.manage"))) return DENIED;
  const userId = str(form, "userId");
  if (!uuid.safeParse(userId).success) return { ok: false, message: "Invalid user." };
  const roles = z.array(z.enum(["super_admin", "manager", "receptionist", "cashier", "staff"])).safeParse(form.getAll("roles").map(String));
  if (!roles.success) return { ok: false, message: "Invalid roles." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_user_roles", { p_user_id: userId, p_roles: roles.data });
  if (error) return { ok: false, message: parseDbError(error).message };
  revalidatePath("/admin/users");
  return { ok: true, message: roles.data.length ? "Roles updated." : "All roles removed. This person no longer has admin access." };
}

export async function setUserActive(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("users.manage"))) return DENIED;
  const userId = str(form, "userId");
  if (!uuid.safeParse(userId).success) return { ok: false, message: "Invalid user." };
  const active = bool(form, "active");
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_user_active", { p_user_id: userId, p_active: active });
  if (error) return { ok: false, message: parseDbError(error).message };
  // Deactivated users keep a session cookie until it expires, but every staff
  // permission check (has_permission / is_staff) requires an active profile.
  revalidatePath("/admin/users");
  return { ok: true, message: active ? "Account reactivated." : "Account deactivated. They can no longer use the admin." };
}

export async function markNotificationsRead(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("notifications.view"))) return DENIED;
  const ids = form.getAll("id").map(String).filter((v) => uuid.safeParse(v).success);
  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_notifications_read", { p_ids: ids.length ? ids : null });
  if (error) return { ok: false, message: parseDbError(error).message };
  revalidatePath("/admin", "layout");
  return { ok: true, message: ids.length ? "Marked as read." : "All notifications marked as read." };
}
