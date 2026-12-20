import type { SavedWorkoutSet } from "@/lib/workout-set-input";

export type SavedEntry = SavedWorkoutSet;
export type EntryFields = { weight: string; reps: string; rpe: string; notes: string; duration?: string };
type PreviousQueued = {
  fields: EntryFields;
  baseline: SavedEntry | null;
  revision: string;
  upload: SavedEntry;
};
export type WorkoutDraft = {
  version: 1;
  fields: EntryFields;
  baseline: SavedEntry | null;
  revision: string;
  status: "draft" | "pending" | "error" | "queued";
  error?: string;
  upload?: SavedEntry;
  createdAt?: number;
  previousQueued?: PreviousQueued;
  conflict?: { savedSet: SavedEntry | null };
};
export type RestState = { duration: number; deadline: number | null };

export const WORKOUT_STORAGE_EVENT = "athanor-workout-storage";
// A null entry is a tombstone: a failed remove must not expose the old value.
const memoryFallback = new Map<string, string | null>();

export function sessionDraftPrefix(sessionId: string) {
  return `athanor:workout-draft:${encodeURIComponent(sessionId)}:`;
}

export function workoutDraftKey(sessionId: string, exerciseName: string, setNumber: number) {
  return `${sessionDraftPrefix(sessionId)}${encodeURIComponent(exerciseName)}:${setNumber}`;
}

export function draftTargets(sessionId: string, keys: string[]) {
  const prefix = sessionDraftPrefix(sessionId);
  return keys.flatMap((key) => {
    if (!key.startsWith(prefix)) return [];
    const split = key.lastIndexOf(":");
    const setNumber = Number(key.slice(split + 1));
    try {
      return Number.isInteger(setNumber) && setNumber > 0
        ? [{ exerciseName: decodeURIComponent(key.slice(prefix.length, split)), setNumber }] : [];
    } catch { return []; }
  });
}

export function entryFields(entry?: SavedEntry | null, timed = false): EntryFields {
  return {
    weight: entry?.weightUsed?.toString() ?? "",
    reps: entry?.repsCompleted?.toString() ?? "",
    rpe: entry?.actualRPE?.toString() ?? "",
    notes: entry?.notes ?? "",
    ...(timed ? { duration: entry?.duration?.toString() ?? "" } : {}),
  };
}

export function parseEntry(fields: EntryFields, isFinisher = false, timed = false): { values: SavedEntry } | { error: string } {
  const parseNumber = (value: string) => value.trim() === "" ? null : /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value.trim()) ? Number(value) : NaN;
  const weightUsed = parseNumber(fields.weight);
  const repsCompleted = isFinisher || timed ? null : parseNumber(fields.reps);
  const duration = timed ? parseNumber(fields.duration ?? "") : null;
  const actualRPE = parseNumber(fields.rpe);
  if (weightUsed !== null && (!Number.isFinite(weightUsed) || weightUsed < 0 || weightUsed > 1500)) {
    return { error: "Enter a weight from 0 to 1,500 kg." };
  }
  if (repsCompleted !== null && (!Number.isInteger(repsCompleted) || repsCompleted < 0 || repsCompleted > 1000)) {
    return { error: "Enter a whole number of reps from 0 to 1,000." };
  }
  if (actualRPE !== null && (!Number.isInteger(actualRPE) || actualRPE < 1 || actualRPE > 10)) {
    return { error: "Enter a whole-number RPE from 1 to 10." };
  }
  if (timed && (duration === null || !Number.isInteger(duration) || duration < 1 || duration > 7200)) {
    return { error: "Enter your actual time in whole seconds." };
  }
  const notes = fields.notes.trim() || null;
  if (notes && notes.length > 240) return { error: "Keep notes to 240 characters or fewer." };
  if (weightUsed === null && repsCompleted === null && duration === null && !notes) {
    return { error: "Enter your set before saving." };
  }
  return { values: { weightUsed, repsCompleted, actualRPE, notes, ...(timed ? { duration } : {}) } };
}

