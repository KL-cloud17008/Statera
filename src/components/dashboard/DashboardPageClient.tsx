"use client";

import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Check,
  CheckCircle2,
  Clock3,
  Footprints,
  Moon,
} from "lucide-react";
import type { SerializedPainCheckIn } from "@/actions/pain";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Notice, PageTitle } from "@/components/ui/ledger";
import { Progress } from "@/components/ui/progress";
import { WorkoutSessionActionButton } from "@/components/workout/WorkoutSessionActionButton";
import type { DashboardLedgerBrief } from "@/lib/dashboard-brief";
import { addDaysToDateString, getTodayDateString } from "@/lib/dates";
import { getRestDayInfo, isOptionalPlanExercise } from "@/lib/default-workout-plan";
import { getMobilityProgram } from "@/lib/mobility";
import { getPainGuidance } from "@/lib/movement-guidance";
import { DAY_NAMES, buildPlanDayStats, getPlanDay, getPlanDayForDate } from "@/lib/plan-preview";
import { isContinuousTrainingExercise, isLoggableTrainingExercise } from "@/lib/training-session";
import { getProtocolMuscleChips, type CatchUpDaySummary } from "@/lib/weekly-catch-up";
import { formatExerciseDose, getIntroductorySets } from "@/lib/workout-prescription";
import { cn } from "@/lib/utils";

type WorkoutDayStatus = {
  planId: string;
  dayOfWeek: number;
  status: "start" | "resume" | "view";
  sessionId?: string;
  oneOffDate?: string;
};

const MON_TO_SUN_DAYS = [1, 2, 3, 4, 5, 6, 0] as const;

const POSITIVE_PILL =
  "border-emerald-600/25 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-400/15 dark:text-emerald-200";
const CAUTION_PILL =
  "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/15 dark:text-amber-200";
const NEUTRAL_PILL = "border-rule bg-sunken text-secondary";

