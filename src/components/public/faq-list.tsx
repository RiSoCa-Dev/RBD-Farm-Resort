import { Plus } from "lucide-react";
import type { Faq } from "@/types";

export function FaqList({ faqs }: { faqs: Faq[] }) {
  return (
    <div className="divide-y divide-line border-y border-line">
      {faqs.map((f) => (
        <details key={f.id} className="group">
          <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-6 py-4 text-lg font-medium text-forest [&::-webkit-details-marker]:hidden">
            {f.question}
            <Plus className="size-5 shrink-0 text-bronze transition-transform duration-300 group-open:rotate-45" aria-hidden="true" />
          </summary>
          <p className="max-w-2xl whitespace-pre-line pb-6 pr-10 leading-relaxed text-slate">{f.answer}</p>
        </details>
      ))}
    </div>
  );
}
