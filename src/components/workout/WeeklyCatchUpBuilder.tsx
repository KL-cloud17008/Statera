"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Flame, Loader2, Minus, Play, Plus, RotateCcw, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { startCustomWorkoutSession } from "@/actions/workout";
import { Button } from "@/components/ui/button";
import {
  buildCatchUpWorkoutExercises,
  formatMissedSetsChecklist,
  type WeeklyCatchUpReport,
} from "@/lib/weekly-catch-up";
import { cn } from "@/lib/utils";

async function copyChecklistToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall back to textarea copy
    }
  }
  if (typeof document === "undefined" || !document.body) return false;
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.left = "-9999px";
  textarea.style.top = "0";
  document.body.appendChild(textarea);
  textarea.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  } finally {
    document.body.removeChild(textarea);
  }
  return ok;
}

export function WeeklyCatchUpBuilder({
  report,
  hasActiveSession = false,
  compact = false,
}: {
  report: WeeklyCatchUpReport;
  hasActiveSession?: boolean;
  compact?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(report.deficitExercises.map((item) => [item.id, true]))
  );
  const [setCounts, setSetCounts] = useState<Record<string, number>>(() =>
    Object.fromEntries(report.deficitExercises.map((item) => [item.id, item.remainingSets]))
  );
  const [selectedFlowIds, setSelectedFlowIds] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(report.missedFlows.map((flow) => [flow.id, !flow.optional]))
  );

  const selectedDeficits = useMemo(
    () =>
      report.deficitExercises
        .filter((item) => selectedIds[item.id] !== false)
        .map((item) => ({
          ...item,
          sets: setCounts[item.id] ?? item.remainingSets,
        }))
        .filter((item) => item.sets > 0),
    [report.deficitExercises, selectedIds, setCounts]
  );

  const selectedFlows = useMemo(
    () => report.missedFlows.filter((flow) => selectedFlowIds[flow.id]),
    [report.missedFlows, selectedFlowIds]
  );

  const totalSelectedSets = selectedDeficits.reduce((sum, item) => sum + item.sets, 0);
  const totalSelectedExercises = selectedDeficits.length + selectedFlows.length;
  const estMinutes = Math.max(
    5,
    Math.round(
      (selectedDeficits.reduce((s, item) => s + item.sets * (45 + (item.restSeconds || 60)), 0) +
        selectedFlows.length * 300) /
        60
    )
  );

  if (report.deficitExercises.length === 0 && report.missedFlows.length === 0) {
    return null;
  }

  function toggleExercise(id: string) {
    setSelectedIds((prev) => ({ ...prev, [id]: !(prev[id] !== false) }));
  }

  function adjustSets(id: string, delta: number, maxSets: number) {
    setSetCounts((prev) => {
      const current = prev[id] ?? maxSets;
      const next = Math.max(1, Math.min(20, current + delta));
      return { ...prev, [id]: next };
    });
    setSelectedIds((prev) => ({ ...prev, [id]: true }));
  }

  function resetSelections() {
    setSelectedIds(Object.fromEntries(report.deficitExercises.map((item) => [item.id, true])));
    setSetCounts(Object.fromEntries(report.deficitExercises.map((item) => [item.id, item.remainingSets])));
    setSelectedFlowIds(Object.fromEntries(report.missedFlows.map((flow) => [flow.id, !flow.optional])));
  }

  async function handleCopyChecklist() {
    const ok = await copyChecklistToClipboard(formatMissedSetsChecklist(report));
    if (!ok) {
      toast.error("Could not copy checklist on this device.");
      return;
    }
    setCopied(true);
    toast.success("Gym checklist copied");
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopied(false);
      copyTimerRef.current = null;
    }, 2000);
  }

  function handleStartCatchUp() {
    if (pending || totalSelectedExercises === 0 || hasActiveSession) return;
    const payload = buildCatchUpWorkoutExercises(selectedDeficits, selectedFlows);
    if (payload.length === 0) return;

    startTransition(async () => {
      try {
        const form = new FormData();
        form.set("source", "free");
        form.set(
          "label",
          report.isRestDay
            ? "Rest-Day Catch-Up — Missed Sets"
            : "Weekly Catch-Up — Missed Sets"
        );
        form.set("exercises", JSON.stringify(payload));
        const res = await startCustomWorkoutSession(form);
        if (res.error) {
          toast.error(res.error);
          return;
        }
        if (res.warning) {
          toast.info(res.warning);
        } else {
          toast.success(`Catch-up session started (${totalSelectedSets} sets)`);
        }
        router.push("/workout");
        router.refresh();
      } catch {
        toast.error("Could not start catch-up session. Check your connection and retry.");
      }
    });
  }

  return (
    <div
      className={cn(
        "border-y border-rule bg-raised",
        compact ? "p-4" : "p-5"
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-rule pb-3.5">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-accent">
            <Sparkles className="size-3.5" aria-hidden />
            {report.isRestDay ? "Optional Weekly Catch-Up Generator" : "Weekly Catch-Up Builder"}
          </p>
          <h3 className="mt-1 text-body-lg font-semibold text-primary">
            {report.totalDeficitSets > 0
              ? `${report.totalDeficitSets} missed mandatory ${report.totalDeficitSets === 1 ? "set" : "sets"} this week`
              : "All mandatory sets complete — optional flow available"}
          </h3>
          <p className="mt-1 text-caption text-secondary">
            {report.isRestDay
              ? "Sunday is a complete rest day (sleep & stay home — no lifting, no sauna). Nothing here is required. You can review any missed sets without changing the weekly plan."
              : "Uncheck or trim anything below. Launches a one-off session without changing your weekly plan or rest days."}
          </p>
        </div>
        <button
          type="button"
          onClick={resetSelections}
          className="inline-flex min-h-9 items-center gap-1 rounded-control px-2 text-caption font-medium text-tertiary hover:bg-sunken hover:text-primary focus-visible:outline-2 focus-visible:outline-accent"
        >
          <RotateCcw className="size-3.5" aria-hidden />
          Reset
        </button>
      </div>

      {report.deficitExercises.length > 0 ? (
        <ul className="divide-y divide-rule" aria-label="Catch-up deficit exercises">
          {report.deficitExercises.map((item) => {
            const checked = selectedIds[item.id] !== false;
            const sets = setCounts[item.id] ?? item.remainingSets;
            return (
              <li
                key={item.id}
                className={cn(
                  "flex flex-wrap items-center justify-between gap-3 py-3 transition-opacity",
                  !checked && "opacity-55"
                )}
              >
                <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={checked}
                    aria-label={`Include ${item.exerciseName}`}
                    onClick={() => toggleExercise(item.id)}
                    className={cn(
                      "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-control border transition-colors focus-visible:outline-2 focus-visible:outline-accent",
                      checked
                        ? "border-accent bg-accent text-on-accent"
                        : "border-control-border bg-raised text-transparent"
                    )}
                  >
                    <Check className="size-3.5" strokeWidth={2.5} aria-hidden />
                  </button>
                  <span className="min-w-0 flex-1">
                    <span className="block text-row font-medium text-primary">{item.exerciseName}</span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-caption text-tertiary tabular-nums">
                      <span>{item.muscleGroup}</span>
                      <span>·</span>
                      <span>
                        {item.loggedSets}/{item.plannedSets} done
                      </span>
                      <span>·</span>
                      <span>From {item.sourceDays.join(", ")}</span>
                      <span>·</span>
                      <span>{item.reps}</span>
                    </span>
                  </span>
                </label>

                <div className="flex shrink-0 items-center gap-1.5" role="group" aria-label={`Sets for ${item.exerciseName}`}>
                  <button
                    type="button"
                    disabled={!checked || sets <= 1}
                    aria-label={`Decrease sets for ${item.exerciseName}`}
                    onClick={() => adjustSets(item.id, -1, item.remainingSets)}
                    className="flex size-11 items-center justify-center rounded-control border border-rule bg-sunken text-secondary hover:bg-raised hover:text-primary disabled:opacity-40"
                  >
                    <Minus className="size-3.5" />
                  </button>
                  <span className="num min-w-12 text-center text-caption font-semibold text-primary">
                    {sets} {sets === 1 ? "set" : "sets"}
                  </span>
                  <button
                    type="button"
                    disabled={!checked || sets >= 20}
                    aria-label={`Increase sets for ${item.exerciseName}`}
                    onClick={() => adjustSets(item.id, 1, item.remainingSets)}
                    className="flex size-11 items-center justify-center rounded-control border border-rule bg-sunken text-secondary hover:bg-raised hover:text-primary disabled:opacity-40"
                  >
                    <Plus className="size-3.5" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}

      {report.missedFlows.length > 0 ? (
        <div className="mt-3 border-t border-rule pt-3">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-tertiary">
            <Flame className="size-3.5 text-ember" aria-hidden />
            Missed timed flows (tracked separately)
          </p>
          <ul className="mt-2 space-y-2" aria-label="Missed timed flows">
            {report.missedFlows.map((flow) => {
              const checked = Boolean(selectedFlowIds[flow.id]);
              return (
                <li key={flow.id} className="flex items-center justify-between gap-3 rounded-control border border-rule bg-sunken/50 px-3 py-2">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={checked}
                    onClick={() => setSelectedFlowIds((prev) => ({ ...prev, [flow.id]: !prev[flow.id] }))}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    <span
                      className={cn(
                        "flex size-5 shrink-0 items-center justify-center rounded-control border transition-colors",
                        checked
                          ? "border-accent bg-accent text-on-accent"
                          : "border-control-border bg-raised text-transparent"
                      )}
                    >
                      <Check className="size-3" strokeWidth={2.5} aria-hidden />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-caption font-medium text-primary">{flow.exerciseName}</span>
                      <span className="block text-[11px] text-tertiary">
                        {flow.reps} · {flow.optional ? "Optional finisher" : "Scheduled"} ({flow.sourceDays.join(", ")})
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-4">
        <p className="num text-caption text-secondary">
          Selected:{" "}
          <strong className="font-semibold text-primary">
            {selectedDeficits.length} {selectedDeficits.length === 1 ? "exercise" : "exercises"} · {totalSelectedSets}{" "}
            {totalSelectedSets === 1 ? "set" : "sets"}
            {selectedFlows.length > 0 ? ` + ${selectedFlows.length} flow` : ""}
          </strong>{" "}
          {totalSelectedExercises > 0 ? `· ~${estMinutes} min` : ""}
        </p>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <Button
            type="button"
            variant="secondary"
            className="min-h-12 flex-1 sm:flex-none"
            onClick={() => void handleCopyChecklist()}
          >
            {copied ? (
              <Check className="size-4 text-emerald-700 dark:text-emerald-400" />
            ) : (
              <Copy className="size-4" />
            )}
            {copied ? "Copied" : "Copy gym checklist"}
          </Button>
          <Button
            type="button"
            variant="primary"
            className="min-h-12 flex-1 sm:flex-none"
            disabled={pending || totalSelectedExercises === 0 || hasActiveSession}
            onClick={handleStartCatchUp}
          >
            {pending ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
            {hasActiveSession ? "Finish open session first" : "Start Catch-Up Session"}
          </Button>
        </div>
      </div>
    </div>
  );
}
