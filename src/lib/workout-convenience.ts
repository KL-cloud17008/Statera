import {
  FRIDAY_TRICEPS_EXERCISE,
  FRIDAY_TRICEPS_VARIATIONS,
  GLUTE_KICKBACK_VARIATIONS,
  LEGACY_FRIDAY_TRICEPS_EXERCISE,
  LEGACY_FRIDAY_TRICEPS_VARIATIONS,
  SQUAT_COMPOUND_VARIATIONS,
  SQUAT_COMPOUND_VARIATION_LABELS,
  isOptionalPlanExercise,
} from "@/lib/default-workout-plan";
import { isContinuousTrainingExercise } from "@/lib/training-session";
import { hasProgressionHitAgainstPrevious } from "@/lib/workout-intelligence";
import { previousPerformanceIdentity } from "@/lib/workout-prescription";
import { calculateSetVolume } from "@/lib/workout-stats";
import { readWorkoutStorage, writeWorkoutStorage, type SavedEntry } from "@/lib/workout-entry-state";

export const EXERCISE_SETUP_NOTES_KEY = "athanor:exercise-setup-notes.v1";
export const EXERCISE_VARIATIONS_KEY = "athanor:exercise-variations.v1";
export const MAX_SETUP_NOTE_LENGTH = 180;

export const CRUNCH_VARIATIONS = [
  "Abdominal Crunch Machine",
  "Plate-Weighted Decline Bench Crunch",
] as const;

export const REVERSE_FLY_VARIATIONS = [
  "Reverse Pec Deck",
  "Seated Machine Reverse Fly",
] as const;

export type ExerciseVariationConfig = {
  label: string;
  options: readonly string[];
  optionLabels?: Readonly<Record<string, string>>;
  defaultOption?: string;
};

export function getExerciseVariationConfig(exerciseName: string): ExerciseVariationConfig | null {
  if (exerciseName === FRIDAY_TRICEPS_EXERCISE) {
    return { label: "Triceps variation", options: FRIDAY_TRICEPS_VARIATIONS };
  }
  if (exerciseName === LEGACY_FRIDAY_TRICEPS_EXERCISE) {
    return { label: "Triceps variation", options: LEGACY_FRIDAY_TRICEPS_VARIATIONS };
  }
  const stripped = exerciseName.trim().replace(/^[A-Z]\d+\s+/i, "").toLowerCase();
  if (stripped === "pendulum squat / goblet squat") {
    return {
      label: "Squat variation",
      options: SQUAT_COMPOUND_VARIATIONS,
      optionLabels: SQUAT_COMPOUND_VARIATION_LABELS,
      defaultOption: "Pendulum Squat",
    };
  }
  if (stripped === "machine glute kickback") {
    return {
      label: "Glute variation",
      options: GLUTE_KICKBACK_VARIATIONS,
      defaultOption: "Machine Glute Kickback",
    };
  }
  const normalized = previousPerformanceIdentity(exerciseName).toLowerCase();
  if (normalized === "abdominal crunch machine / plate-weighted decline bench crunch") {
    return { label: "Crunch variation", options: CRUNCH_VARIATIONS };
  }
  if (normalized === "reverse pec deck / seated machine reverse fly") {
    return { label: "Rear-delt variation", options: REVERSE_FLY_VARIATIONS };
  }
  return null;
}

export function splitVariationAndNote(
  rawNotes: string,
  options: readonly string[]
): { variation: string; note: string } {
  const [first, ...rest] = rawNotes.split("\n");
  return options.includes(first)
    ? { variation: first, note: rest.join("\n") }
    : { variation: "", note: rawNotes };
}

// ─── Pinned Equipment / Setup Notes ──────────────────────────────────────────

export function normalizeSetupNote(value: string): string {
  return value.replace(/\s+/g, " ").trim().slice(0, MAX_SETUP_NOTE_LENGTH);
}

export function parseStringRecord(raw: string | null): Record<string, string> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof k === "string" && typeof v === "string" && v.trim()) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function exercisePreferenceKey(exerciseName: string): string {
  return previousPerformanceIdentity(exerciseName).trim().toLowerCase();
}

export function readSetupNotesSnapshot(): string {
  return readWorkoutStorage(EXERCISE_SETUP_NOTES_KEY) ?? "{}";
}

