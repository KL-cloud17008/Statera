"use client";

import Link from "next/link";
import { ArrowUpRight, ChevronDown, ClipboardList, History, ListChecks } from "lucide-react";
import { Notice, PageTitle } from "@/components/ui/ledger";
import { SessionBanner } from "./SessionBanner";
import { SessionPrepStrip } from "@/components/workout/SessionPrepStrip";
import { ExerciseFormGuide } from "./ExerciseFormGuide";
import { WorkoutSessionActionButton } from "@/components/workout/WorkoutSessionActionButton";
import {
  LOWER_BODY_WARMUP,
  LOWER_B_BACK_PAIN_READINESS_NOTE,
  isBackPainGatedExercise,
  isOptionalPlanExercise,
} from "@/lib/default-workout-plan";
import { buildPlanDayStats } from "@/lib/plan-preview";
import { isContinuousTrainingExercise, isLoggableTrainingExercise } from "@/lib/training-session";
import { getProtocolMuscleChips } from "@/lib/weekly-catch-up";
import { getIntroductorySets, formatExerciseDose } from "@/lib/workout-prescription";
import type { PlanExercise } from "./ExerciseCard";

type Plan = { id: string; sessionName: string; exercises: PlanExercise[]; completedSessionId?: string };

export function WorkoutDayPreview({
  plan,
  dayOfWeek,
  hideHeader,
  backPainGateActive = false,
}: {
  plan: Plan;
  dayOfWeek?: number;
  hideHeader?: boolean;
  backPainGateActive?: boolean;
}) {
  const exercises = plan.exercises.filter(isLoggableTrainingExercise);
  const mandatorySets = exercises
    .filter((exercise) => !isContinuousTrainingExercise(exercise.exerciseName) && !isOptionalPlanExercise(exercise))
    .reduce((sum, exercise) => sum + getIntroductorySets(exercise), 0);
  const optionalSets = exercises
    .filter((exercise) => !isContinuousTrainingExercise(exercise.exerciseName) && isOptionalPlanExercise(exercise))
    .reduce((sum, exercise) => sum + getIntroductorySets(exercise), 0);
  const showReadiness = exercises.some((exercise) => isBackPainGatedExercise(exercise.exerciseName));
  const muscleChips = getProtocolMuscleChips(exercises, 4);
  const stats = buildPlanDayStats({
    dayOfWeek: dayOfWeek ?? 0,
    sessionName: plan.sessionName,
    exercises: exercises.map((e) => ({
      exerciseName: e.exerciseName,
      sets: getIntroductorySets(e),
      reps: e.reps,
      tempo: e.tempo ?? "controlled",
      restSeconds: e.restSeconds ?? 90,
      targetRPE: e.targetRPE ?? "",
      cues: e.cues ?? "",
      supersetGroup: e.supersetGroup,
      exerciseType: e.exerciseType,
      optional: isOptionalPlanExercise(e),
    })),
  });
  return (
    <div className="workout-preview">
      {!hideHeader ? (
        <PageTitle
          title="Training"
          action={
            <nav className="view-links" aria-label="Training views">
              <Link href="/workout/history"><History size={16} aria-hidden /> History</Link>
              <Link href="/workout/plan"><ClipboardList size={16} aria-hidden /> Full plan</Link>
            </nav>
          }
        />
      ) : null}
      <div className="preview-layout">
        <div className="preview-start">
          <SessionBanner
            completed={Boolean(plan.completedSessionId)}
            title={plan.sessionName}
            label={plan.completedSessionId ? "Session complete" : "Today's workout"}
            detail={muscleChips.join(" · ")}
            minutes={stats.estimatedMinutes}
            mandatorySets={mandatorySets}
            optionalSets={optionalSets}
            movementCount={exercises.length}
          >
            <WorkoutSessionActionButton
              planId={plan.id}
              status={plan.completedSessionId ? "view" : "start"}
              sessionId={plan.completedSessionId}
              prominent
            />
            <Link href="/mobility#session" className="session-companion">Warm-up <ArrowUpRight size={16} aria-hidden /></Link>
          </SessionBanner>
          {showReadiness && backPainGateActive ? <Notice className="mt-4">{LOWER_B_BACK_PAIN_READINESS_NOTE}</Notice> : null}
          {/Lower [AB]/.test(plan.sessionName) ? <Notice className="mt-4">{LOWER_BODY_WARMUP}</Notice> : null}
          <details className="workout-prep">
            <summary className="flex cursor-pointer items-center"><ListChecks size={18} aria-hidden /> Session preparation</summary>
            {showReadiness && !backPainGateActive ? <Notice tone="accent" className="mb-4">{LOWER_B_BACK_PAIN_READINESS_NOTE}</Notice> : null}
            <SessionPrepStrip note="Use controlled ramp-up sets before working sets. Stop short of failure." />
          </details>
        </div>

        <section className="exercise-lineup" aria-label="Today's session">
          <header>
            <h2>Exercises</h2>
            <span>Tap for form cues</span>
          </header>
          <ol>
            {exercises.map((exercise, index) => {
              const optional = isOptionalPlanExercise(exercise);
              const gated = backPainGateActive && isBackPainGatedExercise(exercise.exerciseName);
              return (
                <li key={exercise.id} data-kind={isOptionalPlanExercise(exercise) ? "optional" : exercise.exerciseType === "TIMED" ? "timed" : exercise.supersetGroup ? "paired" : "working"}>
                  <details>
                    <summary>
                      <span className="exercise-index">{String(index + 1).padStart(2, "0")}</span>
                      <span className="min-w-0">
                        <span className="exercise-name">{exercise.exerciseName}</span>
                        <span className="exercise-meta">
                          {optional ? <strong>Optional</strong> : null}
                          {exercise.supersetGroup ? <span>{exercise.supersetGroup}</span> : null}
                          {exercise.targetRPE ? <span>RPE {exercise.targetRPE}</span> : null}
                          <span>{exercise.restSeconds ? `${exercise.restSeconds}s rest` : exercise.supersetGroup ? "No rest" : "Self-paced"}</span>
                        </span>
                        {gated ? <span className="block text-caption text-ember">Skip today · lower-back pain 3/10 or higher</span> : null}
                      </span>
                      <span className="exercise-dose">{formatExerciseDose(exercise)}</span>
                      <ChevronDown className="exercise-toggle" size={18} aria-hidden />
                    </summary>
                    <div className="exercise-instructions">
                      {exercise.tempo ? <p className="mb-2 text-row text-secondary">Tempo · {exercise.tempo}</p> : null}
                      <ExerciseFormGuide name={exercise.exerciseName} cues={exercise.cues} expanded />
                    </div>
                  </details>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </div>
  );
}
