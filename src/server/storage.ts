import "server-only";
import { randomUUID } from "node:crypto";
import { createAdminClient, isAdminClientConfigured } from "@/lib/supabase/admin";
import { IMAGE_TYPES, MAX_IMAGE_BYTES, MAX_PROOF_BYTES, PROOF_TYPES, UploadError, validateUpload } from "@/lib/uploads";

/**
 * Server-side uploads. Callers MUST check the user's permission first: the
 * service-role client bypasses Storage RLS. Files are validated by content
 * and stored under random names.
 */
export function hasFile(value: FormDataEntryValue | null): value is File {
  return typeof value === "object" && value !== null && "size" in value && value.size > 0;
}

export async function uploadPublicImage(file: File, folder: "pools" | "gallery" | "amenities" | "site"): Promise<string> {
  if (!isAdminClientConfigured()) throw new UploadError("File uploads are not configured on the server (SUPABASE_SECRET_KEY).");
  const v = await validateUpload(file, IMAGE_TYPES, MAX_IMAGE_BYTES);
  const path = `${folder}/${randomUUID()}.${v.extension}`;
  const admin = createAdminClient();
  const { error } = await admin.storage.from("media").upload(path, v.bytes, { contentType: v.mime, upsert: false, cacheControl: "31536000" });
  if (error) throw new UploadError("The image could not be uploaded. Please try again.");
  return admin.storage.from("media").getPublicUrl(path).data.publicUrl;
}

export async function uploadExpenseReceipt(file: File): Promise<string> {
  if (!isAdminClientConfigured()) throw new UploadError("File uploads are not configured on the server (SUPABASE_SECRET_KEY).");
  const v = await validateUpload(file, PROOF_TYPES, MAX_PROOF_BYTES);
  const now = new Date();
  const path = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}/${randomUUID()}.${v.extension}`;
  const admin = createAdminClient();
  const { error } = await admin.storage.from("expense-receipts").upload(path, v.bytes, { contentType: v.mime, upsert: false });
  if (error) throw new UploadError("The receipt could not be uploaded. Please try again.");
  return path;
}

/** Removes a public media object if the URL points to our media bucket. */
export async function removePublicImage(url: string | null | undefined) {
  if (!url || !isAdminClientConfigured()) return;
  const marker = "/storage/v1/object/public/media/";
  const i = url.indexOf(marker);
  if (i < 0) return;
  await createAdminClient().storage.from("media").remove([url.slice(i + marker.length)]).catch(() => undefined);
}
