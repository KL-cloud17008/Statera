"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { toast } from "sonner";
import { revertStepDateToAutoSync } from "@/actions/step-sync";
import { Button } from "@/components/ui/button";
import { formatRelativeSyncTime, type StepSyncOverview } from "@/lib/step-sync/status";
import { cn } from "@/lib/utils";

export function StepsAutoSyncStrip({ overview }: { overview?: StepSyncOverview | null }) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const lastRefreshRef = useRef(0);
  const [nowMs, setNowMs] = useState<number | null>(null);

  // Auto-refresh /steps cleanly on tab focus so background-synced phone steps appear immediately.
  useEffect(() => {
    lastRefreshRef.current = Date.now();
    const tick = () => setNowMs(Date.now());
    tick();
    const timer = window.setInterval(tick, 60_000);

    const handleVisibility = () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      setNowMs(now);
      if (now - lastRefreshRef.current < 15_000) return;
      lastRefreshRef.current = now;
      startRefresh(() => {
        router.refresh();
      });
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", handleVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", handleVisibility);
    };
  }, [router]);

  if (!overview) return null;

  const refreshButton = (
    <Button type="button" className="min-h-11" variant="secondary" disabled={refreshing}
      onClick={() => {
        lastRefreshRef.current = Date.now();
        setNowMs(lastRefreshRef.current);
        startRefresh(() => router.refresh());
      }}>
      <RefreshCw className={cn("size-4", refreshing && "animate-spin")} />
      {refreshing ? "Checking…" : "Refresh sync status"}
    </Button>
  );

  if (!overview.paired) {
    return (
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-4 text-caption">
        <div className="flex min-w-0 items-center gap-2 text-secondary">
          <Smartphone className="size-4 shrink-0 text-tertiary" aria-hidden />
          <span className="min-w-0">
            <strong className="font-medium text-primary">Samsung Health via Health Connect</strong>
            <span className="text-tertiary"> · Connect for automatic step sync</span>
          </span>
        </div>
        {refreshButton}
        <Button asChild variant="secondary" size="sm">
          <Link href="/steps/connect">Set up auto-sync</Link>
        </Button>
      </div>
    );
  }

  const relativeLabel =
    nowMs != null ? formatRelativeSyncTime(overview.lastSyncAt, nowMs) : overview.relativeSyncLabel;

  const todayCopy =
    overview.todayStatus === "auto"
      ? "Today: Auto"
      : overview.todayStatus === "manual"
        ? "Today: Manual"
        : "Today: Pending";

  const yesterdayCopy =
    overview.yesterdayStatus === "auto"
      ? "Yesterday: Finalized"
      : overview.yesterdayStatus === "manual"
        ? "Yesterday: Manual"
        : overview.yesterdayStatus === "before-pairing"
          ? "Yesterday: Pre-pairing"
          : "Yesterday: Pending";

  return (
    <div className="mt-5 space-y-3 border-t border-rule pt-4" data-tone="movement">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-caption">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="inline-flex items-center gap-1.5 font-medium text-primary">
            {overview.isStale ? (
              <AlertCircle
                className="size-4 shrink-0 text-amber-700 dark:text-amber-300"
                aria-hidden
              />
            ) : (
              <CheckCircle2
                className="size-4 shrink-0 text-emerald-700 dark:text-emerald-300"
                aria-hidden
              />
            )}
            {overview.sourceLabel}
          </span>
          <span className="text-tertiary tabular-nums">
            · {overview.deviceLabel ? `${overview.deviceLabel} · ` : ""}
            {relativeLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={cn(
              "inline-flex items-center rounded-pill border px-2 py-0.5 text-[11px] font-medium",
              overview.todayStatus === "auto"
                ? "border-emerald-600/25 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-400/15 dark:text-emerald-200"
                : overview.todayStatus === "manual"
                  ? "border-accent-line bg-accent-subtle text-accent"
                  : "border-rule bg-sunken text-secondary"
            )}
          >
            {todayCopy}
          </span>
          <span className="inline-flex items-center rounded-pill border border-rule bg-sunken px-2 py-0.5 text-[11px] font-medium text-secondary">
            {yesterdayCopy}
          </span>
          {refreshButton}
        </div>
      </div>

      {overview.isStale ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-amber-600/30 bg-amber-500/10 px-3.5 py-2.5 text-caption text-primary dark:border-amber-400/30 dark:bg-amber-400/10"
        >
          <div className="flex min-w-0 items-start gap-2">
            <AlertCircle
              className="mt-0.5 size-4 shrink-0 text-amber-800 dark:text-amber-300"
              aria-hidden
            />
            <p className="text-secondary">
              <strong className="font-medium text-primary">
                More than 24 hours since the last background upload.
              </strong>{" "}
              Check Samsung Health sync, Health Connect background access, and set Athanor’s battery
              to <strong className="font-medium text-primary">Unrestricted</strong>.
            </p>
          </div>
          <Button asChild variant="secondary" size="sm">
            <Link href="/android#checklist">1-click checklist</Link>
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function StepDateManualGuard({
  overview,
  selectedDate,
}: {
  overview?: StepSyncOverview | null;
  selectedDate: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  if (!overview?.paired) return null;
  if (overview.startedOn && selectedDate < overview.startedOn) return null;

  const isManual = overview.provenanceByDate[selectedDate] === "manual";
  const syncedFloor = overview.syncFloorByDate[selectedDate] ?? null;

  if (!isManual) {
    return (
      <div className="mt-4 flex items-start gap-2 rounded-control border border-rule bg-sunken/50 px-3 py-2.5 text-caption text-secondary">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-tertiary" aria-hidden />
        <p>
          <strong className="font-medium text-primary">Manual entry — protected from auto-sync.</strong>{" "}
          Saving a total here locks {selectedDate} against automatic Health Connect overwrites.
        </p>
      </div>
    );
  }

  function handleRevert() {
    startTransition(async () => {
      const form = new FormData();
      form.set("date", selectedDate);
      try {
        const res = await revertStepDateToAutoSync(form);
        if (res.error) {
          toast.error(res.error);
          return;
        }
        toast.success(
          res.restoredSteps != null
            ? `Restored ${res.restoredSteps.toLocaleString()} synced steps for ${selectedDate}`
            : `Re-enabled automatic step sync for ${selectedDate}`
        );
        router.refresh();
      } catch {
        toast.error("Could not revert to automatic sync. Check your connection and retry.");
      }
    });
  }

  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-control border border-accent-line bg-accent-subtle/60 px-3.5 py-2.5 text-caption">
      <div className="flex min-w-0 items-start gap-2 text-secondary">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
        <span className="min-w-0">
          <strong className="font-medium text-primary">
            Manual entry — protected from auto-sync
          </strong>
          {syncedFloor != null ? (
            <span className="block text-tertiary sm:inline">
              {" "}
              · Phone last reported{" "}
              <span className="num text-secondary">{syncedFloor.toLocaleString()}</span> steps
            </span>
          ) : null}
        </span>
      </div>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="min-h-11 shrink-0"
        disabled={isPending}
        onClick={handleRevert}
      >
        {isPending ? (
          <Loader2 className="size-3.5 animate-spin" aria-hidden />
        ) : (
          <RefreshCw className="size-3.5" aria-hidden />
        )}
        Revert to auto-sync
      </Button>
    </div>
  );
}
