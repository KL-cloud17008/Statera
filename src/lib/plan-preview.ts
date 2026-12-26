import { DEFAULT_WORKOUT_PLAN, isOptionalPlanExercise, type DefaultWorkoutDay } from "@/lib/default-workout-plan";
import { addDaysToDateString, parseDate } from "@/lib/dates";
import { CHRISTMAS_CATCH_UP_NAME, getOneOffWorkoutDayForDate, isOneOffRestDate } from "@/lib/one-off-workout-plans";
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
  if (isOneOffRestDate(dateStr)) return null;
  return getOneOffWorkoutDayForDate(dateStr) ?? getPlanDay(dayOfWeek ?? parseDate(dateStr).getDay());
}

/**
 * The plan-day arm of `stepGoalSuspended`, resolved for an arbitrary date
 * rather than only today. Rest & Recovery days (no programmed strength plan)
 * suspend the step goal so recovery days never chase extra steps.
 */
export function isStepGoalSuspendedByPlan(date: string): boolean {
  return getPlanDayForDate(date) == null;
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
    // Includes the cable ramp, equipment setup and changes between stations.
    estimatedMinutes: day.sessionName === CHRISTMAS_CATCH_UP_NAME ? 52 : estimatedMinutes,
    topMovements,
  };
}

export function findNextTrainingDay(fromDayOfWeek: number, fromDate?: string): {
  day: DefaultWorkoutDay;
  dayOfWeek: number;
  isTomorrow: boolean;
} | null {
  for (let offset = 1; offset <= 7; offset += 1) {
    const dayOfWeek = (fromDayOfWeek + offset) % 7;
    const day = fromDate ? getPlanDayForDate(addDaysToDateString(fromDate, offset), dayOfWeek) : getPlanDay(dayOfWeek);
    if (day) {
      return { day, dayOfWeek, isTomorrow: offset === 1 };
    }
  }
  return null;
}
