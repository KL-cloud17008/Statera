import { Skeleton } from "@/components/ui/skeleton";

export default function FlexibilityBalanceLoading() {
  return (
    <div role="status" aria-label="Loading flexibility and balance reference" className="space-y-6">
      <span className="sr-only">Loading flexibility and balance reference…</span>

      {/* Masthead */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-rule pb-4">
        <div className="space-y-2">
          <Skeleton className="h-9 w-56" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-11 w-32" />
      </div>

      {/* Asymmetric Editorial Hero (7 + 5) */}
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <div className="space-y-5 rounded-panel border border-rule bg-raised p-5 sm:p-6 xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-6 w-28 rounded-pill" />
            </div>
            <Skeleton className="h-6 w-24 rounded-pill" />
          </div>

          <div className="space-y-2">
            <Skeleton className="h-9 w-80 max-w-full" />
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
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-4 w-28" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            {Array.from({ length: 4 }, (_, idx) => (
              <div key={idx} className="space-y-2 rounded-control border border-rule bg-sunken p-3.5">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-6 w-20" />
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
            <Skeleton className="h-5 w-48" />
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
        {Array.from({ length: 6 }, (_, idx) => (
          <Skeleton key={idx} className="h-11 w-24 rounded-pill" />
        ))}
      </div>

      {/* When to use each routine (4 cards) */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, idx) => (
          <div key={idx} className="space-y-2.5 rounded-panel border border-rule bg-raised p-4">
            <Skeleton className="h-3.5 w-28" />
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-10 w-28" />
          </div>
        ))}
      </div>

      {/* 2-Column Reference Cards */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {Array.from({ length: 4 }, (_, idx) => (
          <div key={idx} className="space-y-4 rounded-panel border border-rule bg-raised p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-2">
                <Skeleton className="h-3.5 w-32" />
                <Skeleton className="h-6 w-52" />
              </div>
              <Skeleton className="size-9 rounded-control" />
            </div>
            <div className="flex gap-2">
              <Skeleton className="h-6 w-20 rounded-pill" />
              <Skeleton className="h-6 w-16 rounded-pill" />
            </div>
            <Skeleton className="h-12 w-full" />
            <div className="grid gap-3 sm:grid-cols-2">
              <Skeleton className="h-28 w-full rounded-control" />
              <Skeleton className="h-28 w-full rounded-control" />
            </div>
            <Skeleton className="h-12 w-full rounded-control" />
          </div>
        ))}
      </div>
    </div>
  );
}
