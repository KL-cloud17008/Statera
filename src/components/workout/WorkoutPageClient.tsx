"use client";

import Link from "next/link";
import { ArrowRight, BarChart3, ClipboardList, Flame, History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Notice, PageTitle, Section } from "@/components/ui/ledger";
import { LOWER_B_BACK_PAIN_READINESS_NOTE, getRestDayInfo } from "@/lib/default-workout-plan";
import { DAY_NAMES, buildPlanDayStats, findNextTrainingDay, getPlanDay } from "@/lib/plan-preview";
import { SessionLogger } from "./SessionLogger";
import { WorkoutDayPreview } from "./WorkoutDayPreview";
import { CustomWorkoutBuilder } from "./CustomWorkoutBuilder";
import { RestSaunaCheckInButton } from "./RestSaunaCheckInButton";
import { WeeklyCatchUpBuilder } from "./WeeklyCatchUpBuilder";
import { WorkoutPlanResetButton } from "./WorkoutPlanResetButton";
import { OfflineWorkoutControls } from "./OfflineWorkout";
import type { ActiveWorkout } from "@/lib/offline-workout";
import type { WeeklyCatchUpReport } from "@/lib/weekly-catch-up";

type Exercise = {
  id: string;
  exerciseName: string;
  sets: number;
  reps: string;
  tempo: string | null;
  restSeconds: number | null;
  targetRPE: string | null;
  cues: string | null;
  supersetGroup: string | null;
  exerciseType: string;
};

type TodayPlan = {
  id: string;
  completedSessionId?: string;
  dayOfWeek?: number;
  sessionName: string;
  exercises: Exercise[];
} | null;

type DayGuidance = {
  title: string;
  eyebrow: string;
  description: string;
  actionHref?: string;
  actionLabel?: string;
  details: string[];
};

