"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useAppSettings } from "@/components/settings/AppSettingsProvider";
import { StepDateManualGuard, StepsAutoSyncStrip } from "@/components/steps/StepsAutoSyncStrip";
import { StepsChart } from "@/components/steps/StepsChart";
import { StepsEntryForm } from "@/components/steps/StepsEntryForm";
import { StepsHeatmap } from "@/components/steps/StepsHeatmap";
import { StepsHistoryList } from "@/components/steps/StepsHistoryList";
import { StepsStatsCards } from "@/components/steps/StepsStatsCards";
import { Button } from "@/components/ui/button";
import { PageTitle, Section } from "@/components/ui/ledger";
import { getTodayDateString, isValidISODateString } from "@/lib/dates";
import { isStepGoalSuspendedByPlan } from "@/lib/plan-preview";
import {
  calculateStepStats,
  getWeeklyStepChange,
  type SerializedStepsEntry,
} from "@/lib/steps";
import type { StepSyncOverview } from "@/lib/step-sync/status";
import { formatDistance } from "@/lib/units";
import { cn } from "@/lib/utils";

export function StepsPageClient({
  entries,
  timezone,
  backfillDate,
  syncOverview = null,
}: {
  entries: SerializedStepsEntry[];
  timezone?: string;
  backfillDate?: string;
  syncOverview?: StepSyncOverview | null;
}) {
  const { settings } = useAppSettings();
  const stats = calculateStepStats(entries, settings.stepGoal, {
    timezone,
    isGoalSuspended: isStepGoalSuspendedByPlan,
  });
  const weeklyChange = getWeeklyStepChange(entries, timezone);
  const today = getTodayDateString(timezone);
  const initialDate =
    backfillDate && isValidISODateString(backfillDate) && backfillDate <= today
      ? backfillDate
      : today;
  const [selection, setSelection] = useState({ initialDate, date: initialDate, focusRequest: 0 });
  const [isSaving, setIsSaving] = useState(false);
  const savingRef = useRef(false);

  if (selection.initialDate !== initialDate) {
    setSelection({ ...selection, initialDate, date: initialDate });
  }

  function selectDate(date: string, focusEntry = false) {
    if (savingRef.current) return;
    setSelection((current) => ({
      ...current,
      date,
      focusRequest: current.focusRequest + (focusEntry ? 1 : 0),
    }));
  }

  function handlePendingChange(pending: boolean) {
    savingRef.current = pending;
    setIsSaving(pending);
  }

  const stepGoalSuspended = isStepGoalSuspendedByPlan(today);
  const safeGoal = Math.max(1, settings.stepGoal);
  const rawProgressPct = Math.round((stats.todaySteps / safeGoal) * 100);
  const barWidthPct = Math.min(100, Math.max(0, (stats.todaySteps / safeGoal) * 100));
  const remainingSteps = Math.max(0, settings.stepGoal - stats.todaySteps);
  const surplusSteps = Math.max(0, stats.todaySteps - settings.stepGoal);

  const monthPrefix = today.slice(0, 7);
  const [monthYear, monthNum] = monthPrefix.split("-").map(Number);
  const monthLabel = new Date(monthYear, monthNum - 1, 1).toLocaleDateString("en-US", {
    month: "long",
  });

  let monthTotal = 0;
  let monthLoggedDays = 0;
  for (const entry of entries) {
    if (entry.date.slice(0, 7) === monthPrefix && entry.steps != null) {
      monthTotal += entry.steps;
      monthLoggedDays += 1;
    }
  }
  const monthlyStats = {
    average: monthLoggedDays > 0 ? Math.round(monthTotal / monthLoggedDays) : null,
    loggedDays: monthLoggedDays,
  };

  const statusPill = getHeroStatusPill({
    suspended: stepGoalSuspended,
    todaySteps: stats.todaySteps,
    goal: settings.stepGoal,
    remainingSteps,
    surplusSteps,
  });

  const selectedSource = syncOverview?.provenanceByDate?.[selection.date];

  return (
    <>
      <PageTitle
        title="Steps"
        action={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="secondary" size="sm">
              <Link href="/steps/connect">Automatic sync</Link>
            </Button>
            <Button asChild variant="primary" size="sm">
              <Link href="#quick-add">Log steps</Link>
            </Button>
          </div>
        }
      />

      {/* Asymmetric Hero (7) + Quick-Log / Manual Override (5) */}
      <div className="grid items-start gap-6 xl:grid-cols-12">
        {/* Left: Hero Steps Card */}
        <section
          aria-label="Today's steps overview"
          className="min-w-0 rounded-panel border border-rule bg-raised p-5 sm:p-6 xl:col-span-7"
        >
          <p className="text-caption font-medium text-tertiary">Today&apos;s steps</p>

          <div className="mt-2 flex flex-wrap items-baseline justify-between gap-3">
            <div className="min-w-0">
              <p className="num text-4xl font-semibold tracking-tight text-primary sm:text-5xl">
                {stats.todaySteps.toLocaleString()}
              </p>
              <p className="num mt-1.5 text-caption text-tertiary whitespace-normal">
                {stepGoalSuspended
                  ? "Rest day · goal suspended"
                  : `of ${settings.stepGoal.toLocaleString()} daily goal`}{" "}
                · {formatDistance(stats.todaySteps, settings.distanceUnit)}
              </p>
            </div>

            {statusPill ? (
              <span
                className={cn(
                  "num inline-flex items-center rounded-pill border px-3 py-1 text-caption font-medium",
                  statusPill.className
                )}
              >
                {statusPill.label}
              </span>
            ) : null}
          </div>

          {/* Goal Progress Bar */}
          {!stepGoalSuspended ? (
            <div className="mt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                  <span className="text-row font-medium text-primary">Daily goal progress</span>
                  <span className="num text-caption text-secondary whitespace-normal">
                    {remainingSteps === 0
                      ? surplusSteps > 0
                        ? `+${surplusSteps.toLocaleString()} over goal`
                        : "Goal reached"
                      : `${remainingSteps.toLocaleString()} steps remaining`}
                  </span>
                </div>
                <span className="num inline-flex items-center rounded-pill border border-accent-line bg-accent-subtle px-2.5 py-0.5 text-caption font-medium text-accent">
                  {rawProgressPct}%
                </span>
              </div>

              <div
                role="progressbar"
                aria-label="Daily step goal"
                aria-valuemin={0}
                aria-valuemax={settings.stepGoal}
                aria-valuenow={Math.min(stats.todaySteps, settings.stepGoal)}
                className="mt-2.5 h-2 overflow-hidden rounded-pill bg-sunken"
              >
                <div
                  className="h-full rounded-pill bg-accent transition-[width] duration-300 motion-reduce:transition-none"
                  style={{ width: `${barWidthPct}%` }}
                />
              </div>
            </div>
          ) : null}

          {/* 3-Stat Strip */}
          <dl className="mt-6 grid grid-cols-1 gap-4 border-t border-rule pt-4 sm:grid-cols-3">
            <HeroStat
              label="7-day average"
              value={stats.sevenDayAverage.toLocaleString()}
              detail={`${weeklyChange >= 0 ? "+" : ""}${weeklyChange.toLocaleString()} vs 7d ago`}
              numericDetail
            />

            <HeroStat
              label="Monthly average"
              value={monthlyStats.average != null ? monthlyStats.average.toLocaleString() : "--"}
              detail={
                monthlyStats.loggedDays > 0
                  ? `${monthlyStats.loggedDays} ${monthlyStats.loggedDays === 1 ? "day" : "days"} in ${monthLabel}`
                  : `No days logged in ${monthLabel}`
              }
              numericDetail
            />

            <HeroStat
              label="Goal streak"
              value={
                <>
                  {stats.currentStreak.toLocaleString()}{" "}
                  <span className="text-row font-medium">
                    {stats.currentStreak === 1 ? "day" : "days"}
                  </span>
                </>
              }
              detail="Consecutive goal days"
              tone="accent"
            />
          </dl>

          {/* Sleek inline Auto-Sync Status Strip */}
          <StepsAutoSyncStrip overview={syncOverview} />
        </section>

        {/* Right: Quick-Log / Manual Override Card */}
        <section
          id="quick-add"
          aria-labelledby="quick-add-heading"
          className="min-w-0 scroll-mt-24 rounded-panel border border-rule bg-raised p-5 sm:p-6 xl:col-span-5"
        >
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 border-b border-rule pb-3">
            <h2 id="quick-add-heading" className="text-body font-semibold text-primary">
              Log steps
            </h2>
            <span className="text-caption text-tertiary">
              {selectedSource === "auto"
                ? "Auto-synced · override below"
                : selectedSource === "manual"
                  ? "Manual override active"
                  : "Manual entry"}
            </span>
          </div>

          <StepsEntryForm
            timezone={timezone}
            entries={entries}
            selectedDate={selection.date}
            onDateChange={(date) => selectDate(date)}
            focusRequest={selection.focusRequest}
            onPendingChange={handlePendingChange}
          />
          <StepDateManualGuard overview={syncOverview} selectedDate={selection.date} />
        </section>
      </div>

      {/* Studio-Grade Steps Chart (8) + 2-Column Insights Bento (4) */}
      <div className="mt-8 grid items-start gap-6 xl:grid-cols-12">
        <Section title="Trend" className="xl:col-span-8">
          <StepsChart
            entries={entries}
            goal={settings.stepGoal}
            timezone={timezone}
            rollingAverage={stats.sevenDayAverage}
            provenanceByDate={syncOverview?.provenanceByDate}
          />
        </Section>

        <div className="min-w-0 xl:col-span-4">
          <StepsStatsCards
            entries={entries}
            stats={stats}
            goal={settings.stepGoal}
            distanceUnit={settings.distanceUnit}
            timezone={timezone}
            syncOverview={syncOverview}
          />
        </div>
      </div>

      {/* Monthly Calendar */}
      <Section title="Calendar" className="mt-8">
        <StepsHeatmap
          entries={entries}
          goal={settings.stepGoal}
          timezone={timezone}
          selectedDate={selection.date}
          onSelectDate={(date) => selectDate(date, true)}
          disabled={isSaving}
          provenanceByDate={syncOverview?.provenanceByDate}
        />
      </Section>

      {/* Month-Grouped History */}
      <Section title="History" className="mt-8">
        <StepsHistoryList
          entries={entries}
          timezone={timezone}
          goal={settings.stepGoal}
          paired={syncOverview?.paired ?? false}
          startedOn={syncOverview?.startedOn ?? null}
          provenanceByDate={syncOverview?.provenanceByDate}
        />
      </Section>
    </>
  );
}

