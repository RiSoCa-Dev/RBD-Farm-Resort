import type { Metadata } from "next";
import Link from "next/link";
import { Archive, Images, Inbox, MailOpen, Sparkles, Trash2 } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getSettingsMap, sv } from "@/server/settings-admin";
import { deleteGalleryImage } from "@/server/actions/content";
import { setMessageStatus } from "@/server/actions/customers";
import { PageHeader } from "@/components/admin/page-header";
import { AlbumForm, AmenityDialog, GalleryImageDialog, GalleryUploadForm, WebsiteContentForm, type AmenityValue } from "@/components/admin/content-forms";
import { InlineAction } from "@/components/admin/inline-action";
import { AMENITY_ICON_NAMES, AmenityIcon } from "@/components/shared/amenity-icon";
import { ResortImage } from "@/components/shared/resort-image";
import { Badge, Card, CardBody, CardHeader, EmptyState } from "@/components/ui/card";
import { formatDateTime } from "@/lib/format";
import { cn, firstParam } from "@/lib/utils";

export const metadata: Metadata = { title: "Website Content" };

const TABS = [
  ["website", "Website text", Sparkles],
  ["gallery", "Gallery", Images],
  ["amenities", "Amenities", Sparkles],
  ["messages", "Contact messages", Inbox],
] as const;

export default async function ContentPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePermission("content.manage", "/admin/content");
  const sp = await searchParams;
  const tab = TABS.find(([k]) => k === firstParam(sp.tab))?.[0] ?? "website";
  const supabase = await createClient();
  const canMessages = user.permissions.has("customers.view");
  const { count: newMessages } = canMessages ? await supabase.from("contact_messages").select("id", { count: "exact", head: true }).eq("status", "new") : { count: 0 };

  return (
    <>
      <PageHeader title="Website Content" description="Update what visitors see. Changes go live immediately." />
      <nav className="mb-6 flex flex-wrap gap-2" aria-label="Content sections">
        {TABS.filter(([k]) => k !== "messages" || canMessages).map(([key, label, Icon]) => (
          <Link
            key={key}
            href={`?tab=${key}`}
            aria-current={tab === key ? "page" : undefined}
            className={cn(
              "inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold",
              tab === key ? "bg-navy text-white" : "bg-white text-slate ring-1 ring-line hover:text-navy",
            )}
          >
            <Icon className="size-4" /> {label}
            {key === "messages" && newMessages ? <span className="rounded-full bg-sun px-1.5 text-xs text-navy">{newMessages}</span> : null}
          </Link>
        ))}
      </nav>
      {tab === "website" ? <WebsiteTab /> : tab === "gallery" ? <GalleryTab /> : tab === "amenities" ? <AmenitiesTab /> : <MessagesTab canManage={user.permissions.has("customers.manage")} />}
    </>
  );
}

async function WebsiteTab() {
  const s = await getSettingsMap();
  const social = (s["resort.social"] ?? {}) as Record<string, string>;
  return (
    <Card>
      <CardBody>
        <WebsiteContentForm
          values={{
            name: sv(s, "resort.name"),
            tagline: sv(s, "resort.tagline"),
            address: sv(s, "resort.address"),
            mapUrl: sv(s, "resort.map_url"),
            phone: sv(s, "resort.phone"),
            email: sv(s, "resort.email"),
            facebook: social.facebook ?? "",
            instagram: social.instagram ?? "",
            tiktok: social.tiktok ?? "",
            operatingHours: sv(s, "resort.operating_hours"),
            footerText: sv(s, "resort.footer_text"),
            heroHeading: sv(s, "hero.heading"),
            heroDescription: sv(s, "hero.description"),
            bookingInfo: sv(s, "booking.info"),
            terms: sv(s, "booking.terms"),
            cancellationPolicy: sv(s, "booking.cancellation_policy"),
            hasLogo: Boolean(s["resort.logo_url"]),
          }}
        />
      </CardBody>
    </Card>
  );
}

