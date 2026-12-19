import { cn } from "@/lib/utils";

/** RBD Farms mark: a sun rising over water, in brand blue and gold. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={cn("size-10", className)} aria-hidden="true">
      <defs>
        <linearGradient id="rbd-sea" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4DA3DF" />
          <stop offset="1" stopColor="#2478C5" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="14" fill="#123B63" />
      <circle cx="24" cy="22" r="9" fill="#F5C542" />
      <path d="M0 30c6-3 12-3 18 0s12 3 18 0 9-3 12-1.5V48H0z" fill="url(#rbd-sea)" />
      <path d="M6 36c4-2 8-2 12 0s8 2 12 0 8-2 12 0" stroke="#fff" strokeOpacity=".7" strokeWidth="2" fill="none" strokeLinecap="round" />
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
      <span className="leading-tight">
        <span className={cn("block font-display text-lg font-bold", inverted ? "text-white" : "text-navy")}>
          {first} {rest.slice(0, 1).join(" ")}
        </span>
        <span className={cn("block text-[10px] font-semibold uppercase tracking-[0.22em]", inverted ? "text-sun" : "text-gold-700")}>
          {rest.slice(1).join(" ") || "Resort"}
        </span>
      </span>
    </span>
  );
}