export function DashboardPageClient({
  workoutDayStatuses,
  activeSets,
  mobilitySummary,
  timezone,
  trainingDayOfWeek,
  painCheckIn,
  ledgerBrief = null,
  weekDayStatuses = null,
  missedSetsThisWeek = 0,
  catchUpSlot = null,
  restCheckInSlot = null,
  quickCheckInSlot = null,
}: {
  workoutDayStatuses: WorkoutDayStatus[];
  activeSets?:
    | { exerciseName: string; setNumber: number; planExercise?: { exerciseName: string } | null }[]
    | null;
  mobilitySummary: { completedTypes: string[] };
  timezone?: string;
  trainingDayOfWeek: number;
  painCheckIn: SerializedPainCheckIn | null;
  ledgerBrief?: DashboardLedgerBrief | null;
  weekDayStatuses?: CatchUpDaySummary[] | null;
  missedSetsThisWeek?: number;
  catchUpSlot?: React.ReactNode;
  restCheckInSlot?: React.ReactNode;
  quickCheckInSlot?: React.ReactNode;
}) {
  const today = ledgerBrief?.todayDate ?? getTodayDateString(timezone);
  const dateLabel = new Date(`${today}T12:00:00`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  const active = workoutDayStatuses.find((day) => day.status === "resume");
  const todayStatus = workoutDayStatuses.find((day) => day.dayOfWeek === trainingDayOfWeek);
  const focusDay = active?.dayOfWeek ?? trainingDayOfWeek;
  const focusDate = active?.oneOffDate ?? (focusDay === trainingDayOfWeek ? today : null);
  const plan = focusDate ? getPlanDayForDate(focusDate, focusDay) : getPlanDay(focusDay);
  const restInfo = !plan ? getRestDayInfo(focusDay) : null;
  const planStats = plan ? buildPlanDayStats(plan) : null;
  const exercises = plan?.exercises.filter(isLoggableTrainingExercise) ?? [];
  const required = exercises.filter(
    (ex) => !isContinuousTrainingExercise(ex.exerciseName) && !isOptionalPlanExercise(ex)
  );
  const mandatorySets = required.reduce((sum, ex) => sum + getIntroductorySets(ex), 0);

  // Count each prescribed slot once. Substitutions retain their plan identity.
  const savedTargets =
    active && activeSets
      ? new Set(
          activeSets.map(
            (set) => `${set.planExercise?.exerciseName ?? set.exerciseName}:${set.setNumber}`
          )
        )
      : null;
  const savedFor = (exercise: (typeof exercises)[number]) =>
    Array.from({ length: getIntroductorySets(exercise) }, (_, i) => i + 1).filter((n) =>
      savedTargets?.has(`${exercise.exerciseName}:${n}`)
    ).length;
  const savedSets = savedTargets
    ? required.reduce((sum, ex) => sum + savedFor(ex), 0)
    : undefined;
  const optionalSets = exercises
    .filter((ex) => !isContinuousTrainingExercise(ex.exerciseName) && isOptionalPlanExercise(ex))
    .reduce((sum, ex) => sum + getIntroductorySets(ex), 0);

  const monday = addDaysToDateString(today, -((trainingDayOfWeek + 6) % 7));
  const status = active?.status ?? todayStatus?.status ?? "start";
  const todayPain = painCheckIn?.date === today ? painCheckIn : null;
  const guidance = getPainGuidance(todayPain ? todayPain.footPain : null);
  const mobility = getMobilityProgram(plan ? focusDay : 0, plan?.sessionName);
  const mobilityCompleted = mobilitySummary.completedTypes.includes(mobility.logType);
  const recoveryCompleted = mobilitySummary.completedTypes.includes("POST_WORKOUT");

  const setProgressPct =
    ledgerBrief && ledgerBrief.plannedWorkingSets > 0
      ? Math.min(
          100,
          Math.round((ledgerBrief.completedWorkingSets / ledgerBrief.plannedWorkingSets) * 100)
        )
      : 0;

  const [rawName, ...rawDescription] = plan ? plan.sessionName.split(" — ") : [""];
  const hasDayPrefix = /^(Saturday|Sunday)$/.test(rawName);
  const protocolHeading = plan
    ? (hasDayPrefix ? rawDescription.join(" — ").split(": ")[0] : rawName) || rawName
    : restInfo?.title.split(" — ")[0] ?? "Complete Rest Day";
  const protocolSummary = plan
    ? (hasDayPrefix
        ? rawDescription.join(" — ").split(": ").slice(1).join(": ")
        : rawDescription.join(" — ")) || getProtocolMuscleChips(exercises, 4).join(" · ")
    : restInfo?.description ?? "No lifting and no sauna on Sunday.";

  const muscleChips = plan ? getProtocolMuscleChips(exercises, 4) : [];
  const openingLifts = exercises.slice(0, 3);
  const showActiveProgress = Boolean(active && savedSets != null && mandatorySets > 0);
  const activeSessionLabel = active
    ? "Session in progress"
    : status === "view"
      ? "Session complete"
      : "Today's training";

  const maxPainToday = todayPain
    ? Math.max(todayPain.footPain, todayPain.lowerBackPain ?? 0)
    : null;
  const comfortPill =
    maxPainToday == null
      ? { label: "Unlogged", className: NEUTRAL_PILL }
      : maxPainToday >= 3
        ? { label: `Gate ${maxPainToday}/10`, className: CAUTION_PILL }
        : { label: `Clear ${maxPainToday}/10`, className: POSITIVE_PILL };

  const stepSyncPill = ledgerBrief?.stepSync
    ? ledgerBrief.stepSync.paired
      ? ledgerBrief.stepSync.isStale
        ? { label: ledgerBrief.stepSync.relativeSyncLabel, className: CAUTION_PILL }
        : {
            label:
              ledgerBrief.stepSync.todayStatus === "auto"
                ? "Auto-synced"
                : ledgerBrief.stepSync.relativeSyncLabel,
            className: POSITIVE_PILL,
          }
      : { label: "Manual", className: NEUTRAL_PILL }
    : null;

  const mobilityCard = (
    <section
      aria-label="Today's mobility"
      data-tone="movement"
      className="min-w-0 rounded-panel border border-rule bg-raised p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-rule pb-3.5">
        <div className="min-w-0">
          <p className="text-caption font-medium text-tertiary">Today&apos;s mobility</p>
          <h3 className="mt-1 text-lg font-semibold tracking-tight text-primary">
            {mobility.sessionTitle}
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-pill border px-2.5 py-0.5 text-caption font-medium",
              mobilityCompleted ? POSITIVE_PILL : NEUTRAL_PILL
            )}
          >
            {mobilityCompleted ? <CheckCircle2 className="size-3.5" aria-hidden /> : null}
            {mobilityCompleted
              ? "Logged today"
              : mobility.logType === "PRE_WORKOUT"
                ? "Before training"
                : "Optional recovery"}
          </span>
          <span className="num inline-flex items-center rounded-pill border border-rule bg-sunken px-2.5 py-0.5 text-caption font-medium text-secondary">
            {mobility.totalDuration}
          </span>
        </div>
      </div>

      {active && focusDay !== trainingDayOfWeek ? (
        <p className="mt-3 rounded-control border border-accent-line bg-accent-subtle/60 px-3 py-2 text-caption text-accent">
          Matched to the {DAY_NAMES[focusDay]} session you are resuming.
        </p>
      ) : null}

      <ul
        className="mt-4 divide-y divide-rule rounded-control border border-rule bg-sunken/50 px-3.5"
        aria-label="Today's mobility blocks"
      >
        {mobility.blocks.map((block) => (
          <li key={block.id} className="flex items-baseline justify-between gap-3 py-3">
            <span className="min-w-0 text-row font-medium text-primary">{block.title}</span>
            <span className="num shrink-0 text-caption text-tertiary">{block.duration}</span>
          </li>
        ))}
      </ul>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button asChild variant="secondary" className="min-h-11">
          <Link href="/mobility#session">
            {mobilityCompleted ? "Review mobility" : "Open mobility"}
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </Button>
        {mobility.logType === "PRE_WORKOUT" ? (
          <Link
            href="/mobility#later-recovery"
            className="inline-flex min-h-11 items-center text-caption font-medium text-secondary transition-colors hover:text-primary hover:underline"
          >
            {recoveryCompleted ? "Recovery logged" : "Later recovery"}
            <ArrowRight className="ml-1.5 size-3.5" aria-hidden />
          </Link>
        ) : null}
      </div>
    </section>
  );

  return (
    <>
      <PageTitle
        title="Dashboard"
        className="dashboard-heading"
        action={
          <div className="view-links">
            <time dateTime={today} className="text-row font-medium text-secondary">
              {dateLabel}
            </time>
            <Link
              href="/workout/analytics"
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-control border border-rule bg-raised px-3 text-caption font-medium text-primary transition-colors hover:bg-sunken"
            >
              <BarChart3 size={15} className="text-accent" aria-hidden />
              <span>Analytics</span>
            </Link>
          </div>
        }
      />

      {guidance.attention ? <Notice className="mb-5">Foot pain {guidance.text}</Notice> : null}

      {/* Asymmetric Editorial Hero (7 + 5) */}
      <div className="grid items-start gap-6 xl:grid-cols-12">
        {/* Left: Hero Today's Protocol Card + Mon-Sat / Sun Rest Strip */}
        <section
          aria-label={plan ? activeSessionLabel : "Complete rest day"}
          data-tone="training"
          className="min-w-0 rounded-panel border border-rule bg-raised p-5 sm:p-6 xl:col-span-7"
        >
          {plan && planStats ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-pill border px-2.5 py-0.5 text-caption font-medium",
                    active
                      ? "border-accent-line bg-accent-subtle text-accent"
                      : status === "view"
                        ? POSITIVE_PILL
                        : NEUTRAL_PILL
                  )}
                >
                  {active ? (
                    <span className="size-1.5 rounded-full bg-accent" aria-hidden />
                  ) : status === "view" ? (
                    <Check className="size-3.5" strokeWidth={2.5} aria-hidden />
                  ) : null}
                  {activeSessionLabel}
                </span>

                <span className="num inline-flex items-center gap-1.5 rounded-pill border border-rule bg-sunken px-3 py-1 text-caption font-medium text-secondary">
                  <Clock3 className="size-3.5 text-tertiary" aria-hidden />~
                  {planStats.estimatedMinutes} min
                </span>
              </div>

              <div className="mt-3 min-w-0">
                <h2
                  title={plan.sessionName}
                  className="text-2xl font-semibold tracking-tight text-primary sm:text-3xl"
                >
                  {protocolHeading}
                </h2>
                {protocolSummary ? (
                  <p className="mt-1.5 text-row text-secondary">{protocolSummary}</p>
                ) : null}
                {muscleChips.length > 0 ? (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {muscleChips.map((chip) => (
                      <Badge key={chip} variant="secondary" className="rounded-pill px-2.5 py-0.5">
                        {chip}
                      </Badge>
                    ))}
                  </div>
                ) : null}
              </div>

              {/* 3-Stat Protocol Strip */}
              <dl className="mt-5 grid grid-cols-1 gap-4 border-t border-rule pt-4 sm:grid-cols-3">
                <div className="min-w-0">
                  <dt className="text-caption font-medium text-tertiary">
                    {showActiveProgress ? "Saved sets" : "Mandatory sets"}
                  </dt>
                  <dd className="num mt-1 text-xl font-semibold tracking-tight text-primary whitespace-normal">
                    {showActiveProgress ? `${savedSets} / ` : ""}
                    {mandatorySets} sets
                    {showActiveProgress ? " saved" : ""}
                    {optionalSets > 0 ? ` + ${optionalSets} optional` : ""}
                  </dd>
                  <dd className="mt-0.5 text-caption text-tertiary">
                    {optionalSets > 0 ? "Includes optional work" : "Planned volume"}
                  </dd>
                </div>

                <div className="min-w-0">
                  <dt className="text-caption font-medium text-tertiary">Movements</dt>
                  <dd className="num mt-1 text-xl font-semibold tracking-tight text-primary">
                    {exercises.length} exercises
                  </dd>
                  <dd className="mt-0.5 text-caption text-tertiary">
                    {active ? "Active protocol" : DAY_NAMES[focusDay]}
                  </dd>
                </div>

                <div className="min-w-0">
                  <dt className="text-caption font-medium text-tertiary">Session pace</dt>
                  <dd className="num mt-1 text-xl font-semibold tracking-tight text-accent">
                    ~{planStats.estimatedMinutes} min
                  </dd>
                  <dd className="mt-0.5 text-caption text-tertiary">Estimated gym time</dd>
                </div>
              </dl>

              {showActiveProgress && savedSets != null ? (
                <div className="mt-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-caption">
                    <span className="font-medium text-secondary">Session completion</span>
                    <span className="num font-medium text-accent">
                      {Math.round((100 * savedSets) / mandatorySets)}%
                    </span>
                  </div>
                  <Progress
                    aria-label="Saved sets in this session"
                    aria-valuetext={`${savedSets} of ${mandatorySets} planned sets saved`}
                    value={Math.round((100 * savedSets) / mandatorySets)}
                    className="h-2 rounded-pill"
                  />
                </div>
              ) : null}

              {/* Opening-Lift Preview */}
              {openingLifts.length > 0 ? (
                <div className="mt-5 rounded-control border border-rule bg-sunken/70 p-3.5">
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <p className="text-caption font-semibold text-secondary">Opening lifts</p>
                    <span className="num text-caption text-tertiary">
                      {exercises.length > openingLifts.length
                        ? `First ${openingLifts.length} of ${exercises.length}`
                        : `${exercises.length} total`}
                    </span>
                  </div>
                  <ol className="divide-y divide-rule">
                    {openingLifts.map((exercise, index) => {
                      const isSaved = Boolean(
                        savedTargets && savedFor(exercise) === getIntroductorySets(exercise)
                      );
                      return (
                        <li
                          key={exercise.exerciseName}
                          className="flex min-w-0 items-center justify-between gap-3 py-2 first:pt-0 last:pb-0"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            {isSaved ? (
                              <span className="is-saved inline-flex size-6 shrink-0 items-center justify-center rounded-pill bg-accent-subtle text-accent">
                                <Check className="size-3.5" strokeWidth={2.5} aria-hidden />
                                <span className="sr-only">Saved</span>
                              </span>
                            ) : (
                              <span
                                aria-hidden
                                className="num inline-flex size-6 shrink-0 items-center justify-center rounded-control border border-rule bg-raised text-[11px] font-semibold text-tertiary"
                              >
                                {String(index + 1).padStart(2, "0")}
                              </span>
                            )}
                            <span className="min-w-0 truncate text-row font-medium text-primary">
                              {exercise.exerciseName}
                            </span>
                          </div>
                          <span className="num shrink-0 text-caption font-medium text-secondary">
                            {formatExerciseDose(exercise)}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              ) : null}

              {/* Primary CTA Row */}
              <div className="mt-5 flex flex-wrap items-center gap-3">
                <WorkoutSessionActionButton
                  planId={active?.planId ?? todayStatus?.planId}
                  sessionId={active?.sessionId ?? todayStatus?.sessionId}
                  status={status}
                  prominent
                  className="min-h-12 px-5 text-body font-semibold"
                />
                <Link
                  href="/workout/plan"
                  className="inline-flex min-h-12 items-center gap-1.5 rounded-control border border-rule bg-sunken/70 px-4 text-row font-medium text-primary transition-colors hover:bg-sunken"
                >
                  <span>Full plan</span>
                  <ArrowUpRight className="size-4 text-tertiary" aria-hidden />
                </Link>
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-pill border border-rule bg-sunken px-3 py-1 text-caption font-medium text-secondary">
                  <Moon className="size-3.5 text-accent" aria-hidden />
                  Complete rest
                </span>
                <span className="rounded-pill border border-rule bg-sunken px-2.5 py-0.5 text-caption font-medium text-tertiary">
                  Sunday recovery
                </span>
              </div>

              <div className="mt-3 min-w-0">
                <h2
                  title={restInfo?.title}
                  className="text-2xl font-semibold tracking-tight text-primary sm:text-3xl"
                >
                  {protocolHeading}
                </h2>
                <p className="mt-2 max-w-2xl text-row leading-relaxed text-secondary">
                  Sleep &amp; stay home · {protocolSummary}
                </p>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                {restCheckInSlot}
                <Link
                  href="/workout/plan"
                  className="inline-flex min-h-12 items-center gap-1.5 rounded-control border border-rule bg-sunken/70 px-4 text-row font-medium text-primary transition-colors hover:bg-sunken"
                >
                  <span>Full plan</span>
                  <ArrowUpRight className="size-4 text-tertiary" aria-hidden />
                </Link>
              </div>
            </>
          )}

          {/* Compact Mon-Sat + Sun Rest Status Strip */}
          {ledgerBrief ? (
            <div className="mt-6 border-t border-rule pt-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-caption font-semibold text-primary">Weekly schedule</span>
                <span className="rounded-pill border border-rule bg-sunken px-2.5 py-0.5 text-[11px] font-medium text-tertiary">
                  Mon–Sat · Sun rest
                </span>
              </div>

              <nav className="week-days" aria-label="Weekly schedule at a glance">
                {MON_TO_SUN_DAYS.map((dayNum, index) => {
                  const dayState = workoutDayStatuses.find((day) => day.dayOfWeek === dayNum);
                  const breakdown = weekDayStatuses?.find((day) => day.dayOfWeek === dayNum);
                  const isToday = dayNum === trainingDayOfWeek;
                  const date = addDaysToDateString(monday, index);
                  const isRest = getPlanDayForDate(date, dayNum) == null && !dayState;
                  const done =
                    breakdown?.status === "completed" ||
                    (dayState?.status === "view" && (!breakdown || breakdown.status === "rest"));
                  const state = isRest
                    ? "Rest"
                    : dayState?.status === "resume"
                      ? "Open"
                      : done
                        ? "Done"
                        : breakdown?.status === "partial"
                          ? "Partial"
                          : isToday
                            ? "Today"
                            : date < today
                              ? "Missed"
                              : "Planned";
                  const href =
                    dayState?.status === "view" && dayState.sessionId
                      ? `/workout/history/${dayState.sessionId}`
                      : dayState?.status === "resume" || (isToday && !isRest)
                        ? "/workout"
                        : `/workout/plan#${DAY_NAMES[dayNum].toLowerCase()}`;
                  const hasFraction =
                    breakdown != null &&
                    typeof breakdown.plannedSets === "number" &&
                    breakdown.plannedSets > 0 &&
                    typeof breakdown.loggedSets === "number";
                  const fractionText = hasFraction
                    ? `${breakdown.loggedSets}/${breakdown.plannedSets}`
                    : null;
                  const stateDetail =
                    state === "Rest"
                      ? dayNum === 0
                        ? "Complete rest"
                        : "Rest"
                      : fractionText &&
                          (state === "Partial" || state === "Done" || state === "Missed")
                        ? `${state} (${fractionText})`
                        : state;
                  const dayOfMonth = Number(date.slice(8));
                  const dayLabel = `${DAY_NAMES[dayNum]} ${dayOfMonth}, ${stateDetail}`;
                  return (
                    <Link
                      key={dayNum}
                      href={href}
                      aria-current={isToday ? "date" : undefined}
                      aria-label={dayLabel}
                      data-state={state}
                      title={stateDetail}
                    >
                      <span>{DAY_NAMES[dayNum].slice(0, 3)}</span>
                      <time dateTime={date}>{dayOfMonth}</time>
                      <span className="week-state" aria-hidden>
                        {state === "Done" ? (
                          <Check size={11} strokeWidth={3} />
                        ) : state === "Partial" ? (
                          <>
                            <span className="week-state-dot" />
                            {fractionText ? (
                              <span className="week-state-fraction">{fractionText}</span>
                            ) : (
                              <span>Partial</span>
                            )}
                          </>
                        ) : state === "Missed" ? (
                          <span className="week-state-missed" />
                        ) : state === "Rest" ? (
                          dayNum === 0 ? (
                            <Moon size={12} strokeWidth={2.2} />
                          ) : (
                            <span>Rest</span>
                          )
                        ) : state === "Planned" ? (
                          <span className="week-state-planned" />
                        ) : (
                          state
                        )}
                      </span>
                    </Link>
                  );
                })}
              </nav>

              {trainingDayOfWeek !== 0 && missedSetsThisWeek > 0 ? (
                <div className="week-catchup-bar mt-3">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="missed-dot size-1.5 shrink-0 rounded-full" aria-hidden />
                    <span className="truncate tabular-nums">
                      {missedSetsThisWeek} missed {missedSetsThisWeek === 1 ? "set" : "sets"}
                    </span>
                  </span>
                  <Link href="/workout#missed-this-week" className="week-catchup-link shrink-0">
                    Catch up →
                  </Link>
                </div>
              ) : null}
            </div>
          ) : null}
        </section>

        {/* Right: 2-Column KPI Bento + Streamlined Quick Check-In & Supplements */}
        <div className="min-w-0 space-y-5 xl:col-span-5">
          {ledgerBrief ? (
            <>
              <div
                className="grid grid-cols-2 gap-3"
                aria-label="Weekly training, mobility, steps, and recovery overview"
              >
                {/* 1. Weekly Training Progress */}
                <article
                  data-tone="training"
                  className="flex min-w-0 flex-col justify-between gap-2 rounded-panel border border-rule bg-raised p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-caption font-medium text-tertiary">Weekly progress</span>
                    <span className="num inline-flex items-center rounded-pill border border-accent-line bg-accent-subtle px-2 py-0.5 text-[11px] font-medium text-accent">
                      {setProgressPct}%
                    </span>
                  </div>
                  <div className="min-w-0">
                    <p className="num text-base font-semibold leading-tight tracking-tight text-primary whitespace-normal sm:text-lg">
                      {ledgerBrief.completedWorkingSets} / {ledgerBrief.plannedWorkingSets} sets
                    </p>
                    <Progress
                      value={setProgressPct}
                      aria-label="Working sets completed"
                      className="mt-2 h-1.5 rounded-pill"
                    />
                    <p className="mt-1.5 text-caption text-tertiary">
                      {ledgerBrief.completedWorkingSets >= ledgerBrief.plannedWorkingSets
                        ? "Target reached"
                        : `${ledgerBrief.plannedWorkingSets - ledgerBrief.completedWorkingSets} to target`}
                    </p>
                  </div>
                </article>

                {/* 2. Mobility Status */}
                <article
                  data-tone="movement"
                  className="flex min-w-0 flex-col justify-between gap-2 rounded-panel border border-rule bg-raised p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-caption font-medium text-tertiary">Mobility</span>
                    <span
                      className={cn(
                        "inline-flex items-center rounded-pill border px-2 py-0.5 text-[11px] font-medium",
                        mobilityCompleted ? POSITIVE_PILL : NEUTRAL_PILL
                      )}
                    >
                      {mobilityCompleted ? "Done" : "Pending"}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <p className="num text-base font-semibold leading-tight tracking-tight text-primary whitespace-normal sm:text-lg">
                      {mobility.totalDuration}
                    </p>
                    <p className="mt-1 truncate text-caption text-tertiary">
                      {recoveryCompleted
                        ? "Recovery logged"
                        : `${mobility.blocks.length} blocks · ${
                            mobility.logType === "PRE_WORKOUT" ? "Primer" : "Rest"
                          }`}
                    </p>
                  </div>
                </article>

                {/* 3. Recent Steps & Auto-Sync Freshness */}
                <article
                  data-tone="movement"
                  className="flex min-w-0 flex-col justify-between gap-2 rounded-panel border border-rule bg-raised p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-caption font-medium text-tertiary">Steps · 7d avg</span>
                    {stepSyncPill ? (
                      <span
                        className={cn(
                          "num inline-flex max-w-full items-center rounded-pill border px-2 py-0.5 text-[11px] font-medium whitespace-normal",
                          stepSyncPill.className
                        )}
                      >
                        {stepSyncPill.label}
                      </span>
                    ) : null}
                  </div>
                  <div className="min-w-0">
                    <p className="num text-base font-semibold leading-tight tracking-tight text-primary whitespace-normal sm:text-lg">
                      {ledgerBrief.sevenDayStepAvg != null
                        ? ledgerBrief.sevenDayStepAvg.toLocaleString()
                        : "—"}
                    </p>
                    <p className="mt-1 text-caption text-tertiary">
                      <Link href="/steps" className="inline-flex items-center gap-1 hover:text-primary hover:underline">
                        <Footprints className="size-3 shrink-0" aria-hidden />
                        <span className="num">{ledgerBrief.recentStepDaysLogged} / 7</span> days
                      </Link>
                    </p>
                  </div>
                </article>

                {/* 4. Recovery & Comfort Status */}
                <article
                  data-tone="recovery"
                  className="flex min-w-0 flex-col justify-between gap-2 rounded-panel border border-rule bg-raised p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-caption font-medium text-tertiary">Recovery</span>
                    <span
                      className={cn(
                        "num inline-flex max-w-full items-center rounded-pill border px-2 py-0.5 text-[11px] font-medium whitespace-normal",
                        comfortPill.className
                      )}
                    >
                      {comfortPill.label}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <p className="num text-base font-semibold leading-tight tracking-tight text-primary whitespace-normal sm:text-lg">
                      {ledgerBrief.recovery
                        ? `${ledgerBrief.recovery.sleepHours ?? "—"}h · E${ledgerBrief.recovery.energy}`
                        : "—"}
                    </p>
                    <p className="mt-1 text-caption text-tertiary">
                      {ledgerBrief.recovery
                        ? `Soreness ${ledgerBrief.recovery.soreness}/10`
                        : "Optional journal"}
                    </p>
                  </div>
                </article>
              </div>

              {/* Streamlined 1-Tap Quick Check-In & Supplements Card */}
              <section
                aria-labelledby="quick-checkin-heading"
                data-tone="recovery"
                className="min-w-0 rounded-panel border border-rule bg-raised p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-3">
                  <h2 id="quick-checkin-heading" className="text-body font-semibold text-primary">
                    Quick check-in &amp; supplements
                  </h2>
                  <Link
                    href="/workout/journal"
                    className="inline-flex min-h-11 items-center text-caption font-medium text-accent hover:underline"
                  >
                    Journal →
                  </Link>
                </div>

                <dl className="mt-3.5 grid grid-cols-3 gap-2 rounded-control border border-rule bg-sunken/70 p-2.5 text-center">
                  <div className="min-w-0">
                    <dt className="text-[11px] font-medium text-tertiary">Sole &amp; ankle</dt>
                    <dd
                      className={cn(
                        "num mt-0.5 text-row font-semibold",
                        todayPain && todayPain.footPain >= 3 ? "text-ember" : "text-primary"
                      )}
                    >
                      {todayPain ? `${todayPain.footPain}/10` : "—"}
                    </dd>
                  </div>
                  <div className="min-w-0 border-x border-rule px-1">
                    <dt className="text-[11px] font-medium text-tertiary">Lower back</dt>
                    <dd
                      className={cn(
                        "num mt-0.5 text-row font-semibold",
                        todayPain && (todayPain.lowerBackPain ?? 0) >= 3
                          ? "text-ember"
                          : "text-primary"
                      )}
                    >
                      {todayPain && todayPain.lowerBackPain != null
                        ? `${todayPain.lowerBackPain}/10`
                        : "—"}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-[11px] font-medium text-tertiary">Supplements</dt>
                    <dd className="num mt-0.5 text-row font-semibold text-primary">
                      {ledgerBrief.todaySupplements?.length ?? 0}/
                      {ledgerBrief.supplementPresets?.length ?? 0}
                    </dd>
                  </div>
                </dl>

                {quickCheckInSlot}

                {ledgerBrief.stepSync ? (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-3 text-caption">
                    {ledgerBrief.stepSync.paired ? (
                      <>
                        <span className="text-secondary">
                          Samsung Health ·{" "}
                          <span
                            className={cn(
                              "num font-medium",
                              ledgerBrief.stepSync.isStale ? "text-ember" : "text-primary"
                            )}
                          >
                            {ledgerBrief.stepSync.relativeSyncLabel}
                          </span>
                        </span>
                        <Link
                          href={ledgerBrief.stepSync.isStale ? "/android#checklist" : "/steps"}
                          className={cn(
                            "inline-flex min-h-11 items-center font-medium hover:underline",
                            ledgerBrief.stepSync.isStale ? "text-ember" : "text-accent"
                          )}
                        >
                          {ledgerBrief.stepSync.isStale
                            ? "Check setup →"
                            : ledgerBrief.stepSync.todayStatus === "auto"
                              ? "Today synced"
                              : "View steps →"}
                        </Link>
                      </>
                    ) : (
                      <>
                        <span className="text-tertiary">Samsung Health auto-sync available</span>
                        <Link
                          href="/steps/connect"
                          className="inline-flex min-h-11 items-center font-medium text-accent hover:underline"
                        >
                          Pair phone →
                        </Link>
                      </>
                    )}
                  </div>
                ) : null}
              </section>
            </>
          ) : (
            mobilityCard
          )}
        </div>
      </div>

      {catchUpSlot ? <div className="mt-5">{catchUpSlot}</div> : null}

      {/* Secondary Asymmetric Editorial Row: Today's Exercise Lineup + Today's Mobility */}
      {exercises.length > 0 || ledgerBrief ? (
        <div className="mt-8 grid items-start gap-6 xl:grid-cols-12">
          {exercises.length > 0 ? (
            <section
              aria-label="Today's training exercises"
              data-tone="training"
              className={cn(
                "min-w-0 rounded-panel border border-rule bg-raised p-5 sm:p-6",
                ledgerBrief ? "xl:col-span-7" : "xl:col-span-12"
              )}
            >
              <header className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-3.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <h2 className="text-body font-semibold text-primary">Exercises</h2>
                  <span className="num rounded-pill border border-rule bg-sunken px-2.5 py-0.5 text-caption font-medium text-secondary">
                    {exercises.length}
                  </span>
                </div>
                <Link
                  href="/workout"
                  aria-label="View today's exercises"
                  className="inline-flex min-h-11 items-center gap-1.5 text-caption font-medium text-accent hover:underline"
                >
                  <span>Training</span>
                  <ArrowRight size={15} aria-hidden />
                </Link>
              </header>

              <ol className="mt-2 divide-y divide-rule">
                {exercises.map((exercise, index) => {
                  const isOptional = isOptionalPlanExercise(exercise);
                  const isSaved = Boolean(
                    savedTargets && savedFor(exercise) === getIntroductorySets(exercise)
                  );
                  return (
                    <li
                      key={exercise.exerciseName}
                      data-kind={
                        isOptional
                          ? "optional"
                          : exercise.exerciseType === "TIMED"
                            ? "timed"
                            : exercise.supersetGroup
                              ? "paired"
                              : "working"
                      }
                      className="flex min-w-0 items-center justify-between gap-3 py-3"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        {isSaved ? (
                          <span className="is-saved inline-flex size-7 shrink-0 items-center justify-center rounded-pill bg-accent-subtle text-accent">
                            <Check size={15} strokeWidth={2.5} aria-hidden />
                            <span className="sr-only">Saved</span>
                          </span>
                        ) : (
                          <span
                            aria-hidden
                            className="num inline-flex size-7 shrink-0 items-center justify-center rounded-control border border-rule bg-sunken text-caption font-semibold text-tertiary"
                          >
                            {String(index + 1).padStart(2, "0")}
                          </span>
                        )}

                        <div className="min-w-0">
                          <span className="block text-row font-medium leading-snug text-primary break-words">
                            {exercise.exerciseName}
                          </span>
                          {isOptional || exercise.supersetGroup ? (
                            <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-caption">
                              {isOptional ? (
                                <span className="font-medium text-accent">Optional</span>
                              ) : null}
                              {exercise.supersetGroup ? (
                                <span className="text-tertiary">{exercise.supersetGroup}</span>
                              ) : null}
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <span className="num shrink-0 rounded-control border border-rule bg-sunken px-2.5 py-1 text-caption font-medium text-primary">
                        {formatExerciseDose(exercise)}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </section>
          ) : null}

          {ledgerBrief ? (
            <div className={cn("min-w-0", exercises.length > 0 ? "xl:col-span-5" : "xl:col-span-12")}>
              {mobilityCard}
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
