export default function AdminLoading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading">
      <div className="h-9 w-64 animate-pulse rounded-lg bg-line/70" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-28 animate-pulse rounded-[var(--radius-card)] bg-white shadow-soft" />
        ))}
      </div>
      <div className="h-80 animate-pulse rounded-[var(--radius-card)] bg-white shadow-soft" />
    </div>
  );
}
