import type { MuscleGroup, WorkoutTemplateExercise } from "@/lib/exercise-library";
import type { SessionExerciseSwap, SessionSkippedExercise } from "@/lib/workout-flexibility";
import { WORKOUT_LOAD_UNIT, type WorkoutLoadUnit } from "@/lib/units";

export type WorkoutSessionMeta = {
  label: string;
  source: "plan" | "template" | "free";
  exercises?: WorkoutTemplateExercise[];
  addedExercises?: WorkoutTemplateExercise[];
  loadUnit?: WorkoutLoadUnit;
  planTemplateVersion?: string;
  planContentHash?: string;
  generatedAt?: string;
  dayOfWeek?: number;
  oneOffDate?: string;
  workoutPlanId?: string;
  retainedExerciseNames?: string[];
  swaps?: SessionExerciseSwap[];
  skippedExercises?: SessionSkippedExercise[];
  extraSetsByExercise?: Record<string, number>;
};

const VALID_MUSCLE_GROUPS = new Set<string>([
  "Chest",
  "Back",
  "Legs",
  "Shoulders",
  "Arms",
  "Core",
  "Cardio",
  "Full Body",
]);

function parseAddedExercises(raw: unknown): WorkoutTemplateExercise[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const valid: WorkoutTemplateExercise[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const candidate = item as Record<string, unknown>;
    if (
      typeof candidate.name !== "string" ||
      !candidate.name.trim() ||
      candidate.name.length > 240 ||
      typeof candidate.reps !== "string" ||
      !candidate.reps.trim() ||
      candidate.reps.length > 80 ||
      typeof candidate.sets !== "number" ||
      !Number.isInteger(candidate.sets) ||
      candidate.sets < 1 ||
      candidate.sets > 50 ||
      typeof candidate.restSeconds !== "number" ||
      !Number.isInteger(candidate.restSeconds) ||
      candidate.restSeconds < 0 ||
      candidate.restSeconds > 7200
    ) {
      continue;
    }
    const name = candidate.name.trim();
    const exerciseId =
      typeof candidate.exerciseId === "string" && candidate.exerciseId.trim()
        ? candidate.exerciseId.trim().slice(0, 120)
        : name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const muscleGroup: MuscleGroup =
      typeof candidate.muscleGroup === "string" && VALID_MUSCLE_GROUPS.has(candidate.muscleGroup)
        ? (candidate.muscleGroup as MuscleGroup)
        : "Full Body";
    valid.push({
      exerciseId,
      name,
      muscleGroup,
      sets: candidate.sets,
      reps: candidate.reps.trim(),
      restSeconds: candidate.restSeconds,
      ...(typeof candidate.supersetGroup === "string" && candidate.supersetGroup.trim()
        ? { supersetGroup: candidate.supersetGroup.trim().slice(0, 20) }
        : {}),
      ...(typeof candidate.notes === "string" && candidate.notes.trim()
        ? { notes: candidate.notes.trim().slice(0, 2000) }
        : {}),
    });
  }
  return valid.length > 0 ? valid : undefined;
}

export function serializeWorkoutSessionMeta(meta: WorkoutSessionMeta) {
  return JSON.stringify(meta);
}

export function parseWorkoutSessionMeta(notes: string | null | undefined): WorkoutSessionMeta | null {
  if (!notes) {
    return null;
  }

  try {
    const parsed = JSON.parse(notes) as WorkoutSessionMeta;
    if (!parsed?.label || !parsed?.source) {
      return null;
    }

    return {
      ...parsed,
      addedExercises: parseAddedExercises(parsed.addedExercises),
      loadUnit: parsed.loadUnit === WORKOUT_LOAD_UNIT ? WORKOUT_LOAD_UNIT : parsed.loadUnit === "lb" ? "lb" : undefined,
      planTemplateVersion:
        typeof parsed.planTemplateVersion === "string" ? parsed.planTemplateVersion : undefined,
      planContentHash:
        typeof parsed.planContentHash === "string" ? parsed.planContentHash : undefined,
      generatedAt: typeof parsed.generatedAt === "string" ? parsed.generatedAt : undefined,
      dayOfWeek: typeof parsed.dayOfWeek === "number" ? parsed.dayOfWeek : undefined,
      oneOffDate: typeof parsed.oneOffDate === "string" ? parsed.oneOffDate : undefined,
      workoutPlanId: typeof parsed.workoutPlanId === "string" ? parsed.workoutPlanId : undefined,
    };
  } catch {
    return null;
  }
}

export function getWorkoutSessionLoadUnit(notes: string | null | undefined): WorkoutLoadUnit {
  const meta = parseWorkoutSessionMeta(notes);
  return meta?.loadUnit === WORKOUT_LOAD_UNIT ? WORKOUT_LOAD_UNIT : "lb";
}
