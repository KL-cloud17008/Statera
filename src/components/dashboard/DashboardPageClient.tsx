"use client";

import Link from "next/link";
import { ArrowRight, BarChart3, CheckCircle2, Dumbbell, Footprints } from "lucide-react";
import type { SerializedPainCheckIn } from "@/actions/pain";
import { Button } from "@/components/ui/button";
import { Figure, Notice, PageTitle, Section } from "@/components/ui/ledger";
import { Progress } from "@/components/ui/progress";
import { WorkoutSessionActionButton } from "@/components/workout/WorkoutSessionActionButton";
import type { DashboardLedgerBrief } from "@/lib/dashboard-brief";
import { getTodayDateString } from "@/lib/dates";
import { getMobilityProgram } from "@/lib/mobility";
import { getPainGuidance } from "@/lib/movement-guidance";
import { DAY_NAMES, buildPlanDayStats, getPlanDay } from "@/lib/plan-preview";
import { isLoggableTrainingExercise } from "@/lib/training-session";
import { formatSetPrescription } from "@/lib/workout-prescription";
import { cn } from "@/lib/utils";

type WorkoutDayStatus = { planId: string; dayOfWeek: number; status: "start" | "resume" | "view"; sessionId?: string };

const WEEK_DAYS = [0, 1, 2, 3, 4, 5] as const;

