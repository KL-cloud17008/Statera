"use client";

import { useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getTodayDateString, isValidISODateString, parseDate } from "@/lib/dates";
import { buildMonthlyHeatmap, type SerializedStepsEntry } from "@/lib/steps";
import type { StepDayProvenance } from "@/lib/step-sync/status";
import { cn } from "@/lib/utils";

function formatCellSteps(steps: number) {
  if (steps <= 0) {
    return "0";
  }
  if (steps >= 10000) {
    return `${(steps / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  }
  return `${(steps / 1000).toFixed(1)}k`;
}

function getHeatLevel(steps: number | undefined, goal: number, future: boolean) {
  if (future) {
    return "border-rule/60 bg-transparent text-faint";
  }
  if (steps == null) {
    return "border-rule bg-canvas/60 text-tertiary hover:border-rule-strong hover:bg-row-hover";
  }
  const ratio = goal > 0 ? steps / goal : 0;
  if (ratio >= 1) {
    return "border-accent bg-accent text-on-accent hover:bg-accent-bright";
  }
  if (ratio >= 0.75) {
    return "border-accent/45 bg-accent/20 text-primary hover:border-accent/70 dark:border-accent/40 dark:bg-accent/25";
  }
  if (ratio >= 0.5) {
    return "border-accent-line/70 bg-accent-subtle text-primary hover:border-accent-line";
  }
  if (ratio > 0) {
    return "border-rule bg-sunken/80 text-secondary hover:border-rule-strong";
  }
  return "border-rule bg-sunken/40 text-tertiary hover:border-rule-strong";
}

export function StepsHeatmap({
  entries,
  goal,
  timezone,
  selectedDate,
  onSelectDate,
  disabled = false,
  provenanceByDate,
}: {
  entries: SerializedStepsEntry[];
  goal: number;
  timezone?: string;
  selectedDate: string;
  onSelectDate: (date: string) => void;
  disabled?: boolean;
  provenanceByDate?: Record<string, StepDayProvenance>;
}) {
  const today = getTodayDateString(timezone);
  const validSelection = isValidISODateString(selectedDate) && selectedDate <= today;
  const [view, setView] = useState(() => ({
    selectedDate,
    monthDate: parseDate(validSelection ? selectedDate : today),
  }));
  const [hoveredDate, setHoveredDate] = useState<string | null>(null);

  if (view.selectedDate !== selectedDate) {
    setView({
      selectedDate,
      monthDate: validSelection ? parseDate(selectedDate) : view.monthDate,
    });
  }

  const monthDate = view.monthDate;
  const stepsByDate = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of entries) {
      if (entry.steps != null) {
        map.set(entry.date, entry.steps);
      }
    }
    return map;
  }, [entries]);

  const days = useMemo(() => buildMonthlyHeatmap(entries, monthDate), [entries, monthDate]);
  const startWeekday = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1).getDay();

  const monthSummary = useMemo(() => {
    let loggedCount = 0;
    let goalHitCount = 0;
    let totalSteps = 0;
    for (const day of days) {
      if (day.date > today) continue;
      const value = stepsByDate.get(day.date);
      if (value != null) {
        loggedCount += 1;
        totalSteps += value;
        if (goal > 0 && value >= goal) {
          goalHitCount += 1;
        }
      }
    }
    return {
      loggedCount,
      goalHitCount,
      avgSteps: loggedCount > 0 ? Math.round(totalSteps / loggedCount) : null,
    };
  }, [days, today, stepsByDate, goal]);

  const activeDate = hoveredDate ?? (validSelection ? selectedDate : null);
  const activeSteps = activeDate ? stepsByDate.get(activeDate) : undefined;
  const activeSource = activeDate && provenanceByDate ? provenanceByDate[activeDate] : undefined;
  const activeGoalPct =
    activeSteps != null && goal > 0 ? Math.round((activeSteps / goal) * 100) : null;

  const isCurrentMonth =
    monthDate.getFullYear() === Number(today.slice(0, 4)) &&
    monthDate.getMonth() === Number(today.slice(5, 7)) - 1;

  return (
    <div className="rounded-panel border border-rule bg-raised px-2 py-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <p className="text-body font-semibold text-primary">
            {monthDate.toLocaleDateString("en-US", { month: "long", year: "numeric" })}
          </p>
          <span className="num inline-flex items-center rounded-pill border border-rule bg-sunken px-2.5 py-0.5 text-caption text-secondary whitespace-normal">
            {monthSummary.goalHitCount} goal {monthSummary.goalHitCount === 1 ? "day" : "days"}
            {monthSummary.avgSteps != null
              ? ` · avg ${monthSummary.avgSteps.toLocaleString()}`
              : ""}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="size-11"
            disabled={disabled}
            onClick={() =>
              setView((current) => ({
                ...current,
                monthDate: new Date(
                  current.monthDate.getFullYear(),
                  current.monthDate.getMonth() - 1,
                  1
                ),
              }))
            }
          >
            <ChevronLeft className="size-4" />
            <span className="sr-only">Previous month</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="size-11"
            disabled={disabled || isCurrentMonth}
            onClick={() =>
              setView((current) => ({
                ...current,
                monthDate: new Date(
                  current.monthDate.getFullYear(),
                  current.monthDate.getMonth() + 1,
                  1
                ),
              }))
            }
          >
            <ChevronRight className="size-4" />
            <span className="sr-only">Next month</span>
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-0.5 pb-2 text-center text-caption font-medium text-tertiary sm:gap-1.5">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((weekday) => (
          <span key={weekday}>{weekday}</span>
        ))}
      </div>

      <div
        className="grid grid-cols-7 gap-0.5 sm:gap-1.5"
        aria-label="Monthly step goal heatmap"
      >
        {Array.from({ length: startWeekday }).map((_, index) => (
          <div key={`pad-${index}`} className="min-h-14 sm:min-h-18" />
        ))}
        {days.map((day, dayIndex) => {
          const steps = stepsByDate.get(day.date);
          const colIndex = (startWeekday + dayIndex) % 7;
          const tooltipAlignClass =
            colIndex === 0
              ? "left-0"
              : colIndex === 6
                ? "right-0"
                : "left-1/2 -translate-x-1/2";
          const future = day.date > today;
          const selected = day.date === selectedDate;
          const isTodayCell = day.date === today;
          const goalMet = !future && steps != null && goal > 0 && steps >= goal;
          const source = provenanceByDate?.[day.date];
          const sourceSuffix =
            !future && steps != null && source
              ? ` · ${source === "auto" ? "Auto-synced" : "Manual (protected)"}`
              : "";
          const label = new Date(`${day.date}T12:00:00`).toLocaleDateString("en-US", {
            weekday: "long",
            month: "long",
            day: "numeric",
            year: "numeric",
          });
          const pct = !future && steps != null && goal > 0 ? Math.round((steps / goal) * 100) : null;
          const tooltipText = future
            ? `${label}: Future date`
            : steps == null
              ? `${label}: Not logged`
              : `${label}: ${steps.toLocaleString()} steps${pct != null ? ` (${pct}% of goal)` : ""}${sourceSuffix}`;

          return (
            <div key={day.date} className="group/cell relative min-w-0">
              <button
                type="button"
                disabled={disabled || future}
                aria-pressed={selected}
                aria-current={isTodayCell ? "date" : undefined}
                aria-label={`${label}: ${future ? "future date" : steps == null ? "not logged" : `${steps.toLocaleString()} steps`}${sourceSuffix}`}
                title={tooltipText}
                onMouseEnter={() => {
                  if (!future) setHoveredDate(day.date);
                }}
                onMouseLeave={() => setHoveredDate((prev) => (prev === day.date ? null : prev))}
                onFocus={() => {
                  if (!future) setHoveredDate(day.date);
                }}
                onBlur={() => setHoveredDate((prev) => (prev === day.date ? null : prev))}
                onClick={() => {
                  if (!disabled && !future) onSelectDate(day.date);
                }}
                className={cn(
                  "flex min-h-14 w-full min-w-0 flex-col justify-between overflow-hidden rounded-control border p-1.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-default disabled:opacity-40 motion-reduce:transition-none sm:min-h-18 sm:p-2",
                  getHeatLevel(steps, goal, future),
                  selected && "ring-2 ring-primary ring-offset-2 ring-offset-raised"
                )}
              >
                <span className="flex w-full items-center justify-between gap-0.5">
                  <span
                    className={cn(
                      "num text-xs leading-none sm:text-caption",
                      isTodayCell && "font-semibold underline underline-offset-2"
                    )}
                  >
                    {day.day}
                  </span>
                  {goalMet ? (
                    <Check className="size-3 shrink-0 opacity-90" aria-hidden />
                  ) : source === "manual" && !future && steps != null ? (
                    <span
                      aria-hidden
                      className="size-1.5 shrink-0 rounded-full bg-current opacity-65"
                    />
                  ) : null}
                </span>
                <span className="num num-left text-xs font-medium leading-none sm:text-row">
                  {future || steps == null ? "—" : formatCellSteps(steps)}
                </span>
              </button>

              {!future ? (
                <div
                  aria-hidden="true"
                  className={cn(
                    "pointer-events-none absolute bottom-full z-20 mb-1.5 hidden w-max max-w-52 rounded-panel border border-rule bg-overlay px-2.5 py-1.5 text-caption shadow-overlay md:group-hover/cell:block",
                    tooltipAlignClass
                  )}
                >
                  <p className="font-medium text-primary">
                    {new Date(`${day.date}T12:00:00`).toLocaleDateString("en-US", {
                      weekday: "short",
                      month: "short",
                      day: "numeric",
                    })}
                  </p>
                  <p className="num text-secondary">
                    {steps == null
                      ? "Not logged"
                      : `${steps.toLocaleString()} steps${pct != null ? ` · ${pct}%` : ""}`}
                  </p>
                  {steps != null && source ? (
                    <p className="text-[11px] text-tertiary">
                      {source === "auto" ? "Auto-synced" : "Manual (protected)"}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Interactive selected/hovered day inspection strip */}
      <div
        role="status"
        className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-control border border-rule bg-sunken/60 px-3 py-2 text-caption"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          {activeDate ? (
            <>
              <span className="font-medium text-primary">
                {new Date(`${activeDate}T12:00:00`).toLocaleDateString("en-US", {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })}
              </span>
              <span className="text-tertiary">·</span>
              <span className="num text-secondary whitespace-normal">
                {activeSteps == null
                  ? "Not logged — tap to enter steps"
                  : `${activeSteps.toLocaleString()} steps${
                      activeGoalPct != null ? ` (${activeGoalPct}% of goal)` : ""
                    }`}
              </span>
            </>
          ) : (
            <span className="text-secondary">Select a day to inspect or override its steps.</span>
          )}
        </div>

        {validSelection && !hoveredDate && (
          <Button type="button" variant="secondary" disabled={disabled} onClick={() => onSelectDate(selectedDate)}>
            Edit this day
          </Button>
        )}
        <div className="flex items-center gap-1.5">
          {activeSteps != null && goal > 0 && activeSteps >= goal ? (
            <Badge variant="accent" className="px-1.5 py-0 text-[11px]">
              Goal met
            </Badge>
          ) : null}
          {activeSteps != null && activeSource ? (
            <Badge
              variant={activeSource === "auto" ? "secondary" : "outline"}
              className="px-1.5 py-0 text-[11px]"
            >
              {activeSource === "auto" ? "Auto" : "Manual"}
            </Badge>
          ) : null}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-rule pt-3 text-caption text-tertiary">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-[2px] border border-rule bg-canvas" /> Unlogged
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-[2px] border border-rule bg-sunken" /> &lt;50%
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-[2px] border border-accent-line bg-accent-subtle" />{" "}
            50–74%
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-[2px] border border-accent/45 bg-accent/25" /> 75–99%
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-[2px] bg-accent" /> Goal met (✓)
          </span>
        </div>
        <span className="text-tertiary">Tap any day to edit above</span>
      </div>
    </div>
  );
}
