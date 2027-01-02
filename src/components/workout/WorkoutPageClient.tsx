"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, BarChart3, ChevronDown, ClipboardList, History, Moon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Notice, PageTitle, Section } from "@/components/ui/ledger";
import { LOWER_B_BACK_PAIN_READINESS_NOTE, getRestDayInfo } from "@/lib/default-workout-plan";
import { DAY_NAMES, buildPlanDayStats, findNextTrainingDay, getPlanDay } from "@/lib/plan-preview";
import { isOneOffRestDate } from "@/lib/one-off-workout-plans";
import { SessionLogger } from "./SessionLogger";
import { WorkoutDayPreview } from "./WorkoutDayPreview";
import { CustomWorkoutBuilder } from "./CustomWorkoutBuilder";
import { MissedThisWeekCard } from "./MissedThisWeekCard";
import { OfflineWorkoutControls } from "./OfflineWorkout";
import { cn } from "@/lib/utils";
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
}: {
  todayPlan: TodayPlan;
  activeSession: ActiveWorkout | null;
  catchUpReport?: WeeklyCatchUpReport | null;
  offlineAccountId: string;
  trainingDayOfWeek: number;
  todayBackPain?: number | null;
  footPainGateActive?: boolean;
}) {
  const [sundayCatchUpOpen, setSundayCatchUpOpen] = useState(false);
  const replacementRest = !!catchUpReport && isOneOffRestDate(catchUpReport.todayDate);
  const dayGuidance = !todayPlan ? getDayGuidance(trainingDayOfWeek, replacementRest) : null;
  const backPainGateActive = todayBackPain != null && todayBackPain >= 3;
  const nextTrainingDay = dayGuidance ? findNextTrainingDay(trainingDayOfWeek, catchUpReport?.todayDate) : null;
  const nextTrainingStats = nextTrainingDay ? buildPlanDayStats(nextTrainingDay.day) : null;
  const hasCatchUpDeficits = Boolean(
    !replacementRest &&
      catchUpReport &&
      (catchUpReport.totalDeficitSets > 0 || catchUpReport.missedFlows.length > 0)
  );
  const sundayDaySummary = catchUpReport?.missedDaySummaries
    .map((day) => `${day.shortName} (${day.missedSets})`)
    .join(" · ");

  const trainingTools = (
    <nav aria-label="Training tools" className="mt-4 flex flex-wrap gap-2">
      <Button asChild variant="secondary" size="sm" className="min-h-11"><Link href="/workout/analytics"><BarChart3 className="size-4" />Training analytics</Link></Button>
      <Button asChild variant="secondary" size="sm" className="min-h-11"><Link href="/workout/suggestions">Workout suggestions</Link></Button>
      <Button asChild variant="secondary" size="sm" className="min-h-11"><Link href="/workout/journal">Recovery &amp; supplements</Link></Button>
    </nav>
  );

  return (
    <>
      {/* When MissedThisWeekCard sits at the top of a programmed training day,
          render PageTitle once here and suppress WorkoutDayPreview's duplicate. */}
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
      ) : todayPlan ? (
        hasCatchUpDeficits ? (
          <PageTitle
            title="Training"
            action={
              <nav className="view-links" aria-label="Training views">
                <Link href="/workout/history"><History size={16} aria-hidden /> History</Link>
                <Link href="/workout/plan"><ClipboardList size={16} aria-hidden /> Full plan</Link>
              </nav>
            }
          />
        ) : null
      ) : (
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
            catchUpReport={replacementRest ? null : catchUpReport}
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
          {hasCatchUpDeficits && catchUpReport ? (
            <div className="grid items-start gap-6 xl:grid-cols-12">
              <div className="min-w-0 xl:col-span-7">
                <WorkoutDayPreview
                  plan={todayPlan}
                  dayOfWeek={todayPlan.dayOfWeek ?? trainingDayOfWeek}
                  hideHeader
                  stacked
                  backPainGateActive={backPainGateActive}
                />
              </div>
              <div className="min-w-0 xl:col-span-5 xl:sticky xl:top-6">
                <MissedThisWeekCard
                  id="missed-this-week"
                  report={catchUpReport}
                  hasActiveSession={false}
                />
              </div>
            </div>
          ) : (
            <WorkoutDayPreview
              plan={todayPlan}
              dayOfWeek={todayPlan.dayOfWeek ?? trainingDayOfWeek}
              hideHeader={false}
              backPainGateActive={backPainGateActive}
            />
          )}
          <div className="mt-6 flex flex-col gap-4">
            {trainingTools}
            <div className="min-w-0 rounded-panel border border-rule bg-raised px-4 py-1 sm:px-5">
              <details className="group">
                <summary className="flex min-h-touch cursor-pointer list-none items-center justify-between gap-4 py-2 text-body font-medium text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                  <span>Custom session builder</span>
                  <span className="text-label uppercase text-tertiary group-open:hidden">Open</span>
                  <span className="hidden text-label uppercase text-tertiary group-open:inline">Close</span>
                </summary>
                <div className="border-t border-rule pt-4 pb-4">
                  <CustomWorkoutBuilder hasActiveSession={false} compact />
                </div>
              </details>
            </div>
          </div>
        </>
      ) : dayGuidance ? (
        <>
          <div className="grid items-start gap-6 xl:grid-cols-12">
            <div className="min-w-0 space-y-4 xl:col-span-7">
              <section
                aria-label="Complete rest day summary"
                className="session-banner rest-banner min-w-0 !gap-3 !p-5 sm:!p-6"
              >
                <p className="session-kicker"><Moon size={16} aria-hidden />Complete rest day</p>
                <h2 className="!text-2xl sm:!text-[1.625rem]">{dayGuidance.title}</h2>
                <p className="session-summary">{dayGuidance.description}</p>
                <div className="session-actions pt-1">
                  <Link href="/mobility#session" className="session-companion">
                    Gentle mobility <ArrowRight size={16} aria-hidden />
                  </Link>
                  <Link href="/workout/plan" className="session-companion">
                    Full plan <ArrowRight size={16} aria-hidden />
                  </Link>
                </div>
              </section>
              {dayGuidance.details.at(-1) ? (
                <p className="rounded-panel border border-rule bg-raised px-4 py-3.5 text-row text-secondary sm:px-5">
                  {dayGuidance.details.at(-1)}
                </p>
              ) : null}
            </div>

            <div className="min-w-0 space-y-4 xl:col-span-5">
              {nextTrainingDay && nextTrainingStats ? (
                <section
                  aria-label="Next programmed session"
                  className="min-w-0 rounded-panel border border-rule bg-raised p-5 sm:p-6"
                >
                  <p className="text-caption font-medium text-tertiary">
                    Next session · {nextTrainingDay.isTomorrow ? "Tomorrow" : DAY_NAMES[nextTrainingDay.dayOfWeek]}
                  </p>
                  <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <span className="text-body-lg font-semibold text-primary">
                      {nextTrainingDay.day.sessionName}
                    </span>
                    <span className="num text-right text-caption text-tertiary">
                      {nextTrainingStats.exerciseCount} exercises · ~{nextTrainingStats.estimatedMinutes}m
                    </span>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-1.5 border-t border-rule pt-3.5">
                    {nextTrainingStats.topMovements.map((movement) => (
                      <span
                        key={movement}
                        className="rounded-pill border border-rule bg-sunken px-2.5 py-0.5 text-caption text-secondary"
                      >
                        {movement}
                      </span>
                    ))}
                  </div>
                </section>
              ) : null}

              {hasCatchUpDeficits && catchUpReport ? (
                <div
                  id="missed-this-week"
                  className="min-w-0 scroll-mt-20 rounded-panel border border-rule bg-raised p-4 sm:p-5"
                >
                  <button
                    type="button"
                    aria-expanded={sundayCatchUpOpen}
                    onClick={() => setSundayCatchUpOpen((open) => !open)}
                    className="flex min-h-touch w-full items-center justify-between gap-4 rounded-control text-left text-body font-medium text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    <span className="min-w-0">
                      <span>Optional Mon–Sat catch-up</span>
                      <span className="mt-0.5 block text-caption font-normal text-secondary tabular-nums">
                        {catchUpReport.totalDeficitSets > 0
                          ? `${catchUpReport.totalDeficitSets} unlogged ${catchUpReport.totalDeficitSets === 1 ? "set" : "sets"}${sundayDaySummary ? ` · ${sundayDaySummary}` : ""}`
                          : `${catchUpReport.missedFlows.length} optional timed ${catchUpReport.missedFlows.length === 1 ? "flow" : "flows"}`}
                      </span>
                    </span>
                    <ChevronDown
                      className={cn(
                        "size-4 shrink-0 text-tertiary transition-transform",
                        sundayCatchUpOpen && "rotate-180"
                      )}
                      aria-hidden
                    />
                  </button>
                  {sundayCatchUpOpen ? (
                    <div className="mt-4">
                      <MissedThisWeekCard
                        id={null}
                        report={catchUpReport}
                        hasActiveSession={false}
                        calmRestDay
                      />
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>

          <div className="mt-6 flex flex-col gap-4">
            {trainingTools}
            <div className="min-w-0 rounded-panel border border-rule bg-raised px-4 py-1 sm:px-5">
              <details className="group">
                <summary className="flex min-h-touch cursor-pointer list-none items-center justify-between gap-4 py-2 text-body font-medium text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                  <span>Custom session builder</span>
                  <span className="text-label uppercase text-tertiary group-open:hidden">Open</span>
                  <span className="hidden text-label uppercase text-tertiary group-open:inline">Close</span>
                </summary>
                <div className="border-t border-rule pt-4 pb-4">
                  <CustomWorkoutBuilder hasActiveSession={false} compact />
                </div>
              </details>
            </div>
          </div>
        </>
      ) : (
        <Section className="mt-6">
          {hasCatchUpDeficits && catchUpReport ? (
            <div className="mb-5">
              <MissedThisWeekCard
                id="missed-this-week"
                report={catchUpReport}
                hasActiveSession={false}
              />
            </div>
          ) : null}
          {trainingTools}
          <div className="mt-4 rounded-panel border border-rule bg-raised p-5 sm:p-6">
            <p className="text-body text-secondary">
              No programmed session is queued. Use templates or compose a working session.
            </p>
            <div className="mt-5">
              <CustomWorkoutBuilder hasActiveSession={false} />
            </div>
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
