"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { CloudUpload, WifiOff } from "lucide-react";
import {
  parseWorkoutDraft,
  readWorkoutStorage,
  subscribeNetwork,
  subscribeWorkoutStorage,
} from "@/lib/workout-entry-state";

function countAllQueuedSets(): number {
  if (typeof window === "undefined") return 0;
  let count = 0;
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key || !key.startsWith("athanor:workout-draft:")) continue;
      const draft = parseWorkoutDraft(readWorkoutStorage(key));
      if (draft?.status === "queued") count += 1;
    }
  } catch {
    return 0;
  }
  return count;
}

export function OfflineQueueIndicator() {
  const pathname = usePathname();
  const queuedCount = useSyncExternalStore(subscribeWorkoutStorage, countAllQueuedSets, () => 0);
  const online = useSyncExternalStore(subscribeNetwork, () => navigator.onLine !== false, () => true);

  // On /workout and /offline-workout, SessionLogger renders its own rich inline sync controls.
  if (pathname === "/workout" || pathname === "/offline-workout") return null;
  if (queuedCount === 0 && online) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="border-b border-ember-line bg-ember-surface px-4 py-2 text-caption text-ember md:pl-[calc(var(--layout-rail-width)+1.5rem)]"
    >
      <div className="mx-auto flex max-w-[var(--layout-content-max)] flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 font-medium">
          {!online ? (
            <WifiOff className="size-3.5 shrink-0" aria-hidden />
          ) : (
            <CloudUpload className="size-3.5 shrink-0" aria-hidden />
          )}
          <span className="tabular-nums">
            {queuedCount > 0
              ? `${queuedCount} offline ${queuedCount === 1 ? "set" : "sets"} waiting to sync`
              : "Offline mode — saved entries will queue on this device"}
          </span>
        </span>
        {queuedCount > 0 && online ? (
          <Link
            href="/workout"
            className="inline-flex min-h-8 items-center gap-1.5 rounded-control border border-ember-line bg-raised px-2.5 py-1 text-caption font-semibold text-ember transition-colors hover:bg-sunken focus-visible:outline-2 focus-visible:outline-accent"
          >
            <CloudUpload className="size-3.5" aria-hidden />
            Sync now
          </Link>
        ) : null}
      </div>
    </div>
  );
}
