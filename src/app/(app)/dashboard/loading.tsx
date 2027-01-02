import { Skeleton } from "@/components/ui/skeleton";

export default function DashboardLoading() {
  return (
    <div role="status" aria-label="Loading dashboard" className="space-y-8">
      <span className="sr-only">Loading dashboard…</span>

      {/* Masthead */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-rule pb-4">
        <Skeleton className="h-9 w-36" />
        <div className="flex items-center gap-3">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-11 w-28" />
        </div>
      </div>

      {/* Asymmetric Editorial Hero (7 + 5) */}
      <div className="grid items-start gap-6 xl:grid-cols-12">
        {/* Left: Today's Protocol Card + Mon-Sun Strip */}
        <div className="min-w-0 space-y-5 rounded-panel border border-rule bg-raised p-5 sm:p-6 xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Skeleton className="h-6 w-32 rounded-pill" />
            <Skeleton className="h-7 w-24 rounded-pill" />
          </div>

          <div className="space-y-2.5">
            <Skeleton className="h-9 w-64 max-w-full" />
            <Skeleton className="h-4 w-80 max-w-full" />
            <div className="flex flex-wrap gap-1.5 pt-1">
              <Skeleton className="h-6 w-20 rounded-pill" />
              <Skeleton className="h-6 w-24 rounded-pill" />
              <Skeleton className="h-6 w-16 rounded-pill" />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 border-t border-rule pt-4 sm:grid-cols-3">
            {Array.from({ length: 3 }, (_, idx) => (
              <div key={idx} className="space-y-2">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-7 w-28" />
                <Skeleton className="h-3.5 w-20" />
              </div>
            ))}
          </div>

          {/* Recessed Opening-Lift Preview */}
          <div className="space-y-2.5 rounded-control border border-rule bg-sunken/70 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-3.5 w-20" />
            </div>
            {Array.from({ length: 3 }, (_, idx) => (
              <div key={idx} className="flex items-center justify-between gap-3 py-1">
                <div className="flex items-center gap-2.5">
                  <Skeleton className="size-6" />
                  <Skeleton className="h-4 w-44" />
                </div>
                <Skeleton className="h-4 w-16" />
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-3">
            <Skeleton className="h-12 w-40" />
            <Skeleton className="h-12 w-28" />
          </div>

          {/* Mon-Sun Strip */}
          <div className="space-y-3 border-t border-rule pt-5">
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-5 w-28 rounded-pill" />
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {Array.from({ length: 7 }, (_, idx) => (
                <Skeleton key={idx} className="h-[68px] w-full" />
              ))}
            </div>
          </div>
        </div>

        {/* Right: 2-Column KPI Bento + Quick Check-In Card */}
        <div className="min-w-0 space-y-5 xl:col-span-5">
          <div className="grid grid-cols-2 gap-3">
            {Array.from({ length: 4 }, (_, idx) => (
              <div
                key={idx}
                className="space-y-3 rounded-panel border border-rule bg-raised p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <Skeleton className="h-3.5 w-20" />
                  <Skeleton className="h-5 w-14 rounded-pill" />
                </div>
                <Skeleton className="h-6 w-24" />
                <Skeleton className="h-3.5 w-28" />
              </div>
            ))}
          </div>

          <div className="space-y-4 rounded-panel border border-rule bg-raised p-5">
            <div className="flex items-center justify-between gap-2 border-b border-rule pb-3">
              <Skeleton className="h-5 w-44" />
              <Skeleton className="h-4 w-16" />
            </div>
            <Skeleton className="h-14 w-full" />
            <div className="flex flex-wrap gap-2">
              <Skeleton className="h-11 w-28 rounded-pill" />
              <Skeleton className="h-11 w-32 rounded-pill" />
              <Skeleton className="h-11 w-28 rounded-pill" />
            </div>
            <div className="space-y-2 border-t border-rule pt-3.5">
              <Skeleton className="h-3.5 w-40" />
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {Array.from({ length: 4 }, (_, idx) => (
                  <Skeleton key={idx} className="h-11 w-full" />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Secondary Asymmetric Row (7 + 5) */}
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <div className="min-w-0 space-y-3 rounded-panel border border-rule bg-raised p-5 sm:p-6 xl:col-span-7">
          <div className="flex items-center justify-between gap-2 border-b border-rule pb-3.5">
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-4 w-20" />
          </div>
          <div className="divide-y divide-rule">
            {Array.from({ length: 6 }, (_, idx) => (
              <div key={idx} className="flex items-center justify-between gap-3 py-3">
                <div className="flex items-center gap-3">
                  <Skeleton className="size-7" />
                  <Skeleton className="h-4 w-48" />
                </div>
                <Skeleton className="h-7 w-20" />
              </div>
            ))}
          </div>
        </div>

        <div className="min-w-0 space-y-4 rounded-panel border border-rule bg-raised p-5 sm:p-6 xl:col-span-5">
          <div className="flex items-center justify-between gap-2 border-b border-rule pb-3.5">
            <div className="space-y-1.5">
              <Skeleton className="h-3.5 w-28" />
              <Skeleton className="h-6 w-40" />
            </div>
            <Skeleton className="h-6 w-24 rounded-pill" />
          </div>
          <div className="space-y-2 rounded-control border border-rule bg-sunken/50 p-3.5">
            {Array.from({ length: 3 }, (_, idx) => (
              <div key={idx} className="flex items-center justify-between gap-3 py-1.5">
                <Skeleton className="h-4 w-44" />
                <Skeleton className="h-3.5 w-14" />
              </div>
            ))}
          </div>
          <Skeleton className="h-11 w-36" />
        </div>
      </div>
    </div>
  );
}
