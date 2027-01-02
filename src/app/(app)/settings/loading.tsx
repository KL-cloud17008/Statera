import { Skeleton } from "@/components/ui/skeleton";

export default function SettingsLoading() {
  return (
    <div role="status" aria-label="Loading settings" className="space-y-6">
      <span className="sr-only">Loading settings…</span>

      {/* Masthead */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-rule pb-4">
        <Skeleton className="h-9 w-36" />
        <Skeleton className="h-11 w-32" />
      </div>

      {/* Jump links */}
      <div className="flex flex-wrap gap-1.5 border-b border-rule pb-4">
        <Skeleton className="h-11 w-32" />
        <Skeleton className="h-11 w-28" />
        <Skeleton className="h-11 w-32" />
        <Skeleton className="h-11 w-28" />
        <Skeleton className="h-11 w-36" />
      </div>

      {/* Row 1: Bodyweight & Step Goals (7) + Appearance & Dashboard (5) */}
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <div className="space-y-5 rounded-panel border border-rule bg-raised p-5 sm:p-6 xl:col-span-7">
          <div className="flex items-center justify-between gap-3 border-b border-rule pb-3.5">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-4 w-32" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {Array.from({ length: 4 }, (_, idx) => (
              <div key={idx} className="space-y-2">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-12 w-full" />
              </div>
            ))}
          </div>
          <Skeleton className="h-12 w-36" />
          <div className="grid gap-4 border-t border-rule pt-5 sm:grid-cols-2">
            {Array.from({ length: 2 }, (_, idx) => (
              <div key={idx} className="space-y-2">
                <Skeleton className="h-4 w-32" />
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-20" />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-5 rounded-panel border border-rule bg-raised p-5 sm:p-6 xl:col-span-5">
          <div className="flex items-center justify-between gap-3 border-b border-rule pb-3.5">
            <Skeleton className="h-6 w-44" />
            <Skeleton className="h-4 w-28" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-14 w-full" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-14 w-full" />
          </div>
          <Skeleton className="h-24 w-full" />
          <div className="border-t border-rule pt-4">
            <Skeleton className="h-12 w-full" />
          </div>
        </div>
      </div>

      {/* Row 2: Connected Sync (6) + Portable Data Export (6) */}
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <div className="space-y-4 rounded-panel border border-rule bg-raised p-5 sm:p-6 xl:col-span-6">
          <div className="flex items-center justify-between gap-3 border-b border-rule pb-3.5">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-6 w-20 rounded-pill" />
          </div>
          <Skeleton className="h-36 w-full" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>

        <div className="space-y-4 rounded-panel border border-rule bg-raised p-5 sm:p-6 xl:col-span-6">
          <div className="flex items-center justify-between gap-3 border-b border-rule pb-3.5">
            <Skeleton className="h-6 w-44" />
            <Skeleton className="h-4 w-24" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {Array.from({ length: 4 }, (_, idx) => (
              <Skeleton key={idx} className="h-32 w-full" />
            ))}
          </div>
          <div className="flex items-center justify-between gap-3 border-t border-rule pt-4">
            <Skeleton className="h-4 w-56 max-w-full" />
            <Skeleton className="h-11 w-36" />
          </div>
        </div>
      </div>

      {/* Row 3: Account & Data Safety */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-panel border border-rule bg-raised p-5 sm:p-6">
        <div className="space-y-2">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        <div className="flex gap-2.5">
          <Skeleton className="h-11 w-28" />
          <Skeleton className="h-11 w-44" />
        </div>
      </div>
    </div>
  );
}
