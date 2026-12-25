"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { cn } from "@/lib/utils";

const PRESETS = [
  ["today", "Today"],
  ["yesterday", "Yesterday"],
  ["week", "This week"],
  ["month", "This month"],
  ["last_month", "Last month"],
  ["year", "This year"],
  ["custom", "Custom"],
] as const;

export function RangeFilter({ preset, from, to }: { preset: string; from: string; to: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [custom, setCustom] = useState({ from, to });
  const [showCustom, setShowCustom] = useState(preset === "custom");

  function go(next: Record<string, string>) {
    const sp = new URLSearchParams(params.toString());
    for (const key of ["range", "from", "to"]) sp.delete(key);
    for (const [k, v] of Object.entries(next)) sp.set(k, v);
    router.push(`${pathname}?${sp.toString()}`);
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex flex-wrap gap-1 rounded-full bg-white p-1 shadow-soft" role="group" aria-label="Date range">
        {PRESETS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={(key === "custom" ? showCustom : preset === key && !showCustom)}
            onClick={() => (key === "custom" ? setShowCustom(true) : (setShowCustom(false), go({ range: key })))}
            className={cn(
              "rounded-full px-3 py-1.5 text-xs font-semibold transition-colors",
              (key === "custom" ? showCustom : preset === key && !showCustom) ? "bg-palm text-white" : "text-forest hover:bg-ivory",
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {showCustom ? (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (custom.from && custom.to && custom.from <= custom.to) go({ range: "custom", from: custom.from, to: custom.to });
          }}
        >
          <Input type="date" aria-label="From" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} className="h-9 w-40" />
          <span className="text-slate">to</span>
          <Input type="date" aria-label="To" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} className="h-9 w-40" />
          <Button size="sm" type="submit">Apply</Button>
        </form>
      ) : null}
    </div>
  );
}
