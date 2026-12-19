"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";
import { email as emailSchema, fieldErrors, passwordSchema } from "@/lib/validation";
import { publicEnv } from "@/lib/env";
import { str, type ActionState } from "@/lib/utils";

/** Only allow same-site relative redirects. */
function safeNext(value: string, fallback: string) {
  return value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\") ? value : fallback;
}

export async function signIn(_prev: ActionState, form: FormData): Promise<ActionState> {
  const parsed = z.object({ email: emailSchema, password: z.string().min(1, "Enter your password.") }).safeParse({
    email: str(form, "email"),
    password: str(form, "password"),
  });
  if (!parsed.success) return { ok: false, message: "Please check the highlighted fields.", errors: fieldErrors(parsed.error) };
  if (!(await rateLimit("login", 10, 900))) return { ok: false, message: "Too many sign-in attempts. Please wait 15 minutes." };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error || !data.user) return { ok: false, message: "Incorrect email or password." };

  const { data: profile } = await supabase.from("profiles").select("is_active").eq("id", data.user.id).maybeSingle();
  if (profile && profile.is_active === false) {
    await supabase.auth.signOut();
    return { ok: false, message: "This account has been deactivated. Please contact an administrator." };
  }
  const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", data.user.id);
  const fallback = roles && roles.length > 0 ? "/admin" : "/account";
  redirect(safeNext(str(form, "next"), fallback));
}

export async function signUp(_prev: ActionState, form: FormData): Promise<ActionState> {
  const parsed = z
    .object({ fullName: z.string().trim().min(2, "Enter your name.").max(120), email: emailSchema, password: passwordSchema })
    .safeParse({ fullName: str(form, "fullName"), email: str(form, "email"), password: str(form, "password") });
  if (!parsed.success) return { ok: false, message: "Please check the highlighted fields.", errors: fieldErrors(parsed.error) };
  if (!(await rateLimit("signup", 5, 3600))) return { ok: false, message: "Too many attempts. Please try again later." };

  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: { data: { full_name: parsed.data.fullName }, emailRedirectTo: `${publicEnv.siteUrl}/auth/callback?next=/account` },
  });
  if (error) return { ok: false, message: "We couldn't create your account. The email may already be registered." };
  return { ok: true, message: "Check your email to confirm your account, then sign in." };
}

export async function requestPasswordReset(_prev: ActionState, form: FormData): Promise<ActionState> {
  const parsed = emailSchema.safeParse(str(form, "email"));
  if (!parsed.success) return { ok: false, message: "Enter a valid email address.", errors: { email: "Enter a valid email address." } };
  if (!(await rateLimit("reset", 5, 3600))) return { ok: false, message: "Too many attempts. Please try again later." };
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(parsed.data, { redirectTo: `${publicEnv.siteUrl}/auth/callback?next=/auth/update-password` });
  // Same answer whether or not the account exists (prevents account enumeration).
  return { ok: true, message: "If an account exists for that email, a reset link is on its way." };
}

export async function updatePassword(_prev: ActionState, form: FormData): Promise<ActionState> {
  const password = str(form, "password");
  const parsed = passwordSchema.safeParse(password);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message, errors: { password: parsed.error.issues[0].message } };
  if (password !== str(form, "confirm")) return { ok: false, message: "Passwords don't match.", errors: { confirm: "Passwords don't match." } };
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) return { ok: false, message: "Your reset link has expired. Please request a new one." };
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { ok: false, message: "We couldn't update your password. Please try again." };
  return { ok: true, message: "Your password has been updated." };
}
