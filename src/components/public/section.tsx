import { cn } from "@/lib/utils";
import { Reveal } from "@/components/public/reveal";

export function Section({
  id,
  title,
  description,
  action,
  children,
  className,
  tone = "paper",
}: {
  id?: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
  tone?: "paper" | "ivory" | "forest";
}) {
  const dark = tone === "forest";
  return (
    <section id={id} className={cn("py-16 sm:py-24 lg:py-28", tone === "ivory" && "bg-ivory", dark && "bg-forest text-ivory", className)}>
      <div className="container-page">
        <Reveal className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
          <div className="max-w-2xl">
            <h2 className={cn("text-[2rem] leading-[1.12] sm:text-5xl", dark ? "text-ivory" : "text-forest")}>{title}</h2>
            {description ? <p className={cn("mt-4 max-w-xl text-lg leading-relaxed", dark ? "text-ivory/75" : "text-slate")}>{description}</p> : null}
          </div>
          {action}
        </Reveal>
        {children ? <div className="mt-9 sm:mt-12">{children}</div> : null}
      </div>
    </section>
  );
}

export function PageHero({ title, description, children }: { title: string; description?: string; children?: React.ReactNode }) {
  return (
    <section className="container-page pb-8 pt-10 sm:pb-10 sm:pt-16">
      <h1 className="max-w-3xl text-[2.5rem] leading-[1.08] text-forest sm:text-6xl">{title}</h1>
      {description ? <p className="mt-4 max-w-xl text-lg leading-relaxed text-slate">{description}</p> : null}
      {children}
    </section>
  );
}
