import { Skeleton } from "@/components/ui/skeleton";

export default function WorkoutLoading() {
  return (
    <div role="status" aria-label="Loading training workspace" className="space-y-6">
      <span className="sr-only">Loading training workspace…</span>

      {/* Masthead */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-rule pb-4">
        <Skeleton className="h-9 w-36" />
        <div className="flex gap-2">
          <Skeleton className="h-11 w-24" />
          <Skeleton className="h-11 w-24" />
        </div>
      </div>

      {/* Asymmetric Desktop Hero (7 + 5) */}
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-7">
          <div className="space-y-4 rounded-panel border border-rule bg-raised p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-6 w-20 rounded-pill" />
            </div>
            <Skeleton className="h-8 w-56" />
            <Skeleton className="h-4 w-3/4" />
            <div className="flex items-center justify-between gap-3 border-t border-rule pt-3">
              <Skeleton className="h-6 w-24 rounded-pill" />
              <Skeleton className="h-4 w-24" />
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              <Skeleton className="h-11 w-36" />
              <Skeleton className="h-11 w-28" />
            </div>
          </div>

          <div className="space-y-3 rounded-panel border border-rule bg-raised p-4 sm:p-5">
            <div className="flex items-center justify-between border-b border-rule pb-2.5">
              <Skeleton className="h-5 w-24" />
              <Skeleton className="h-4 w-28" />
            </div>
            {Array.from({ length: 6 }, (_, idx) => (
              <Skeleton key={idx} className="h-14 w-full" />
            ))}
          </div>
        </div>

        <div className="space-y-4 rounded-panel border border-rule bg-raised p-5 sm:p-6 xl:col-span-5">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-7 w-48" />
          <div className="flex flex-wrap gap-1.5">
            <Skeleton className="h-6 w-20 rounded-pill" />
            <Skeleton className="h-6 w-20 rounded-pill" />
          </div>
          <div className="flex flex-wrap gap-2 border-t border-rule pt-4">
            <Skeleton className="h-11 w-40" />
            <Skeleton className="h-11 w-36" />
          </div>
        </div>
      </div>
    </div>
  );
}
