"use client";
import { useState } from "react";
import { ImagePlus, Pencil, Plus } from "lucide-react";
import { addPoolImage, saveFacility, saveHoliday, savePeriod, savePool, savePricingRule } from "@/server/actions/pools";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { SelectField, TextAreaField, TextField } from "@/components/ui/fields";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/form";
import type { Amenity, BookingPeriod, Pool } from "@/types";

export function PoolForm({ pool, amenities, selectedAmenities }: { pool?: Pool; amenities: Amenity[]; selectedAmenities: string[] }) {
  const [slug, setSlug] = useState(pool?.slug ?? "");
  const [touched, setTouched] = useState(Boolean(pool));
  return (
    <ActionForm action={savePool} className="grid gap-5 sm:grid-cols-2">
      {pool ? <input type="hidden" name="id" value={pool.id} /> : null}
      <TextField
        name="name"
        label="Pool name"
        defaultValue={pool?.name}
        required
        onChange={(e) => {
          if (!touched) setSlug(e.target.value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60));
        }}
      />
      <TextField
        name="slug"
        label="Web address"
        value={slug}
        onChange={(e) => {
          setTouched(true);
          setSlug(e.target.value);
        }}
        hint={`Shown as /pools/${slug || "your-pool"}`}
        required
      />
      <TextField name="shortDescription" label="Short description" defaultValue={pool?.short_description} className="sm:col-span-2" maxLength={240} />
      <TextAreaField name="description" label="Full description" defaultValue={pool?.description} rows={5} className="sm:col-span-2" />
      <TextField name="capacityMin" label="Minimum guests" type="number" min={1} defaultValue={pool?.capacity_min ?? 1} required />
      <TextField name="capacityMax" label="Maximum guests" type="number" min={1} defaultValue={pool?.capacity_max} required />
      <TextField name="basePrice" label="Base price (₱)" inputMode="decimal" defaultValue={pool ? Number(pool.base_price).toFixed(2) : ""} required hint="Used when no pricing rule matches." />
      <TextField name="depthLabel" label="Depth" defaultValue={pool?.depth_label} placeholder="e.g. 4–5 ft" />
      <TextField name="sortOrder" label="Display order" type="number" min={0} defaultValue={pool?.sort_order ?? 0} />
      <TextField name="image" label={pool?.main_image_url ? "Replace main photo" : "Main photo"} type="file" accept="image/jpeg,image/png,image/webp,image/avif" hint="JPG, PNG, WebP or AVIF up to 8 MB." />
      <fieldset className="sm:col-span-2">
        <legend className="mb-2 text-sm font-semibold text-navy">Amenities at this pool</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {amenities.map((a) => (
            <label key={a.id} className="flex items-center gap-2 text-sm text-ink">
              <Checkbox name="amenities" value={a.id} defaultChecked={selectedAmenities.includes(a.id)} /> {a.name}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap gap-6 rounded-xl bg-pale/70 p-4 sm:col-span-2">
        <label className="flex items-start gap-2 text-sm">
          <Checkbox name="isActive" defaultChecked={pool?.is_active ?? true} className="mt-0.5" />
          <span><strong className="text-navy">Bookable</strong><span className="block text-slate">Turn off to stop new bookings temporarily.</span></span>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <Checkbox name="isPublished" defaultChecked={pool?.is_published ?? false} className="mt-0.5" />
          <span><strong className="text-navy">Published on website</strong><span className="block text-slate">Only publish once price, capacity and photos are confirmed.</span></span>
        </label>
      </div>
      <div className="flex justify-end sm:col-span-2">
        <SubmitButton pendingText="Saving…">{pool ? "Save pool" : "Create pool"}</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function PoolImageUpload({ poolId }: { poolId: string }) {
  return (
    <ActionForm action={addPoolImage} resetOnSuccess className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <input type="hidden" name="poolId" value={poolId} />
      <TextField name="image" label="Add a photo" type="file" accept="image/jpeg,image/png,image/webp,image/avif" required />
      <TextField name="caption" label="Caption" maxLength={200} />
      <SubmitButton variant="outline" pendingText="Uploading…"><ImagePlus /> Upload</SubmitButton>
    </ActionForm>
  );
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export interface RuleValue {
  id: string;
  name: string;
  pool_id: string | null;
  period_id: string | null;
  days_of_week: number[] | null;
  start_date: string | null;
  end_date: string | null;
  holidays_only: boolean;
  price: number;
  priority: number;
}

export function PricingRuleDialog({ pools, periods, rule, fixedPoolId }: { pools: { id: string; name: string }[]; periods: BookingPeriod[]; rule?: RuleValue; fixedPoolId?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      wide
      title={rule ? "Edit pricing rule" : "Add a pricing rule"}
      description="When several rules match a date, the one with the highest priority wins. New prices apply to new bookings only."
      trigger={rule ? <Button size="sm" variant="ghost" aria-label="Edit rule"><Pencil /></Button> : <Button size="sm" variant="outline"><Plus /> Add rule</Button>}
    >
      <ActionForm action={savePricingRule} onSuccess={() => setOpen(false)} className="grid gap-4 sm:grid-cols-2">
        {rule ? <input type="hidden" name="id" value={rule.id} /> : null}
        <TextField name="name" label="Rule name" defaultValue={rule?.name} placeholder="e.g. Weekend rate" required />
        <TextField name="price" label="Price (₱)" inputMode="decimal" defaultValue={rule ? Number(rule.price).toFixed(2) : ""} required />
        {fixedPoolId ? (
          <input type="hidden" name="poolId" value={fixedPoolId} />
        ) : (
          <SelectField name="poolId" label="Pool" defaultValue={rule?.pool_id ?? ""}>
            <option value="">All pools</option>
            {pools.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </SelectField>
        )}
        <SelectField name="periodId" label="Booking period" defaultValue={rule?.period_id ?? ""}>
          <option value="">All periods</option>
          {periods.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </SelectField>
        <fieldset className="sm:col-span-2">
          <legend className="mb-2 text-sm font-semibold text-navy">Days of the week <span className="font-normal text-slate">(none = every day)</span></legend>
          <div className="flex flex-wrap gap-3">
            {DAYS.map((d, i) => (
              <label key={d} className="flex items-center gap-1.5 text-sm">
                <Checkbox name="days" value={String(i)} defaultChecked={rule?.days_of_week?.includes(i)} /> {d}
              </label>
            ))}
          </div>
        </fieldset>
        <TextField name="startDate" label="From date (optional)" type="date" defaultValue={rule?.start_date ?? ""} />
        <TextField name="endDate" label="To date (optional)" type="date" defaultValue={rule?.end_date ?? ""} />
        <TextField name="priority" label="Priority" type="number" min={0} max={1000} defaultValue={rule?.priority ?? 10} />
        <div className="flex items-end">
          <label className="flex items-center gap-2 text-sm">
            <Checkbox name="holidaysOnly" defaultChecked={rule?.holidays_only} /> Holidays only
          </label>
        </div>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <SubmitButton>Save rule</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

export function PeriodDialog({ period }: { period?: BookingPeriod }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title={period ? "Edit booking period" : "Add a booking period"}
      description="An end time earlier than the start time means the period ends the next day (e.g. 7:00 AM – 12:00 MN)."
      trigger={period ? <Button size="sm" variant="ghost" aria-label={`Edit ${period.name}`}><Pencil /></Button> : <Button size="sm" variant="outline"><Plus /> Add period</Button>}
    >
      <ActionForm action={savePeriod} onSuccess={() => setOpen(false)} className="grid gap-4 sm:grid-cols-2">
        {period ? <input type="hidden" name="id" value={period.id} /> : null}
        <TextField name="name" label="Name" defaultValue={period?.name} required className="sm:col-span-2" />
        <SelectField name="kind" label="Type" defaultValue={period?.kind ?? "slot"}>
          <option value="whole_day">Whole day</option>
          <option value="slot">Time slot</option>
        </SelectField>
        <TextField name="sortOrder" label="Display order" type="number" min={0} defaultValue={period?.sort_order ?? 0} />
        <TextField name="start" label="Starts" type="time" defaultValue={period?.start_time?.slice(0, 5)} required />
        <TextField name="end" label="Ends" type="time" defaultValue={period?.end_time?.slice(0, 5)} required />
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <Checkbox name="isActive" defaultChecked={period?.is_active ?? true} /> Active
        </label>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <SubmitButton>Save period</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

export function HolidayForm() {
  return (
    <ActionForm action={saveHoliday} resetOnSuccess className="grid gap-3 sm:grid-cols-[180px_1fr_auto] sm:items-end">
      <TextField name="date" label="Date" type="date" required />
      <TextField name="name" label="Holiday" placeholder="e.g. Christmas Day" required />
      <SubmitButton variant="outline"><Plus /> Add</SubmitButton>
    </ActionForm>
  );
}

export interface FacilityValue {
  id: string;
  name: string;
  kind: string;
  description: string;
  capacity: number | null;
  quantity: number;
  is_free: boolean;
  price: number | null;
  is_active: boolean;
}

export function FacilityDialog({ facility }: { facility?: FacilityValue }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title={facility ? "Edit facility" : "Add a facility"}
      trigger={facility ? <Button size="sm" variant="ghost" aria-label={`Edit ${facility.name}`}><Pencil /></Button> : <Button size="sm" variant="outline"><Plus /> Add facility</Button>}
    >
      <ActionForm action={saveFacility} onSuccess={() => setOpen(false)} className="grid gap-4 sm:grid-cols-2">
        {facility ? <input type="hidden" name="id" value={facility.id} /> : null}
        <TextField name="name" label="Name" defaultValue={facility?.name} required />
        <TextField name="kind" label="Type" defaultValue={facility?.kind ?? "cottage"} />
        <TextField name="capacity" label="Capacity (guests)" type="number" min={1} defaultValue={facility?.capacity ?? ""} />
        <TextField name="quantity" label="How many" type="number" min={0} defaultValue={facility?.quantity ?? 1} />
        <TextAreaField name="description" label="Description" rows={2} defaultValue={facility?.description} className="sm:col-span-2" />
        <label className="flex items-center gap-2 text-sm">
          <Checkbox name="isFree" defaultChecked={facility?.is_free ?? true} /> Included free
        </label>
        <TextField name="price" label="Price if not free (₱)" inputMode="decimal" defaultValue={facility?.price != null ? Number(facility.price).toFixed(2) : ""} />
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <Checkbox name="isActive" defaultChecked={facility?.is_active ?? true} /> Shown on website
        </label>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <SubmitButton>Save</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

