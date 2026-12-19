import { NextResponse, type NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { PermissionKey } from "@/types";

/**
 * Opens a private file (payment proof or expense receipt) through a short-lived
 * signed URL. Permission is checked here and again by Storage RLS, because the
 * signed URL is created with the signed-in user's own session (never the
 * service role).
 */
const BUCKETS: Record<string, PermissionKey> = {
  "payment-proofs": "payments.view",
  "expense-receipts": "expenses.view",
};

export async function GET(request: NextRequest) {
  const bucket = request.nextUrl.searchParams.get("bucket") ?? "";
  const path = request.nextUrl.searchParams.get("path") ?? "";
  const permission = BUCKETS[bucket];
  if (!permission || !/^[A-Za-z0-9/_.-]{3,200}$/.test(path) || path.includes("..")) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const user = await getSessionUser();
  if (!user?.isStaff || !user.permissions.has(permission)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const supabase = await createClient();
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 60);
  if (error || !data?.signedUrl) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const res = NextResponse.redirect(data.signedUrl, 302);
  res.headers.set("Cache-Control", "private, no-store");
  res.headers.set("Referrer-Policy", "no-referrer");
  return res;
}
