"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actionUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { parseDbError } from "@/lib/errors";
import { expenseSchema, fieldErrors } from "@/lib/validation";
import { UploadError } from "@/lib/uploads";
import { hasFile, uploadExpenseReceipt } from "@/server/storage";
import { str, type ActionState } from "@/lib/utils";

const DENIED: ActionState = { ok: false, message: "You don't have permission to do that." };

export async function saveExpense(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("expenses.manage"))) return DENIED;
  const id = str(form, "id");
  if (id && !z.uuid().safeParse(id).success) return { ok: false, message: "Invalid expense." };
  const parsed = expenseSchema.safeParse({
    title: str(form, "title"),
    categoryId: str(form, "categoryId"),
    amount: str(form, "amount"),
    expenseDate: str(form, "expenseDate"),
    paymentMethod: str(form, "paymentMethod"),
    vendor: str(form, "vendor"),
    description: str(form, "description"),
  });
  if (!parsed.success) return { ok: false, message: "Please check the highlighted fields.", errors: fieldErrors(parsed.error) };
  const e = parsed.data;

  let receiptPath: string | undefined;
  const file = form.get("receipt");
  if (hasFile(file)) {
    try {
      receiptPath = await uploadExpenseReceipt(file);
    } catch (err) {
      return { ok: false, message: err instanceof UploadError ? err.message : "Upload failed.", errors: { receipt: err instanceof UploadError ? err.message : "Upload failed." } };
    }
  }

  const row = {
    title: e.title,
    category_id: e.categoryId,
    amount: e.amount,
    expense_date: e.expenseDate,
    payment_method: e.paymentMethod,
    vendor: e.vendor,
    description: e.description,
    ...(receiptPath ? { receipt_path: receiptPath } : {}),
  };
  const supabase = await createClient();
  const { error } = id ? await supabase.from("expenses").update(row).eq("id", id) : await supabase.from("expenses").insert(row);
  if (error) return { ok: false, message: parseDbError(error).message };
  revalidatePath("/admin/expenses");
  return { ok: true, message: id ? "Expense updated." : "Expense recorded." };
}

export async function voidExpense(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("expenses.void"))) return DENIED;
  const id = str(form, "id");
  const reason = str(form, "reason").trim();
  if (!z.uuid().safeParse(id).success) return { ok: false, message: "Invalid expense." };
  if (reason.length < 3) return { ok: false, message: "Please give a reason.", errors: { reason: "Please give a reason." } };
  const supabase = await createClient();
  const { error } = await supabase.from("expenses").update({ status: "voided", void_reason: reason.slice(0, 1000) }).eq("id", id);
  if (error) return { ok: false, message: parseDbError(error).message };
  revalidatePath("/admin/expenses");
  return { ok: true, message: "Expense voided. It stays in the records but no longer counts in totals." };
}

export async function saveCategory(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("expenses.manage"))) return DENIED;
  const id = str(form, "id");
  const name = str(form, "name").trim();
  if (name.length < 2 || name.length > 60) return { ok: false, message: "Enter a category name (2–60 characters).", errors: { name: "Enter a category name." } };
  const supabase = await createClient();
  const { error } = id
    ? await supabase.from("expense_categories").update({ name, is_active: str(form, "isActive") !== "false" }).eq("id", id)
    : await supabase.from("expense_categories").insert({ name, sort_order: 100 });
  if (error) return { ok: false, message: error.code === "23505" ? "That category already exists." : parseDbError(error).message };
  revalidatePath("/admin/expenses");
  return { ok: true, message: "Category saved." };
}
