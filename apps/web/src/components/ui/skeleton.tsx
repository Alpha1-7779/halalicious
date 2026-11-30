export function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`rounded-lg bg-brand-green/15 motion-safe:animate-pulse ${className}`}
    />
  );
}

export function CardSkeleton({ label }: { label: string }) {
  return (
    <div role="status" className="rounded-2xl border border-brand-green/20 bg-white p-5">
      <span className="sr-only">{label}</span>
      <Skeleton className="aspect-video w-full" />
      <Skeleton className="mt-4 h-5 w-2/3" />
      <Skeleton className="mt-2 h-4 w-1/3" />
      <Skeleton className="mt-4 h-11 w-32 max-w-full rounded-full" />
    </div>
  );
}
