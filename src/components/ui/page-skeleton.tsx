import { Skeleton } from "@/components/ui/skeleton";

export function PageSkeleton() {
  return (
    <div role="status" aria-label="Loading page" className="space-y-8">
      <span className="sr-only">Loading…</span>
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-rule pb-5">
        <div className="space-y-2.5">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-9 w-48" />
        </div>
        <Skeleton className="h-10 w-28" />
      </div>

      <div className="dashboard-grid">
        <div className="space-y-5 rounded-panel border border-rule bg-raised p-6">
          <div className="flex justify-between gap-4">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-4 w-20" />
          </div>
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-4 w-72 max-w-full" />
          <div className="grid grid-cols-6 gap-1.5 pt-2">
            {Array.from({ length: 6 }, (_, idx) => (
              <Skeleton key={idx} className="h-12 w-full" />
            ))}
          </div>
          <Skeleton className="h-2 w-full" />
          <div className="flex gap-3 pt-1">
            <Skeleton className="h-11 w-36" />
            <Skeleton className="h-11 w-28" />
          </div>
        </div>

        <div className="space-y-4">
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-6 w-44" />
          <div className="space-y-2.5 pt-2">
            {Array.from({ length: 4 }, (_, idx) => (
              <Skeleton key={idx} className="h-11 w-full" />
            ))}
          </div>
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <Skeleton className="h-8 w-full" />
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        </div>
        <div className="space-y-4 lg:col-span-5">
          <Skeleton className="h-8 w-full" />
          <div className="grid grid-cols-2 gap-4">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function WorkoutSkeleton() {
  return (
    <div role="status" aria-label="Loading training" className="space-y-6">
      <span className="sr-only">Loading training…</span>
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-rule pb-5">
        <div className="space-y-2">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-9 w-44" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-9 w-24" />
          <Skeleton className="h-9 w-24" />
        </div>
      </div>
      <Skeleton className="h-2 w-full" />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.38fr)_minmax(21rem,1fr)]">
        <div className="space-y-4 rounded-panel border border-rule bg-raised p-6">
          <div className="flex justify-between">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-4 w-16" />
          </div>
          <Skeleton className="h-8 w-64 max-w-full" />
          <Skeleton className="h-4 w-48" />
          <div className="grid grid-cols-2 gap-3 pt-2 sm:grid-cols-3">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
          <Skeleton className="h-12 w-full" />
        </div>
        <div className="space-y-2.5">
          <Skeleton className="h-8 w-full" />
          {Array.from({ length: 7 }, (_, idx) => (
            <Skeleton key={idx} className="h-16 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}

export function MeasurementSkeleton() {
  return (
    <div role="status" aria-label="Loading measurements" className="space-y-8">
      <span className="sr-only">Loading measurements…</span>
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-rule pb-5">
        <Skeleton className="h-9 w-36" />
        <div className="flex gap-2">
          <Skeleton className="h-9 w-32" />
          <Skeleton className="h-9 w-28" />
        </div>
      </div>
      <Skeleton className="h-12 w-full rounded-panel" />
      <div className="measurement-overview">
        <div className="space-y-4">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-12 w-40" />
          <Skeleton className="h-2 w-full" />
          <div className="grid grid-cols-2 gap-5 pt-2 sm:grid-cols-3">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        </div>
        <div className="space-y-4">
          <Skeleton className="h-8 w-full" />
          <div className="grid gap-3 md:grid-cols-3">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        </div>
      </div>
      <div className="grid gap-8 xl:grid-cols-12">
        <Skeleton className="h-72 w-full xl:col-span-7" />
        <Skeleton className="h-72 w-full xl:col-span-5" />
      </div>
    </div>
  );
}

export function AnalyticsSkeleton() {
  return (
    <div role="status" aria-label="Loading analytics" className="space-y-8">
      <span className="sr-only">Loading analytics…</span>
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-rule pb-5">
        <div className="space-y-2">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-9 w-56" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-9 w-24" />
          <Skeleton className="h-9 w-24" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
        {Array.from({ length: 4 }, (_, idx) => (
          <div key={idx} className="space-y-2.5">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-9 w-24" />
            <Skeleton className="h-3 w-36" />
          </div>
        ))}
      </div>
      <Skeleton className="h-64 w-full rounded-panel" />
      <div className="grid gap-8 xl:grid-cols-12">
        <Skeleton className="h-64 w-full xl:col-span-7" />
        <Skeleton className="h-64 w-full xl:col-span-5" />
      </div>
    </div>
  );
}

export function SettingsSkeleton() {
  return (
    <div role="status" aria-label="Loading settings" className="space-y-6">
      <span className="sr-only">Loading settings…</span>
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-rule pb-5">
        <Skeleton className="h-9 w-36" />
        <Skeleton className="h-9 w-28" />
      </div>
      <div className="flex flex-wrap gap-2">
        <Skeleton className="h-9 w-20" />
        <Skeleton className="h-9 w-28" />
        <Skeleton className="h-9 w-20" />
        <Skeleton className="h-9 w-28" />
      </div>
      {Array.from({ length: 3 }, (_, idx) => (
        <div key={idx} className="space-y-4 rounded-panel border border-rule bg-raised p-5">
          <Skeleton className="h-6 w-40" />
          <div className="grid gap-4 md:grid-cols-2">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
          <Skeleton className="h-10 w-32" />
        </div>
      ))}
    </div>
  );
}

export function ListLedgerSkeleton({ label = "Loading records" }: { label?: string }) {
  return (
    <div role="status" aria-label={label} className="space-y-6">
      <span className="sr-only">{label}…</span>
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-rule pb-5">
        <div className="space-y-2">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-9 w-48" />
        </div>
        <Skeleton className="h-9 w-28" />
      </div>
      <div className="space-y-3">
        {Array.from({ length: 6 }, (_, idx) => (
          <Skeleton key={idx} className="h-16 w-full rounded-control" />
        ))}
      </div>
    </div>
  );
}
