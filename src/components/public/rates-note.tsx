/** Shown until the owner confirms the real prices in Admin > Settings. */
export function RatesNote({ show, className }: { show: boolean; className?: string }) {
  if (!show) return null;
  return <p className={className ?? "text-sm text-slate"}>Rates shown are provisional and will be confirmed by the resort.</p>;
}
