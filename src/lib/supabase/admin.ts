import "server-only";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";

/**
 * Privileged client using the secret (service-role) key. It bypasses RLS, so
 * it is used only for narrowly scoped server tasks AFTER the caller has been
 * authorized: storing uploaded files, signed URLs, rate limiting, creating
 * staff accounts and the first-run setup. Never import this from client code.
 */
export function createAdminClient() {
  const secret = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!publicEnv.supabaseUrl || !secret) {
    throw new Error("Supabase secret key is not configured (SUPABASE_SECRET_KEY).");
  }
  return createSupabaseClient(publicEnv.supabaseUrl, secret, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export function isAdminClientConfigured(): boolean {
  return Boolean(publicEnv.supabaseUrl && (process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY));
}
