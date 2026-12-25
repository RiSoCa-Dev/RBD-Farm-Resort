"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Play, X } from "lucide-react";
import { ResortImage } from "@/components/shared/resort-image";
import { cn } from "@/lib/utils";
import type { GalleryAlbum, GalleryImage } from "@/types";

/** YouTube and Vimeo links play in their privacy-friendly players; other links are treated as video files. */
function videoSource(url: string): { embed: boolean; src: string } {
  const yt = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|shorts\/|embed\/))([\w-]{11})/);
  if (yt) return { embed: true, src: `https://www.youtube-nocookie.com/embed/${yt[1]}` };
  const vimeo = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vimeo) return { embed: true, src: `https://player.vimeo.com/video/${vimeo[1]}?dnt=1` };
  return { embed: false, src: url };
}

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

  if (!images.length) return <p className="rounded-2xl bg-ivory p-8 text-center text-slate">Photos will be posted here soon.</p>;
  const current = index !== null ? visible[index] : null;

  return (
    <>
      {usedAlbums.length > 1 ? (
        <div className="no-scrollbar -mx-4 mb-8 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0" role="tablist" aria-label="Albums">
          {[{ id: "all", name: "Everything" }, ...usedAlbums].map((a) => (
            <button
              key={a.id}
              type="button"
              role="tab"
              aria-selected={album === a.id}
              onClick={() => setAlbum(a.id)}
              className={cn(
                "min-h-11 shrink-0 rounded-full px-5 text-sm font-semibold transition-colors",
                album === a.id ? "bg-palm text-white" : "bg-ivory text-forest hover:bg-aqua-100",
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
              aria-label={`Open ${img.video_url ? "video" : "photo"}: ${img.caption || "RBD Farm and Resort"}`}
            >
              <ResortImage
                src={img.image_url}
                alt={img.caption || "RBD Farm and Resort"}
                width={800}
                height={i % 3 === 0 ? 900 : 560}
                sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                className="h-auto w-full object-cover transition-transform duration-700 group-hover:scale-105"
              />
              {img.video_url ? (
                <span className="absolute left-1/2 top-1/2 grid size-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-champagne text-midnight shadow-lift"><Play className="size-6 fill-current" aria-hidden="true" /></span>
              ) : null}
              <span className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-gradient-to-t from-midnight/75 to-transparent p-4 pt-10 text-left text-sm font-medium text-white">
                {img.caption}
                {img.is_concept ? <span className="shrink-0 text-xs text-white/75">3D concept</span> : null}
              </span>
            </button>
          </li>
        ))}
      </ul>

      {current ? (
        <div role="dialog" aria-modal="true" aria-label="Photo viewer" className="fixed inset-0 z-[60] flex items-center justify-center bg-midnight/95 p-4" onClick={close}>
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
            {current.video_url ? (
              <VideoPlayer url={current.video_url} title={current.caption || "Resort video"} poster={current.image_url} />
            ) : (
            <ResortImage src={current.image_url} alt={current.caption || "RBD Farm and Resort"} width={1600} height={1000} sizes="100vw" className="max-h-[80vh] w-auto rounded-xl object-contain" />
            )}
            <figcaption className="mt-3 text-center text-white/85">{[current.caption, current.is_concept ? "3D concept image" : ""].filter(Boolean).join(" · ")}</figcaption>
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

function VideoPlayer({ url, title, poster }: { url: string; title: string; poster: string }) {
  const v = videoSource(url);
  return v.embed ? (
    <iframe src={v.src} title={title} allow="fullscreen; picture-in-picture" allowFullScreen className="aspect-video w-[min(92vw,64rem)] rounded-xl" />
  ) : (
    <video src={v.src} poster={poster} controls playsInline preload="metadata" className="max-h-[80vh] max-w-full rounded-xl" />
  );
}
