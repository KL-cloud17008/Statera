"use client";

import { Check, ChevronRight, Clock, Pencil, Pin, TrendingUp } from "lucide-react";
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
  const partial = loggedSets.length > 0 && !complete;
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
        "transition-colors duration-(--duration-fast) ease-(--ease-out) motion-reduce:transition-none",
        isActive
          ? "my-1.5 rounded-panel border border-accent bg-raised px-3.5 py-3.5 shadow-xs"
          : skipped
            ? "border-b border-rule bg-sunken/40 px-2 py-3 opacity-70"
            : complete
              ? "border-b border-rule bg-accent-subtle/15 px-1.5 py-3"
              : partial
                ? "border-b border-rule border-l-2 border-l-accent/55 pl-2.5 pr-1 py-3"
                : "border-b border-rule py-3 hover:bg-row-hover/60"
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
            "flex size-8 shrink-0 items-center justify-center rounded-control text-caption tabular-nums transition-colors motion-reduce:transition-none",
            complete
              ? "bg-accent text-on-accent"
              : partial
                ? "border border-accent/50 bg-accent-subtle font-semibold text-accent ring-1 ring-accent/35"
                : isActive
                  ? "border border-accent bg-accent-subtle font-semibold text-accent"
                  : skipped
                    ? "bg-sunken text-tertiary line-through"
                    : "bg-sunken text-secondary"
          )}
        >
          {complete ? <Check className="size-4" /> : String(index + 1).padStart(2, "0")}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-1.5 text-row font-medium text-primary">
            <span className={cn(skipped && "text-secondary line-through decoration-rule-strong")}>
              {exercise.exerciseName}
            </span>
            {isOptional ? (
              <span className="rounded-control border border-rule bg-sunken px-1.5 py-0.5 text-[11px] font-normal text-secondary">
                Optional
              </span>
            ) : null}
            {exercise.supersetGroup ? (
              <span className="rounded-control bg-accent-subtle px-1.5 py-0.5 text-[11px] font-medium text-accent">
                {exercise.supersetGroup}
              </span>
            ) : null}
            {progressionHit && !skipped ? (
              <span className="inline-flex items-center gap-0.5 rounded-control border border-accent/45 bg-accent-subtle px-1.5 py-0.5 text-[11px] font-semibold text-accent">
                <TrendingUp className="size-3" aria-hidden />
                PR / +Load
              </span>
            ) : null}
            {skipped ? (
              <span className="rounded-control border border-rule bg-sunken px-1.5 py-0.5 text-[11px] font-normal text-tertiary">
                {SKIP_REASON_LABELS[exercise.skippedReason!]}
              </span>
            ) : null}
            {exercise.swappedFrom ? (
              <span className="rounded-control border border-rule bg-sunken px-1.5 py-0.5 text-[11px] font-normal text-secondary">
                Swapped
              </span>
            ) : null}
            {deferred && !complete && !skipped ? (
              <span className="inline-flex items-center gap-0.5 rounded-control border border-ember-line bg-ember-surface px-1.5 py-0.5 text-[11px] font-medium text-ember">
                <Clock className="size-3" aria-hidden />
                Do later
              </span>
            ) : null}
          </span>
          <span className="mt-1 flex flex-wrap items-center gap-1.5 text-caption text-secondary tabular-nums">
            {partial && !isFlow ? (
              <span className="rounded-control border border-accent/35 bg-accent-subtle/60 px-1.5 py-0.2 text-[11px] font-medium text-accent">
                {loggedSets.length}/{count} sets
              </span>
            ) : null}
            <span>
              {partial && !isFlow ? exercise.reps : status}
              {!isFlow && !skipped && exercise.targetRPE ? ` · RPE ${exercise.targetRPE}` : ""}
              {queuedSetNumbers.length ? ` · ${queuedSetNumbers.length} queued` : ""}
              {draftSetNumbers.length ? " · Draft" : ""}
            </span>
          </span>
          {setupNote ? (
            <span className="mt-1 flex items-center gap-1 truncate text-[11px] text-tertiary">
              <Pin className="size-3 shrink-0 text-accent/80" aria-hidden />
              <span className="truncate">{setupNote}</span>
            </span>
          ) : null}
        </span>
        <ChevronRight className={cn("size-4 shrink-0", isActive ? "text-accent" : "text-tertiary")} />
      </button>
      {(selectedSet !== null && (!isFlow || count > 1)) || loggedSets.length || draftSetNumbers.length ? (
        <div className="mt-2.5 flex flex-wrap gap-2 pl-0 sm:pl-11" aria-label={`${exercise.exerciseName} sets`}>
          {Array.from({ length: count }, (_, i) => i + 1).map((number) => {
            const saved = loggedSets.find((set) => set.setNumber === number);
            if (!isActive && !saved && !draftSetNumbers.includes(number)) return null;
            const state = queuedSetNumbers.includes(number) ? "Queued" : draftSetNumbers.includes(number) ? "Draft" : "";
            const label = saved ? formatLoggedSet({ ...saved, exerciseName: exercise.exerciseName }) : `Set ${number}`;
            return (
              <button
                key={number}
                type="button"
                disabled={disabled}
                onClick={() => onSelect(number)}
                aria-label={`${saved ? "Edit" : "Go to"} ${exercise.exerciseName}, ${label}${state ? `, ${state}` : ""}`}
                aria-haspopup={saved ? "dialog" : undefined}
                aria-current={selectedSet === number ? "step" : undefined}
                className={cn(
                  "min-h-12 min-w-12 rounded-control border px-3 py-2 text-caption tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60 motion-reduce:transition-none",
                  selectedSet === number
                    ? "border-accent bg-accent-subtle font-medium text-accent"
                    : saved
                      ? "border-accent/35 bg-accent-subtle/35 text-primary hover:bg-accent-subtle/60"
                      : "border-rule text-secondary hover:bg-sunken"
                )}
              >
                {saved ? <Pencil className="mr-1.5 inline size-3.5 text-accent" aria-hidden /> : null}{label}
                {state ? ` · ${state}` : ""}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
