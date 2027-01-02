import { Skeleton } from "@/components/ui/skeleton";

export default function TrainingJournalLoading() {
  return (
    <div role="status" aria-label="Loading recovery and supplements" className="space-y-6">
      <span className="sr-only">Loading recovery and supplements…</span>

      {/* Masthead */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-rule pb-4">
        <Skeleton className="h-9 w-48" />
        <Skeleton className="h-11 w-24" />
      </div>

      {/* Date Picker Bar */}
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-12 w-44" />
        </div>
        <Skeleton className="h-12 w-28" />
      </div>

      {/* Journal Sections */}
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <div className="space-y-4 rounded-panel border border-rule bg-raised p-5 sm:p-6 xl:col-span-7">
          <Skeleton className="h-5 w-36" />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {Array.from({ length: 6 }, (_, idx) => (
              <Skeleton key={idx} className="h-12 w-full" />
            ))}
          </div>
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-12 w-36" />
        </div>

        <div className="space-y-4 rounded-panel border border-rule bg-raised p-5 sm:p-6 xl:col-span-5">
          <Skeleton className="h-5 w-40" />
          <div className="space-y-2.5">
            {Array.from({ length: 5 }, (_, idx) => (
              <Skeleton key={idx} className="h-12 w-full" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
