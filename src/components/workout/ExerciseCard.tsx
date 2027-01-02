"use client";

import { Check, ChevronRight, Pencil, Pin } from "lucide-react";
import { cn } from "@/lib/utils";
import type { SavedEntry } from "@/lib/workout-entry-state";
import { isOptionalPlanExercise } from "@/lib/default-workout-plan";
import { SKIP_REASON_LABELS, type SkipReasonCode } from "@/lib/workout-flexibility";
import { isContinuousTrainingExercise } from "@/lib/training-session";

export type PlanExercise = {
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
  optional?: boolean;
  swappedFrom?: string;
  skippedReason?: SkipReasonCode;
};

export function formatLoggedSet(set: SavedEntry & { exerciseName: string; setNumber: number }) {
  const label = isContinuousTrainingExercise(set.exerciseName) ? "Flow" : `Set ${set.setNumber}`;
  const load = set.weightUsed == null ? "" : `${set.weightUsed} kg`;
  const count = set.duration != null ? `${set.duration}s` : set.repsCompleted != null ? `${set.repsCompleted} reps` : "";
  return [label, [load, count].filter(Boolean).join(" × "), set.actualRPE != null ? `RPE ${set.actualRPE}` : ""]
    .filter(Boolean).join(" · ");
}

/** One scannable row; only the selected set has an entry form. */
export function ExerciseCard({
  exercise,
  index,
  loggedSets,
  selectedSet,
  draftSetNumbers,
  queuedSetNumbers = [],
  progressionHit = false,
  deferred = false,
  setupNote = "",
  disabled = false,
  onSelect,
}: {
  exercise: PlanExercise;
  index: number;
  loggedSets: (SavedEntry & { setNumber: number })[];
  selectedSet: number | null;
  draftSetNumbers: number[];
  queuedSetNumbers?: number[];
  progressionHit?: boolean;
  deferred?: boolean;
  setupNote?: string;
  disabled?: boolean;
  onSelect: (setNumber: number) => void;
}) {
  const count = exercise.exerciseType === "FINISHER" ? 1 : exercise.sets;
  const complete = Array.from({ length: count }, (_, i) => i + 1).every((setNumber) =>
    loggedSets.some((set) => set.setNumber === setNumber)
  );
  const skipped = Boolean(exercise.skippedReason) && !complete;
  const isActive = selectedSet !== null;
  const firstMissing =
    Array.from({ length: count }, (_, i) => i + 1).find(
      (setNumber) => !loggedSets.some((set) => set.setNumber === setNumber)
    ) ?? 1;
  const isFlow = isContinuousTrainingExercise(exercise.exerciseName);
  const isOptional = isOptionalPlanExercise(exercise);
  const status = skipped
    ? `Skipped · ${SKIP_REASON_LABELS[exercise.skippedReason!]}`
    : isFlow && complete ? "Flow logged" : [
        exercise.reps,
        !isFlow && exercise.targetRPE && `RPE ${exercise.targetRPE}`,
        exercise.supersetGroup,
      ].filter(Boolean).join(" · ");
  const entries = Array.from({ length: count }, (_, i) => i + 1).filter(number =>
    loggedSets.some(set => set.setNumber === number) || draftSetNumbers.includes(number)
  );

  const partial = !complete && !skipped && loggedSets.length > 0;

  return (
    <div
      className={cn(
        "movement-row min-w-0 overflow-hidden rounded-control border transition-colors",
        isActive
          ? "border-ink bg-ink/5"
          : complete
            ? "border-emerald-600/25 bg-emerald-500/[0.04] dark:border-emerald-400/25 dark:bg-emerald-400/[0.06]"
            : skipped
              ? "border-rule bg-sunken/50 opacity-75"
              : partial
                ? "border-amber-600/30 bg-amber-500/[0.04] dark:border-amber-400/30 dark:bg-amber-400/[0.06]"
                : "border-rule bg-raised hover:border-rule-strong"
      )}
      data-kind={isOptional ? "optional" : isFlow || exercise.exerciseType === "TIMED" ? "timed" : exercise.supersetGroup ? "paired" : "working"}
    >
      <button
        type="button"
        disabled={disabled}
        className="movement-select min-h-12"
        onClick={() => onSelect(draftSetNumbers[0] ?? firstMissing)}
        aria-current={isActive ? "step" : undefined}
      >
        <span
          className={cn(
            "movement-index num pl-2",
            complete && !isActive && "text-emerald-700 dark:text-emerald-300"
          )}
        >
          {complete ? <Check size={15} aria-hidden /> : String(index + 1).padStart(2, "0")}
        </span>
        <span className="movement-title min-w-0">
          <span className={cn(skipped && "line-through")}>{exercise.exerciseName}</span>
          <span>{status}
            {isOptional ? " · Optional" : ""}
            {exercise.swappedFrom ? " · Swapped" : ""}
            {progressionHit && !skipped ? " · PR / +Load" : ""}
            {deferred && !complete && !skipped ? " · Do later" : ""}
            {queuedSetNumbers.length ? ` · ${queuedSetNumbers.length} queued` : ""}
            {draftSetNumbers.length ? " · Draft" : partial && !isActive ? ` · Next set ${firstMissing}` : ""}
          </span>
          {setupNote ? <span><Pin size={12} aria-hidden /> {setupNote}</span> : null}
        </span>
        <span
          className={cn(
            "movement-count num",
            complete && !isActive && "text-emerald-700 dark:text-emerald-300",
            partial && !isActive && "text-amber-900 dark:text-amber-200"
          )}
        >
          {loggedSets.length}/{count}<span className="sr-only"> sets logged</span>
          <ChevronRight size={14} aria-hidden />
        </span>
      </button>
      {!isActive && entries.length > 0 ? (
        <details className="movement-sets border-t border-rule !ml-0 bg-sunken/40 px-3">
          <summary>Review sets ({entries.length})</summary>
          <div aria-label={`${exercise.exerciseName} sets`} role="group">
            {entries.map(number => {
              const saved = loggedSets.find(set => set.setNumber === number);
              const state = queuedSetNumbers.includes(number) ? "Queued" : draftSetNumbers.includes(number) ? "Draft" : "";
              return (
                <button key={number} type="button" disabled={disabled} onClick={() => onSelect(number)}
                  aria-haspopup={saved ? "dialog" : undefined} className="num whitespace-normal text-left">
                  <Pencil size={14} aria-hidden />
                  {saved ? formatLoggedSet({ ...saved, exerciseName: exercise.exerciseName }) : `Set ${number}`}
                  {state ? ` · ${state}` : ""}
                </button>
              );
            })}
          </div>
        </details>
      ) : null}
    </div>
  );
}
