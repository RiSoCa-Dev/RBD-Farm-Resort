"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actionUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { parseDbError } from "@/lib/errors";
import { email, fieldErrors, mobile } from "@/lib/validation";
import { str, type ActionState } from "@/lib/utils";

const DENIED: ActionState = { ok: false, message: "You don't have permission to do that." };

const customerSchema = z.object({
  id: z.uuid(),
  fullName: z.string().trim().min(2, "Please enter a full name.").max(120),
  mobile,
  email,
  notes: z.string().trim().max(4000).default(""),
});

export async function updateCustomer(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("customers.manage"))) return DENIED;
  const parsed = customerSchema.safeParse({
    id: str(form, "id"),
    fullName: str(form, "fullName"),
    mobile: str(form, "mobile"),
    email: str(form, "email"),
    notes: str(form, "notes"),
  });
  if (!parsed.success) return { ok: false, message: "Please check the highlighted fields.", errors: fieldErrors(parsed.error) };
  const c = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase
    .from("customers")
    .update({ full_name: c.fullName, mobile: c.mobile, email: c.email, notes: c.notes })
    .eq("id", c.id);
  if (error) {
    if (error.code === "23505") return { ok: false, message: "Another customer already uses this email and mobile number." };
    return { ok: false, message: parseDbError(error).message };
  }
  revalidatePath(`/admin/customers/${c.id}`);
  revalidatePath("/admin/customers");
  return { ok: true, message: "Customer updated." };
}

export async function setMessageStatus(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("customers.manage"))) return DENIED;
  const id = str(form, "id");
  const status = str(form, "status");
  if (!z.uuid().safeParse(id).success || !["new", "read", "archived"].includes(status)) return { ok: false, message: "Invalid request." };
  const supabase = await createClient();
  const { error } = await supabase.from("contact_messages").update({ status }).eq("id", id);
  if (error) return { ok: false, message: parseDbError(error).message };
  revalidatePath("/admin/content");
  return { ok: true, message: status === "archived" ? "Message archived." : "Message updated." };
}
