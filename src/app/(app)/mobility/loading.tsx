import { Skeleton } from "@/components/ui/skeleton";

export default function MobilityLoading() {
  return (
    <div role="status" aria-label="Loading mobility routines" className="space-y-6">
      <span className="sr-only">Loading mobility routines…</span>

      {/* Masthead */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-rule pb-4">
        <div className="space-y-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-9 w-36" />
          <Skeleton className="h-4 w-64" />
        </div>
        <Skeleton className="h-11 w-36" />
      </div>

      {/* Asymmetric Editorial Hero (7 + 5) */}
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <div className="space-y-5 rounded-panel border border-rule bg-raised p-5 sm:p-6 xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-6 w-20 rounded-pill" />
            </div>
            <Skeleton className="h-6 w-28 rounded-pill" />
          </div>

          <div className="space-y-2">
            <Skeleton className="h-9 w-72 max-w-full" />
            <Skeleton className="h-4 w-full max-w-xl" />
          </div>

          <div className="grid grid-cols-1 gap-4 border-t border-rule pt-4 sm:grid-cols-3">
            {Array.from({ length: 3 }, (_, idx) => (
              <div key={idx} className="space-y-2">
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-7 w-24" />
                <Skeleton className="h-3.5 w-28" />
              </div>
            ))}
          </div>

          <div className="space-y-2.5 border-t border-rule pt-4">
            <div className="flex items-center justify-between gap-3">
              <Skeleton className="h-4 w-52" />
              <Skeleton className="h-6 w-12 rounded-pill" />
            </div>
            <Skeleton className="h-2 w-full rounded-pill" />
          </div>
        </div>

        <div className="space-y-4 rounded-panel border border-rule bg-raised p-5 sm:p-6 xl:col-span-5">
          <div className="flex items-baseline justify-between gap-2 border-b border-rule pb-3">
            <Skeleton className="h-5 w-28" />
            <Skeleton className="h-4 w-24" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            {Array.from({ length: 4 }, (_, idx) => (
              <div key={idx} className="space-y-2 rounded-control border border-rule bg-sunken p-3.5">
                <Skeleton className="h-3.5 w-20" />
                <Skeleton className="h-6 w-16" />
                <Skeleton className="h-3.5 w-24" />
              </div>
            ))}
          </div>
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <Skeleton className="h-12 flex-1" />
            <Skeleton className="h-12 sm:w-28" />
          </div>
        </div>
      </div>

      {/* 14-Day Consistency Strip */}
      <div className="rounded-panel border border-rule bg-raised p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-1.5">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-3.5 w-56" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-6 w-24 rounded-pill" />
            <Skeleton className="h-6 w-16 rounded-pill" />
          </div>
        </div>
        <div className="mt-4 grid grid-cols-7 gap-1.5 sm:gap-2 lg:grid-cols-[repeat(14,minmax(0,1fr))]">
          {Array.from({ length: 14 }, (_, idx) => (
            <Skeleton key={idx} className="h-14 w-full rounded-control" />
          ))}
        </div>
      </div>

      {/* Jump Pills */}
      <div className="flex flex-wrap gap-2">
        {Array.from({ length: 5 }, (_, idx) => (
          <Skeleton key={idx} className="h-11 w-28 rounded-pill" />
        ))}
      </div>

      {/* Routine Header + 2-Column Drill Card Grid */}
      <div className="space-y-4">
        <div className="rounded-panel border border-rule bg-raised p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2">
              <Skeleton className="h-6 w-20 rounded-pill" />
              <Skeleton className="h-4 w-80 max-w-full" />
              <Skeleton className="h-3.5 w-64 max-w-full" />
            </div>
            <Skeleton className="h-12 w-44" />
          </div>
        </div>

        <div className="rounded-panel border border-rule bg-raised p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-6 w-12 rounded-pill" />
          </div>
          <Skeleton className="mt-2.5 h-2 w-full rounded-pill" />
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {Array.from({ length: 4 }, (_, idx) => (
            <div
              key={idx}
              className="space-y-3 rounded-panel border border-rule bg-raised p-4 sm:p-5"
            >
              <div className="flex items-start gap-3">
                <Skeleton className="mt-0.5 size-6 shrink-0 rounded-full" />
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Skeleton className="h-5 w-44" />
                    <Skeleton className="h-5 w-16 rounded-pill" />
                  </div>
                  <Skeleton className="h-4 w-full" />
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 pl-9">
                <Skeleton className="h-5 w-20 rounded-pill" />
                <Skeleton className="h-5 w-24 rounded-pill" />
              </div>
              <div className="border-t border-rule pt-3">
                <Skeleton className="h-12 w-full rounded-control" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