async function GalleryTab() {
  const supabase = await createClient();
  const [{ data: albumData }, { data: imageData }] = await Promise.all([
    supabase.from("gallery_albums").select("id, name").order("sort_order"),
    supabase.from("gallery_images").select("id, image_url, caption, album_id, is_featured, is_active, sort_order").order("sort_order").order("created_at", { ascending: false }),
  ]);
  const albums = (albumData ?? []) as { id: string; name: string }[];
  const images = (imageData ?? []) as { id: string; image_url: string; caption: string; album_id: string | null; is_featured: boolean; is_active: boolean; sort_order: number }[];
  const albumName = new Map(albums.map((a) => [a.id, a.name]));
  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader title="Upload photos" description="JPG, PNG, WebP or AVIF up to 8 MB each. Use real photos of the resort." />
        <CardBody className="grid gap-4">
          <GalleryUploadForm albums={albums} />
          <div className="max-w-md"><AlbumForm /></div>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title={`Gallery (${images.length})`} />
        <CardBody>
          {images.length === 0 ? (
            <EmptyState icon={<Images />} title="No photos yet" />
          ) : (
            <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
              {images.map((img) => (
                <figure key={img.id} className={cn("relative overflow-hidden rounded-xl border border-line", !img.is_active && "opacity-50")}>
                  <div className="relative aspect-[4/3] bg-pale"><ResortImage src={img.image_url} alt={img.caption || "Gallery photo"} fill sizes="300px" className="object-cover" /></div>
                  <figcaption className="grid gap-1 p-2 text-xs">
                    <span className="truncate text-ink">{img.caption || <span className="text-slate">No caption</span>}</span>
                    <span className="flex flex-wrap gap-1">
                      {img.album_id ? <Badge tone="sky">{albumName.get(img.album_id)}</Badge> : null}
                      {img.is_featured ? <Badge tone="gold">Featured</Badge> : null}
                      {!img.is_active ? <Badge>Hidden</Badge> : null}
                    </span>
                  </figcaption>
                  <div className="absolute right-2 top-2 flex gap-1">
                    <GalleryImageDialog image={img} albums={albums} />
                    <InlineAction
                      action={deleteGalleryImage}
                      fields={{ id: img.id }}
                      variant="danger"
                      size="icon"
                      ariaLabel="Delete photo"
                      confirm={{ title: "Delete this photo?", description: "It will be removed from the website and storage.", confirmLabel: "Delete" }}
                    >
                      <Trash2 />
                    </InlineAction>
                  </div>
                </figure>
              ))}
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

async function AmenitiesTab() {
  const supabase = await createClient();
  const { data } = await supabase.from("amenities").select("*").order("sort_order");
  const amenities = (data ?? []) as AmenityValue[];
  return (
    <Card>
      <CardHeader title="Amenities" description="Shown on the homepage, amenities page and pool pages." action={<AmenityDialog icons={AMENITY_ICON_NAMES} />} />
      <CardBody className="grid gap-3 md:grid-cols-2">
        {amenities.map((a) => (
          <div key={a.id} className={cn("flex items-start gap-3 rounded-xl border border-line p-3", !a.is_active && "opacity-60")}>
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-pale text-royal"><AmenityIcon name={a.icon} className="size-5" /></span>
            <div className="flex-1">
              <p className="font-semibold text-navy">{a.name}</p>
              <p className="text-sm text-slate">{a.description}</p>
              <div className="mt-1 flex gap-1">
                {!a.is_available ? <Badge tone="amber">Unavailable</Badge> : null}
                {!a.is_active ? <Badge>Hidden</Badge> : null}
              </div>
            </div>
            <AmenityDialog amenity={a} icons={AMENITY_ICON_NAMES} />
          </div>
        ))}
      </CardBody>
    </Card>
  );
}

async function MessagesTab({ canManage }: { canManage: boolean }) {
  const supabase = await createClient();
  const { data } = await supabase.from("contact_messages").select("*").neq("status", "archived").order("created_at", { ascending: false }).limit(100);
  const messages = (data ?? []) as { id: string; full_name: string; email: string; phone: string | null; message: string; status: string; created_at: string }[];
  return (
    <Card>
      <CardHeader title="Contact messages" description="Sent through the website contact form." />
      {messages.length === 0 ? (
        <EmptyState icon={<Inbox />} title="No messages" />
      ) : (
        <ul className="divide-y divide-line">
          {messages.map((m) => (
            <li key={m.id} className="grid gap-2 px-5 py-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-navy">
                  {m.full_name} {m.status === "new" ? <Badge tone="gold">New</Badge> : null}
                </p>
                <span className="text-xs text-slate">{formatDateTime(m.created_at)}</span>
              </div>
              <p className="text-xs text-slate">
                <a className="text-royal hover:underline" href={`mailto:${m.email}`}>{m.email}</a>
                {m.phone ? <> · <a className="text-royal hover:underline" href={`tel:${m.phone}`}>{m.phone}</a></> : null}
              </p>
              <p className="whitespace-pre-line text-sm text-ink">{m.message}</p>
              {canManage ? (
                <div className="flex gap-2">
                  {m.status === "new" ? <InlineAction action={setMessageStatus} fields={{ id: m.id, status: "read" }}><MailOpen /> Mark read</InlineAction> : null}
                  <InlineAction action={setMessageStatus} fields={{ id: m.id, status: "archived" }}><Archive /> Archive</InlineAction>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
