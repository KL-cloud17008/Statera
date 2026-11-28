"use client";

import { Check, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { SavedEntry } from "@/lib/workout-entry-state";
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
  swappedFrom?: string;
  skippedReason?: SkipReasonCode;
};

/** One scannable row; only the selected set has an entry form. */
export function ExerciseCard({
  exercise,
  index,
  loggedSets,
  selectedSet,
  draftSetNumbers,
  queuedSetNumbers = [],
  disabled = false,
  onSelect,
}: {
  exercise: PlanExercise;
  index: number;
  loggedSets: (SavedEntry & { setNumber: number })[];
  selectedSet: number | null;
  draftSetNumbers: number[];
  queuedSetNumbers?: number[];
  disabled?: boolean;
  onSelect: (setNumber: number) => void;
}) {
  const count = exercise.exerciseType === "FINISHER" ? 1 : exercise.sets;
  const complete = Array.from({ length: count }, (_, i) => i + 1).every((setNumber) =>
    loggedSets.some((set) => set.setNumber === setNumber)
  );
  const partial = loggedSets.length > 0 && !complete;
  const skipped = Boolean(exercise.skippedReason) && !complete;
  const firstMissing =
    Array.from({ length: count }, (_, i) => i + 1).find(
      (setNumber) => !loggedSets.some((set) => set.setNumber === setNumber)
    ) ?? 1;
  const isFlow = isContinuousTrainingExercise(exercise.exerciseName);
  const status = skipped
    ? `Skipped · ${SKIP_REASON_LABELS[exercise.skippedReason!]}`
    : isFlow
      ? complete
        ? "Flow logged"
        : exercise.reps
      : complete
        ? `${count} sets logged`
        : `${loggedSets.length}/${count} sets · ${exercise.reps}`;

  return (
    <div
      className={cn(
        "border-b border-rule py-3 transition-colors",
        selectedSet !== null
          ? "border-l-2 border-l-accent bg-accent-subtle/25 pl-3 pr-2"
          : skipped
            ? "opacity-65"
            : complete
              ? "opacity-85"
              : "hover:bg-row-hover/60"
      )}
    >
      <button
        type="button"
        disabled={disabled}
        onClick={() => onSelect(draftSetNumbers[0] ?? firstMissing)}
        aria-current={selectedSet ? "step" : undefined}
        className="flex min-h-12 w-full items-center gap-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60"
      >
        <span
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-control text-caption tabular-nums",
            complete
              ? "bg-accent-subtle text-accent"
              : partial
                ? "border border-accent/50 bg-accent-subtle text-accent"
                : "bg-sunken text-secondary"
          )}
        >
          {complete ? <Check className="size-4" /> : String(index + 1).padStart(2, "0")}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-1.5 text-row font-medium text-primary">
            <span className={cn(skipped && "line-through decoration-rule-strong")}>{exercise.exerciseName}</span>
            {exercise.supersetGroup ? (
              <span className="rounded-control bg-accent-subtle px-1.5 py-0.5 text-[11px] font-medium text-accent">
                {exercise.supersetGroup}
              </span>
            ) : null}
            {exercise.swappedFrom ? (
              <span className="rounded-control border border-rule bg-sunken px-1.5 py-0.5 text-[11px] font-normal text-secondary">
                Swapped
              </span>
            ) : null}
          </span>
          <span className="mt-1 block text-caption text-secondary tabular-nums">
            {status}
            {!isFlow && !skipped && exercise.targetRPE ? ` · RPE ${exercise.targetRPE}` : ""}
            {queuedSetNumbers.length ? ` · ${queuedSetNumbers.length} queued` : ""}
            {draftSetNumbers.length ? " · Draft" : ""}
          </span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-tertiary" />
      </button>
      {selectedSet !== null && (!isFlow || count > 1) ? (
        <div className="mt-2 flex flex-wrap gap-2 pl-0 sm:pl-11" aria-label={`${exercise.exerciseName} sets`}>
          {Array.from({ length: count }, (_, i) => i + 1).map((number) => {
            const saved = loggedSets.find((set) => set.setNumber === number);
            return (
              <button
                key={number}
                type="button"
                disabled={disabled}
                onClick={() => onSelect(number)}
                aria-pressed={selectedSet === number}
                className={cn(
                  "min-h-12 min-w-12 rounded-control border px-3 py-2 text-caption tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60",
                  selectedSet === number
                    ? "border-accent bg-accent-subtle font-medium text-accent"
                    : "border-rule text-secondary hover:bg-sunken"
                )}
              >
                {saved ? <Check className="mr-1 inline size-3.5" /> : null}Set {number}
                {queuedSetNumbers.includes(number) ? " · Queued" : draftSetNumbers.includes(number) ? " · Draft" : ""}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
