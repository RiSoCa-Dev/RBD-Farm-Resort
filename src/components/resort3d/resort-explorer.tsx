"use client";
import dynamic from "next/dynamic";
import { getImageProps } from "next/image";
import Link from "next/link";
import { Component, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Box, Check, Map as MapIcon, Minus, Play, Plus, RotateCcw, Square, X } from "lucide-react";
import { ResortImage } from "@/components/shared/resort-image";
import { Button } from "@/components/ui/button";
import { FACILITIES, LANDMARKS, facilityLayout, picture, type FacilitySlug } from "@/lib/resort-layout";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { ResortMap } from "./resort-map";
import { detectTier, type QualityTier } from "./quality";

const ResortScene = dynamic(() => import("./scene"), { ssr: false });

export interface ExplorerFacility {
  slug: string;
  name: string;
  blurb: string;
  highlights: string[];
  price: { amount: string; unit: string } | null;
  image: string | null;
  /** Details page; absent for the fishpond and parking. */
  href: string | null;
  bookHref: string | null;
  bookLabel: string;
  /** Plain availability line, e.g. "Open today". */
  availability: string | null;
}

interface Props {
  mode: "hero" | "explore";
  facilities: ExplorerFacility[];
  initial?: string;
  provisional?: boolean;
  onSelectedChange?: (slug: FacilitySlug | null) => void;
}