export function DashboardPageClient({
  workoutDayStatuses,
  mobilitySummary,
  timezone,
  trainingDayOfWeek,
  painCheckIn,
  ledgerBrief = null,
  quickCheckInSlot = null,
}: {
  workoutDayStatuses: WorkoutDayStatus[];
  mobilitySummary: { completedTypes: string[] };
  timezone?: string;
  trainingDayOfWeek: number;
  painCheckIn: SerializedPainCheckIn | null;
  ledgerBrief?: DashboardLedgerBrief | null;
  quickCheckInSlot?: React.ReactNode;
}) {
  const today = getTodayDateString(timezone);
  const dateLabel = new Date(`${today}T12:00:00`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  const active = workoutDayStatuses.find((day) => day.status === "resume");
  const todayStatus = workoutDayStatuses.find((day) => day.dayOfWeek === trainingDayOfWeek);
  const focusDay = active?.dayOfWeek ?? trainingDayOfWeek;
  const plan = getPlanDay(focusDay);
  const planStats = plan ? buildPlanDayStats(plan) : null;
  const exercises = plan?.exercises.filter(isLoggableTrainingExercise) ?? [];
  const status = active?.status ?? todayStatus?.status ?? "start";
  const todayPain = painCheckIn?.date === today ? painCheckIn : null;
  const guidance = getPainGuidance(todayPain ? todayPain.footPain : null);
  const mobility = getMobilityProgram(focusDay);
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
        action={
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-row text-tertiary">{dateLabel}</p>
            <Button asChild variant="secondary" size="sm">
              <Link href="/workout/analytics">
                <BarChart3 className="size-4" aria-hidden />
                Analytics
              </Link>
            </Button>
          </div>
        }
      />

      <div className="dashboard-grid">
        <section className="dashboard-training min-w-0" aria-label="Today's training" data-tone="training">
          <div className="command-surface training-overview">
            <div className="training-caption flex flex-wrap items-center justify-between gap-3 text-row text-tertiary">
              <span className="flex items-center gap-2">
                <Dumbbell className="size-4" aria-hidden />
                {active ? "Session in progress" : "Today's training"}
              </span>
              <span>
                {active ? DAY_NAMES[focusDay] : status === "view" ? "Completed" : plan ? DAY_NAMES[focusDay] : "Rest day"}
              </span>
            </div>
            <h2 className="mt-5 text-2xl font-semibold tracking-tight text-primary">
              {plan?.sessionName.split(" — ")[0] ?? "Complete Rest"}
            </h2>
            <p className="mt-2 text-body text-secondary">
              {plan?.sessionName.split(" — ").slice(1).join(" — ") ?? "No strength session scheduled today."}
            </p>
            {planStats ? (
              <p className="mt-3 text-row text-tertiary tabular-nums">
                {planStats.exerciseCount} exercises · About {planStats.estimatedMinutes} min
              </p>
            ) : null}

            {workoutDayStatuses.length > 0 ? (
              <div className="mt-5 grid grid-cols-6 gap-1.5 border-t border-command-line pt-4" aria-label="Weekly schedule rhythm">
                {WEEK_DAYS.map((dayNum) => {
                  const dayState = workoutDayStatuses.find((d) => d.dayOfWeek === dayNum);
                  const done = dayState?.status === "view";
                  const inProg = dayState?.status === "resume";
                  const isFocus = dayNum === focusDay;
                  return (
                    <Link
                      key={dayNum}
                      href={`/workout/plan#${DAY_NAMES[dayNum].toLowerCase()}`}
                      className={cn(
                        "flex flex-col items-center rounded-control border px-1.5 py-1.5 text-center transition-colors",
                        inProg
                          ? "border-accent bg-raised text-accent"
                          : done
                            ? "border-accent/40 bg-raised/80 text-primary"
                            : isFocus
                              ? "border-control-border bg-raised text-primary"
                              : "border-transparent bg-raised/45 text-tertiary hover:bg-raised"
                      )}
                    >
                      <span className="text-[11px] font-semibold">{DAY_NAMES[dayNum].slice(0, 3)}</span>
                      <span className="mt-0.5 text-[10px] tabular-nums">
                        {done ? "Done" : inProg ? "Open" : isFocus ? "Today" : "—"}
                      </span>
                    </Link>
                  );
                })}
              </div>
            ) : null}

            {ledgerBrief ? (
              <div className="mt-4 space-y-1.5 border-t border-command-line pt-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-caption text-secondary">
                  <span>Programme working sets</span>
                  <span className="num font-medium text-primary">
                    {ledgerBrief.completedWorkingSets} / {ledgerBrief.plannedWorkingSets} sets
                    {ledgerBrief.plannedFlows > 0
                      ? ` · ${ledgerBrief.completedFlows}/${ledgerBrief.plannedFlows} flow`
                      : ""}
                  </span>
                </div>
                <Progress value={setProgressPct} />
              </div>
            ) : null}

            <div className="training-action mt-6 flex flex-wrap items-center gap-3">
              {plan ? (
                <WorkoutSessionActionButton
                  planId={active?.planId ?? todayStatus?.planId}
                  sessionId={active?.sessionId ?? todayStatus?.sessionId}
                  status={status}
                  prominent
                  className="min-h-touch px-5 text-body"
                />
              ) : (
                <Button asChild variant="secondary">
                  <Link href="/workout/plan">View training plan</Link>
                </Button>
              )}
              <Button asChild variant="secondary">
                <Link href="/workout/plan">Full plan</Link>
              </Button>
            </div>
          </div>

          {exercises.length > 0 ? (
            <details className="mt-3 border-b border-rule">
              <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-3 px-2 text-row font-medium focus-visible:outline-2 focus-visible:outline-accent">
                View today&apos;s exercises{" "}
                <span className="text-caption text-tertiary tabular-nums">{exercises.length} exercises</span>
              </summary>
              <ol className="divide-y divide-rule" aria-label="Today's training exercises">
                {exercises.map((exercise, index) => (
                  <li key={exercise.exerciseName} className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-3 px-2 py-3">
                    <span className="pt-0.5 text-caption tabular-nums text-tertiary">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <div className="min-w-0">
                      <p className="text-row font-medium text-primary">{exercise.exerciseName}</p>
                      <p className="mt-1 text-caption text-secondary tabular-nums">
                        {formatSetPrescription(exercise)} × {exercise.reps}
                        {exercise.targetRPE ? ` · RPE ${exercise.targetRPE}` : ""}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </details>
          ) : null}

          {guidance.attention ? <Notice className="mt-4">Foot pain {guidance.text}</Notice> : null}
        </section>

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
        <div className="mt-8 grid items-start gap-8 lg:grid-cols-12">
          <Section
            title="Check-in & recovery notes"
            tone="recovery"
            className="lg:col-span-7"
            action={
              <Link href="/workout/journal" className="text-caption text-accent hover:underline">
                Open journal →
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
            className="lg:col-span-5"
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
