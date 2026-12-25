"use client";
import { ImagePlus, Plus } from "lucide-react";
import { addPoolImage, saveFacility, saveHoliday, saveOperatingHours } from "@/server/actions/pools";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { SelectField, TextAreaField, TextField } from "@/components/ui/fields";
import { Checkbox, Input } from "@/components/ui/form";
import type { Amenity, Pool } from "@/types";

const money = (v: number | null) => (v === null ? "" : Number(v).toFixed(2));

export function FacilityForm({ pool: f, amenities, selectedAmenities, depositPercent }: { pool: Pool; amenities: Amenity[]; selectedAmenities: string[]; depositPercent: number }) {
  const timed = f.kind === "private_pool" || f.kind === "event_area";
  const bookable = timed || f.kind === "public_pool" || f.kind === "room";
  return (
    <ActionForm action={saveFacility} className="grid gap-5 sm:grid-cols-2">
      <input type="hidden" name="id" value={f.id} />
      <TextField name="name" label="Name" defaultValue={f.name} required />
      <TextField name="image" label={f.main_image_url ? "Replace main photo" : "Main photo"} type="file" accept="image/jpeg,image/png,image/webp,image/avif" hint="JPG, PNG, WebP or AVIF up to 8 MB." />
      <TextField name="shortDescription" label="Short description" defaultValue={f.short_description} className="sm:col-span-2" maxLength={240} />
      <TextAreaField name="description" label="Full description" defaultValue={f.description} rows={4} className="sm:col-span-2" />
      <TextAreaField name="highlights" label="Highlights" defaultValue={f.highlights.join("\n")} rows={4} hint="One per line, up to 8." className="sm:col-span-2" />

      {f.kind === "public_pool" ? (
        <>
          <TextField name="basePrice" label="Walk-in entrance per person (₱)" inputMode="decimal" defaultValue={money(f.base_price)} required hint="Charged to walk-in guests only." />
          <TextField name="childPrice" label="Child entrance (₱, optional)" inputMode="decimal" defaultValue={money(f.child_price)} hint="Leave blank to charge everyone the same." />
          <TextField name="freeChildAge" label="Free up to age" type="number" min={0} max={17} defaultValue={f.free_child_age} hint="0 means everyone pays." />
          <TextField name="cottagePrice" label="Cottage (₱ each)" inputMode="decimal" defaultValue={money(f.cottage_price)} required hint="Optional for walk-in guests." />
          <TextField name="cottageCount" label="Cottages for rent" type="number" min={0} max={200} defaultValue={f.cottage_count} required hint="0 hides cottages from booking." />
          <TextField name="capacityMax" label="Walk-in guests per session" type="number" min={1} defaultValue={f.capacity_max} required hint="A session can have its own limit." />
          <p className="text-sm text-slate sm:col-span-2">The price and guest limit for reserving the whole pool are under Exclusive reservation on this page.</p>
        </>
      ) : null}
      {f.kind === "room" ? (
        <>
          <TextField name="basePrice" label="Price per night (₱)" inputMode="decimal" defaultValue={money(f.base_price)} required hint="0 turns off online booking and shows Ask for the rate." />
          <TextField name="extraGuestPrice" label="Additional guest, per night (₱)" inputMode="decimal" defaultValue={money(f.extra_guest_price)} required />
          <TextField name="includedGuests" label="Guests included in the price" type="number" min={1} defaultValue={f.included_guests ?? ""} />
          <TextField name="capacityMax" label="Most guests allowed" type="number" min={1} defaultValue={f.capacity_max} required />
          <TextField name="checkIn" label="Check-in from" type="time" defaultValue={f.check_in_time.slice(0, 5)} required />
          <TextField name="checkOut" label="Check-out by" type="time" defaultValue={f.check_out_time.slice(0, 5)} required />
          <TextField name="maxNights" label="Longest stay (nights)" type="number" min={1} max={60} defaultValue={f.max_nights} />
        </>
      ) : null}
      {timed ? (
        <>
          <TextField name="capacityMin" label="Good for, from (guests)" type="number" min={1} defaultValue={f.capacity_min} required />
          <TextField name="capacityMax" label="Most guests allowed" type="number" min={1} defaultValue={f.capacity_max} required />
          <TextField name="extraHourPrice" label="Extra hour (₱)" inputMode="decimal" defaultValue={money(f.extra_hour_price)} required />
          <TextField name="maxExtraHours" label="Extra hours allowed" type="number" min={0} max={16} defaultValue={f.max_extra_hours} />
          <SelectField name="slotInterval" label="Start times every" defaultValue={String(f.slot_interval_minutes)}>
            <option value="15">15 minutes</option>
            <option value="30">30 minutes</option>
            <option value="60">Hour</option>
            <option value="120">2 hours</option>
          </SelectField>
        </>
      ) : null}
      {f.kind === "public_pool" || f.kind === "private_pool" ? <TextField name="depthLabel" label="Depth (optional)" defaultValue={f.depth_label} placeholder="4 to 5 ft" /> : null}
      {bookable ? <TextField name="depositPercent" label="Deposit (%)" type="number" min={0} max={100} step="any" defaultValue={f.deposit_percent ?? ""} hint={`Leave blank to use the resort default of ${depositPercent}%.`} /> : null}

      <fieldset className="sm:col-span-2">
        <legend className="mb-2 text-sm font-semibold text-forest">Amenities here</legend>
        <div className="grid gap-x-4 sm:grid-cols-3">
          {amenities.map((a) => (
            <label key={a.id} className="flex min-h-10 items-center gap-2 text-sm text-ink">
              <Checkbox name="amenities" value={a.id} defaultChecked={selectedAmenities.includes(a.id)} /> {a.name}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 rounded-xl bg-ivory/70 p-4 sm:col-span-2 sm:grid-cols-2">
        <label className="flex items-start gap-2 text-sm">
          <Checkbox name="isActive" defaultChecked={f.is_active} className="mt-0.5" />
          <span><strong className="text-forest">Open</strong><span className="block text-slate">Turn off to stop new bookings for now.</span></span>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <Checkbox name="isPublished" defaultChecked={f.is_published} className="mt-0.5" />
          <span><strong className="text-forest">Shown on the website</strong><span className="block text-slate">Turn off to hide its details and prices.</span></span>
        </label>
      </div>
      <div className="flex justify-end sm:col-span-2">
        <SubmitButton pendingText="Saving">Save facility</SubmitButton>
      </div>
    </ActionForm>
  );
}

export interface HoursRow {
  day_of_week: number;
  is_open: boolean;
  open_time: string;
  close_time: string;
}
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function HoursForm({ poolId, hours }: { poolId: string; hours: HoursRow[] }) {
  return (
    <ActionForm action={saveOperatingHours}>
      <input type="hidden" name="poolId" value={poolId} />
      <ul className="divide-y divide-line">
        {DAYS.map((day, d) => {
          const h = hours.find((x) => x.day_of_week === d);
          return (
            <li key={day} className="grid grid-cols-[1fr_auto_auto] items-center gap-2 py-2">
              <label className="flex min-h-10 items-center gap-2 text-sm font-medium text-forest"><Checkbox name={`open_${d}`} defaultChecked={h?.is_open ?? true} /> {day}</label>
              <Input type="time" name={`from_${d}`} defaultValue={h?.open_time.slice(0, 5) ?? "08:00"} aria-label={`${day} opens`} className="w-28 px-2" />
              <Input type="time" name={`to_${d}`} defaultValue={h?.close_time.slice(0, 5) ?? "22:00"} aria-label={`${day} closes`} className="w-28 px-2" />
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-xs text-slate">A closing time earlier than the opening time means after midnight.</p>
      <div className="mt-3 flex justify-end"><SubmitButton variant="outline" pendingText="Saving">Save hours</SubmitButton></div>
    </ActionForm>
  );
}

export function PoolImageUpload({ poolId }: { poolId: string }) {
  return (
    <ActionForm action={addPoolImage} resetOnSuccess className="grid gap-3">
      <input type="hidden" name="poolId" value={poolId} />
      <TextField name="image" id="extra-image" label="Add a photo" type="file" accept="image/jpeg,image/png,image/webp,image/avif" required />
      <TextField name="caption" label="Caption" maxLength={200} />
      <SubmitButton variant="outline" pendingText="Uploading"><ImagePlus /> Upload</SubmitButton>
    </ActionForm>
  );
}

export function HolidayForm() {
  return (
    <ActionForm action={saveHoliday} resetOnSuccess className="grid gap-3 sm:grid-cols-[180px_1fr_auto] sm:items-end">
      <TextField name="date" label="Date" type="date" required />
      <TextField name="name" label="Holiday" placeholder="Christmas Day" required />
      <SubmitButton variant="outline"><Plus /> Add</SubmitButton>
    </ActionForm>
  );
}