class SceneBoundary extends Component<{ onError: () => void; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

const TOUR: FacilitySlug[] = ["parking", "events", "private-pool", "public-pool", "fishpond", "room"];
const TOUR_MS = 5200;

const reducedQuery = "(prefers-reduced-motion: reduce)";
const useReducedMotion = () =>
  useSyncExternalStore(
    (cb) => {
      const m = matchMedia(reducedQuery);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => matchMedia(reducedQuery).matches,
    () => false,
  );

let cachedTier: QualityTier | null | undefined;
function deviceTier() {
  if (cachedTier === undefined) {
    const forced = new URLSearchParams(location.search).get("quality");
    cachedTier = forced === "low" || forced === "medium" || forced === "high" ? forced : forced === "none" ? null : detectTier();
  }
  return cachedTier;
}

/** The interactive resort: 3D view with a map, facility panels and a fallback for devices without WebGL. */
export function ResortExplorer({ mode, facilities, initial, provisional, onSelectedChange }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const tags = useRef<Partial<Record<string, HTMLElement | null>>>({});
  const [tier, setTier] = useState<QualityTier | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<"3d" | "map">("3d");
  const [visible, setVisible] = useState(true);
  const [selected, setSelected] = useState<FacilitySlug | null>(() => FACILITIES.find((f) => f.slug === initial)?.slug ?? null);
  const [resetKey, setResetKey] = useState(0);
  const [zoom, setZoom] = useState({ id: 0, by: 0 });
  const [touring, setTouring] = useState(false);
  const [wide, setWide] = useState(false);
  const reducedMotion = useReducedMotion();
  const hero = mode === "hero";

  // Decide what this device gets, after the page itself is useful.
  useEffect(() => {
    let cancelled = false;
    const start = () => {
      if (cancelled) return;
      const t = deviceTier();
      // Weak devices keep the still image on the home page and load 3D only on Explore.
      setTier(hero && t === "low" && !location.search.includes("quality=") ? null : t);
    };
    if (!hero) {
      const id = setTimeout(start, 0);
      return () => {
        cancelled = true;
        clearTimeout(id);
      };
    }
    const idle = () => ("requestIdleCallback" in window ? window.requestIdleCallback(start, { timeout: 2500 }) : setTimeout(start, 600));
    if (document.readyState === "complete") idle();
    else window.addEventListener("load", idle, { once: true });
    return () => {
      cancelled = true;
      window.removeEventListener("load", idle);
    };
  }, [hero]);

  // Stop drawing when the scene is off screen or the tab is hidden.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let onScreen = true;
    const update = () => setVisible(onScreen && document.visibilityState === "visible");
    const io = new IntersectionObserver(([e]) => {
      onScreen = e.isIntersecting;
      update();
    }, { threshold: 0.05 });
    io.observe(el);
    document.addEventListener("visibilitychange", update);
    const mq = matchMedia("(min-width: 1024px)");
    const onWide = () => setWide(mq.matches);
    onWide();
    mq.addEventListener("change", onWide);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", update);
      mq.removeEventListener("change", onWide);
    };
  }, []);

  const select = useCallback((slug: FacilitySlug | null) => {
    if (slug) haptic();
    setTouring(false);
    setSelected(slug);
  }, []);

  useEffect(() => {
    if (!touring) return;
    let i = 0;
    const id = setInterval(() => {
      i += 1;
      if (i >= TOUR.length) {
        setTouring(false);
        setSelected(null);
        setResetKey((k) => k + 1);
      } else setSelected(TOUR[i]);
    }, TOUR_MS);
    return () => clearInterval(id);
  }, [touring]);

  useEffect(() => onSelectedChange?.(selected), [selected, onSelectedChange]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") select(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [select]);

  const no3d = tier === null || failed;
  const showMap = !hero && (view === "map" || no3d);
  const active3d = Boolean(tier) && !failed;
  const info = facilities.find((f) => f.slug === selected);
  const reset = () => {
    haptic();
    select(null);
    setResetKey((k) => k + 1);
  };

  const alt = hero ? "Illustrated view of RBD Farm and Resort from above, with its pools, cottages, event hall, guest house and fish farm" : "";
  const still = { alt, sizes: "100vw", loading: "eager" as const };
  const { props: tall } = getImageProps({ ...still, src: picture("/images/facilities/resort-tall.webp"), width: 900, height: 1470 });
  const { props: landscape } = getImageProps({ ...still, src: picture("/images/facilities/resort.webp"), width: 1600, height: 1000 });

  return (
    <div ref={root} className="absolute inset-0 overflow-hidden bg-forest-900">
      {/* Still image: first paint, loading state and fallback. */}
      <picture>
        <source media="(orientation: portrait)" srcSet={tall.srcSet} sizes="100vw" />
        {/* eslint-disable-next-line jsx-a11y/alt-text -- art-directed with getImageProps, which supplies alt */}
        <img
          {...landscape}
          fetchPriority={hero ? "high" : "auto"}
          className={cn("absolute inset-0 size-full object-cover object-[52%_50%] transition-opacity duration-1000 portrait:object-top", ready && active3d ? "opacity-0" : "opacity-100", !hero && !ready && "scale-105 blur-md")}
        />
      </picture>

      {active3d ? (
        <div className={cn("absolute inset-0 transition-opacity duration-1000", ready && !showMap ? "opacity-100" : "opacity-0", showMap && "pointer-events-none")}>
          <SceneBoundary onError={() => setFailed(true)}>
            <ResortScene
              tier={tier!}
              mode={mode}
              selected={selected}
              onSelect={select}
              paused={!visible || showMap}
              reducedMotion={reducedMotion}
              resetKey={resetKey}
              zoom={zoom}
              onReady={() => setReady(true)}
              tags={tags}
              inset={{ bottom: selected && !wide ? 0.4 : 0, right: selected && wide ? 0.3 : 0 }}
            />
          </SceneBoundary>
          <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden={hero || undefined}>
            {FACILITIES.map((f) => (
              <button
                key={f.slug}
                ref={(el) => {
                  tags.current[f.slug] = el;
                }}
                type="button"
                tabIndex={-1}
                className={cn("resort-tag", hero && "max-sm:min-h-8 max-sm:px-2.5 max-sm:text-xs")}
                style={{ visibility: "hidden" }}
                data-active={selected === f.slug || undefined}
                data-dim={(selected && selected !== f.slug) || undefined}
                onClick={() => select(f.slug)}
              >
                {f.label}
              </button>
            ))}
            {!hero
              ? LANDMARKS.map((l) => (
                  <span key={l.id} ref={(el) => { tags.current[l.id] = el; }} className="resort-landmark" style={{ visibility: "hidden" }} data-dim={selected || undefined}>
                    {l.label}
                  </span>
                ))
              : null}
          </div>
        </div>
      ) : null}

      {showMap ? (
        <div className="absolute inset-0 bg-[#6f9a5c]">
          <ResortMap selected={selected} onSelect={select} className={cn("mt-[104px] h-[calc(100%-176px)] w-full overflow-visible transition-transform duration-500", selected && !wide && "origin-top scale-[0.72]", selected && wide && "origin-left scale-[0.92]")} />
        </div>
      ) : null}

      {!hero && !showMap && !ready ? (
        <div role="status" className="absolute inset-0 grid place-items-center">
          <div className="glass flex items-center gap-3 rounded-full px-5 py-3 text-sm font-medium">
            <span className="size-4 animate-spin rounded-full border-2 border-champagne border-t-transparent" aria-hidden="true" />
            Preparing the grounds
          </div>
        </div>
      ) : null}

      {!hero ? (
        <>
          <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex flex-col items-center gap-2 px-4 pt-3 sm:pt-4">
            <div className="glass pointer-events-auto flex rounded-full p-1" role="radiogroup" aria-label="View">
              {(["3d", "map"] as const).map((v) => {
                const on = v === "map" ? showMap : !showMap;
                return (
                  <button key={v} type="button" role="radio" aria-checked={on} disabled={v === "3d" && no3d} onClick={() => { haptic(); setView(v); }} className={cn("flex min-h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors disabled:opacity-40", on ? "bg-champagne text-midnight" : "text-ivory")}>
                    {v === "3d" ? <Box className="size-4" /> : <MapIcon className="size-4" />}
                    {v === "3d" ? "3D view" : "Map"}
                  </button>
                );
              })}
            </div>
            {!selected ? (
              <p className="rounded-full bg-midnight/60 px-4 py-1.5 text-center text-xs font-medium text-ivory sm:text-sm">
                {no3d ? "3D isn't available on this device. Tap an area on the map." : showMap ? "Tap an area to discover" : "Drag to explore • Pinch to zoom • Tap an area to discover"}
              </p>
            ) : null}
            {!selected ? <p className="text-[11px] font-medium text-ivory/90 [text-shadow:0_1px_4px_rgb(0_0_0/.8)]">3D illustration based on the resort’s site plan</p> : null}
          </div>

          {!showMap ? (
            <div className={cn("absolute z-30 flex flex-col gap-2 transition-all duration-300", wide ? "bottom-24 left-6" : "right-3", !wide && (selected ? "top-20" : "bottom-24"))}>
              <Round label="Zoom in" onClick={() => setZoom((z) => ({ id: z.id + 1, by: 10 }))}><Plus /></Round>
              <Round label="Zoom out" onClick={() => setZoom((z) => ({ id: z.id + 1, by: -10 }))}><Minus /></Round>
              <Round label="Reset view" onClick={reset}><RotateCcw /></Round>
              <Round
                label={touring ? "Stop the tour" : "Take the tour"}
                onClick={() => {
                  haptic();
                  if (touring) return setTouring(false);
                  setSelected(TOUR[0]);
                  setTouring(true);
                }}
              >
                {touring ? <Square /> : <Play />}
              </Round>
            </div>
          ) : null}

          <AnimatePresence>
            {!selected || wide ? (
              <motion.div initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }} transition={{ duration: 0.25 }} className="absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-midnight/80 to-transparent pb-4 pt-10">
                <div className="no-scrollbar flex gap-2 overflow-x-auto px-4 lg:justify-center" role="group" aria-label="Facilities">
                  {FACILITIES.map((f) => (
                    <button key={f.slug} type="button" aria-pressed={selected === f.slug} onClick={() => select(f.slug)} className={cn("glass min-h-11 shrink-0 rounded-full px-4 text-sm font-semibold", selected === f.slug && "!bg-champagne !text-midnight")}>
                      {f.label}
                    </button>
                  ))}
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </>
      ) : null}

      <AnimatePresence>
        {info ? <FacilityPanel key={info.slug} facility={info} onClose={() => select(null)} wide={wide} hero={hero} provisional={provisional} reduced={reducedMotion} /> : null}
      </AnimatePresence>
      <p className="sr-only" aria-live="polite">{info ? `${info.name} selected` : ""}</p>
    </div>
  );
}

