"use client";

import Link from "next/link";
import { ArrowRight, ArrowUpRight, BarChart3, Check, CheckCircle2, Footprints, Moon } from "lucide-react";
import type { SerializedPainCheckIn } from "@/actions/pain";
import { SessionBanner } from "@/components/workout/SessionBanner";
import { Button } from "@/components/ui/button";
import { Figure, Notice, PageTitle, Section } from "@/components/ui/ledger";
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

type WorkoutDayStatus = { planId: string; dayOfWeek: number; status: "start" | "resume" | "view"; sessionId?: string; oneOffDate?: string };

const MON_TO_SUN_DAYS = [1, 2, 3, 4, 5, 6, 0] as const;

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
  activeSets?: { exerciseName: string; setNumber: number; planExercise?: { exerciseName: string } | null }[] | null;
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
  const required = exercises.filter((ex) =>
    !isContinuousTrainingExercise(ex.exerciseName) && !isOptionalPlanExercise(ex)
  );
  const mandatorySets = required.reduce((sum, ex) => sum + getIntroductorySets(ex), 0);
  // Count each prescribed slot once. Substitutions retain their plan identity.
  const savedTargets = active && activeSets
    ? new Set(activeSets.map((set) => `${set.planExercise?.exerciseName ?? set.exerciseName}:${set.setNumber}`))
    : null;
  const savedFor = (exercise: typeof exercises[number]) =>
    Array.from({ length: getIntroductorySets(exercise) }, (_, i) => i + 1)
      .filter((n) => savedTargets?.has(`${exercise.exerciseName}:${n}`)).length;
  const savedSets = savedTargets ? required.reduce((sum, ex) => sum + savedFor(ex), 0) : undefined;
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
      ? Math.min(100, Math.round((ledgerBrief.completedWorkingSets / ledgerBrief.plannedWorkingSets) * 100))
      : 0;

  return (
    <>
      <PageTitle
        title="Dashboard"
        className="dashboard-heading"
        action={
          <div className="view-links">
            <time dateTime={today}>{dateLabel}</time>
            <Link href="/workout/analytics"><BarChart3 size={16} aria-hidden /> Analytics</Link>
          </div>
        }
      />
      <div className="dashboard-top">
        <div className="min-w-0" data-tone="training">
          {plan && planStats ? (
            <SessionBanner
              label={active ? "Session in progress" : status === "view" ? "Session complete" : "Today's training"}
              active={Boolean(active)}
              completed={status === "view"}
              savedSets={savedSets}
              title={plan.sessionName}
              detail={getProtocolMuscleChips(exercises, 4).join(" · ")}
              minutes={planStats.estimatedMinutes}
              mandatorySets={mandatorySets}
              optionalSets={optionalSets}
              movementCount={exercises.length}
            >
              <WorkoutSessionActionButton
                planId={active?.planId ?? todayStatus?.planId}
                sessionId={active?.sessionId ?? todayStatus?.sessionId}
                status={status}
                prominent
              />
              <Link href="/workout/plan" className="session-companion">Full plan <ArrowUpRight size={16} aria-hidden /></Link>
            </SessionBanner>
          ) : (
            <section className="session-banner rest-banner" aria-label="Complete rest day">
              <p className="session-kicker">Complete rest</p>
              <h2 title={restInfo?.title}>{restInfo?.title.split(" — ")[0] ?? "Complete Rest Day"}</h2>
              <p className="session-summary">
                Sleep &amp; stay home · {restInfo?.description ?? "No lifting and no sauna today."}
              </p>
              <div className="session-actions">
                {restCheckInSlot}
                <Link className="session-companion" href="/workout/plan">Full plan <ArrowUpRight size={16} aria-hidden /></Link>
              </div>
            </section>
          )}
        </div>
        {ledgerBrief ? (
          <section className="week-overview" data-tone="training" aria-label="Weekly training progress">
            <div className="week-heading">
              <h2>Weekly progress</h2>
              <span className="week-percent">{setProgressPct}%</span>
            </div>
            <div className="week-totals">
              <p className="week-count"><strong>{ledgerBrief.completedWorkingSets}</strong> / {ledgerBrief.plannedWorkingSets} sets</p>
              <span className="text-caption text-secondary">
                {ledgerBrief.completedWorkingSets >= ledgerBrief.plannedWorkingSets
                  ? "Target reached"
                  : `${ledgerBrief.plannedWorkingSets - ledgerBrief.completedWorkingSets} to target`}
              </span>
            </div>
            <Progress value={setProgressPct} aria-label="Working sets completed" />
            <nav className="week-days" aria-label="Weekly schedule at a glance">
              {MON_TO_SUN_DAYS.map((dayNum, index) => {
                const dayState = workoutDayStatuses.find((day) => day.dayOfWeek === dayNum);
                const breakdown = weekDayStatuses?.find((day) => day.dayOfWeek === dayNum);
                const isToday = dayNum === trainingDayOfWeek;
                const date = addDaysToDateString(monday, index);
                const isRest = getPlanDayForDate(date, dayNum) == null && !dayState;
                const done = breakdown?.status === "completed" ||
                  (dayState?.status === "view" && (!breakdown || breakdown.status === "rest"));
                const state = isRest ? "Rest" : dayState?.status === "resume" ? "Open" : done ? "Done" :
                  breakdown?.status === "partial" ? "Partial" : isToday ? "Today" :
                    date < today ? "Missed" : "Planned";
                const href = dayState?.status === "view" && dayState.sessionId
                  ? `/workout/history/${dayState.sessionId}`
                  : dayState?.status === "resume" || (isToday && !isRest)
                    ? "/workout"
                    : `/workout/plan#${DAY_NAMES[dayNum].toLowerCase()}`;
                const hasFraction =
                  breakdown != null &&
                  typeof breakdown.plannedSets === "number" &&
                  breakdown.plannedSets > 0 &&
                  typeof breakdown.loggedSets === "number";
                const fractionText = hasFraction ? `${breakdown.loggedSets}/${breakdown.plannedSets}` : null;
                const stateDetail =
                  state === "Rest"
                    ? dayNum === 0
                      ? "Complete rest"
                      : "Rest"
                    : fractionText && (state === "Partial" || state === "Done" || state === "Missed")
                      ? `${state} (${fractionText})`
                      : state;
                const dayOfMonth = Number(date.slice(8));
                const dayLabel = `${DAY_NAMES[dayNum]} ${dayOfMonth}, ${stateDetail}`;
                return (
                  <Link key={dayNum} href={href}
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
                          {fractionText ? <span className="week-state-fraction">{fractionText}</span> : <span>Partial</span>}
                        </>
                      ) : state === "Missed" ? (
                        <span className="week-state-missed" />
                      ) : state === "Rest" ? (
                        dayNum === 0 ? <Moon size={12} strokeWidth={2.2} /> : <span>Rest</span>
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
              <div className="week-catchup-bar">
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
          </section>
        ) : null}
      </div>

      {guidance.attention ? <Notice className="mt-4">Foot pain {guidance.text}</Notice> : null}
      {catchUpSlot}
      <div className="day-resources">
        {exercises.length > 0 ? (
          <section className="dashboard-lineup" aria-label="Today's training exercises">
            <header>
              <h2>Exercises</h2>
              <Link href="/workout" aria-label="View today's exercises">Training <ArrowRight size={16} aria-hidden /></Link>
            </header>
            <ol>
              {exercises.map((exercise, index) => (
                <li key={exercise.exerciseName} data-kind={isOptionalPlanExercise(exercise) ? "optional" : exercise.exerciseType === "TIMED" ? "timed" : exercise.supersetGroup ? "paired" : "working"}>
                  {savedTargets && savedFor(exercise) === getIntroductorySets(exercise) ? (
                    <span className="exercise-index is-saved"><Check size={16} aria-hidden /><span className="sr-only">Saved</span></span>
                  ) : (
                    <span className="exercise-index" aria-hidden>{String(index + 1).padStart(2, "0")}</span>
                  )}
                  <span className="min-w-0">
                    <span className="exercise-name">{exercise.exerciseName}</span>
                    {isOptionalPlanExercise(exercise) ? <span className="block text-caption text-accent">Optional</span> : null}
                  </span>
                  <span className="exercise-dose">{formatExerciseDose(exercise)}</span>
                </li>
              ))}
            </ol>
          </section>
        ) : null}

        <Section title="Today's mobility" tone="movement" className="dashboard-mobility">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-body-lg font-semibold text-primary">{mobility.sessionTitle}</h3>
              <p className="mt-1 text-row text-tertiary">{mobility.totalDuration}</p>
            </div>
            <p className="flex items-center gap-1.5 text-caption text-secondary">
              {mobilityCompleted ? <CheckCircle2 className="size-4 text-accent" aria-hidden /> : null}
              {mobilityCompleted
                ? "Logged today"
                : mobility.logType === "PRE_WORKOUT"
                  ? "Before training"
                  : "Optional recovery"}
            </p>
          </div>
          {active && focusDay !== trainingDayOfWeek ? (
            <p className="mt-3 text-caption text-secondary">
              Matched to the {DAY_NAMES[focusDay]} session you are resuming.
            </p>
          ) : null}
          <ul className="mt-4 divide-y divide-rule border-y border-rule" aria-label="Today's mobility blocks">
            {mobility.blocks.map((block) => (
              <li key={block.id} className="flex items-baseline justify-between gap-3 py-3">
                <span className="min-w-0 text-row font-medium text-primary">{block.title}</span>
                <span className="shrink-0 text-caption text-tertiary tabular-nums">{block.duration}</span>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button asChild variant="secondary">
              <Link href="/mobility#session">
                {mobilityCompleted ? "Review mobility" : "Open mobility"}
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            </Button>
            {mobility.logType === "PRE_WORKOUT" ? (
              <Link
                href="/mobility#later-recovery"
                className="inline-flex min-h-11 items-center text-caption text-secondary hover:underline"
              >
                {recoveryCompleted ? "Recovery logged" : "Later recovery"}
                <ArrowRight className="ml-1.5 size-3.5" aria-hidden />
              </Link>
            ) : null}
          </div>
        </Section>
      </div>

      {ledgerBrief ? (
        <div className="dashboard-support day-resources">
          <Section
            title="Check-in & recovery notes"
            tone="recovery"
            action={
              <Link href="/workout/journal" className="text-caption text-accent hover:underline">
                Journal →
              </Link>
            }
          >
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              <Figure
                label="Sole & ankle"
                size="md"
                tone={todayPain && todayPain.footPain >= 3 ? "ember" : "primary"}
                value={todayPain ? `${todayPain.footPain}/10` : "Unlogged"}
                detail={todayPain ? "Logged today" : "Log on Mobility"}
              />
              <Figure
                label="Lower back"
                size="md"
                tone={todayPain && (todayPain.lowerBackPain ?? 0) >= 3 ? "ember" : "primary"}
                value={todayPain && todayPain.lowerBackPain != null ? `${todayPain.lowerBackPain}/10` : "Unlogged"}
                detail="Gate threshold 3/10"
              />
              <Figure
                label="Sleep / energy"
                size="md"
                value={
                  ledgerBrief.recovery
                    ? `${ledgerBrief.recovery.sleepHours ?? "—"}h · E${ledgerBrief.recovery.energy}`
                    : "—"
                }
                detail={ledgerBrief.recovery ? `Soreness ${ledgerBrief.recovery.soreness}/10` : "Optional journal"}
              />
            </dl>
            {quickCheckInSlot}
          </Section>

          <Section
            title="Walking trend"
            tone="movement"
            action={
              <Link href="/steps" className="inline-flex items-center gap-1 text-caption text-accent hover:underline">
                <Footprints className="size-3.5" aria-hidden />
                Steps →
              </Link>
            }
          >
            <dl className="grid grid-cols-2 gap-4">
              <Figure
                label="7-day average"
                size="md"
                tone="accent"
                value={ledgerBrief.sevenDayStepAvg != null ? ledgerBrief.sevenDayStepAvg.toLocaleString() : "—"}
                detail="Steps per logged day"
              />
              <Figure
                label="Recent coverage"
                size="md"
                value={`${ledgerBrief.recentStepDaysLogged} / 7`}
                detail="Days recorded"
              />
            </dl>
            {ledgerBrief.stepSync ? (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-3 text-caption">
                {ledgerBrief.stepSync.paired ? (
                  <>
                    <span className="text-secondary">
                      Samsung Health ·{" "}
                      <span className={cn("font-mono tabular-nums", ledgerBrief.stepSync.isStale ? "text-ember" : "text-primary")}>
                        {ledgerBrief.stepSync.relativeSyncLabel}
                      </span>
                    </span>
                    <Link
                      href={ledgerBrief.stepSync.isStale ? "/android#checklist" : "/steps"}
                      className={cn("font-medium hover:underline", ledgerBrief.stepSync.isStale ? "text-ember" : "text-accent")}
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
                    <Link href="/steps/connect" className="font-medium text-accent hover:underline">
                      Pair phone →
                    </Link>
                  </>
                )}
              </div>
            ) : null}
          </Section>
        </div>
      ) : null}
    </>
  );
}