export function parseWorkoutDraft(raw: string | null): WorkoutDraft | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as WorkoutDraft;
    if (parsed.version !== 1 || !parsed.fields || typeof parsed.revision !== "string") return null;
    if (!["weight", "reps", "rpe", "notes"].every((field) => typeof parsed.fields[field as keyof EntryFields] === "string")) return null;
    if (parsed.fields.duration !== undefined && typeof parsed.fields.duration !== "string") return null;
    return parsed;
  } catch { return null; }
}

/** Keep the order of consecutive offline saves even if the device clock is coarse. */
let lastQueuedAt = 0;
function nextQueuedAt() {
  lastQueuedAt = Math.max(Date.now(), lastQueuedAt + 1);
  return lastQueuedAt;
}

/** Preserve the original queued log during an edit, without scheduling both versions. */
export function editWorkoutDraft(previous: WorkoutDraft | null, next: WorkoutDraft): WorkoutDraft {
  const previousQueued = previous?.status === "queued" && previous.upload
    ? { fields: previous.fields, baseline: previous.baseline, revision: previous.revision, upload: previous.upload }
    : previous?.previousQueued;
  // Old queues have no timestamp. Keep their original order ahead of new logs.
  const createdAt = previous?.createdAt ?? (previousQueued ? 0 : undefined);
  if (next.status === "queued")
    return { ...next, createdAt: createdAt ?? nextQueuedAt(), previousQueued: undefined };
  // A failed upload also needs its position preserved when it is retried.
  return createdAt !== undefined ? { ...next, createdAt, previousQueued } : next;
}

/** Cancel only this edit. A newer revision or an untouched queued log must survive. */
export function discardWorkoutEdit(key: string, revision: string): boolean {
  const current = parseWorkoutDraft(readWorkoutStorage(key));
  if (!current || current.revision !== revision || current.status === "queued") return false;
  const original = current.previousQueued;
  return writeWorkoutStorage(key, original
    ? JSON.stringify({ version: 1, status: "queued", createdAt: current.createdAt, ...original })
    : null);
}

/** A correction must keep its place in the session, including across supersets. */
export function upsertWorkoutSet<T extends { exerciseName: string; setNumber: number }>(sets: readonly T[], entry: T): T[] {
  const matches = (set: T) => set.exerciseName === entry.exerciseName && set.setNumber === entry.setNumber;
  const index = sets.findIndex(matches);
  if (index < 0) return [...sets, entry];
  return [...sets.slice(0, index), { ...sets[index], ...entry }, ...sets.slice(index + 1).filter(set => !matches(set))];
}

export function readWorkoutStorage(key: string): string | null {
  if (typeof window === "undefined") return null;
  if (memoryFallback.has(key)) return memoryFallback.get(key) ?? null;
  try { return window.localStorage.getItem(key); } catch { return null; }
}

/** Returns false when only memory is available; the UI must disclose refresh risk. */
export function writeWorkoutStorage(key: string, value: string | null): boolean {
  let persisted = true;
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
    memoryFallback.delete(key);
  } catch {
    persisted = false;
    memoryFallback.set(key, value);
  }
  window.dispatchEvent(new Event(WORKOUT_STORAGE_EVENT));
  return persisted;
}

export function acknowledgeSubmittedDraft(
  key: string,
  submittedRevision: string,
  savedSet: SavedEntry,
  replacedQueuedRevision?: string
): boolean {
  const current = parseWorkoutDraft(readWorkoutStorage(key));
  // A second tab may have cancelled back to the old queued log while its
  // replacement was in flight. Don't upload that stale version over the save.
  const restoredOriginal = current?.status === "queued" && current.revision === replacedQueuedRevision;
  if (current?.revision !== submittedRevision && !restoredOriginal) {
    // Keep newer input, with the value that this request actually saved as its
    // baseline. A subsequent server edit will still produce a conflict.
    if (current) {
      // The server may have accepted the original queue item or an edit
      // replacing it. Cancel must never put either superseded version back.
      // An independently queued newer correction still needs its baseline.
      const original = current.previousQueued;
      const previousQueued = original && original.revision !== submittedRevision && original.revision !== replacedQueuedRevision
        ? { ...original, baseline: savedSet }
        : undefined;
      writeWorkoutStorage(key, JSON.stringify({ ...current, baseline: savedSet, previousQueued }));
    }
    return false;
  }
  writeWorkoutStorage(key, null);
  return true;
}

