import { Skeleton } from "@/components/ui/skeleton";

export default function StepsLoading() {
  return (
    <div role="status" aria-label="Loading steps tracker" className="space-y-8">
      <span className="sr-only">Loading steps tracker…</span>

      {/* Masthead */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-rule pb-4">
        <Skeleton className="h-9 w-28" />
        <div className="flex gap-2">
          <Skeleton className="h-11 w-32" />
          <Skeleton className="h-11 w-28" />
        </div>
      </div>

      {/* Asymmetric Hero (7) + Quick-Log (5) */}
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <div className="space-y-6 rounded-panel border border-rule bg-raised p-5 sm:p-6 xl:col-span-7">
          <div className="space-y-2.5">
            <Skeleton className="h-4 w-28" />
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <div className="space-y-2">
                <Skeleton className="h-12 w-44" />
                <Skeleton className="h-4 w-48" />
              </div>
              <Skeleton className="h-7 w-32 rounded-pill" />
            </div>
          </div>

          {/* Goal progress bar */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-6 w-12 rounded-pill" />
            </div>
            <Skeleton className="h-2 w-full rounded-pill" />
          </div>

          {/* 3-stat strip */}
          <div className="grid grid-cols-1 gap-4 border-t border-rule pt-4 sm:grid-cols-3">
            {Array.from({ length: 3 }, (_, idx) => (
              <div key={idx} className="space-y-2">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-7 w-28" />
                <Skeleton className="h-3.5 w-24" />
              </div>
            ))}
          </div>

          {/* Inline auto-sync strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-4">
            <Skeleton className="h-4 w-64" />
            <div className="flex gap-2">
              <Skeleton className="h-6 w-24 rounded-pill" />
              <Skeleton className="h-6 w-28 rounded-pill" />
            </div>
          </div>
        </div>

        {/* Quick-Log card */}
        <div className="space-y-4 rounded-panel border border-rule bg-raised p-5 sm:p-6 xl:col-span-5">
          <div className="flex items-baseline justify-between gap-2 border-b border-rule pb-3">
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-4 w-32" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Skeleton className="h-4 w-16" />
              <Skeleton className="h-12 w-full" />
            </div>
            <div className="space-y-2">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-12 w-full" />
            </div>
          </div>
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      </div>

      {/* Trend Chart (8) + Step Insights Bento (4) */}
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <div className="space-y-3 xl:col-span-8">
          <Skeleton className="h-8 w-full" />
          <div className="space-y-4 rounded-panel border border-rule bg-raised p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Skeleton className="h-5 w-44" />
              <Skeleton className="h-11 w-48" />
            </div>
            <Skeleton className="h-[250px] w-full md:h-[320px]" />
            <Skeleton className="h-5 w-64" />
          </div>
        </div>

        <div className="space-y-3 xl:col-span-4">
          <Skeleton className="h-8 w-full" />
          <div className="grid grid-cols-2 gap-3">
            {Array.from({ length: 6 }, (_, idx) => (
              <div
                key={idx}
                className="space-y-3 rounded-panel border border-rule bg-raised p-3.5"
              >
                <Skeleton className="h-3.5 w-20" />
                <Skeleton className="h-6 w-24" />
                <Skeleton className="h-3.5 w-28" />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Monthly Calendar */}
      <div className="space-y-3">
        <Skeleton className="h-8 w-full" />
        <div className="space-y-4 rounded-panel border border-rule bg-raised p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <Skeleton className="h-6 w-48" />
            <div className="flex gap-1">
              <Skeleton className="size-11" />
              <Skeleton className="size-11" />
            </div>
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: 35 }, (_, idx) => (
              <Skeleton key={idx} className="h-16 w-full" />
            ))}
          </div>
        </div>
      </div>

      {/* Month-grouped History */}
      <div className="space-y-3">
        <Skeleton className="h-8 w-full" />
        <div className="flex flex-wrap gap-2">
          <Skeleton className="h-11 w-20" />
          <Skeleton className="h-11 w-24" />
          <Skeleton className="h-11 w-24" />
        </div>
        <div className="overflow-hidden rounded-panel border border-rule bg-raised">
          <Skeleton className="h-10 w-full rounded-none" />
          <div className="divide-y divide-rule space-y-3 p-3">
            {Array.from({ length: 5 }, (_, idx) => (
              <Skeleton key={idx} className="h-14 w-full" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
