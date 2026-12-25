"use client";
import { useState } from "react";
import { ImagePlus, Pencil, Plus } from "lucide-react";
import { saveAlbum, saveAmenity, saveWebsiteContent, updateGalleryImage, uploadGalleryImages } from "@/server/actions/content";
import { ActionForm, SubmitButton } from "@/components/ui/action-form";
import { SelectField, TextAreaField, TextField } from "@/components/ui/fields";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/form";
import { AmenityIcon } from "@/components/shared/amenity-icon";

export interface ContentValues {
  name: string;
  tagline: string;
  address: string;
  mapUrl: string;
  latitude: string;
  longitude: string;
  phone: string;
  email: string;
  facebook: string;
  instagram: string;
  tiktok: string;
  operatingHours: string;
  footerText: string;
  heroHeading: string;
  heroDescription: string;
  bookingInfo: string;
  terms: string;
  cancellationPolicy: string;
  hasLogo: boolean;
}

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <fieldset className="grid gap-4 border-b border-line pb-6 sm:grid-cols-2 last:border-0">
      <legend className="mb-1 sm:col-span-2">
        <span className="font-sans text-base font-semibold text-forest">{title}</span>
        {description ? <span className="block text-sm text-slate">{description}</span> : null}
      </legend>
      {children}
    </fieldset>
  );
}

