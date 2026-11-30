"use client";

import { useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { buildMonthlyHeatmap, type SerializedStepsEntry } from "@/lib/steps";
import type { StepDayProvenance } from "@/lib/step-sync/status";
import { getTodayDateString, isValidISODateString, parseDate } from "@/lib/dates";

function formatCellSteps(steps: number) {
  if (steps <= 0) {
    return "—";
  }
  if (steps >= 10000) {
    return `${Math.round(steps / 1000)}k`;
  }
  return `${Math.round(steps / 100) / 10}k`;
}

function getHeatLevel(steps: number, goal: number) {
  const ratio = goal > 0 ? steps / goal : 0;
  if (ratio >= 1) return "bg-accent text-on-accent border-transparent";
  if (ratio >= 0.75) return "bg-accent-subtle text-primary border-accent-line";
  if (ratio >= 0.5) return "bg-accent-subtle text-primary border-rule";
  if (ratio > 0) return "bg-sunken text-tertiary border-rule";
  return "bg-transparent text-tertiary border-rule";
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
  const [view, setView] = useState(() => ({ selectedDate, monthDate: parseDate(validSelection ? selectedDate : today) }));
  if (view.selectedDate !== selectedDate) {
    setView({ selectedDate, monthDate: validSelection ? parseDate(selectedDate) : view.monthDate });
  }
  const monthDate = view.monthDate;
  const stepsByDate = new Map(entries.map((entry) => [entry.date, entry.steps]));
  const selectedSteps = selectedDate ? stepsByDate.get(selectedDate) : null;
  const selectedSource = selectedDate && provenanceByDate ? provenanceByDate[selectedDate] : undefined;
  const selectedGoalPct = selectedSteps != null && goal > 0 ? Math.round((selectedSteps / goal) * 100) : null;

  const days = useMemo(() => buildMonthlyHeatmap(entries, monthDate), [entries, monthDate]);
  const startWeekday = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1).getDay();

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <p className="text-row font-medium text-primary">
            {monthDate.toLocaleDateString("en-US", { month: "long", year: "numeric" })}
          </p>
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
                monthDate: new Date(current.monthDate.getFullYear(), current.monthDate.getMonth() - 1, 1),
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
            disabled={
              disabled ||
              (monthDate.getFullYear() === Number(today.slice(0, 4)) &&
                monthDate.getMonth() === Number(today.slice(5, 7)) - 1)
            }
            onClick={() =>
              setView((current) => ({
                ...current,
                monthDate: new Date(current.monthDate.getFullYear(), current.monthDate.getMonth() + 1, 1),
              }))
            }
          >
            <ChevronRight className="size-4" />
            <span className="sr-only">Next month</span>
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1 pb-2 text-center text-label text-secondary">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
          <span key={day}>{day}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1.5" aria-label="Monthly step goal heatmap">
        {Array.from({ length: startWeekday }).map((_, index) => (
          <div key={`pad-${index}`} className="aspect-square rounded-control border border-transparent" />
        ))}
        {days.map((day) => {
          const steps = stepsByDate.get(day.date);
          const future = day.date > today;
          const selected = day.date === selectedDate;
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
          const tooltipText = future
            ? `${label}: Future date`
            : steps == null
              ? `${label}: Not logged`
              : `${label}: ${steps.toLocaleString()} steps${goal > 0 ? ` (${Math.round((steps / goal) * 100)}% of goal)` : ""}${sourceSuffix}`;

          return (
            <button
              key={day.date}
              type="button"
              disabled={disabled || future}
              aria-pressed={selected}
              aria-current={day.date === today ? "date" : undefined}
              aria-label={`${label}: ${future ? "future date" : steps == null ? "not logged" : `${steps.toLocaleString()} steps`}${sourceSuffix}`}
              title={tooltipText}
              onClick={() => {
                if (!disabled && !future) onSelectDate(day.date);
              }}
              className={`flex min-h-14 min-w-0 flex-col justify-between overflow-hidden rounded-control border p-1.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-40 motion-reduce:transition-none sm:min-h-20 ${getHeatLevel(steps ?? 0, goal)} ${selected ? "ring-2 ring-primary ring-inset" : ""}`}
            >
              <span className="flex w-full items-center justify-between gap-0.5">
                <span className="num text-xs leading-none sm:text-sm">{day.day}</span>
                {goalMet ? <Check className="size-3 shrink-0 opacity-90" aria-hidden /> : null}
              </span>
              <span className="num num-left text-xs leading-none sm:text-sm">
                {future || steps == null ? "—" : steps === 0 ? "0" : formatCellSteps(steps)}
              </span>
            </button>
          );
        })}
      </div>
      <p role="status" className="mt-3 min-h-6 text-row text-secondary">
        {validSelection
          ? `${new Date(`${selectedDate}T12:00:00`).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
              year: "numeric",
            })} · ${
              selectedSteps == null
                ? "Not logged"
                : `${selectedSteps.toLocaleString()} steps${
                    selectedGoalPct != null ? ` (${selectedGoalPct}% of goal)` : ""
                  }${selectedSource ? ` · ${selectedSource === "auto" ? "Auto-synced" : "Manual"}` : ""}`
            }`
          : "Select a day to enter its total."}
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-caption text-tertiary">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-sm bg-sunken" /> Some movement
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-sm bg-accent-subtle border border-accent-line" /> Near goal
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-sm bg-accent" /> Goal met (✓)
        </span>
      </div>
    </div>
  );
}
