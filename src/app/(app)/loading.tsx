import { Skeleton } from "@/components/ui/skeleton";

export default function AppLoading() {
  return (
    <div role="status" aria-label="Loading page" className="space-y-6">
      <span className="sr-only">Loading…</span>

      {/* Masthead */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-rule pb-4">
        <Skeleton className="h-9 w-40" />
        <div className="flex gap-2">
          <Skeleton className="h-11 w-28" />
          <Skeleton className="h-11 w-24" />
        </div>
      </div>

      {/* Primary elevated cards (7 + 5) */}
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <div className="space-y-5 rounded-panel border border-rule bg-raised p-5 sm:p-6 xl:col-span-7">
          <div className="space-y-2.5">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-10 w-56 max-w-full" />
            <Skeleton className="h-4 w-72 max-w-full" />
          </div>
          <div className="grid grid-cols-1 gap-4 border-t border-rule pt-4 sm:grid-cols-3">
            {Array.from({ length: 3 }, (_, idx) => (
              <div key={idx} className="space-y-2">
                <Skeleton className="h-3.5 w-20" />
                <Skeleton className="h-7 w-24" />
              </div>
            ))}
          </div>
          <Skeleton className="h-12 w-44" />
        </div>

        <div className="space-y-4 rounded-panel border border-rule bg-raised p-5 sm:p-6 xl:col-span-5">
          <div className="flex items-center justify-between gap-2 border-b border-rule pb-3">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="h-5 w-14 rounded-pill" />
          </div>
          <Skeleton className="h-2 w-full rounded-pill" />
          <div className="grid grid-cols-7 gap-2">
            {Array.from({ length: 7 }, (_, idx) => (
              <Skeleton key={idx} className="h-14 w-full" />
            ))}
          </div>
          <Skeleton className="h-11 w-full" />
        </div>
      </div>

      {/* Secondary elevated cards (7 + 5) */}
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <div className="space-y-3 rounded-panel border border-rule bg-raised p-5 sm:p-6 xl:col-span-7">
          <div className="flex items-center justify-between gap-2 border-b border-rule pb-3">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-4 w-20" />
          </div>
          {Array.from({ length: 4 }, (_, idx) => (
            <Skeleton key={idx} className="h-12 w-full" />
          ))}
        </div>

        <div className="space-y-3 rounded-panel border border-rule bg-raised p-5 sm:p-6 xl:col-span-5">
          <div className="flex items-center justify-between gap-2 border-b border-rule pb-3">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="h-4 w-16" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
          <Skeleton className="h-11 w-full" />
        </div>
      </div>
    </div>
  );
}
