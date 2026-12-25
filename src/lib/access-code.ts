import { createHash } from "node:crypto";

/** The short code guests type with their reference. Must match access_code_for() in the database. */
export function accessCodeFor(token: string): string {
  return createHash("sha256").update(`rbd-code:${token}`).digest("hex").slice(0, 10).toUpperCase();
}

/** "A1B2C3D4E5" -> "A1B2C-3D4E5" for reading aloud or copying by hand. */
export const formatCode = (code: string) => `${code.slice(0, 5)}-${code.slice(5)}`;