export function WebsiteContentForm({ values }: { values: ContentValues }) {
  return (
    <ActionForm action={saveWebsiteContent} className="grid gap-6">
      <Section title="Resort details" description="Leave contact fields blank until confirmed. Blank fields are hidden on the website.">
        <TextField name="name" label="Resort name" defaultValue={values.name} required />
        <TextField name="tagline" label="Tagline" defaultValue={values.tagline} />
        <TextField name="address" label="Address" defaultValue={values.address} className="sm:col-span-2" />
        <TextField name="mapUrl" label="Google Maps link" defaultValue={values.mapUrl} placeholder="https://maps.app.goo.gl/" />
        <TextField name="latitude" label="Map latitude" defaultValue={values.latitude} inputMode="decimal" placeholder="14.5995" hint="In Google Maps, press and hold the resort to see both numbers." />
        <TextField name="longitude" label="Map longitude" defaultValue={values.longitude} inputMode="decimal" placeholder="120.9842" />
        <TextField name="operatingHours" label="Operating hours" defaultValue={values.operatingHours} />
        <TextField name="phone" label="Phone / mobile" defaultValue={values.phone} inputMode="tel" />
        <TextField name="email" label="Email" type="email" defaultValue={values.email} />
        <TextField name="facebook" label="Facebook page" defaultValue={values.facebook} placeholder="https://facebook.com/" />
        <TextField name="instagram" label="Instagram" defaultValue={values.instagram} placeholder="https://instagram.com/" />
        <TextField name="tiktok" label="TikTok" defaultValue={values.tiktok} placeholder="https://tiktok.com/@" />
        <TextField name="logo" label="Logo (optional)" type="file" accept="image/png,image/webp,image/jpeg" hint="Square PNG or WebP works best." />
        {values.hasLogo ? (
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><Checkbox name="removeLogo" /> Remove the uploaded logo and use the built-in mark</label>
        ) : null}
        <TextAreaField name="footerText" label="Footer text" defaultValue={values.footerText} rows={2} className="sm:col-span-2" />
      </Section>
      <Section title="Home page welcome">
        <TextField name="heroHeading" label="Heading" defaultValue={values.heroHeading} required className="sm:col-span-2" />
        <TextAreaField name="heroDescription" label="Description" defaultValue={values.heroDescription} rows={3} className="sm:col-span-2" />
      </Section>
      <Section title="Booking text and policies" description="Shown on the booking page, the confirmation and the policies page.">
        <TextAreaField name="bookingInfo" label="Booking instructions" defaultValue={values.bookingInfo} rows={3} className="sm:col-span-2" />
        <TextAreaField name="terms" label="Reservation terms" defaultValue={values.terms} rows={6} className="sm:col-span-2" />
        <TextAreaField name="cancellationPolicy" label="Cancellation and refund policy" defaultValue={values.cancellationPolicy} rows={6} className="sm:col-span-2" />
      </Section>
      <div className="flex justify-end">
        <SubmitButton pendingText="Saving">Save website content</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function GalleryUploadForm({ albums }: { albums: { id: string; name: string }[] }) {
  return (
    <ActionForm action={uploadGalleryImages} resetOnSuccess className="grid gap-3 sm:grid-cols-2">
      <TextField name="images" label="Photos (up to 10)" type="file" multiple accept="image/jpeg,image/png,image/webp,image/avif" required />
      <SelectField name="albumId" label="Album" defaultValue="">
        <option value="">No album</option>
        {albums.map((a) => (
          <option key={a.id} value={a.id}>{a.name}</option>
        ))}
      </SelectField>
      <TextField name="caption" label="Caption" maxLength={200} />
      <TextField name="videoUrl" label="Video link (optional)" type="url" placeholder="https://youtu.be/" hint="The first photo becomes the video's cover." />
      <SubmitButton pendingText="Uploading" className="sm:col-span-2 sm:justify-self-end"><ImagePlus /> Upload</SubmitButton>
    </ActionForm>
  );
}

export function AlbumForm() {
  return (
    <ActionForm action={saveAlbum} resetOnSuccess className="flex items-end gap-2">
      <TextField name="name" label="New album" className="flex-1" />
      <SubmitButton variant="outline"><Plus /> Add</SubmitButton>
    </ActionForm>
  );
}

export function GalleryImageDialog({
  image,
  albums,
}: {
  image: { id: string; caption: string; album_id: string | null; is_featured: boolean; is_active: boolean; is_concept: boolean; video_url: string | null };
  albums: { id: string; name: string }[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen} title="Edit photo" trigger={<Button size="icon" variant="outline" className="bg-white/90" aria-label="Edit photo"><Pencil /></Button>}>
      <ActionForm action={updateGalleryImage} onSuccess={() => setOpen(false)} className="grid gap-4">
        <input type="hidden" name="id" value={image.id} />
        <TextField name="caption" label="Caption" defaultValue={image.caption} maxLength={200} />
        <SelectField name="albumId" label="Album" defaultValue={image.album_id ?? ""}>
          <option value="">No album</option>
          {albums.map((a) => (
            <option key={a.id} value={a.id}>{a.name}</option>
          ))}
        </SelectField>
        <TextField name="videoUrl" label="Video link (optional)" type="url" defaultValue={image.video_url ?? ""} />
        <div className="flex flex-wrap gap-x-6 gap-y-3">
          <label className="flex items-center gap-2 text-sm"><Checkbox name="isFeatured" defaultChecked={image.is_featured} /> Show on the home page</label>
          <label className="flex items-center gap-2 text-sm"><Checkbox name="isActive" defaultChecked={image.is_active} /> Visible</label>
          <label className="flex items-center gap-2 text-sm"><Checkbox name="isConcept" defaultChecked={image.is_concept} /> 3D concept, not a real photo</label>
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <SubmitButton>Save</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

export interface AmenityValue {
  id: string;
  name: string;
  description: string;
  icon: string;
  image_url: string | null;
  is_available: boolean;
  is_active: boolean;
  sort_order: number;
}

export function AmenityDialog({ amenity, icons }: { amenity?: AmenityValue; icons: string[] }) {
  const [open, setOpen] = useState(false);
  const [icon, setIcon] = useState(amenity?.icon ?? "sparkles");
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title={amenity ? "Edit amenity" : "Add an amenity"}
      trigger={amenity ? <Button size="sm" variant="ghost" aria-label={`Edit ${amenity.name}`}><Pencil /></Button> : <Button size="sm" variant="outline"><Plus /> Add amenity</Button>}
    >
      <ActionForm action={saveAmenity} onSuccess={() => setOpen(false)} className="grid gap-4 sm:grid-cols-2">
        {amenity ? <input type="hidden" name="id" value={amenity.id} /> : null}
        <TextField name="name" label="Name" defaultValue={amenity?.name} required />
        <SelectField name="icon" label="Icon" value={icon} onChange={(e) => setIcon(e.target.value)}>
          {icons.map((i) => (
            <option key={i} value={i}>{i}</option>
          ))}
        </SelectField>
        <div className="flex items-center gap-2 text-sm text-slate sm:col-span-2">
          <span className="grid size-10 place-items-center rounded-full bg-ivory text-palm"><AmenityIcon name={icon} className="size-5" /></span> Icon preview
        </div>
        <TextAreaField name="description" label="Description" defaultValue={amenity?.description} rows={2} className="sm:col-span-2" />
        <TextField name="sortOrder" label="Display order" type="number" min={0} defaultValue={amenity?.sort_order ?? 0} />
        <TextField name="image" label="Photo (optional)" type="file" accept="image/jpeg,image/png,image/webp,image/avif" />
        <label className="flex items-center gap-2 text-sm"><Checkbox name="isAvailable" defaultChecked={amenity?.is_available ?? true} /> Currently available</label>
        <label className="flex items-center gap-2 text-sm"><Checkbox name="isActive" defaultChecked={amenity?.is_active ?? true} /> Shown on website</label>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <SubmitButton>Save</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}
