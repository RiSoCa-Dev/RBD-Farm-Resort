import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { createAdminClient, isAdminClientConfigured } from "@/lib/supabase/admin";

/** Best-effort client IP from proxy headers (Vercel sets x-forwarded-for). */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
}

/**
 * Fixed-window rate limit stored in PostgreSQL so it works across serverless
 * instances. Returns true when the request is allowed. IPs are hashed.
 */
export async function rateLimit(scope: string, max: number, windowSeconds: number): Promise<boolean> {
  if (!isAdminClientConfigured()) return true;
  const ip = await clientIp();
  const bucket = `${scope}:${createHash("sha256").update(ip).digest("hex").slice(0, 32)}`;
  const { data, error } = await createAdminClient().rpc("hit_rate_limit", {
    p_bucket: bucket,
    p_max: max,
    p_window_seconds: windowSeconds,
  });
  if (error) return true; // fail open on infrastructure errors; DB constraints still protect data
  return data === true;
}
