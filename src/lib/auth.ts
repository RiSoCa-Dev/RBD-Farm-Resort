import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env";
import type { AppRole, PermissionKey } from "@/types";

export interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  isActive: boolean;
  roles: AppRole[];
  permissions: Set<PermissionKey>;
  isStaff: boolean;
}

/**
 * Loads the signed-in user, profile, roles and effective permissions once per
 * request. Permissions come from the database (my_permissions), which is the
 * same source RLS policies use.
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  await connection(); // always render per request: content and permissions come from the database
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const sub = claimsData?.claims?.sub;
  if (!sub) return null;

  const [{ data: profile }, { data: roles }, { data: perms }] = await Promise.all([
    supabase.from("profiles").select("id, email, full_name, is_active").eq("id", sub).maybeSingle(),
    supabase.from("user_roles").select("role").eq("user_id", sub),
    supabase.rpc("my_permissions"),
  ]);

  const roleList = ((roles ?? []) as { role: AppRole }[]).map((r) => r.role);
  const permissions = new Set(((perms ?? []) as string[]).map((p) => p as PermissionKey));
  const isActive = Boolean(profile?.is_active ?? true);
  return {
    id: sub,
    email: String(profile?.email ?? claimsData?.claims?.email ?? ""),
    fullName: String(profile?.full_name ?? ""),
    isActive,
    roles: roleList,
    permissions,
    isStaff: isActive && roleList.length > 0,
  };
});

export function can(user: SessionUser | null, permission: PermissionKey): boolean {
  return Boolean(user?.isStaff && user.permissions.has(permission));
}

/** For admin pages: requires an active staff account with the given permission. */
export async function requirePermission(permission: PermissionKey, nextPath = "/admin"): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect(`/auth/login?next=${encodeURIComponent(nextPath)}`);
  if (!user.isStaff) redirect("/account");
  if (!user.permissions.has(permission)) redirect("/admin/forbidden");
  return user;
}

export async function requireStaff(nextPath = "/admin"): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect(`/auth/login?next=${encodeURIComponent(nextPath)}`);
  if (!user.isStaff) redirect("/account");
  return user;
}

/** For server actions: returns the user or null without redirecting. */
export async function actionUser(permission?: PermissionKey): Promise<SessionUser | null> {
  const user = await getSessionUser();
  if (!user || !user.isStaff) return null;
  if (permission && !user.permissions.has(permission)) return null;
  return user;
}

export const ROLE_LABEL: Record<AppRole, string> = {
  super_admin: "Super Admin",
  manager: "Manager",
  receptionist: "Receptionist",
  cashier: "Cashier",
  staff: "Staff",
};
