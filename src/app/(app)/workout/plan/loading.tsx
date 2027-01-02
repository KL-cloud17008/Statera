import { Skeleton } from "@/components/ui/skeleton";

export default function WorkoutPlanLoading() {
  return (
    <div role="status" aria-label="Loading weekly training plan" className="space-y-6">
      <span className="sr-only">Loading weekly training plan…</span>

      {/* Masthead */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-rule pb-4">
        <Skeleton className="h-9 w-36" />
        <Skeleton className="h-11 w-28" />
      </div>

      {/* Weekly Summary Hero Card */}
      <div className="space-y-5 rounded-panel border border-rule bg-raised p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-5 w-80 max-w-full" />
          </div>
          <Skeleton className="h-6 w-36 rounded-pill" />
        </div>

        <div className="grid grid-cols-1 gap-4 border-t border-rule pt-4 sm:grid-cols-3">
          {Array.from({ length: 3 }, (_, idx) => (
            <div key={idx} className="space-y-2">
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="h-8 w-28" />
              <Skeleton className="h-3.5 w-36" />
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1 rounded-control border border-rule bg-sunken p-1">
          {Array.from({ length: 7 }, (_, idx) => (
            <Skeleton key={idx} className="h-12 w-full" />
          ))}
        </div>
      </div>

      {/* Balanced 2-Column Desktop Day Cards */}
      <div className="grid items-start gap-6 xl:grid-cols-2">
        {Array.from({ length: 4 }, (_, idx) => (
          <div key={idx} className="space-y-3 rounded-panel border border-rule bg-raised p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3 border-b border-rule pb-3.5">
              <div className="space-y-2">
                <Skeleton className="h-6 w-36" />
                <Skeleton className="h-4 w-56 max-w-full" />
              </div>
              <Skeleton className="h-11 w-28" />
            </div>
            <div className="space-y-2.5">
              {Array.from({ length: 5 }, (_, rowIdx) => (
                <Skeleton key={rowIdx} className="h-12 w-full" />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
