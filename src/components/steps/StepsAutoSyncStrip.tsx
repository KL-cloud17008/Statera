"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { AlertCircle, CheckCircle2, Loader2, RefreshCw, ShieldCheck, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { revertStepDateToAutoSync } from "@/actions/step-sync";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatRelativeSyncTime, type StepSyncOverview } from "@/lib/step-sync/status";
import { cn } from "@/lib/utils";

export function StepsAutoSyncStrip({ overview }: { overview?: StepSyncOverview | null }) {
  const router = useRouter();
  const [, startRefresh] = useTransition();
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

  if (!overview.paired) {
    return (
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-panel border border-rule bg-raised px-4 py-3 text-caption">
        <div className="flex items-center gap-2.5 text-secondary">
          <Smartphone className="size-4 shrink-0 text-tertiary" aria-hidden />
          <span>
            Connect <strong className="font-medium text-primary">Samsung Health via Health Connect</strong> for zero-input daily step sync.
          </span>
        </div>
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
    <div className="mb-6 space-y-3" data-tone="movement">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-rule bg-raised px-4 py-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 text-caption">
          <span className="inline-flex items-center gap-1.5 font-medium text-primary">
            <CheckCircle2
              className={cn("size-4 shrink-0", overview.isStale ? "text-tertiary" : "text-accent")}
              aria-hidden
            />
            {overview.sourceLabel}
          </span>
          {overview.deviceLabel ? (
            <span className="text-tertiary">· {overview.deviceLabel}</span>
          ) : null}
          <span className="font-mono tabular-nums text-secondary">· {relativeLabel}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={overview.todayStatus === "auto" ? "accent" : "secondary"}>
            {todayCopy}
          </Badge>
          <Badge
            variant={
              overview.yesterdayStatus === "auto" || overview.yesterdayStatus === "before-pairing"
                ? "secondary"
                : "outline"
            }
          >
            {yesterdayCopy}
          </Badge>
          <Link
            href="/steps/connect"
            className="ml-1 text-caption font-medium text-accent hover:underline"
          >
            Connection →
          </Link>
        </div>
      </div>

      {overview.isStale ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-ember-line bg-ember-surface px-4 py-3 text-caption text-primary"
        >
          <div className="flex min-w-0 items-start gap-2.5">
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-ember" aria-hidden />
            <p className="text-secondary">
              <strong className="font-medium text-primary">More than 24 hours since the last background upload.</strong>{" "}
              Check Samsung Health sync, Health Connect background access, and set Athanor’s battery to{" "}
              <strong className="font-medium text-primary">Unrestricted</strong>.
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
  if (overview.provenanceByDate[selectedDate] !== "manual") return null;

  const syncedFloor = overview.syncFloorByDate[selectedDate] ?? null;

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
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-control border border-rule bg-sunken/70 px-3.5 py-2.5 text-caption">
      <div className="flex min-w-0 items-center gap-2 text-secondary">
        <ShieldCheck className="size-4 shrink-0 text-accent" aria-hidden />
        <span>
          <strong className="font-medium text-primary">Manual entry — protected from auto-sync overwrite</strong>
          {syncedFloor != null ? (
            <span className="text-tertiary"> · Phone last reported {syncedFloor.toLocaleString()} steps</span>
          ) : null}
        </span>
      </div>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        disabled={isPending}
        onClick={handleRevert}
      >
        {isPending ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <RefreshCw className="size-3.5" aria-hidden />}
        Revert to auto-sync
      </Button>
    </div>
  );
}
