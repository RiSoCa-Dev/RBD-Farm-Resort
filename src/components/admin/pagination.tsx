import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

export function Pagination({ page, pageSize, count, params }: { page: number; pageSize: number; count: number; params: Record<string, string | undefined> }) {
  const pages = Math.max(1, Math.ceil(count / pageSize));
  if (pages <= 1) return <p className="px-5 py-3 text-xs text-slate">{count} result{count === 1 ? "" : "s"}</p>;
  const href = (p: number) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v);
    sp.set("page", String(p));
    return `?${sp.toString()}`;
  };
  return (
    <nav aria-label="Pagination" className="flex items-center justify-between px-5 py-3 text-sm">
      <p className="text-xs text-slate">
        Page {page} of {pages} · {count} results
      </p>
      <div className="flex gap-1">
        {page > 1 ? (
          <Link href={href(page - 1)} className="grid size-8 place-items-center rounded-full border border-line hover:border-royal" aria-label="Previous page">
            <ChevronLeft className="size-4" />
          </Link>
        ) : null}
        {page < pages ? (
          <Link href={href(page + 1)} className="grid size-8 place-items-center rounded-full border border-line hover:border-royal" aria-label="Next page">
            <ChevronRight className="size-4" />
          </Link>
        ) : null}
      </div>
    </nav>
  );
}
