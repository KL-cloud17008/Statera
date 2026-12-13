"use client";

import Link from "next/link";
import { ClipboardList, Clock, Dumbbell, History } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Notice, PageTitle, Section } from "@/components/ui/ledger";
import { SessionPrepStrip } from "@/components/workout/SessionPrepStrip";
import { ExerciseFormGuide } from "./ExerciseFormGuide";
import { WorkoutSessionActionButton } from "@/components/workout/WorkoutSessionActionButton";
import {
  LOWER_BODY_WARMUP,
  LOWER_B_BACK_PAIN_READINESS_NOTE,
  SUNDAY_OPTIONAL_SAUNA_NOTE,
  isBackPainGatedExercise,
  isOptionalPlanExercise,
} from "@/lib/default-workout-plan";
import { buildPlanDayStats } from "@/lib/plan-preview";
import { isContinuousTrainingExercise, isLoggableTrainingExercise } from "@/lib/training-session";
import { getProtocolMuscleChips } from "@/lib/weekly-catch-up";
import { getIntroductorySets, formatExerciseDose } from "@/lib/workout-prescription";
import type { PlanExercise } from "./ExerciseCard";

type Plan = { id: string; sessionName: string; exercises: PlanExercise[] };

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
  const flows = exercises.filter((exercise) => isContinuousTrainingExercise(exercise.exerciseName));
  const mandatorySets = exercises
    .filter((exercise) => !isContinuousTrainingExercise(exercise.exerciseName) && !isOptionalPlanExercise(exercise))
    .reduce((sum, exercise) => sum + getIntroductorySets(exercise), 0);
  const optionalSets = exercises
    .filter((exercise) => !isContinuousTrainingExercise(exercise.exerciseName) && isOptionalPlanExercise(exercise))
    .reduce((sum, exercise) => sum + getIntroductorySets(exercise), 0);
  const showReadiness = exercises.some((exercise) => isBackPainGatedExercise(exercise.exerciseName));
  const isSundaySession = dayOfWeek === 0 || /^Sunday\b/i.test(plan.sessionName);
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
  const titleParts = plan.sessionName.split(" — ");
  const headline = titleParts[0] ?? plan.sessionName;
  const subheadline = titleParts.slice(1).join(" — ");
  const openingLifts = exercises
    .filter((e) => !isOptionalPlanExercise(e) && !isContinuousTrainingExercise(e.exerciseName))
    .slice(0, 3);

  return (
    <div>
      {!hideHeader ? (
        <PageTitle
          eyebrow="Today's protocol"
          title="Training"
          lead={plan.sessionName}
          action={
            <div className="flex flex-wrap gap-2">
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
      ) : null}

      <section
        aria-label="Today's protocol summary"
        data-tone="training"
        className="command-surface training-overview mt-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-caption text-tertiary">
          <span className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider text-accent">
            <Dumbbell className="size-3.5" aria-hidden />
            Today&apos;s protocol
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="num inline-flex items-center gap-1 rounded-pill border border-command-line bg-raised px-2.5 py-0.5 text-[11px] font-medium text-primary">
              <Clock className="size-3 text-accent" aria-hidden />
              ~{stats.estimatedMinutes} min
            </span>
            <span className="num rounded-pill border border-command-line bg-raised px-2.5 py-0.5 text-[11px] font-medium text-primary">
              {mandatorySets} sets{optionalSets > 0 ? ` (+${optionalSets} opt)` : ""}
              {flows.length > 0 ? ` + ${flows.length} flow` : ""}
            </span>
          </div>
        </div>

        <h2 className="mt-3 text-2xl font-semibold tracking-tight text-primary">{headline}</h2>
        {subheadline ? <p className="mt-1 text-body text-secondary">{subheadline}</p> : null}

        {muscleChips.length > 0 ? (
          <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Target muscle groups">
            {muscleChips.map((chip) => (
              <span
                key={chip}
                className="rounded-control border border-accent/25 bg-raised/90 px-2 py-0.5 text-[11px] font-medium text-secondary"
              >
                {chip}
              </span>
            ))}
          </div>
        ) : null}

        {openingLifts.length > 0 ? (
          <div className="mt-4 border-t border-command-line pt-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-tertiary">Opening lifts</p>
            <ul className="mt-1.5 grid gap-1 sm:grid-cols-3">
              {openingLifts.map((lift, idx) => (
                <li key={lift.id} className="truncate text-caption text-secondary">
                  <span className="num mr-1 text-tertiary">{idx + 1}.</span>
                  <span className="font-medium text-primary">{lift.exerciseName}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="training-action mt-5 flex flex-wrap items-center justify-between gap-3">
          <WorkoutSessionActionButton
            planId={plan.id}
            status="start"
            prominent
            fullWidth
            className="min-h-12 sm:w-auto sm:min-w-52"
          />
          <p className="num text-caption text-tertiary">
            {exercises.length} movements queued
          </p>
        </div>
      </section>

      {showReadiness ? (
        <Notice tone="accent" className="mt-5">
          {LOWER_B_BACK_PAIN_READINESS_NOTE}
        </Notice>
      ) : null}
      {isSundaySession ? <Notice className="mt-4">{SUNDAY_OPTIONAL_SAUNA_NOTE}</Notice> : null}
      {/Lower [AB]/.test(plan.sessionName) ? <Notice className="mt-4">{LOWER_BODY_WARMUP}</Notice> : null}

      <Section title="Today's session">
        <div className="divide-y divide-rule">
          {exercises.map((exercise, index) => (
            <div
              key={exercise.id}
              className="grid grid-cols-[2rem_minmax(0,1fr)] gap-3 py-4 sm:grid-cols-[2rem_minmax(0,1fr)_auto]"
            >
              <span className="pt-0.5 text-caption tabular-nums text-tertiary">
                {String(index + 1).padStart(2, "0")}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-body font-medium text-primary">{exercise.exerciseName}</p>
                  {isOptionalPlanExercise(exercise) ? <Badge variant="outline">Optional</Badge> : null}
                </div>
                <p className="mt-1 text-caption text-secondary tabular-nums">
                  {formatExerciseDose(exercise)}
                  {exercise.targetRPE ? ` · RPE ${exercise.targetRPE}` : ""}
                  {exercise.tempo ? ` · Tempo ${exercise.tempo}` : ""}
                </p>
                {backPainGateActive && isBackPainGatedExercise(exercise.exerciseName) ? (
                  <p className="mt-2 text-caption text-ember">Skip today · lower-back pain 3/10 or higher</p>
                ) : null}
                <ExerciseFormGuide name={exercise.exerciseName} cues={exercise.cues} />
              </div>
              <p className="col-start-2 text-caption tabular-nums text-secondary sm:col-start-auto sm:text-right">
                {exercise.supersetGroup ? `Block ${exercise.supersetGroup} · ` : ""}
                {exercise.restSeconds ? `${exercise.restSeconds}s rest` : ""}
              </p>
            </div>
          ))}
        </div>
      </Section>

      <Section>
        <details>
          <summary className="flex min-h-12 cursor-pointer items-center text-body font-medium focus-visible:outline-2 focus-visible:outline-accent">
            Session preparation
          </summary>
          <SessionPrepStrip note="Use controlled ramp-up sets before working sets. Stop short of failure." />
        </details>
      </Section>
    </div>
  );
}