export function getExerciseSetupNoteFromRaw(raw: string | null, exerciseName: string): string {
  const map = parseStringRecord(raw);
  return map[exercisePreferenceKey(exerciseName)] ?? "";
}

export function getExerciseSetupNote(exerciseName: string): string {
  return getExerciseSetupNoteFromRaw(readWorkoutStorage(EXERCISE_SETUP_NOTES_KEY), exerciseName);
}

export function setExerciseSetupNote(exerciseName: string, note: string): boolean {
  const key = exercisePreferenceKey(exerciseName);
  const cleaned = normalizeSetupNote(note);
  const current = parseStringRecord(readWorkoutStorage(EXERCISE_SETUP_NOTES_KEY));
  if (!cleaned) {
    delete current[key];
  } else {
    current[key] = cleaned;
  }
  return writeWorkoutStorage(EXERCISE_SETUP_NOTES_KEY, Object.keys(current).length ? JSON.stringify(current) : null);
}

// ─── Last-Used Exercise Variation ────────────────────────────────────────────

export function readLastVariationsSnapshot(): string {
  return readWorkoutStorage(EXERCISE_VARIATIONS_KEY) ?? "{}";
}

export function getLastExerciseVariationFromRaw(
  raw: string | null,
  exerciseName: string,
  allowedOptions?: readonly string[]
): string {
  const map = parseStringRecord(raw);
  const stored = map[exercisePreferenceKey(exerciseName)] ?? "";
  if (!stored) return "";
  if (allowedOptions && !allowedOptions.includes(stored)) return "";
  return stored;
}

export function getLastExerciseVariation(exerciseName: string, allowedOptions?: readonly string[]): string {
  return getLastExerciseVariationFromRaw(readWorkoutStorage(EXERCISE_VARIATIONS_KEY), exerciseName, allowedOptions);
}

export function rememberLastExerciseVariation(exerciseName: string, variation: string): boolean {
  const trimmed = variation.trim();
  if (!trimmed) return false;
  const key = exercisePreferenceKey(exerciseName);
  const current = parseStringRecord(readWorkoutStorage(EXERCISE_VARIATIONS_KEY));
  if (current[key] === trimmed) return true;
  current[key] = trimmed;
  return writeWorkoutStorage(EXERCISE_VARIATIONS_KEY, JSON.stringify(current));
}

// ─── Remaining Session Time Estimator ────────────────────────────────────────

export type PacingExercise = {
  exerciseName: string;
  sets: number;
  restSeconds: number | null;
  supersetGroup: string | null;
  exerciseType: string;
  cues?: string | null;
  optional?: boolean;
};

export type PacingTarget = {
  exerciseName: string;
  setNumber: number;
};

export function estimateRemainingSessionMinutes({
  exercises,
  remainingTargets,
  secondsPerSet = 45,
  defaultRestSeconds = 90,
}: {
  exercises: readonly PacingExercise[];
  remainingTargets: readonly PacingTarget[];
  secondsPerSet?: number;
  defaultRestSeconds?: number;
}): { remainingMinutes: number; remainingSets: number; totalSeconds: number } {
  if (remainingTargets.length === 0) {
    return { remainingMinutes: 0, remainingSets: 0, totalSeconds: 0 };
  }

  const byName = new Map(exercises.map((ex) => [ex.exerciseName, ex]));
  let totalSeconds = 0;

  for (let i = 0; i < remainingTargets.length; i++) {
    const target = remainingTargets[i];
    const ex = byName.get(target.exerciseName);
    if (!ex) {
      totalSeconds += secondsPerSet + (i < remainingTargets.length - 1 ? defaultRestSeconds : 0);
      continue;
    }

    if (isContinuousTrainingExercise(ex.exerciseName)) {
      totalSeconds += 300; // ~5 min continuous flow
      continue;
    }

    totalSeconds += secondsPerSet;

    // No rest needed after the final set of the session
    const next = remainingTargets[i + 1];
    if (!next) continue;

    const nextEx = byName.get(next.exerciseName);
    const sameSupersetRound =
      Boolean(ex.supersetGroup) &&
      ex.supersetGroup === nextEx?.supersetGroup &&
      next.setNumber === target.setNumber &&
      ex.restSeconds === 0;

    if (sameSupersetRound) {
      // Transitioning directly to superset partner (~10s switch)
      totalSeconds += 10;
    } else {
      const rest = ex.restSeconds != null && ex.restSeconds > 0 ? ex.restSeconds : defaultRestSeconds;
      totalSeconds += rest;
    }
  }

  return {
    remainingMinutes: Math.max(1, Math.round(totalSeconds / 60)),
    remainingSets: remainingTargets.length,
    totalSeconds,
  };
}

