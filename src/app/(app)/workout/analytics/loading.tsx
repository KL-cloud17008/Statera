import { Skeleton } from "@/components/ui/skeleton";

export default function WorkoutAnalyticsLoading() {
  return (
    <div role="status" aria-label="Loading training analytics" className="space-y-6">
      <span className="sr-only">Loading training analytics…</span>

      {/* Masthead */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-rule pb-4">
        <div className="space-y-2">
          <Skeleton className="h-9 w-52" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-11 w-28" />
          <Skeleton className="h-11 w-24" />
        </div>
      </div>

      {/* Segmented Pill Switcher */}
      <Skeleton className="h-12 w-full max-w-md" />

      {/* Asymmetric Chart + 2-Col KPI Bento (8 + 4) */}
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-8">
          <div className="space-y-4 rounded-panel border border-rule bg-raised p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1.5">
                <Skeleton className="h-5 w-48" />
                <Skeleton className="h-3.5 w-40" />
              </div>
              <Skeleton className="h-6 w-32 rounded-pill" />
            </div>
            <Skeleton className="h-[240px] w-full md:h-[280px]" />
            <Skeleton className="h-4 w-56" />
          </div>

          <div className="overflow-hidden rounded-panel border border-rule bg-raised">
            <Skeleton className="h-10 w-full rounded-none" />
            <div className="space-y-2 p-3">
              {Array.from({ length: 6 }, (_, idx) => (
                <Skeleton key={idx} className="h-11 w-full" />
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 xl:col-span-4">
          {Array.from({ length: 6 }, (_, idx) => (
            <div
              key={idx}
              className="space-y-3 rounded-panel border border-rule bg-raised p-4"
            >
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="h-7 w-24" />
              <Skeleton className="h-3.5 w-28" />
            </div>
          ))}
        </div>
      </div>

      {/* Muscle Group + Programme Day Breakdown */}
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <div className="space-y-3 xl:col-span-6">
          <Skeleton className="h-8 w-full" />
          <div className="space-y-2 rounded-panel border border-rule bg-raised p-3">
            {Array.from({ length: 6 }, (_, idx) => (
              <Skeleton key={idx} className="h-12 w-full" />
            ))}
          </div>
        </div>
        <div className="space-y-3 xl:col-span-6">
          <Skeleton className="h-8 w-full" />
          <div className="space-y-2 rounded-panel border border-rule bg-raised p-3">
            {Array.from({ length: 6 }, (_, idx) => (
              <Skeleton key={idx} className="h-12 w-full" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
