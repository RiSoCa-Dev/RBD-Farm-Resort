"use server";
import { createHash, timingSafeEqual } from "node:crypto";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { rateLimit } from "@/lib/rate-limit";
import { email, fieldErrors, passwordSchema } from "@/lib/validation";
import { str, type ActionState } from "@/lib/utils";

function tokenMatches(given: string) {
  const expected = process.env.SETUP_TOKEN ?? "";
  if (expected.length < 24) return false;
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/**
 * One-time bootstrap of the first super admin. Requires the server-side
 * SETUP_TOKEN and refuses to run once any super admin exists (enforced again
 * inside the database function under an advisory lock).
 */
export async function createFirstAdmin(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await rateLimit("setup", 5, 3600))) return { ok: false, message: "Too many attempts. Please wait an hour." };
  if (!tokenMatches(str(form, "token"))) return { ok: false, message: "Invalid setup token.", errors: { token: "Invalid setup token." } };

  const parsed = z
    .object({ fullName: z.string().trim().min(2, "Enter your name.").max(120), email, password: passwordSchema })
    .safeParse({ fullName: str(form, "fullName"), email: str(form, "email"), password: str(form, "password") });
  if (!parsed.success) return { ok: false, message: "Please check the highlighted fields.", errors: fieldErrors(parsed.error) };

  const admin = createAdminClient();
  const { data: initialized } = await admin.rpc("is_initialized");
  if (initialized === true) return { ok: false, message: "Setup has already been completed." };

  const { data: created, error } = await admin.auth.admin.createUser({
    email: parsed.data.email,
    password: parsed.data.password,
    email_confirm: true,
    user_metadata: { full_name: parsed.data.fullName },
  });
  if (error || !created.user) return { ok: false, message: "Could not create the account. The email may already be registered." };

  const { error: bootstrapError } = await admin.rpc("bootstrap_first_admin", { p_user_id: created.user.id, p_full_name: parsed.data.fullName });
  if (bootstrapError) {
    await admin.auth.admin.deleteUser(created.user.id);
    return { ok: false, message: "Setup has already been completed." };
  }
  redirect("/auth/login?next=/admin/settings");
}
