import * as React from "react";
import { cn } from "@/lib/utils";
import type { Tone } from "@/lib/format";

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("min-w-0 rounded-[var(--radius-card)] border border-line/80 bg-white shadow-soft", className)} {...props} />;
}

export function CardHeader({
  title,
  description,
  action,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-3 border-b border-line/70 px-5 py-4", className)}>
      <div>
        <h2 className="font-sans text-base font-semibold text-forest">{title}</h2>
        {description ? <p className="mt-0.5 text-sm text-slate">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function CardBody({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-5", className)} {...props} />;
}

const tones: Record<Tone, string> = {
  blue: "bg-palm/10 text-palm-700 ring-palm/20",
  sky: "bg-aqua-100 text-palm-700 ring-aqua/30",
  green: "bg-success-50 text-success ring-success/20",
  amber: "bg-warning-50 text-warning ring-warning/20",
  red: "bg-danger-50 text-danger ring-danger/20",
  slate: "bg-mist text-slate ring-line",
  gold: "bg-champagne-100 text-bronze ring-gold/30",
};

export function Badge({ tone = "slate", className, children }: { tone?: Tone; className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset whitespace-nowrap", tones[tone], className)}>
      {children}
    </span>
  );
}

export function EmptyState({ icon, title, description, action }: { icon?: React.ReactNode; title: string; description?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      {icon ? <div className="mb-1 grid size-12 place-items-center rounded-full bg-ivory text-palm [&_svg]:size-6">{icon}</div> : null}
      <p className="font-semibold text-forest">{title}</p>
      {description ? <p className="max-w-sm text-sm text-slate">{description}</p> : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}

export function Stat({
  label,
  value,
  hint,
  icon,
  accent = false,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: React.ReactNode;
  accent?: boolean;
}) {
  return (
    <Card className={cn("relative overflow-hidden p-4 sm:p-5", accent && "border-champagne/60")}>
      {accent ? <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-champagne to-gold" /> : null}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate">{label}</p>
          <p className="mt-1.5 truncate text-xl sm:text-2xl font-bold text-forest tabular-nums">{value}</p>
          {hint ? <p className="mt-1 text-xs text-slate">{hint}</p> : null}
        </div>
        {icon ? <div className="hidden size-10 shrink-0 place-items-center sm:grid rounded-xl bg-ivory text-palm [&_svg]:size-5">{icon}</div> : null}
      </div>
    </Card>
  );
}
