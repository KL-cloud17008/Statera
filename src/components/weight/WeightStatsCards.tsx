"use client";

import { useMemo } from "react";
import { useAppSettings } from "@/components/settings/AppSettingsProvider";
import { Badge } from "@/components/ui/badge";
import { Notice, Section } from "@/components/ui/ledger";
import { normalizeGoalTargetDate } from "@/lib/app-settings";
import { getTodayDateString } from "@/lib/dates";
import {
  formatBodyweightRatePrimary,
  formatBodyweightRateSecondary,
} from "@/lib/units";
import { cn } from "@/lib/utils";
import {
  compute30DayRange,
  computeRequiredWeeklyLossPace,
  computeWeeklyConsistency,
  computeWeeksRemaining,
  getBmiCategory,
  type SerializedWeightEntry,
  type WeightStats,
} from "@/lib/weight";

export function WeightStatsCards({
  stats,
  entries = [],
  timezone,
}: {
  stats: WeightStats;
  entries?: SerializedWeightEntry[];
  timezone?: string;
}) {
  const { settings } = useAppSettings();
  const targetDate = normalizeGoalTargetDate(settings.weightGoalTargetDate);
  const requiredPace = computeRequiredWeeklyLossPace(
    stats.currentWeight,
    stats.goalWeight,
    stats.lastEntryDate,
    targetDate
  );

  const paceGuardrailActive =
    stats.weeklyRate != null &&
    stats.currentWeight != null &&
    stats.weeklyRate < 0 &&
    Math.abs(stats.weeklyRate) > stats.currentWeight * 0.01;

  const weeksRemaining = computeWeeksRemaining(
    stats.currentWeight,
    stats.goalWeight,
    stats.weeklyRate
  );

  const rangeSummary = useMemo(
    () => compute30DayRange(entries, stats.lastEntryDate ?? undefined),
    [entries, stats.lastEntryDate]
  );

  const consistency = useMemo(() => {
    const today = timezone ? getTodayDateString(timezone) : undefined;
    return computeWeeklyConsistency(entries, today);
  }, [entries, timezone]);

  const bmiCategory = getBmiCategory(stats.bmi);

  const directionConfig =
    stats.trend === "down"
      ? {
          label: "Cutting",
          pillClass:
            "border-emerald-600/25 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-400/15 dark:text-emerald-200",
        }
      : stats.trend === "up"
        ? {
            label: "Rising",
            pillClass:
              "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/15 dark:text-amber-200",
          }
        : {
            label: "Holding",
            pillClass: "border-rule bg-sunken text-secondary",
          };

  const goalDateHint =
    weeksRemaining != null
      ? `~${weeksRemaining.toFixed(1)} wks left`
      : stats.goalWeight == null
        ? "Set a goal in settings"
        : stats.weeklyRate == null
          ? "Needs more weigh-ins"
          : "Pace not moving to goal";

  return (
    <Section title="Progress insights">
      {paceGuardrailActive ? (
        <Notice className="mb-3">
          Pace above ~1% of bodyweight/wk — consider easing to protect muscle.
        </Notice>
      ) : null}

      <div className="grid grid-cols-2 gap-3">
        {/* 1. Weekly Pace */}
        <article className="flex min-w-0 flex-col justify-between gap-2 rounded-panel border border-rule bg-raised p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="text-caption font-medium text-tertiary">Weekly pace</span>
            {paceGuardrailActive ? (
              <Badge variant="ember" className="px-1.5 py-0 text-[11px]">
                &gt;1%/wk
              </Badge>
            ) : null}
          </div>
          <div className="min-w-0">
            <p
              className={cn(
                "num text-base font-semibold leading-tight tracking-tight whitespace-normal break-words sm:text-lg",
                paceGuardrailActive ? "text-ember" : "text-primary"
              )}
            >
              {formatBodyweightRatePrimary(stats.weeklyRate)}
            </p>
            {stats.weeklyRate != null ? (
              <p className="num mt-0.5 text-caption text-tertiary whitespace-normal">
                {formatBodyweightRateSecondary(stats.weeklyRate)}
              </p>
            ) : null}
            {requiredPace != null && targetDate ? (
              <p className="mt-1 text-caption text-secondary">
                Req. {formatBodyweightRatePrimary(-requiredPace)}
              </p>
            ) : stats.weeklyRate == null ? (
              <p className="mt-1 text-caption text-tertiary">28-day regression</p>
            ) : null}
          </div>
        </article>

        {/* 2. Est. Goal Date */}
        <article className="flex min-w-0 flex-col justify-between gap-2 rounded-panel border border-rule bg-raised p-3.5">
          <span className="text-caption font-medium text-tertiary">Est. goal date</span>
          <div className="min-w-0">
            <p className="num text-base font-semibold leading-tight tracking-tight text-primary whitespace-normal break-words sm:text-lg">
              {stats.projectedGoalDate ? formatGoalDate(stats.projectedGoalDate) : "--"}
            </p>
            <p className="mt-1 text-caption text-tertiary">{goalDateHint}</p>
          </div>
        </article>

        {/* 3. 30-Day Range */}
        <article className="flex min-w-0 flex-col justify-between gap-2 rounded-panel border border-rule bg-raised p-3.5">
          <span className="text-caption font-medium text-tertiary">30-day range</span>
          <div className="min-w-0">
            <p className="num text-base font-semibold leading-tight tracking-tight text-primary whitespace-normal break-words sm:text-lg">
              {rangeSummary.low30 != null && rangeSummary.high30 != null
                ? `${rangeSummary.low30.toFixed(1)}–${rangeSummary.high30.toFixed(1)} lb`
                : "--"}
            </p>
            <p className="mt-1 text-caption text-tertiary">
              {rangeSummary.allTimeLow != null
                ? `All-time low ${rangeSummary.allTimeLow.toFixed(1)} lb${
                    rangeSummary.allTimeLowDate
                      ? ` · ${formatShortDate(rangeSummary.allTimeLowDate)}`
                      : ""
                  }`
                : "No range data yet"}
            </p>
          </div>
        </article>

        {/* 4. BMI */}
        <article className="flex min-w-0 flex-col justify-between gap-2 rounded-panel border border-rule bg-raised p-3.5">
          <span className="text-caption font-medium text-tertiary">BMI</span>
          <div className="min-w-0">
            <p className="num text-base font-semibold leading-tight tracking-tight text-primary sm:text-lg">
              {stats.bmi != null ? stats.bmi.toFixed(1) : "--"}
            </p>
            <p className="mt-1 text-caption text-tertiary">
              {bmiCategory ?? "Set height in profile"}
            </p>
          </div>
        </article>

        {/* 5. Consistency */}
        <article className="flex min-w-0 flex-col justify-between gap-2 rounded-panel border border-rule bg-raised p-3.5">
          <span className="text-caption font-medium text-tertiary">Consistency</span>
          <div className="min-w-0">
            <p className="num text-base font-semibold leading-tight tracking-tight text-primary whitespace-normal sm:text-lg">
              {consistency.loggedDays} / {consistency.windowDays} days
            </p>
            <p className="mt-1 text-caption text-tertiary">Logged in last 7 days</p>
          </div>
        </article>

        {/* 6. Direction */}
        <article className="flex min-w-0 flex-col justify-between gap-2 rounded-panel border border-rule bg-raised p-3.5">
          <span className="text-caption font-medium text-tertiary">Direction</span>
          <div className="min-w-0">
            <span
              className={cn(
                "inline-flex w-fit items-center rounded-pill border px-2.5 py-0.5 text-row font-medium",
                directionConfig.pillClass
              )}
            >
              {directionConfig.label}
            </span>
            <p className="mt-1.5 text-caption text-tertiary">7d vs 14d velocity</p>
          </div>
        </article>
      </div>
    </Section>
  );
}

function formatGoalDate(dateString: string) {
  return new Date(`${dateString}T00:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatShortDate(dateString: string) {
  return new Date(`${dateString}T00:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}