export function WorkoutPageClient({
  todayPlan,
  activeSession,
  catchUpReport = null,
  offlineAccountId,
  trainingDayOfWeek,
  todayBackPain = null,
  footPainGateActive = false,
  saunaRecoveryLogged = false,
}: {
  todayPlan: TodayPlan;
  activeSession: ActiveWorkout | null;
  catchUpReport?: WeeklyCatchUpReport | null;
  offlineAccountId: string;
  trainingDayOfWeek: number;
  todayBackPain?: number | null;
  footPainGateActive?: boolean;
  saunaRecoveryLogged?: boolean;
}) {
  const dayGuidance = !todayPlan ? getDayGuidance(trainingDayOfWeek) : null;
  const backPainGateActive = todayBackPain != null && todayBackPain >= 3;
  const nextTrainingDay = dayGuidance ? findNextTrainingDay(trainingDayOfWeek) : null;
  const nextTrainingStats = nextTrainingDay ? buildPlanDayStats(nextTrainingDay.day) : null;
  const hasCatchUpDeficits = Boolean(
    catchUpReport && (catchUpReport.deficitExercises.length > 0 || catchUpReport.missedFlows.length > 0)
  );

  const trainingTools = (
    <nav aria-label="Training tools" className="mt-4 flex flex-wrap gap-2">
      <Button asChild variant="secondary" size="sm" className="min-h-11"><Link href="/workout/analytics"><BarChart3 className="size-4" />Training analytics</Link></Button>
      <Button asChild variant="secondary" size="sm" className="min-h-11"><Link href="/workout/suggestions">Workout suggestions</Link></Button>
      <Button asChild variant="secondary" size="sm" className="min-h-11"><Link href="/workout/journal">Recovery &amp; supplements</Link></Button>
    </nav>
  );

  return (
    <>
      {/* WorkoutDayPreview prints its own masthead, so the page-level title is
          suppressed in that branch rather than printing two. */}
      {activeSession ? (
        <header className="border-b border-rule pb-3">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">Training</h1>
            <nav aria-label="Training views" className="flex items-center gap-4 text-caption font-medium text-secondary">
              <Link href="/workout/analytics" className="inline-flex min-h-12 items-center underline-offset-4 hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">Analytics</Link>
              <Link href="/workout/history" className="inline-flex min-h-12 items-center underline-offset-4 hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">History</Link>
              <Link href="/workout/plan" className="inline-flex min-h-12 items-center underline-offset-4 hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">Full plan</Link>
            </nav>
          </div>
          <p className="text-caption leading-relaxed text-secondary">{activeSession.sessionName}</p>
        </header>
      ) : todayPlan ? null : (
        <PageTitle
          eyebrow={dayGuidance?.eyebrow ?? "Training"}
          title={
            dayGuidance ? dayGuidance.title : "Custom training"
          }
          lead={
            dayGuidance ? dayGuidance.description : "Build or reuse a focused session."
          }
          action={
            <div className="flex flex-wrap items-center gap-2">
              <WorkoutPlanResetButton />
              <Button asChild variant="secondary" size="sm">
                <Link href="/workout/history">
                  <History className="size-4" />
                  History
                </Link>
              </Button>
              <Button asChild variant="secondary" size="sm">
                <Link href="/workout/plan">
                  <ClipboardList className="size-4" />
                  Full plan
                </Link>
              </Button>
            </div>
          }
        />
      )}

      {!activeSession ? trainingTools : null}

      <OfflineWorkoutControls accountId={offlineAccountId} session={activeSession} backPainGateActive={backPainGateActive} footPainGateActive={footPainGateActive} />

      {backPainGateActive ? (
        <Notice className="mt-6">
          <span className="font-medium">Lower-back pain {todayBackPain}/10 logged.</span>
          <span className="mt-1 block text-caption">{LOWER_B_BACK_PAIN_READINESS_NOTE}</span>
        </Notice>
      ) : null}
      {footPainGateActive ? (
        <Notice className="mt-6">
          Foot pain 3/10 or higher logged today. Skip loaded carries and seated calf raises.
        </Notice>
      ) : null}

      {activeSession ? (
        <>
          <SessionLogger
            key={activeSession.id}
            sessionId={activeSession.id}
            sessionName={activeSession.sessionName}
            exercises={activeSession.exercises}
            existingSets={activeSession.sets}
            previousSets={activeSession.previousSets}
            initialFlexibility={activeSession.initialFlexibility ?? null}
            startTime={activeSession.startTime}
            trainingDate={activeSession.trainingDate}
            isStale={activeSession.isStale}
            backPainGateActive={backPainGateActive}
            footPainGateActive={footPainGateActive}
            offlineLogging
          />
          {trainingTools}
        </>
      ) : todayPlan ? (
        <>
          <WorkoutDayPreview
            plan={todayPlan}
            dayOfWeek={todayPlan.dayOfWeek ?? trainingDayOfWeek}
            backPainGateActive={backPainGateActive}
          />
          {hasCatchUpDeficits && catchUpReport ? (
            <Section>
              <details className="group">
                <summary className="flex min-h-touch cursor-pointer list-none items-center justify-between gap-4 text-body font-medium text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                  <span>
                    Weekly catch-up generator{" "}
                    <span className="num text-caption font-normal text-accent">
                      ({catchUpReport.totalDeficitSets} missed {catchUpReport.totalDeficitSets === 1 ? "set" : "sets"})
                    </span>
                  </span>
                  <span className="text-label uppercase text-tertiary group-open:hidden">Open</span>
                  <span className="hidden text-label uppercase text-tertiary group-open:inline">Close</span>
                </summary>
                <div className="mt-4">
                  <WeeklyCatchUpBuilder report={catchUpReport} hasActiveSession={false} compact />
                </div>
              </details>
            </Section>
          ) : null}
          <Section>
            <details className="group">
              <summary className="flex min-h-touch cursor-pointer list-none items-center justify-between gap-4 text-body font-medium text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                <span>Custom session builder</span>
                <span className="text-label uppercase text-tertiary group-open:hidden">Open</span>
                <span className="hidden text-label uppercase text-tertiary group-open:inline">Close</span>
              </summary>
              <div className="mt-4">
                <CustomWorkoutBuilder hasActiveSession={false} compact />
              </div>
            </details>
          </Section>
        </>
      ) : dayGuidance ? (
        <>
          <section
            aria-label="Rest and recovery summary"
            data-tone="recovery"
            className="command-surface mt-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-caption text-tertiary">
              <span className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider text-accent">
                <Flame className="size-3.5" aria-hidden />
                {dayGuidance.eyebrow}
              </span>
              <span className="rounded-pill border border-command-line bg-raised px-2.5 py-0.5 text-[11px] font-medium text-secondary">
                Zero lifting · Optional sauna
              </span>
            </div>
            <h2 className="mt-3 text-xl font-semibold tracking-tight text-primary">{dayGuidance.title}</h2>
            <p className="mt-1.5 text-body text-secondary">{dayGuidance.description}</p>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <RestSaunaCheckInButton initialLogged={saunaRecoveryLogged} />
              <Button asChild variant="secondary" className="min-h-11">
                <Link href="/mobility#session">
                  Optional gentle mobility
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
            </div>

            <div className="ledger-rows mt-5 border-t border-command-line">
              {dayGuidance.details.map((detail) => (
                <p key={detail} className="py-3 text-row text-secondary">
                  {detail}
                </p>
              ))}
            </div>
          </section>

          {nextTrainingDay && nextTrainingStats ? (
            <Section
              title={`Next session · ${nextTrainingDay.isTomorrow ? "Tomorrow" : DAY_NAMES[nextTrainingDay.dayOfWeek]}`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <span className="text-body font-medium text-primary">
                  {nextTrainingDay.day.sessionName}
                </span>
                <span className="num text-right text-caption text-tertiary">
                  {nextTrainingStats.exerciseCount} exercises · ~{nextTrainingStats.estimatedMinutes}m
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-rule pt-3">
                {nextTrainingStats.topMovements.map((movement) => (
                  <span key={movement} className="text-caption text-tertiary">{movement}</span>
                ))}
              </div>
            </Section>
          ) : null}

          {hasCatchUpDeficits && catchUpReport ? (
            <Section>
              <details className="group">
                <summary className="flex min-h-touch cursor-pointer list-none items-center justify-between gap-4 text-body font-medium text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                  <span>
                    Optional weekly catch-up builder{" "}
                    <span className="num text-caption font-normal text-secondary">
                      ({catchUpReport.totalDeficitSets} unlogged {catchUpReport.totalDeficitSets === 1 ? "set" : "sets"} from earlier training days)
                    </span>
                  </span>
                  <span className="text-label uppercase text-tertiary group-open:hidden">Open</span>
                  <span className="hidden text-label uppercase text-tertiary group-open:inline">Close</span>
                </summary>
                <div className="mt-4">
                  <WeeklyCatchUpBuilder report={catchUpReport} hasActiveSession={false} compact />
                </div>
              </details>
            </Section>
          ) : null}

          <Section>
            <details className="group">
              <summary className="flex min-h-touch cursor-pointer list-none items-center justify-between gap-4 text-body font-medium text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                <span>Custom session builder</span>
                <span className="text-label uppercase text-tertiary group-open:hidden">Open</span>
                <span className="hidden text-label uppercase text-tertiary group-open:inline">Close</span>
              </summary>
              <div className="mt-4">
                <CustomWorkoutBuilder hasActiveSession={false} compact />
              </div>
            </details>
          </Section>
        </>
      ) : (
        <Section className="mt-6">
          <p className="text-body text-secondary">
            No programmed session is queued. Use templates or compose a working session.
          </p>
          <div className="mt-6">
            <CustomWorkoutBuilder hasActiveSession={false} />
          </div>
        </Section>
      )}
    </>
  );
}

function getDayGuidance(dayOfWeek: number): DayGuidance | null {
  if (getPlanDay(dayOfWeek) == null) {
    const rest = getRestDayInfo(dayOfWeek);
    return {
      eyebrow: rest.eyebrow,
      title: rest.title,
      description: rest.description,
      details: [...rest.details],
    };
  }

  return null;
}
