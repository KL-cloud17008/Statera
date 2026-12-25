"use client";

import { Check, Circle, CloudUpload, FilePenLine, TriangleAlert } from "lucide-react";
import {
  entryFields, parseWorkoutDraft, readWorkoutStorage, subscribeWorkoutStorage, workoutDraftKey,
  type SavedEntry,
} from "@/lib/workout-entry-state";
import { useSyncExternalStore } from "react";

type SetRowProps = {
  exerciseName: string;
  sessionId: string;
  timed: boolean;
  savedOpensDialog?: boolean;
  disabled: boolean;
  onSelect: (number: number) => void;
};

// One subscription per visible row. Session snapshots only track keys, so a
// retry, another tab or a queued edit can change a row without changing its key.
function SetRow({ exerciseName, sessionId, number, saved, timed, disabled, savedOpensDialog, onSelect }: SetRowProps & {
  number: number;
  saved?: SavedEntry;
}) {
  const key = workoutDraftKey(sessionId, exerciseName, number);
  const raw = useSyncExternalStore(subscribeWorkoutStorage, () => readWorkoutStorage(key), () => null);
  const draft = parseWorkoutDraft(raw);
  const fields = draft?.fields ?? entryFields(saved ?? null, timed);
  const status = draft?.status ?? (saved ? "saved" : "empty");
  const [Icon, label] = ({
    error: [TriangleAlert, "Failed"],
    pending: [TriangleAlert, "Review"],
    queued: [CloudUpload, "Queued"],
    draft: [FilePenLine, "Draft"],
    saved: [Check, "Saved"],
    empty: [Circle, "Open"],
  } as const)[status];

  return (
    <button type="button" className="set-grid set-row" disabled={disabled}
      aria-haspopup={saved && savedOpensDialog ? "dialog" : undefined}
      aria-label={`${saved ? "Edit" : "Select"} ${exerciseName}, Set ${number}, ${label}, ${fields.weight || "—"} kg, ${(timed ? fields.duration : fields.reps) || "—"} ${timed ? "seconds" : "reps"}, RPE ${fields.rpe || "—"}`}
      onClick={() => onSelect(number)} data-status={status}>
      <span><span className="sr-only">Set </span>{number}</span>
      <span>{fields.weight || "—"}</span>
      <span>{(timed ? fields.duration : fields.reps) || "—"}</span>
      <span>{fields.rpe || "—"}</span>
      <span><Icon size={14} aria-hidden />{label}</span>
    </button>
  );
}

/** The active row stays at the top so its fields and Save never move down the list. */
export function SetRows({ active, count, sets, ...props }: SetRowProps & {
  active: number;
  count: number;
  sets: (SavedEntry & { setNumber: number; exerciseName: string })[];
}) {
  if (count <= 1) return null;
  return (
    <div role="group" aria-label="Other sets" className="set-rows">
      {Array.from({ length: count }, (_, index) => index + 1).map(number =>
        number === active ? null : (
          <SetRow key={number} {...props} number={number}
            saved={sets.find(set => set.exerciseName === props.exerciseName && set.setNumber === number)} />
        )
      )}
    </div>
  );
}
