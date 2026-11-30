import { CardSkeleton, Skeleton } from "@/components/ui/skeleton";

export function StorefrontLoading({ label }: { label: string }) {
  return (
    <main id="main-content" aria-busy="true" className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-8">
      <p role="status" className="sr-only">{label}</p>
      <Skeleton className="h-11 w-full max-w-sm" />
      <Skeleton className="mt-4 h-6 w-1/2 max-w-52" />
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
        {Array.from({ length: 3 }, (_, index) => <CardSkeleton key={index} label={label} />)}
      </div>
    </main>
  );
}
