import { DEFAULT_WORKOUT_PLAN, isOptionalPlanExercise, type DefaultWorkoutDay } from "@/lib/default-workout-plan";
import { parseDate } from "@/lib/dates";
import { getOneOffWorkoutDayForDate } from "@/lib/one-off-workout-plans";
import { isContinuousTrainingExercise, isLoggableTrainingExercise } from "@/lib/training-session";

export type PlanDayStats = {
  exerciseCount: number;
  estimatedMinutes: number;
  topMovements: string[];
};

export const DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

export function getPlanDay(dayOfWeek: number): DefaultWorkoutDay | null {
  return DEFAULT_WORKOUT_PLAN.find((day) => day.dayOfWeek === dayOfWeek) ?? null;
}

export function getPlanDayForDate(dateStr: string, dayOfWeek?: number): DefaultWorkoutDay | null {
  return getOneOffWorkoutDayForDate(dateStr) ?? getPlanDay(dayOfWeek ?? parseDate(dateStr).getDay());
}

/**
 * The plan-day arm of `stepGoalSuspended`, resolved for an arbitrary date
 * rather than only today. The Sunday carry session leaves the step goal
 * suspended so walking for work and carrying don't add a target to chase.
 */
export function isStepGoalSuspendedByPlan(date: string): boolean {
  const dayOfWeek = parseDate(date).getDay();
  return dayOfWeek === 0 || getPlanDay(dayOfWeek) == null;
}

export function buildPlanDayStats(day: DefaultWorkoutDay): PlanDayStats {
  const loggable = day.exercises.filter(isLoggableTrainingExercise);
  const estimatedSeconds = loggable
    .filter((exercise) => !isOptionalPlanExercise(exercise))
    .reduce((sum, exercise) => {
      if (isContinuousTrainingExercise(exercise.exerciseName)) {
        const minutes = /^Up to (\d+) min/.exec(exercise.reps);
        return sum + (minutes ? Number(minutes[1]) * 60 : 120);
      }
      const sets = exercise.exerciseType === "FINISHER" ? 1 : exercise.sets;
      const timedSeconds = /^(\d+) sec$/.exec(exercise.reps);
      const workSeconds = timedSeconds ? Number(timedSeconds[1]) : / per (arm|leg|side)$/.test(exercise.reps) ? 75 : 45;
      return sum + sets * (workSeconds + exercise.restSeconds);
    }, 0);
  const rampUpMinutes = day.dayOfWeek === 1 || day.dayOfWeek === 3 ? 5 : 0;
  const estimatedMinutes = Math.max(5, Math.round((estimatedSeconds / 60 + rampUpMinutes) / 5) * 5);
  const topMovements = loggable
    .slice(0, 3)
    .map((exercise) => exercise.exerciseName.replace(/^[A-Z]\d*\s+/, ""));

  return {
    exerciseCount: loggable.length,
    estimatedMinutes,
    topMovements,
  };
}

export function findNextTrainingDay(fromDayOfWeek: number): {
  day: DefaultWorkoutDay;
  dayOfWeek: number;
  isTomorrow: boolean;
} | null {
  for (let offset = 1; offset <= 7; offset += 1) {
    const dayOfWeek = (fromDayOfWeek + offset) % 7;
    const day = getPlanDay(dayOfWeek);
    if (day) {
      return { day, dayOfWeek, isTomorrow: offset === 1 };
    }
  }
  return null;
}
