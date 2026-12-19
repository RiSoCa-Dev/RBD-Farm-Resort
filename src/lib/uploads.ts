import { createHash } from "node:crypto";

export type AllowedMime = "image/jpeg" | "image/png" | "image/webp" | "image/avif" | "application/pdf";

const EXT: Record<AllowedMime, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
  "application/pdf": "pdf",
};

/** Detects the real file type from its first bytes (magic numbers). */
export function sniffMime(bytes: Uint8Array): AllowedMime | null {
  const b = bytes;
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a)
    return "image/png";
  if (b.length >= 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP") return "image/webp";
  if (b.length >= 12 && ascii(b, 4, 8) === "ftyp" && ["avif", "avis"].includes(ascii(b, 8, 12))) return "image/avif";
  if (b.length >= 5 && ascii(b, 0, 5) === "%PDF-") return "application/pdf";
  return null;
}

function ascii(b: Uint8Array, start: number, end: number) {
  return String.fromCharCode(...b.slice(start, end));
}

export interface ValidatedUpload {
  bytes: Uint8Array;
  mime: AllowedMime;
  extension: string;
  size: number;
  sha256: string;
}

export class UploadError extends Error {}

/**
 * Validates an uploaded file by content (not by name or declared type),
 * enforcing an allow-list and a size limit.
 */
export async function validateUpload(
  file: File | Blob | null | undefined,
  allowed: AllowedMime[],
  maxBytes: number,
): Promise<ValidatedUpload> {
  if (!file || typeof file === "string" || file.size === 0) throw new UploadError("Please choose a file to upload.");
  if (file.size > maxBytes) throw new UploadError(`The file is too large. Maximum size is ${Math.round(maxBytes / 1024 / 1024)} MB.`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = sniffMime(bytes);
  if (!mime || !allowed.includes(mime)) {
    throw new UploadError("Unsupported file. Please upload a JPG, PNG or WebP image" + (allowed.includes("application/pdf") ? " or a PDF." : "."));
  }
  return {
    bytes,
    mime,
    extension: EXT[mime],
    size: bytes.byteLength,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
}

export const IMAGE_TYPES: AllowedMime[] = ["image/jpeg", "image/png", "image/webp", "image/avif"];
export const PROOF_TYPES: AllowedMime[] = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
export const MAX_PROOF_BYTES = 5 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
