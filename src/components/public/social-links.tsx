import { cn } from "@/lib/utils";

function safeUrl(url: string) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

const ICONS: Record<string, React.ReactNode> = {
  facebook: <path d="M14 9h3V5.5h-3c-2.2 0-4 1.8-4 4V12H7.5v3.5H10V22h3.5v-6.5H16l.5-3.5h-3V9.5c0-.3.2-.5.5-.5z" />,
  instagram: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="17.5" cy="6.5" r="1.2" />
    </>
  ),
  tiktok: <path d="M16 3c.4 2.3 1.8 3.8 4 4v3.2c-1.5 0-2.9-.4-4-1.2V15a6 6 0 1 1-6-6v3.3a2.7 2.7 0 1 0 2.7 2.7V3z" />,
};

export function SocialLinks({ social, inverted = false }: { social: Record<string, string>; inverted?: boolean }) {
  const links = Object.entries(social ?? {})
    .map(([k, v]) => [k, typeof v === "string" ? safeUrl(v) : null] as const)
    .filter(([k, v]) => v && ICONS[k]);
  if (!links.length) return null;
  return (
    <div className="flex gap-2">
      {links.map(([key, url]) => (
        <a
          key={key}
          href={url!}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={key[0].toUpperCase() + key.slice(1)}
          className={cn(
            "grid size-9 place-items-center rounded-full transition-colors",
            inverted ? "bg-white/10 text-white hover:bg-champagne hover:text-forest" : "bg-ivory text-palm hover:bg-palm hover:text-white",
          )}
        >
          <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden="true">
            {ICONS[key]}
          </svg>
        </a>
      ))}
    </div>
  );
}
