import { Skeleton } from "@/components/ui/skeleton";

export default function WorkoutHistoryLoading() {
  return (
    <div role="status" aria-label="Loading training history" className="space-y-6">
      <span className="sr-only">Loading training history…</span>

      {/* Masthead */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-rule pb-4">
        <Skeleton className="h-9 w-32" />
        <div className="flex gap-2">
          <Skeleton className="h-11 w-24" />
          <Skeleton className="h-11 w-24" />
        </div>
      </div>

      {/* Asymmetric 4 + 8 History Layout */}
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-4">
          <div className="space-y-3 rounded-panel border border-rule bg-raised p-4 sm:p-5">
            <div className="flex items-center justify-between border-b border-rule pb-3">
              <Skeleton className="h-5 w-36" />
              <div className="flex gap-1.5">
                <Skeleton className="size-11" />
                <Skeleton className="size-11" />
              </div>
            </div>
            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: 35 }, (_, idx) => (
                <Skeleton key={idx} className="h-10 w-full" />
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2 rounded-panel border border-rule bg-raised p-3.5">
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="h-6 w-16" />
              <Skeleton className="h-3.5 w-24" />
            </div>
            <div className="space-y-2 rounded-panel border border-rule bg-raised p-3.5">
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="h-6 w-24" />
              <Skeleton className="h-3.5 w-24" />
            </div>
          </div>
        </div>

        <div className="space-y-4 xl:col-span-8">
          <div className="flex flex-wrap gap-2">
            <Skeleton className="h-11 w-20" />
            <Skeleton className="h-11 w-24" />
            <Skeleton className="h-11 w-24" />
            <Skeleton className="h-11 w-28" />
          </div>

          <div className="overflow-hidden rounded-panel border border-rule bg-raised">
            <Skeleton className="h-10 w-full rounded-none" />
            <div className="divide-y divide-rule p-4 space-y-4">
              {Array.from({ length: 4 }, (_, idx) => (
                <div key={idx} className="space-y-3 pt-4 first:pt-0">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-2">
                      <Skeleton className="h-5 w-52" />
                      <Skeleton className="h-5 w-44 rounded-pill" />
                    </div>
                    <Skeleton className="size-11" />
                  </div>
                  <Skeleton className="h-14 w-full" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
