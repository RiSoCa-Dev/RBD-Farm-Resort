import "server-only";
import { createClient } from "@/lib/supabase/server";

/** All settings rows visible to the signed-in staff member (RLS). */
export async function getSettingsMap(): Promise<Record<string, unknown>> {
  const supabase = await createClient();
  const { data } = await supabase.from("website_settings").select("key, value");
  return Object.fromEntries((data ?? []).map((r) => [r.key as string, r.value]));
}

/**
 * Updates existing settings keys. RLS decides which keys this user may change
 * (content keys need content.manage, everything else settings.manage); an
 * update the user isn't allowed to make affects 0 rows and is reported.
 */
export async function updateSettings(values: Record<string, unknown>): Promise<{ ok: boolean; failed: string[] }> {
  const supabase = await createClient();
  const failed: string[] = [];
  for (const [key, value] of Object.entries(values)) {
    const { data, error } = await supabase.from("website_settings").update({ value }).eq("key", key).select("key");
    if (error || !data?.length) failed.push(key);
  }
  return { ok: failed.length === 0, failed };
}

export function sv(map: Record<string, unknown>, key: string, fallback = ""): string {
  const v = map[key];
  return typeof v === "string" ? v : v === null || v === undefined ? fallback : String(v);
}
