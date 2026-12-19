import { cn } from "@/lib/utils";

export function Section({
  id,
  eyebrow,
  title,
  description,
  children,
  className,
  tone = "white",
}: {
  id?: string;
  eyebrow?: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
  tone?: "white" | "pale";
}) {
  return (
    <section id={id} className={cn("py-16 sm:py-24", tone === "pale" && "bg-pale", className)}>
      <div className="container-page">
        <div className="mx-auto max-w-2xl text-center">
          {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
          <h2 className="mt-3 text-3xl font-semibold text-navy sm:text-4xl">{title}</h2>
          {description ? <p className="mt-4 text-base leading-relaxed text-slate">{description}</p> : null}
        </div>
        {children ? <div className="mt-12">{children}</div> : null}
      </div>
    </section>
  );
}

export function PageHero({ eyebrow, title, description }: { eyebrow?: string; title: string; description?: string }) {
  return (
    <section className="relative overflow-hidden bg-gradient-to-b from-pale to-white py-16 sm:py-20">
      <div className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full bg-sun/25 blur-3xl" aria-hidden="true" />
      <div className="pointer-events-none absolute -left-24 top-10 size-72 rounded-full bg-sky/20 blur-3xl" aria-hidden="true" />
      <div className="container-page relative text-center">
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
        <h1 className="mt-3 text-4xl font-semibold text-navy sm:text-5xl">{title}</h1>
        {description ? <p className="mx-auto mt-4 max-w-2xl text-lg text-slate">{description}</p> : null}
      </div>
    </section>
  );
}
