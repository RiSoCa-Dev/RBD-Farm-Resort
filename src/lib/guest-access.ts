import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

/**
 * Guests prove access to a booking with reference + verification code (or the
 * private token link). After a successful lookup we remember that proof in a signed,
 * httpOnly cookie so the code never has to appear in a URL.
 */
const COOKIE = "rbd_guest";
const MAX_AGE = 60 * 60 * 2; // 2 hours

function secret(): string {
  const s = process.env.GUEST_ACCESS_SECRET ?? process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!s) throw new Error("GUEST_ACCESS_SECRET is not configured.");
  return s;
}

function sign(payload: string) {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export interface GuestProof {
  reference: string;
  email?: string;
  code?: string;
  token?: string;
}

export async function rememberGuestProof(proof: GuestProof) {
  const payload = Buffer.from(JSON.stringify({ ...proof, exp: Date.now() + MAX_AGE * 1000 })).toString("base64url");
  const store = await cookies();
  store.set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function readGuestProof(reference: string): Promise<GuestProof | null> {
  const store = await cookies();
  const raw = store.get(COOKIE)?.value;
  if (!raw) return null;
  const [payload, sig] = raw.split(".");
  if (!payload || !sig) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString()) as GuestProof & { exp: number };
    if (data.exp < Date.now() || data.reference !== reference) return null;
    return { reference: data.reference, email: data.email, code: data.code, token: data.token };
  } catch {
    return null;
  }
}