function HeroStat({
  label,
  value,
  detail,
  tone = "primary",
  numericDetail = false,
}: {
  label: string;
  value: React.ReactNode;
  detail: string;
  tone?: "primary" | "accent";
  numericDetail?: boolean;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-caption font-medium text-tertiary">{label}</dt>
      <dd
        className={cn(
          "num mt-1 text-xl font-semibold tracking-tight",
          tone === "accent" ? "text-accent" : "text-primary"
        )}
      >
        {value}
      </dd>
      <dd
        className={cn(
          "mt-0.5 text-caption text-tertiary whitespace-normal",
          numericDetail && "num"
        )}
      >
        {detail}
      </dd>
    </div>
  );
}

function getHeroStatusPill({
  suspended,
  todaySteps,
  goal,
  remainingSteps,
  surplusSteps,
}: {
  suspended: boolean;
  todaySteps: number;
  goal: number;
  remainingSteps: number;
  surplusSteps: number;
}) {
  if (suspended) {
    return {
      label: "Rest day",
      className: "border-rule bg-sunken text-secondary",
    };
  }

  if (goal > 0 && todaySteps >= goal) {
    return {
      label:
        surplusSteps > 0
          ? `Goal hit · +${surplusSteps.toLocaleString()}`
          : "Goal reached",
      className:
        "border-emerald-600/25 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-400/15 dark:text-emerald-200",
    };
  }

  if (todaySteps > 0) {
    return {
      label: `${remainingSteps.toLocaleString()} to goal`,
      className: "border-rule bg-sunken text-secondary",
    };
  }

  return {
    label: "Not logged today",
    className: "border-rule bg-sunken text-tertiary",
  };
}