export function isWorkoutStorageDurable(key: string): boolean { return !memoryFallback.has(key); }

export function subscribeWorkoutStorage(onChange: () => void) {
  window.addEventListener(WORKOUT_STORAGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(WORKOUT_STORAGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function sessionDraftSnapshot(sessionId: string): string {
  if (typeof window === "undefined") return "[]";
  const keys = new Set(memoryFallback.keys());
  try {
    for (let index = 0; index < window.localStorage.length; index++) {
      const key = window.localStorage.key(index);
      if (key) keys.add(key);
    }
  } catch { /* Memory drafts remain visible when browser storage is unavailable. */ }
  return JSON.stringify([...keys].filter((key) => key.startsWith(sessionDraftPrefix(sessionId)))
    .sort().flatMap((key) => parseWorkoutDraft(readWorkoutStorage(key)) ? [key] : []));
}

function localWorkoutSets(sessionId: string, includeEditing: boolean) {
  if (typeof window === "undefined") return [];
  const keys: string[] = JSON.parse(sessionDraftSnapshot(sessionId));
  return keys.flatMap(key => {
    const draft = parseWorkoutDraft(readWorkoutStorage(key));
    const [target] = draftTargets(sessionId, [key]);
    const values = draft?.status === "queued" ? draft.upload : includeEditing ? draft?.previousQueued?.upload : undefined;
    return target && draft && values
      ? [{ ...target, key, draft, values }]
      : [];
  }).sort((a, b) => (a.draft.createdAt ?? 0) - (b.draft.createdAt ?? 0));
}

export function queuedWorkoutSets(sessionId: string) {
  return localWorkoutSets(sessionId, false);
}

/** Keep a paused original visible for progress and editing, but out of the upload batch. */
export function queuedWorkoutSnapshot(sessionId: string) {
  return JSON.stringify(localWorkoutSets(sessionId, true));
}

export function workoutSetForm(sessionId: string, exerciseName: string, setNumber: number, draft: WorkoutDraft, values: SavedEntry, planExerciseId?: string | null) {
  const form = new FormData();
  form.set("sessionId", sessionId);
  if (planExerciseId) form.set("planExerciseId", planExerciseId);
  form.set("exerciseName", exerciseName);
  form.set("setNumber", String(setNumber));
  form.set("expectedSet", JSON.stringify(draft.baseline));
  for (const [field, value] of Object.entries(values)) {
    if (value != null) form.set(field, String(value));
  }
  return form;
}

export function subscribeNetwork(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

export function restStorageKey(sessionId: string) { return `athanor:rest:${encodeURIComponent(sessionId)}`; }

export function parseRestState(raw: string | null): RestState | null {
  try {
    const state = raw ? JSON.parse(raw) as RestState : null;
    return state && Number.isFinite(state.duration) && state.duration >= 15 &&
      (state.deadline === null || Number.isFinite(state.deadline)) ? state : null;
  } catch { return null; }
}

export function restSecondsRemaining(state: RestState, now: number): number {
  return state.deadline === null ? state.duration : Math.max(0, Math.ceil((state.deadline - now) / 1000));
}

export function startSessionRest(sessionId: string, duration: number, now = Date.now()) {
  writeWorkoutStorage(restStorageKey(sessionId), JSON.stringify({ duration, deadline: now + duration * 1000 }));
}