function Round({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="glass grid size-11 place-items-center rounded-full transition-colors hover:bg-midnight/75 [&_svg]:size-[18px]">
      {children}
    </button>
  );
}

function FacilityPanel({ facility: f, onClose, wide, hero, provisional, reduced }: { facility: ExplorerFacility; onClose: () => void; wide: boolean; hero: boolean; provisional?: boolean; reduced: boolean }) {
  const place = facilityLayout(f.slug)?.label;
  const hidden = reduced ? { opacity: 0 } : wide ? { opacity: 0, x: 40 } : { opacity: 0, y: 220 };
  return (
    <motion.section
      aria-label={f.name}
      initial={hidden}
      animate={{ opacity: 1, x: 0, y: 0 }}
      exit={hidden}
      transition={{ type: "spring", stiffness: 320, damping: 34 }}
      drag={wide ? false : "y"}
      dragConstraints={{ top: 0, bottom: 0 }}
      dragElastic={{ top: 0, bottom: 0.7 }}
      onDragEnd={(_, i) => {
        if (i.offset.y > 70 || i.velocity.y > 500) onClose();
      }}
      className={cn(
        "absolute z-40 overflow-hidden bg-paper text-ink shadow-lift",
        wide ? "right-6 w-[380px] rounded-[1.75rem]" : "inset-x-0 bottom-0 rounded-t-[1.75rem]",
        wide && (hero ? "bottom-10" : "bottom-24"),
        !wide && hero && "pb-[var(--nav-h)]",
      )}
    >
      {!wide ? <span className="absolute left-1/2 top-2 z-10 h-1 w-10 -translate-x-1/2 rounded-full bg-slate/35" aria-hidden="true" /> : null}
      <button type="button" onClick={onClose} aria-label="Close" className={cn("absolute right-3 top-3 z-10 grid size-11 place-items-center rounded-full", wide ? "glass" : "bg-mist text-forest")}>
        <X className="size-5" />
      </button>
      {wide ? (
        <div className="relative aspect-[16/9]">
          <ResortImage src={f.image} alt={`Illustration of the ${f.name.toLowerCase()}`} fill sizes="380px" className="object-cover" />
        </div>
      ) : null}
      <div className="p-5 pt-6 lg:pt-5">
        {place && !f.name.includes(place) ? <p className="pr-12 text-sm font-semibold text-palm">{place}</p> : null}
        <h2 className="pr-12 text-2xl text-forest lg:pr-0">{f.name}</h2>
        <p className="mt-1 pr-6 text-[15px] leading-snug text-slate">{f.blurb}</p>
        <div className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
          {f.price ? (
            <p>
              <span className="text-lg font-semibold text-forest">{f.price.amount}</span> <span className="text-sm text-slate">{f.price.unit}</span>
            </p>
          ) : null}
          {f.availability ? (
            <p className="flex items-center gap-1.5 text-sm font-medium text-success">
              <span className="size-2 rounded-full bg-current" aria-hidden="true" />
              {f.availability}
            </p>
          ) : null}
        </div>
        <ul className={cn("mt-3 grid gap-1.5 text-sm text-ink", !wide && "max-sm:hidden")}>
          {f.highlights.slice(0, 4).map((h) => (
            <li key={h} className="flex items-center gap-2"><Check className="size-4 shrink-0 text-palm" aria-hidden="true" />{h}</li>
          ))}
        </ul>
        {f.bookHref ? (
          <div className="mt-4 flex gap-2">
            <Button asChild variant="book" className="flex-1"><Link href={f.bookHref}>{f.bookLabel}</Link></Button>
            {f.href ? <Button asChild variant="outline"><Link href={f.href}>Details <ArrowRight /></Link></Button> : null}
          </div>
        ) : null}
        {provisional && f.price ? <p className="mt-3 text-xs text-slate">Provisional rate, to be confirmed by the resort.</p> : null}
      </div>
    </motion.section>
  );
}
