"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actionUser } from "@/lib/auth";
import { CATALOG, isCatalogTable } from "@/lib/catalog-schema";
import { parseDbError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";
import { fieldErrors } from "@/lib/validation";
import type { PermissionKey } from "@/types";
import { str, type ActionState } from "@/lib/utils";

const DENIED: ActionState = { ok: false, message: "You don't have permission to do that." };
const uuid = z.uuid();

const message = (error: { code?: string; message: string }, unique: string) =>
  error.code === "23505" ? unique : error.code === "23503" ? "This is used by existing bookings, so it can't be deleted. Turn it off instead." : parseDbError(error.message).message;

/** Saves one row of a price, schedule or website list. The table's own schema decides which fields exist. */
export async function saveCatalogItem(_prev: ActionState, form: FormData): Promise<ActionState> {
  const table = str(form, "_table");
  if (!isCatalogTable(table)) return DENIED;
  const entity: { permission: PermissionKey; schema: z.ZodType; duplicate?: string } = CATALOG[table];
  if (!(await actionUser(entity.permission))) return DENIED;
  const id = str(form, "id");
  if (id && !uuid.safeParse(id).success) return { ok: false, message: "Invalid item." };
  const raw: Record<string, unknown> = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string"));
  raw.days_of_week = form.getAll("days_of_week").map(String);
  const parsed = entity.schema.safeParse(raw);
  if (!parsed.success) return { ok: false, message: "Please check the highlighted fields.", errors: fieldErrors(parsed.error) };
  const supabase = await createClient();
  const row = parsed.data as Record<string, unknown>;
  const { data, error } = id ? await supabase.from(table).update(row).eq("id", id).select("id") : await supabase.from(table).insert(row).select("id");
  if (error) return { ok: false, message: message(error, entity.duplicate ?? "This already exists.") };
  if (!data?.length) return { ok: false, message: "That item no longer exists. Refresh the page." };
  revalidatePath("/", "layout");
  return { ok: true, message: "Saved." };
}

export async function deleteCatalogItem(_prev: ActionState, form: FormData): Promise<ActionState> {
  const table = str(form, "_table");
  if (!isCatalogTable(table) || !(await actionUser(CATALOG[table].permission))) return DENIED;
  const id = str(form, "id");
  if (!uuid.safeParse(id).success) return { ok: false, message: "Invalid item." };
  const supabase = await createClient();
  const { error } = await supabase.from(table).delete().eq("id", id);
  if (error) return { ok: false, message: message(error, "") };
  revalidatePath("/", "layout");
  return { ok: true, message: "Deleted. Existing bookings keep their original price and time." };
}
