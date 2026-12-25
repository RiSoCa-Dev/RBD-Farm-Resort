import { cn } from "@/lib/utils";

/** RBD Farm and Resort mark: a palm leaf rising from still water inside an arch. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={cn("size-10", className)} aria-hidden="true">
      <rect width="48" height="48" rx="13" fill="#123D30" />
      <path d="M12 38V22a12 12 0 0 1 24 0v16" fill="none" stroke="#D9BD82" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M24 34V16" stroke="#F6F4EC" strokeWidth="1.5" strokeLinecap="round" />
      <path
        d="M24 30c-4.6-.4-7.2-2.7-8-6.6 4.2.1 7 2.1 8 6.6Zm0 0c4.6-.4 7.2-2.7 8-6.6-4.2.1-7 2.1-8 6.6Zm0-6.4c-3.7-.5-5.7-2.5-6.2-5.9 3.4.2 5.5 2 6.2 5.9Zm0 0c3.7-.5 5.7-2.5 6.2-5.9-3.4.2-5.5 2-6.2 5.9Zm0-5.6c-1.7-1.7-1.7-4.3 0-6.6 1.7 2.3 1.7 4.9 0 6.6Z"
        fill="#F6F4EC"
      />
      <path d="M10 38c3.5-1.7 7-1.7 10.5 0s7 1.7 10.5 0 5-1.5 7-.7" fill="none" stroke="#45C7CD" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ name, logoUrl, inverted = false }: { name: string; logoUrl?: string | null; inverted?: boolean }) {
  const [first, ...rest] = name.split(" ");
  return (
    <span className="flex items-center gap-2.5">
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- admin-provided logo of unknown dimensions
        <img src={logoUrl} alt="" className="size-10 rounded-xl object-cover" />
      ) : (
        <LogoMark />
      )}
      <span className="leading-none">
        <span className={cn("block font-display text-[22px] tracking-[0.06em]", inverted ? "text-ivory" : "text-forest")}>{first}</span>
        <span className={cn("mt-1 block text-[11px] font-medium", inverted ? "text-champagne" : "text-bronze")}>{rest.join(" ") || "Resort"}</span>
      </span>
    </span>
  );
}
