"use client";
import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { ActionForm, SubmitButton, useFieldError } from "@/components/ui/action-form";
import { InlineAction } from "@/components/admin/inline-action";
import { SelectField, TextAreaField, TextField } from "@/components/ui/fields";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardHeader } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/form";
import type { CatalogTable } from "@/lib/catalog-schema";
import { cn } from "@/lib/utils";
import { deleteCatalogItem, saveCatalogItem } from "@/server/actions/catalog";

export interface CatalogField {
  name: string;
  label: string;
  type?: "text" | "textarea" | "number" | "money" | "date" | "time" | "select" | "check" | "days";
  hint?: string;
  placeholder?: string;
  options?: { value: string; label: string }[];
  /** Starting value for a new item. */
  initial?: string | boolean;
  wide?: boolean;
}

export interface CatalogRow {
  id: string;
  title: string;
  detail: string;
  value?: string;
  active: boolean;
  badges?: string[];
  /** Current field values, by field name. */
  values: Record<string, unknown>;
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function EditorField({ field: f, value }: { field: CatalogField; value: unknown }) {
  const error = useFieldError(f.name);
  const current = value ?? f.initial ?? "";
  const common = { name: f.name, label: f.label, hint: f.hint, placeholder: f.placeholder, className: f.wide || f.type === "textarea" ? "sm:col-span-2" : undefined };
  if (f.type === "check")
    return (
      <label className="flex min-h-11 items-center gap-2.5 self-end text-sm text-ink">
        <Checkbox name={f.name} defaultChecked={Boolean(current)} /> {f.label}
      </label>
    );
  if (f.type === "days")
    return (
      <fieldset className="sm:col-span-2">
        <legend className="mb-1.5 text-sm font-semibold text-forest">{f.label}</legend>
        <div className="flex flex-wrap gap-x-4">
          {DAYS.map((d, i) => (
            <label key={d} className="flex min-h-10 items-center gap-1.5 text-sm"><Checkbox name={f.name} value={String(i)} defaultChecked={Array.isArray(value) && value.includes(i)} /> {d}</label>
          ))}
        </div>
        {error ? <p className="text-sm text-danger">{error}</p> : null}
      </fieldset>
    );
  if (f.type === "select") return <SelectField {...common} defaultValue={String(current)}>{f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</SelectField>;
  if (f.type === "textarea") return <TextAreaField {...common} rows={3} defaultValue={String(current)} />;
  const text = f.type === "time" ? String(current).slice(0, 5) : String(current);
  return <TextField {...common} type={f.type === "money" ? "text" : (f.type ?? "text")} inputMode={f.type === "money" ? "decimal" : undefined} step={f.type === "number" ? "any" : undefined} defaultValue={text} />;
}

function EditorDialog({ table, noun, fields, fixed, row }: { table: CatalogTable; noun: string; fields: CatalogField[]; fixed?: Record<string, string>; row?: CatalogRow }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      wide
      title={row ? `Edit ${row.title}` : `Add ${noun}`}
      trigger={row ? <Button size="icon" variant="ghost" aria-label={`Edit ${row.title}`}><Pencil /></Button> : <Button size="sm" variant="outline"><Plus /> Add</Button>}
    >
      <ActionForm action={saveCatalogItem} onSuccess={() => setOpen(false)} className="grid gap-4 sm:grid-cols-2">
        <input type="hidden" name="_table" value={table} />
        {row ? <input type="hidden" name="id" value={row.id} /> : null}
        {Object.entries(fixed ?? {}).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        {fields.map((f) => <EditorField key={f.name} field={f} value={row?.values[f.name]} />)}
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <SubmitButton pendingText="Saving">Save</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

/** A card listing rows of one table, each with edit and delete. */
export function CatalogEditor({ title, description, empty, table, noun, fields, fixed, rows }: { title: string; description?: string; empty: string; table: CatalogTable; noun: string; fields: CatalogField[]; fixed?: Record<string, string>; rows: CatalogRow[] }) {
  return (
    <Card>
      <CardHeader title={title} description={description} action={<EditorDialog table={table} noun={noun} fields={fields} fixed={fixed} />} />
      {rows.length === 0 ? <p className="px-5 py-6 text-sm text-slate">{empty}</p> : null}
      <ul className="divide-y divide-line">
        {rows.map((r) => (
          <li key={r.id} className={cn("flex items-center gap-3 py-2.5 pl-5 pr-2", !r.active && "bg-mist/60")}>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 font-medium text-forest">
                {r.title}
                {!r.active ? <Badge>Off</Badge> : null}
                {r.badges?.map((b) => <Badge key={b} tone="gold">{b}</Badge>)}
              </p>
              <p className="line-clamp-2 text-sm text-slate">{r.detail}</p>
            </div>
            {r.value ? <span className="shrink-0 font-semibold tabular-nums text-forest">{r.value}</span> : null}
            <span className="flex shrink-0">
              <EditorDialog table={table} noun={noun} fields={fields} fixed={fixed} row={r} />
              <InlineAction action={deleteCatalogItem} fields={{ _table: table, id: r.id }} size="icon" ariaLabel={`Delete ${r.title}`} confirm={{ title: `Delete ${r.title}?`, description: "Existing bookings are not changed.", confirmLabel: "Delete" }}>
                <Trash2 />
              </InlineAction>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
