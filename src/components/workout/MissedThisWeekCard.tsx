"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  ChevronDown,
  Copy,
  Flame,
  Loader2,
  Play,
  SlidersHorizontal,
} from "lucide-react";
import { toast } from "sonner";
import { startCustomWorkoutSession } from "@/actions/workout";
import { Button } from "@/components/ui/button";
import { WeeklyCatchUpBuilder } from "./WeeklyCatchUpBuilder";
import {
  buildCatchUpWorkoutExercises,
  formatMissedSetsChecklist,
  type WeeklyCatchUpReport,
} from "@/lib/weekly-catch-up";
import { cn } from "@/lib/utils";

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall back to textarea copy below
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

export function MissedThisWeekCard({
  report,
  id = "missed-this-week",
  hasActiveSession = false,
  calmRestDay = false,
}: {
  report: WeeklyCatchUpReport;
  id?: string | null;
  hasActiveSession?: boolean;
  calmRestDay?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [expanded, setExpanded] = useState(false);
  const [showBuilder, setShowBuilder] = useState(false);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const hasDeficits = report.totalDeficitSets > 0 || report.missedFlows.length > 0;
  if (!hasDeficits) return null;

  const totalItems = report.deficitExercises.length + report.missedFlows.length;
  const headline =
    report.totalDeficitSets > 0
      ? calmRestDay
        ? `${report.totalDeficitSets} unlogged ${report.totalDeficitSets === 1 ? "set" : "sets"} from Mon–Sat`
        : `${report.totalDeficitSets} ${report.totalDeficitSets === 1 ? "set" : "sets"} missed this week`
      : `${report.missedFlows.length} timed ${report.missedFlows.length === 1 ? "flow" : "flows"} unlogged this week`;

  function handleStartCatchUp() {
    if (pending || hasActiveSession) return;
    const mandatoryDeficits = report.deficitExercises.map((item) => ({
      ...item,
      sets: item.remainingSets,
    }));
    const requiredFlows = report.missedFlows.filter((flow) => !flow.optional);
    const flowsToInclude =
      mandatoryDeficits.length === 0 && requiredFlows.length === 0
        ? report.missedFlows
        : requiredFlows;
    const payload = buildCatchUpWorkoutExercises(mandatoryDeficits, flowsToInclude);
    if (payload.length === 0) return;

    const plannedSetCount =
      mandatoryDeficits.reduce((sum, item) => sum + item.sets, 0) + flowsToInclude.length;

    startTransition(async () => {
      try {
        const form = new FormData();
        form.set("source", "free");
        form.set(
          "label",
          calmRestDay ? "Rest-Day Catch-Up — Missed Sets" : "Weekly Catch-Up — Missed Sets"
        );
        form.set("exercises", JSON.stringify(payload));
        const res = await startCustomWorkoutSession(form);
        if (res.error) {
          toast.error(res.error);
          return;
        }
        if (res.warning) {
          (toast.info ?? toast.success)(res.warning);
        } else {
          toast.success(`Catch-up session started (${plannedSetCount} ${plannedSetCount === 1 ? "set" : "sets"})`);
        }
        router.push("/workout");
        router.refresh();
      } catch {
        toast.error("Could not start catch-up session. Check your connection and retry.");
      }
    });
  }

  async function handleCopyChecklist() {
    const checklist = formatMissedSetsChecklist(report);
    const ok = await copyTextToClipboard(checklist);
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

  return (
    <section
      id={id || undefined}
      aria-label={calmRestDay ? "Optional weekly catch-up summary" : "Missed this week"}
      className={cn(
        "min-w-0 scroll-mt-20 overflow-hidden rounded-panel border bg-raised",
        calmRestDay ? "border-rule" : "border-amber-500/35 dark:border-amber-400/35"
      )}
    >
      <div
        className={cn(
          "p-5 sm:p-6",
          !calmRestDay && "bg-amber-500/6 dark:bg-amber-500/10"
        )}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p
              className={cn(
                "inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider",
                calmRestDay
                  ? "text-secondary"
                  : "text-amber-900 dark:text-amber-300"
              )}
            >
              <AlertCircle className="size-3.5 shrink-0" aria-hidden />
              {calmRestDay ? "Optional catch-up · Mon–Sat" : "Missed this week"}
            </p>
            <h2 className="mt-1.5 text-lg font-semibold tracking-tight text-primary">
              {headline}
            </h2>
            {calmRestDay ? (
              <p className="mt-1.5 text-caption leading-relaxed text-secondary">
                Sunday is a complete rest day (sleep &amp; stay home — no lifting, no sauna). Nothing here is required; review or save for later without changing your weekly plan.
              </p>
            ) : (
              <p className="mt-1 text-caption text-secondary">
                Launch a focused catch-up session or copy the checklist without altering your Mon–Sat schedule.
              </p>
            )}
          </div>

          {report.missedDaySummaries.length > 0 ? (
            <div
              className="flex flex-wrap items-center gap-1.5"
              aria-label="Missed sets by day"
            >
              {report.missedDaySummaries.map((day, idx) => (
                <span key={day.date} className="inline-flex items-center gap-1.5">
                  {idx > 0 ? (
                    <span className="text-caption text-tertiary" aria-hidden>
                      ·
                    </span>
                  ) : null}
                  <span
                    className={cn(
                      "num inline-flex items-center rounded-pill border px-2.5 py-0.5 text-caption font-medium",
                      calmRestDay
                        ? "border-rule bg-sunken text-secondary"
                        : "border-amber-600/35 bg-amber-500/12 text-amber-900 dark:border-amber-400/35 dark:bg-amber-400/15 dark:text-amber-200"
                    )}
                  >
                    {day.shortName} ({day.missedSets})
                  </span>
                </span>
              ))}
            </div>
          ) : null}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-rule pt-4">
          <Button
            type="button"
            variant={calmRestDay ? "secondary" : "primary"}
            size="sm"
            className="min-h-11 w-full sm:w-auto"
            disabled={pending || hasActiveSession}
            onClick={handleStartCatchUp}
          >
            {pending ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <Play className="size-4" aria-hidden />
            )}
            {hasActiveSession ? "Finish open session first" : "Start Catch-Up Session"}
          </Button>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="min-h-11 flex-1 sm:flex-none"
            onClick={() => void handleCopyChecklist()}
          >
            {copied ? (
              <Check className="size-4 text-emerald-700 dark:text-emerald-400" aria-hidden />
            ) : (
              <Copy className="size-4" aria-hidden />
            )}
            {copied ? "Copied" : "Copy gym checklist"}
          </Button>

          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-control border border-rule bg-raised px-3 py-2 text-caption font-medium text-primary transition-colors hover:bg-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <span className="tabular-nums">
              {expanded
                ? "Hide exercises"
                : `${totalItems} ${totalItems === 1 ? "exercise" : "exercises"}`}
            </span>
            <ChevronDown
              className={cn("size-4 text-tertiary transition-transform", expanded && "rotate-180")}
              aria-hidden
            />
          </button>

          <button
            type="button"
            aria-expanded={showBuilder}
            onClick={() => setShowBuilder((prev) => !prev)}
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-control border border-rule bg-raised px-3 py-2 text-caption font-medium text-secondary transition-colors hover:bg-sunken hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <SlidersHorizontal className="size-3.5" aria-hidden />
            <span>{showBuilder ? "Hide customizer" : "Customize sets"}</span>
          </button>
        </div>
      </div>

      {expanded ? (
        <div className="border-t border-rule bg-raised px-4 py-3 sm:px-5">
          {report.deficitExercises.length > 0 ? (
            <ul className="divide-y divide-rule" aria-label="Missed exercises this week">
              {report.deficitExercises.map((ex) => (
                <li
                  key={ex.id}
                  className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2.5 first:pt-0.5 last:pb-0.5"
                >
                  <span className="min-w-0 flex-1 break-words text-row font-medium text-primary">
                    {ex.exerciseName}
                  </span>
                  <span className="flex flex-wrap items-center gap-x-1.5 text-caption text-secondary tabular-nums">
                    <span>
                      {ex.loggedSets}/{ex.plannedSets}
                    </span>
                    <span aria-hidden>·</span>
                    <span
                      className={cn(
                        "font-semibold",
                        calmRestDay
                          ? "text-primary"
                          : "text-amber-900 dark:text-amber-300"
                      )}
                    >
                      {ex.remainingSets} {ex.remainingSets === 1 ? "set" : "sets"} left
                    </span>
                    {ex.sourceDays.length > 0 ? (
                      <>
                        <span aria-hidden>·</span>
                        <span className="text-tertiary">{ex.sourceDays.join(", ")}</span>
                      </>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}

          {report.missedFlows.length > 0 ? (
            <div className={cn(report.deficitExercises.length > 0 && "mt-3 border-t border-rule pt-3")}>
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-tertiary">
                <Flame className="size-3.5 text-ember" aria-hidden />
                Timed flows
              </p>
              <ul className="mt-1.5 divide-y divide-rule" aria-label="Missed timed flows this week">
                {report.missedFlows.map((flow) => (
                  <li
                    key={flow.id}
                    className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2"
                  >
                    <span className="min-w-0 flex-1 break-words text-row font-medium text-primary">
                      {flow.exerciseName}
                    </span>
                    <span className="text-caption text-secondary tabular-nums">
                      {flow.reps}
                      {flow.sourceDays.length > 0 ? ` · ${flow.sourceDays.join(", ")}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}

      {showBuilder ? (
        <div className="border-t border-rule">
          <WeeklyCatchUpBuilder
            report={report}
            hasActiveSession={hasActiveSession}
            compact
          />
        </div>
      ) : null}
    </section>
  );
}
