"use client";

import { useMemo } from "react";
import { Section } from "@/components/ui/ledger";
import type { DistanceUnit } from "@/lib/app-settings";
import { addDaysToDateString, getTodayDateString } from "@/lib/dates";
import type { NormalizedStepEntry, SerializedStepsEntry } from "@/lib/steps";
import type { StepSyncOverview } from "@/lib/step-sync/status";
import { formatDistance } from "@/lib/units";
import { cn } from "@/lib/utils";

type StepStatsSummary = {
  sevenDayAverage: number;
  goalDaysTotal: number;
  completionRate: number;
  bestDay: NormalizedStepEntry | null;
};

export function StepsStatsCards({
  entries,
  stats,
  goal,
  distanceUnit,
  timezone,
  syncOverview,
}: {
  entries: SerializedStepsEntry[];
  stats: StepStatsSummary;
  goal: number;
  distanceUnit: DistanceUnit;
  timezone?: string;
  syncOverview?: StepSyncOverview | null;
}) {
  const today = getTodayDateString(timezone);
  const monthPrefix = today.slice(0, 7);
  const daysIntoMonth = Number.parseInt(today.slice(8, 10), 10);
  const cutoff30 = addDaysToDateString(today, -29);

  const { best30Day, goalDaysThisMonth, monthGoalPct } = useMemo(() => {
    let best30: { date: string; steps: number } | null = null;
    let monthGoals = 0;

    for (const entry of entries) {
      const steps = entry.steps ?? 0;
      if (entry.date >= cutoff30 && entry.date <= today) {
        if (!best30 || steps > best30.steps) {
          best30 = { date: entry.date, steps };
        }
      }
      if (entry.date.slice(0, 7) === monthPrefix && goal > 0 && steps >= goal) {
        monthGoals += 1;
      }
    }

    const pct = daysIntoMonth > 0 ? Math.round((monthGoals / daysIntoMonth) * 100) : 0;
    return {
      best30Day: best30,
      goalDaysThisMonth: monthGoals,
      monthGoalPct: pct,
    };
  }, [entries, cutoff30, today, monthPrefix, goal, daysIntoMonth]);

  const syncConfig = getSyncStatusBadge(syncOverview);

  return (
    <Section title="Step insights">
      <div className="grid grid-cols-2 gap-3">
        {/* 1. 7-day avg */}
        <article className="flex min-w-0 flex-col justify-between gap-2 rounded-panel border border-rule bg-raised p-3.5">
          <span className="text-caption font-medium text-tertiary">7-day avg</span>
          <div className="min-w-0">
            <p className="num text-base font-semibold leading-tight tracking-tight text-primary whitespace-normal break-words sm:text-lg">
              {stats.sevenDayAverage.toLocaleString()}
            </p>
            <p className="num mt-1 text-caption text-tertiary whitespace-normal">
              {formatDistance(stats.sevenDayAverage, distanceUnit)} / day
            </p>
          </div>
        </article>

        {/* 2. 30-day best day */}
        <article className="flex min-w-0 flex-col justify-between gap-2 rounded-panel border border-rule bg-raised p-3.5">
          <span className="text-caption font-medium text-tertiary">30-day best</span>
          <div className="min-w-0">
            <p className="num text-base font-semibold leading-tight tracking-tight text-primary whitespace-normal break-words sm:text-lg">
              {best30Day ? best30Day.steps.toLocaleString() : "--"}
            </p>
            <p className="mt-1 text-caption text-tertiary">
              {best30Day ? formatShortDate(best30Day.date) : "No entries in 30d"}
            </p>
          </div>
        </article>

        {/* 3. Goal days this month */}
        <article className="flex min-w-0 flex-col justify-between gap-2 rounded-panel border border-rule bg-raised p-3.5">
          <span className="text-caption font-medium text-tertiary">Goal days (mo)</span>
          <div className="min-w-0">
            <p className="num text-base font-semibold leading-tight tracking-tight text-primary whitespace-normal sm:text-lg">
              {goalDaysThisMonth} / {daysIntoMonth}
            </p>
            <p className="num mt-1 text-caption text-tertiary whitespace-normal">
              {monthGoalPct}% of month
            </p>
          </div>
        </article>

        {/* 4. Sync status */}
        <article className="flex min-w-0 flex-col justify-between gap-2 rounded-panel border border-rule bg-raised p-3.5">
          <span className="text-caption font-medium text-tertiary">Sync status</span>
          <div className="min-w-0">
            <span
              className={cn(
                "inline-flex w-fit items-center rounded-pill border px-2.5 py-0.5 text-caption font-medium",
                syncConfig.pillClass
              )}
            >
              {syncConfig.label}
            </span>
            <p className="mt-1.5 text-caption text-tertiary whitespace-normal">
              {syncConfig.detail}
            </p>
          </div>
        </article>

        {/* 5. All-time best */}
        <article className="flex min-w-0 flex-col justify-between gap-2 rounded-panel border border-rule bg-raised p-3.5">
          <span className="text-caption font-medium text-tertiary">All-time best</span>
          <div className="min-w-0">
            <p className="num text-base font-semibold leading-tight tracking-tight text-primary whitespace-normal break-words sm:text-lg">
              {stats.bestDay ? stats.bestDay.steps.toLocaleString() : "--"}
            </p>
            <p className="mt-1 text-caption text-tertiary">
              {stats.bestDay ? formatShortDate(stats.bestDay.date) : "No data yet"}
            </p>
          </div>
        </article>

        {/* 6. Completion rate */}
        <article className="flex min-w-0 flex-col justify-between gap-2 rounded-panel border border-rule bg-raised p-3.5">
          <span className="text-caption font-medium text-tertiary">Goal hit rate</span>
          <div className="min-w-0">
            <p className="num text-base font-semibold leading-tight tracking-tight text-accent sm:text-lg">
              {stats.completionRate}%
            </p>
            <p className="num mt-1 text-caption text-tertiary whitespace-normal">
              {stats.goalDaysTotal.toLocaleString()}{" "}
              {stats.goalDaysTotal === 1 ? "goal day" : "goal days"}
            </p>
          </div>
        </article>
      </div>
    </Section>
  );
}

function getSyncStatusBadge(overview?: StepSyncOverview | null) {
  if (!overview || !overview.paired) {
    return {
      label: "Not paired",
      detail: "Health Connect optional",
      pillClass: "border-rule bg-sunken text-secondary",
    };
  }

  if (overview.isStale) {
    return {
      label: "Stale >24h",
      detail: overview.relativeSyncLabel,
      pillClass:
        "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/15 dark:text-amber-200",
    };
  }

  if (overview.todayStatus === "manual") {
    return {
      label: "Manual today",
      detail: overview.relativeSyncLabel,
      pillClass: "border-accent-line bg-accent-subtle text-accent",
    };
  }

  if (overview.upToDate) {
    return {
      label: "Up to date",
      detail: overview.relativeSyncLabel,
      pillClass:
        "border-emerald-600/25 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-400/15 dark:text-emerald-200",
    };
  }

  return {
    label: "Connected",
    detail: overview.relativeSyncLabel,
    pillClass: "border-rule bg-sunken text-secondary",
  };
}

function formatShortDate(dateString: string) {
  const [y, m, d] = dateString.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}
