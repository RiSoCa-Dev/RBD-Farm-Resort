"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { ResortImage } from "@/components/shared/resort-image";
import { cn } from "@/lib/utils";
import type { GalleryAlbum, GalleryImage } from "@/types";

export function GalleryGrid({ albums, images }: { albums: GalleryAlbum[]; images: GalleryImage[] }) {
  const [album, setAlbum] = useState<string>("all");
  const [index, setIndex] = useState<number | null>(null);
  const visible = useMemo(() => (album === "all" ? images : images.filter((i) => i.album_id === album)), [album, images]);
  const usedAlbums = albums.filter((a) => images.some((i) => i.album_id === a.id));

  const close = useCallback(() => setIndex(null), []);
  const step = useCallback((d: number) => setIndex((i) => (i === null ? i : (i + d + visible.length) % visible.length)), [visible.length]);

  useEffect(() => {
    if (index === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "ArrowRight") step(1);
      if (e.key === "ArrowLeft") step(-1);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [index, close, step]);

  if (!images.length) return <p className="rounded-2xl bg-pale p-8 text-center text-slate">Photos are coming soon.</p>;
  const current = index !== null ? visible[index] : null;

  return (
    <>
      {usedAlbums.length > 1 ? (
        <div className="mb-8 flex flex-wrap justify-center gap-2" role="tablist" aria-label="Albums">
          {[{ id: "all", name: "All photos" }, ...usedAlbums].map((a) => (
            <button
              key={a.id}
              type="button"
              role="tab"
              aria-selected={album === a.id}
              onClick={() => setAlbum(a.id)}
              className={cn(
                "rounded-full px-4 py-2 text-sm font-semibold transition-colors",
                album === a.id ? "bg-royal text-white" : "bg-pale text-navy hover:bg-sky-100",
              )}
            >
              {a.name}
            </button>
          ))}
        </div>
      ) : null}
      <ul className="columns-1 gap-4 sm:columns-2 lg:columns-3">
        {visible.map((img, i) => (
          <li key={img.id} className="mb-4 break-inside-avoid">
            <button
              type="button"
              onClick={() => setIndex(i)}
              className="group relative block w-full overflow-hidden rounded-2xl shadow-soft"
              aria-label={`Open photo: ${img.caption || "RBD Farms"}`}
            >
              <ResortImage
                src={img.image_url}
                alt={img.caption || "RBD Farms"}
                width={800}
                height={i % 3 === 0 ? 1000 : 600}
                sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                className="h-auto w-full object-cover transition-transform duration-700 group-hover:scale-105"
              />
              {img.caption ? (
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-navy/80 to-transparent p-4 text-left text-sm font-medium text-white opacity-0 transition-opacity group-hover:opacity-100">
                  {img.caption}
                </span>
              ) : null}
            </button>
          </li>
        ))}
      </ul>

      {current ? (
        <div role="dialog" aria-modal="true" aria-label="Photo viewer" className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/95 p-4" onClick={close}>
          <button type="button" onClick={close} className="absolute right-4 top-4 grid size-11 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20" aria-label="Close">
            <X className="size-5" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              step(-1);
            }}
            className="absolute left-3 grid size-11 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20"
            aria-label="Previous photo"
          >
            <ChevronLeft className="size-6" />
          </button>
          <figure className="max-h-full max-w-5xl" onClick={(e) => e.stopPropagation()}>
            <ResortImage src={current.image_url} alt={current.caption || "RBD Farms"} width={1600} height={1000} sizes="100vw" className="max-h-[80vh] w-auto rounded-xl object-contain" />
            {current.caption ? <figcaption className="mt-3 text-center text-sm text-white/80">{current.caption}</figcaption> : null}
          </figure>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              step(1);
            }}
            className="absolute right-3 grid size-11 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20"
            aria-label="Next photo"
          >
            <ChevronRight className="size-6" />
          </button>
        </div>
      ) : null}
    </>
  );
}
