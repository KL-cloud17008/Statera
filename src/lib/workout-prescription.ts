import { isContinuousTrainingExercise } from "@/lib/training-session";

type Prescription = { exerciseName: string; sets: number; cues?: string | null };

/** Only the revised working curl slots have a voluntary final target set. */
export function getIntroductorySets(exercise: Prescription) {
  if (exercise.cues?.includes("Introduction:")) {
    if (exercise.exerciseName === "E1 Seated Leg Curl — Working Sets") return 2;
    if (exercise.exerciseName === "C2 Seated Leg Curl") return 3;
  }
  return exercise.sets;
}

export function formatSetPrescription(exercise: Prescription) {
  const intro = getIntroductorySets(exercise);
  return intro < exercise.sets ? `${intro} intro / ${exercise.sets} target` : String(exercise.sets);
}

export function formatExerciseDose(exercise: Prescription & { reps: string }, separator = " × ") {
  return isContinuousTrainingExercise(exercise.exerciseName)
    ? exercise.reps
    : `${formatSetPrescription(exercise)}${separator}${exercise.reps}`;
}

/** History display only: never use this to reassign saved sets or drafts. */
export function previousPerformanceIdentity(name: string) {
  return name.replace(/^[A-Z]\d+\s+/, "")
    .replace(/^Leg Extension$/, "Seated Leg Extension")
    .replace(/^Lying Leg Curl — Easy Primer$/, "Lying Leg Curl")
    .replace(/^Pendulum Squat\s*\/\s*Goblet Squat$/i, "Pendulum Squat");
}

/**
 * Returns canonical performance identities that can satisfy historical lookback
 * for an exercise (e.g. `Pendulum Squat / Goblet Squat` looks back across prior
 * Pendulum Squat logs first and falls back to prior Goblet Squat logs).
 */
export function previousPerformanceAliases(name: string): string[] {
  const primary = previousPerformanceIdentity(name);
  const stripped = name.trim().replace(/^[A-Z]\d+\s+/i, "").toLowerCase();
  if (stripped === "pendulum squat / goblet squat") {
    return [primary, "Goblet Squat"];
  }
  return [primary];
}