export function formatSessionPacing(elapsedMinutes: number, remainingMinutes: number, isComplete: boolean): string {
  const safeElapsed = Math.max(0, Math.round(elapsedMinutes));
  if (isComplete || remainingMinutes <= 0) {
    return `${safeElapsed}m elapsed · Complete`;
  }
  return `${safeElapsed}m elapsed · ~${remainingMinutes}m left`;
}

// ─── "Do Later" (Machine Busy) Deferral & Next Unfinished ────────────────────

export function deferredExercisesStorageKey(sessionId: string): string {
  return `athanor:deferred:${encodeURIComponent(sessionId)}`;
}

export function parseDeferredExercises(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter((item): item is string => typeof item === "string" && item.trim().length > 0))];
  } catch {
    return [];
  }
}

export function deferExerciseName(deferred: readonly string[], exerciseName: string): string[] {
  if (deferred.includes(exerciseName)) return [...deferred];
  return [...deferred, exerciseName];
}

export function undeferExerciseName(deferred: readonly string[], exerciseName: string): string[] {
  return deferred.filter((name) => name !== exerciseName);
}

/**
 * Selects the next unfinished target while respecting deferred ("Do later") exercises.
 * - Prefers unfinished targets from non-deferred exercises appearing after `currentExerciseName`,
 *   wrapping around to earlier non-deferred unfinished exercises.
 * - Falls back to unfinished deferred exercises (preferring a different one when `skipCurrentExercise` is true).
 */
export function selectNextUnfinishedTarget({
  targets,
  isSaved,
  currentExerciseName,
  deferredExercises,
  skipCurrentExercise = false,
}: {
  targets: readonly PacingTarget[];
  isSaved: (target: PacingTarget) => boolean;
  currentExerciseName: string | null;
  deferredExercises: readonly string[];
  skipCurrentExercise?: boolean;
}): PacingTarget | null {
  const unfinished = targets.filter((t) => !isSaved(t));
  if (unfinished.length === 0) return null;

  const deferredSet = new Set(deferredExercises);
  const candidates = skipCurrentExercise
    ? unfinished.filter((t) => t.exerciseName !== currentExerciseName)
    : unfinished;

  if (candidates.length === 0) return unfinished[0];

  const nonDeferred = candidates.filter((t) => !deferredSet.has(t.exerciseName));

  // Find ordered index of currentExerciseName within targets to advance forward smoothly
  const exerciseOrder: string[] = [];
  for (const t of targets) {
    if (!exerciseOrder.includes(t.exerciseName)) exerciseOrder.push(t.exerciseName);
  }
  const currentPos = currentExerciseName ? exerciseOrder.indexOf(currentExerciseName) : -1;

  const pickForward = (pool: PacingTarget[]) => {
    if (pool.length === 0) return null;
    if (currentPos < 0) return pool[0];
    const after = pool.find((t) => exerciseOrder.indexOf(t.exerciseName) > currentPos);
    return after ?? pool[0];
  };

  return pickForward(nonDeferred) ?? pickForward(candidates) ?? unfinished[0];
}

// ─── Post-Workout Completion Summary ─────────────────────────────────────────

export type SessionCompletionSummary = {
  sessionName: string;
  durationMinutes: number;
  mandatoryCompleted: number;
  mandatoryPlanned: number;
  optionalCompleted: number;
  flowsCompleted: number;
  totalVolumeKg: number;
  previousVolumeKg: number | null;
  volumeDeltaKg: number | null;
  volumeDeltaPercent: number | null;
  prHighlights: Array<{ exerciseName: string; bestSetLabel: string }>;
};

