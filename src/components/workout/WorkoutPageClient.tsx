"use client";

import Link from "next/link";
import { ArrowRight, BarChart3, ClipboardList, Flame, History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Notice, PageTitle, Section } from "@/components/ui/ledger";
import { LOWER_B_BACK_PAIN_READINESS_NOTE, getRestDayInfo } from "@/lib/default-workout-plan";
import { DAY_NAMES, buildPlanDayStats, findNextTrainingDay, getPlanDay } from "@/lib/plan-preview";
import { isOneOffRestDate } from "@/lib/one-off-workout-plans";
import { SessionLogger } from "./SessionLogger";
import { WorkoutDayPreview } from "./WorkoutDayPreview";
import { CustomWorkoutBuilder } from "./CustomWorkoutBuilder";
import { RestSaunaCheckInButton } from "./RestSaunaCheckInButton";
import { WeeklyCatchUpBuilder } from "./WeeklyCatchUpBuilder";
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
  const replacementRest = !!catchUpReport && isOneOffRestDate(catchUpReport.todayDate);
  const dayGuidance = !todayPlan ? getDayGuidance(trainingDayOfWeek, replacementRest) : null;
  const backPainGateActive = todayBackPain != null && todayBackPain >= 3;
  const nextTrainingDay = dayGuidance ? findNextTrainingDay(trainingDayOfWeek, catchUpReport?.todayDate) : null;
  const nextTrainingStats = nextTrainingDay ? buildPlanDayStats(nextTrainingDay.day) : null;
  const hasCatchUpDeficits = Boolean(
    !replacementRest && catchUpReport && (catchUpReport.deficitExercises.length > 0 || catchUpReport.missedFlows.length > 0)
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
        <header className="live-heading">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight">{activeSession.sessionName.split(" — ")[0]}</h1>
            <p className="text-caption leading-snug text-secondary">{activeSession.sessionName.split(" — ").slice(1).join(" — ") || "Training in progress"}</p>
          </div>
          <nav aria-label="Training views" className="view-links">
            <Link href="/workout/analytics" aria-label="Analytics"><BarChart3 size={17} aria-hidden /><span>Analytics</span></Link>
            <Link href="/workout/history" aria-label="History"><History size={17} aria-hidden /><span>History</span></Link>
            <Link href="/workout/plan" aria-label="Full plan"><ClipboardList size={17} aria-hidden /><span>Full plan</span></Link>
          </nav>
          <OfflineWorkoutControls accountId={offlineAccountId} session={activeSession} backPainGateActive={backPainGateActive} footPainGateActive={footPainGateActive} />
        </header>
      ) : todayPlan ? null : (
        <PageTitle
          title={dayGuidance ? "Training" : "Custom training"}
          action={
            <nav className="view-links" aria-label="Training views">
              <Link href="/workout/history"><History size={16} aria-hidden /> History</Link>
              <Link href="/workout/plan"><ClipboardList size={16} aria-hidden /> Full plan</Link>
            </nav>
          }
        />
      )}

      {!activeSession ? <OfflineWorkoutControls accountId={offlineAccountId} session={null} backPainGateActive={backPainGateActive} footPainGateActive={footPainGateActive} /> : null}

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
          {trainingTools}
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
          <section aria-label="Rest and recovery summary" className="session-banner rest-banner">
            <p className="session-kicker"><Flame size={16} aria-hidden />Rest day</p>
            <h2>{dayGuidance.title}</h2>
            <p className="session-summary">{dayGuidance.description}</p>
            <div className="session-actions">
              <RestSaunaCheckInButton initialLogged={saunaRecoveryLogged} />
              <Link href="/mobility#session" className="session-companion">
                Gentle mobility <ArrowRight size={16} aria-hidden />
              </Link>
            </div>
          </section>
          <p className="my-4 text-row text-secondary">{dayGuidance.details.at(-1)}</p>
          {trainingTools}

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
          {trainingTools}
          <p className="mt-4 text-body text-secondary">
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

function getDayGuidance(dayOfWeek: number, replacementRest: boolean): DayGuidance | null {
  if (replacementRest || getPlanDay(dayOfWeek) == null) {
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
