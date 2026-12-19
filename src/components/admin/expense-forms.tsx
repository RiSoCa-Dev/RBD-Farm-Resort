"use client";
import { useState } from "react";
import { Ban, Pencil, Plus, Tags } from "lucide-react";
import { saveCategory, saveExpense, voidExpense } from "@/server/actions/expenses";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { SelectField, TextAreaField, TextField } from "@/components/ui/fields";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

export const EXPENSE_METHODS: Record<string, string> = {
  cash: "Cash",
  gcash: "GCash",
  bank_transfer: "Bank transfer",
  check: "Check",
  card: "Card",
  other: "Other",
};

export interface ExpenseFormValue {
  id: string;
  title: string;
  category_id: string;
  amount: number;
  expense_date: string;
  payment_method: string;
  vendor: string;
  description: string;
  receipt_path: string | null;
}

export function ExpenseDialog({ categories, today, expense }: { categories: { id: string; name: string }[]; today: string; expense?: ExpenseFormValue }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      wide
      title={expense ? "Edit expense" : "Record an expense"}
      description="Upload the official receipt when you have one. Receipts are stored privately."
      trigger={
        expense ? (
          <Button size="sm" variant="ghost" aria-label={`Edit ${expense.title}`}><Pencil /></Button>
        ) : (
          <Button variant="book"><Plus /> Add expense</Button>
        )
      }
    >
      <ActionForm action={saveExpense} onSuccess={() => setOpen(false)} className="grid gap-4 sm:grid-cols-2">
        {expense ? <input type="hidden" name="id" value={expense.id} /> : null}
        <TextField name="title" label="What was it for?" defaultValue={expense?.title} required className="sm:col-span-2" />
        <SelectField name="categoryId" label="Category" defaultValue={expense?.category_id ?? ""} required>
          <option value="" disabled>Choose a category</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </SelectField>
        <TextField name="amount" label="Amount (₱)" inputMode="decimal" defaultValue={expense ? Number(expense.amount).toFixed(2) : ""} required />
        <TextField name="expenseDate" label="Date paid" type="date" defaultValue={expense?.expense_date ?? today} max={today} required />
        <SelectField name="paymentMethod" label="Paid via" defaultValue={expense?.payment_method ?? "cash"}>
          {Object.entries(EXPENSE_METHODS).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </SelectField>
        <TextField name="vendor" label="Vendor / payee" defaultValue={expense?.vendor} />
        <TextField
          name="receipt"
          label={expense?.receipt_path ? "Replace receipt (optional)" : "Receipt (optional)"}
          type="file"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          hint="JPG, PNG, WebP or PDF, up to 5 MB."
        />
        <TextAreaField name="description" label="Notes" rows={2} defaultValue={expense?.description} className="sm:col-span-2" />
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <SubmitButton pendingText="Saving…">{expense ? "Save changes" : "Record expense"}</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

export function VoidExpenseDialog({ id, title }: { id: string; title: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title="Void this expense?"
      description={`"${title}" will stay in the records for audit, but it will no longer count in totals. This can't be undone.`}
      trigger={<Button size="sm" variant="ghost" className="text-danger" aria-label={`Void ${title}`}><Ban /></Button>}
    >
      <ActionForm action={voidExpense} onSuccess={() => setOpen(false)} className="grid gap-4">
        <input type="hidden" name="id" value={id} />
        <TextAreaField name="reason" label="Reason" rows={2} required />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Keep it</Button>
          <SubmitButton variant="danger" pendingText="Voiding…">Void expense</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

export function CategoryDialog({ categories }: { categories: { id: string; name: string; is_active: boolean }[] }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title="Expense categories"
      trigger={<Button variant="outline"><Tags /> Categories</Button>}
    >
      <ul className="mb-4 grid gap-2">
        {categories.map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-2 rounded-xl border border-line px-3 py-2 text-sm">
            <span className={c.is_active ? "text-ink" : "text-slate line-through"}>{c.name}</span>
            <ActionForm action={saveCategory} showMessage={false}>
              <input type="hidden" name="id" value={c.id} />
              <input type="hidden" name="name" value={c.name} />
              <input type="hidden" name="isActive" value={c.is_active ? "false" : "true"} />
              <SubmitButton size="sm" variant="ghost">{c.is_active ? "Hide" : "Restore"}</SubmitButton>
            </ActionForm>
          </li>
        ))}
      </ul>
      <ActionForm action={saveCategory} resetOnSuccess className="flex items-end gap-2">
        <TextField name="name" label="New category" className="flex-1" />
        <SubmitButton>Add</SubmitButton>
      </ActionForm>
    </Dialog>
  );
}