export function buildSessionCompletionSummary({
  sessionName,
  startTime,
  endTimeMs = Date.now(),
  exercises,
  loggedSets,
  previousSets,
}: {
  sessionName: string;
  startTime: string;
  endTimeMs?: number;
  exercises: readonly PacingExercise[];
  loggedSets: ReadonlyArray<SavedEntry & { exerciseName: string; setNumber: number }>;
  previousSets: ReadonlyArray<{
    exerciseName: string;
    setNumber: number;
    weightUsed: number | null;
    repsCompleted: number | null;
    duration?: number | null;
  }>;
}): SessionCompletionSummary {
  const startMs = new Date(startTime).getTime();
  const durationMinutes = Number.isFinite(startMs) ? Math.max(1, Math.round((endTimeMs - startMs) / 60000)) : 1;

  const mandatoryPlanned = exercises
    .filter((ex) => !isOptionalPlanExercise(ex) && !isContinuousTrainingExercise(ex.exerciseName))
    .reduce((sum, ex) => sum + (ex.exerciseType === "FINISHER" ? 1 : ex.sets), 0);

  const byName = new Map(exercises.map((ex) => [ex.exerciseName, ex]));
  let mandatoryCompleted = 0;
  let optionalCompleted = 0;
  let flowsCompleted = 0;
  let totalVolumeKg = 0;

  for (const set of loggedSets) {
    if (isContinuousTrainingExercise(set.exerciseName)) {
      flowsCompleted += 1;
      continue;
    }
    const ex = byName.get(set.exerciseName);
    if (ex && isOptionalPlanExercise(ex)) {
      optionalCompleted += 1;
    } else {
      mandatoryCompleted += 1;
    }
    totalVolumeKg += calculateSetVolume(set.weightUsed, set.repsCompleted, "kg");
  }
  totalVolumeKg = Math.round(totalVolumeKg);

  // Compare volume against previous matching session sets (only for exercises present in this session)
  const sessionIdentities = new Set(exercises.map((ex) => previousPerformanceIdentity(ex.exerciseName)));
  const relevantPrevious = previousSets.filter(
    (s) =>
      !isContinuousTrainingExercise(s.exerciseName) &&
      sessionIdentities.has(previousPerformanceIdentity(s.exerciseName))
  );
  const previousVolumeKg =
    relevantPrevious.length > 0
      ? Math.round(
          relevantPrevious.reduce((sum, s) => sum + calculateSetVolume(s.weightUsed, s.repsCompleted, "kg"), 0)
        )
      : null;

  const volumeDeltaKg = previousVolumeKg != null && previousVolumeKg > 0 ? totalVolumeKg - previousVolumeKg : null;
  const volumeDeltaPercent =
    previousVolumeKg != null && previousVolumeKg > 0 && volumeDeltaKg != null
      ? Math.round((volumeDeltaKg / previousVolumeKg) * 100)
      : null;

  // Detect PRs / progression hits per exercise
  const prHighlights: Array<{ exerciseName: string; bestSetLabel: string }> = [];
  for (const ex of exercises) {
    if (isContinuousTrainingExercise(ex.exerciseName)) continue;
    const exLogged = loggedSets.filter((s) => s.exerciseName === ex.exerciseName);
    if (exLogged.length === 0) continue;
    const id = previousPerformanceIdentity(ex.exerciseName);
    const exPrev = previousSets.filter((s) => previousPerformanceIdentity(s.exerciseName) === id);
    if (hasProgressionHitAgainstPrevious(exLogged, exPrev)) {
      const top = exLogged.reduce((best, curr) => {
        const currW = curr.weightUsed ?? 0;
        const bestW = best.weightUsed ?? 0;
        if (currW > bestW) return curr;
        if (currW === bestW && (curr.repsCompleted ?? 0) > (best.repsCompleted ?? 0)) return curr;
        return best;
      }, exLogged[0]);
      const label =
        top.repsCompleted != null
          ? `${top.weightUsed ?? 0} kg × ${top.repsCompleted}`
          : top.duration != null
            ? `${top.weightUsed ?? 0} kg × ${top.duration}s`
            : `${top.weightUsed ?? 0} kg`;
      prHighlights.push({ exerciseName: ex.exerciseName, bestSetLabel: label });
    }
  }

  return {
    sessionName,
    durationMinutes,
    mandatoryCompleted,
    mandatoryPlanned,
    optionalCompleted,
    flowsCompleted,
    totalVolumeKg,
    previousVolumeKg,
    volumeDeltaKg,
    volumeDeltaPercent,
    prHighlights,
  };
}
