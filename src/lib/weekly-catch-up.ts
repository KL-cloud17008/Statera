import {
  DEFAULT_WORKOUT_PLAN,
  isOptionalPlanExercise,
  type DefaultPlanExercise,
  type DefaultWorkoutDay,
} from "@/lib/default-workout-plan";
import { DAY_NAMES, getPlanDayForDate } from "@/lib/plan-preview";
import { CHRISTMAS_CATCH_UP_DATE } from "@/lib/one-off-workout-plans";
import { classifyMuscleGroup } from "@/lib/training-analytics";
import { isAtHomePrimerExerciseName, isContinuousTrainingExercise, isLoggableTrainingExercise } from "@/lib/training-session";
import { previousPerformanceAliases, previousPerformanceIdentity } from "@/lib/workout-prescription";
import { parseWorkoutSessionMeta } from "@/lib/workout-session-meta";
import type { LibraryExercise, WorkoutTemplateExercise } from "@/lib/exercise-library";

export type CatchUpSessionInput = {
  id: string;
  trainingDate: string; // YYYY-MM-DD
  completed: boolean;
  notes: string | null;
  workoutPlan?: {
    dayOfWeek: number;
    sessionName: string;
  } | null;
  sets: Array<{
    exerciseName: string;
    setNumber: number;
    weightUsed?: number | null;
    repsCompleted?: number | null;
    duration?: number | null;
  }>;
};

export type CatchUpDeficitExercise = {
  id: string;
  canonicalName: string;
  exerciseName: string;
  muscleGroup: string;
  plannedSets: number;
  loggedSets: number;
  remainingSets: number;
  reps: string;
  restSeconds: number;
  targetRPE: string;
  cues: string;
  exerciseType: string;
  sourceDays: string[];
};

export type CatchUpMissedFlow = {
  id: string;
  exerciseName: string;
  reps: string;
  cues: string;
  optional: boolean;
  sourceDays: string[];
};

export type CatchUpDaySummary = {
  dayOfWeek: number;
  dayName: string;
  date: string;
  plannedSets: number;
  loggedSets: number;
  status: "completed" | "partial" | "missed" | "upcoming" | "rest";
};

export type WeeklyCatchUpReport = {
  weekStart: string;
  weekEnd: string;
  todayDate: string;
  isSaturday: boolean;
  isRestDay: boolean;
  evaluatedDaysCount: number;
  totalPlannedSoFar: number;
  totalLoggedWorkingSets: number;
  totalDeficitSets: number;
  deficitExercises: CatchUpDeficitExercise[];
  missedFlows: CatchUpMissedFlow[];
  dayBreakdown: CatchUpDaySummary[];
};

function mondayWeekStartUtc(dateStr: string): string {
  const date = new Date(`${dateStr}T00:00:00Z`);
  const offset = (date.getUTCDay() + 6) % 7; // Mon=0..Sun=6
  date.setUTCDate(date.getUTCDate() - offset);
  return date.toISOString().slice(0, 10);
}

function addDaysUtc(dateStr: string, days: number): string {
  const date = new Date(`${dateStr}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function getDayOfWeekUtc(dateStr: string): number {
  return new Date(`${dateStr}T00:00:00Z`).getUTCDay();
}

function mapToLibraryMuscleGroup(group: string): LibraryExercise["muscleGroup"] {
  if (group === "Chest") return "Chest";
  if (group === "Back & Lats" || group === "Lower Back") return "Back";
  if (group === "Quads" || group === "Hamstrings" || group === "Glutes & Hips" || group === "Calves") return "Legs";
  if (group === "Shoulders & Rear Delts") return "Shoulders";
  if (group === "Arms & Forearms") return "Arms";
  if (group === "Core") return "Core";
  return "Full Body";
}

function priorityScore(exercise: CatchUpDeficitExercise): number {
  if (exercise.exerciseType === "WORKING") return 0;
  if (exercise.muscleGroup === "Quads" || exercise.muscleGroup === "Chest" || exercise.muscleGroup === "Back & Lats") {
    return 1;
  }
  if (exercise.muscleGroup === "Core" || exercise.muscleGroup === "Lower Back") return 3;
  return 2;
}

function mandatorySetCount(exercises: DefaultPlanExercise[]) {
  return exercises
    .filter((ex) => !isContinuousTrainingExercise(ex.exerciseName) && !isOptionalPlanExercise(ex))
    .reduce((sum, ex) => sum + ex.sets, 0);
}

/**
 * Compares the current Mon–Sun week's planned training days against completed
 * working sets (accounting for exercise variations/swaps, treating unprogrammed
 * days as Rest, excluding unlogged optional exercises, and listing missed timed
 * flows separately).
 */
export function computeWeeklyCatchUpReport({
  todayDate,
  completedSessions,
  planDays = DEFAULT_WORKOUT_PLAN,
  includeTodayUncompleted = false,
}: {
  todayDate: string;
  completedSessions: CatchUpSessionInput[];
  planDays?: readonly DefaultWorkoutDay[];
  includeTodayUncompleted?: boolean;
}): WeeklyCatchUpReport {
  const weekStart = mondayWeekStartUtc(todayDate);
  const weekEnd = addDaysUtc(weekStart, 6);
  const todayDow = getDayOfWeekUtc(todayDate);
  const isSaturday = todayDow === 6;

  const weekCompleted = completedSessions.filter(
    (s) => s.completed && s.trainingDate >= weekStart && s.trainingDate <= weekEnd
  );

  // Track which dates already have a completed session
  const completedDates = new Set(weekCompleted.map((s) => s.trainingDate));
  const completedDaysOfWeek = new Set<number>();
  for (const session of weekCompleted) {
    const meta = parseWorkoutSessionMeta(session.notes);
    const dow = meta?.dayOfWeek ?? session.workoutPlan?.dayOfWeek;
    if (dow != null) completedDaysOfWeek.add(dow);
  }

  // Credit logged working sets across the week by canonical identity, resolving swaps back to original planned names
  const loggedSetsByIdentity = new Map<string, number>();
  const loggedFlowsByIdentity = new Set<string>();
  const loggedSetsByDate = new Map<string, number>();

  for (const session of weekCompleted) {
    const meta = parseWorkoutSessionMeta(session.notes);
    // Reverse map: swappedExerciseName -> originalExerciseName
    const reverseSwaps = new Map<string, string>();
    for (const swap of meta?.swaps ?? []) {
      reverseSwaps.set(previousPerformanceIdentity(swap.swappedExerciseName), swap.originalExerciseName);
    }

    let dateCount = loggedSetsByDate.get(session.trainingDate) ?? 0;
    for (const set of session.sets) {
      if (isAtHomePrimerExerciseName(set.exerciseName)) continue;
      const rawIdentity = previousPerformanceIdentity(set.exerciseName);
      const originalName = reverseSwaps.get(rawIdentity) ?? set.exerciseName;
      const identity = previousPerformanceIdentity(originalName);

      if (isContinuousTrainingExercise(originalName) || isContinuousTrainingExercise(set.exerciseName)) {
        loggedFlowsByIdentity.add(identity);
        continue;
      }

      loggedSetsByIdentity.set(identity, (loggedSetsByIdentity.get(identity) ?? 0) + 1);
      dateCount += 1;
    }
    loggedSetsByDate.set(session.trainingDate, dateCount);
  }

  // Aggregate planned mandatory exercises across evaluated Mon–Sun days
  const plannedByIdentity = new Map<
    string,
    {
      exercise: DefaultPlanExercise;
      plannedSets: number;
      sourceDays: Set<string>;
    }
  >();

  const plannedFlowsByIdentity = new Map<
    string,
    {
      exercise: DefaultPlanExercise;
      sourceDays: Set<string>;
    }
  >();

  const dayBreakdown: CatchUpDaySummary[] = [];
  const christmasWeek = weekEnd === CHRISTMAS_CATCH_UP_DATE && planDays === DEFAULT_WORKOUT_PLAN;
  let evaluatedDaysCount = 0;
  let totalPlannedSoFar = 0;

  for (let offset = 0; offset <= 6; offset++) {
    const date = addDaysUtc(weekStart, offset);
    const dayOfWeek = getDayOfWeekUtc(date); // Mon=1..Sat=6, Sun=0
    const dayName = DAY_NAMES[dayOfWeek];
    const planDay = planDays.find((d) => d.dayOfWeek === dayOfWeek) ?? null;

    // Show the dated schedule, but compare sets with the original weekly
    // prescription. The catch-up recovers existing work without adding a target.
    const scheduled = christmasWeek ? getPlanDayForDate(date, dayOfWeek) : planDay;
    const dayPlannedSets = scheduled ? mandatorySetCount(scheduled.exercises.filter(isLoggableTrainingExercise)) : 0;
    const dayLoggedSets = loggedSetsByDate.get(date) ?? 0;

    const isEvaluated =
      date < todayDate ||
      (date === todayDate && (includeTodayUncompleted || completedDates.has(date) || completedDaysOfWeek.has(dayOfWeek)));

    let status: CatchUpDaySummary["status"];
    if (!scheduled) {
      status = "rest";
    } else if (date > todayDate) {
      status = "upcoming";
    } else if (dayLoggedSets >= dayPlannedSets && dayPlannedSets > 0) {
      status = "completed";
    } else if (dayLoggedSets > 0) {
      status = "partial";
    } else if (date === todayDate && !isEvaluated) {
      status = "upcoming";
    } else {
      status = "missed";
    }

    dayBreakdown.push({
      dayOfWeek,
      dayName,
      date,
      plannedSets: dayPlannedSets,
      loggedSets: dayLoggedSets,
      status,
    });

    if (!planDay || !isEvaluated) continue;

    const loggable = planDay.exercises.filter(isLoggableTrainingExercise);
    evaluatedDaysCount += 1;
    totalPlannedSoFar += scheduled === planDay ? dayPlannedSets : mandatorySetCount(loggable);

    for (const exercise of loggable) {
      const identity = previousPerformanceIdentity(exercise.exerciseName);

      if (isContinuousTrainingExercise(exercise.exerciseName)) {
        const flowBucket = plannedFlowsByIdentity.get(identity) ?? {
          exercise,
          sourceDays: new Set<string>(),
        };
        flowBucket.sourceDays.add(dayName.slice(0, 3));
        plannedFlowsByIdentity.set(identity, flowBucket);
        continue;
      }

      // Exclude unlogged optional exercises from mandatory catch-up volume
      if (isOptionalPlanExercise(exercise)) continue;

      const bucket = plannedByIdentity.get(identity) ?? {
        exercise,
        plannedSets: 0,
        sourceDays: new Set<string>(),
      };
      bucket.plannedSets += exercise.sets;
      bucket.sourceDays.add(dayName.slice(0, 3));
      // Prefer the cleanest non-prefixed display name if available
      if (/^[A-Z]\d+\s+/.test(bucket.exercise.exerciseName) && !/^[A-Z]\d+\s+/.test(exercise.exerciseName)) {
        bucket.exercise = exercise;
      }
      plannedByIdentity.set(identity, bucket);
    }
  }

  const deficitExercises: CatchUpDeficitExercise[] = [];
  for (const [identity, bucket] of plannedByIdentity) {
    const aliases = previousPerformanceAliases(bucket.exercise.exerciseName);
    const loggedSets = aliases.reduce((sum, alias) => sum + (loggedSetsByIdentity.get(alias) ?? 0), 0);
    const remainingSets = Math.max(0, bucket.plannedSets - loggedSets);
    if (remainingSets <= 0) continue;

    deficitExercises.push({
      id: identity.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      canonicalName: identity,
      exerciseName: bucket.exercise.exerciseName,
      muscleGroup: classifyMuscleGroup(bucket.exercise.exerciseName),
      plannedSets: bucket.plannedSets,
      loggedSets,
      remainingSets,
      reps: bucket.exercise.reps,
      restSeconds: bucket.exercise.restSeconds > 0 ? bucket.exercise.restSeconds : 60,
      targetRPE: bucket.exercise.targetRPE,
      cues: bucket.exercise.cues,
      exerciseType: bucket.exercise.exerciseType,
      sourceDays: [...bucket.sourceDays],
    });
  }

  deficitExercises.sort((a, b) => priorityScore(a) - priorityScore(b) || b.remainingSets - a.remainingSets);

  const missedFlows: CatchUpMissedFlow[] = [];
  for (const [identity, bucket] of plannedFlowsByIdentity) {
    if (loggedFlowsByIdentity.has(identity)) continue;
    missedFlows.push({
      id: identity.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      exerciseName: bucket.exercise.exerciseName,
      reps: bucket.exercise.reps,
      cues: bucket.exercise.cues,
      optional: isOptionalPlanExercise(bucket.exercise),
      sourceDays: [...bucket.sourceDays],
    });
  }

  const totalDeficitSets = deficitExercises.reduce((sum, item) => sum + item.remainingSets, 0);
  const totalLoggedWorkingSets = [...loggedSetsByIdentity.values()].reduce((sum, n) => sum + n, 0);

  return {
    weekStart,
    weekEnd,
    todayDate,
    isSaturday,
    isRestDay: dayBreakdown.find((day) => day.dayOfWeek === todayDow)?.status === "rest",
    evaluatedDaysCount,
    totalPlannedSoFar,
    totalLoggedWorkingSets,
    totalDeficitSets,
    deficitExercises,
    missedFlows,
    dayBreakdown,
  };
}

export function buildCatchUpWorkoutExercises(
  selectedDeficits: Array<{
    id: string;
    exerciseName: string;
    muscleGroup: string;
    sets: number;
    reps: string;
    restSeconds: number;
    cues?: string;
    sourceDays?: string[];
  }>,
  selectedFlows: Array<{
    id: string;
    exerciseName: string;
    reps: string;
    cues?: string;
  }> = []
): WorkoutTemplateExercise[] {
  const working: WorkoutTemplateExercise[] = selectedDeficits
    .filter((item) => item.sets > 0)
    .map((item) => ({
      exerciseId: `catchup-${item.id}`,
      name: item.exerciseName,
      muscleGroup: mapToLibraryMuscleGroup(item.muscleGroup),
      sets: Math.min(20, Math.max(1, Math.trunc(item.sets))),
      reps: item.reps,
      restSeconds: Math.min(600, Math.max(0, Math.trunc(item.restSeconds))),
      notes: item.sourceDays?.length
        ? `Weekly catch-up (${item.sourceDays.join(", ")}). ${item.cues ?? ""}`.trim().slice(0, 1900)
        : (item.cues ?? "").slice(0, 1900) || undefined,
    }));

  const flows: WorkoutTemplateExercise[] = selectedFlows.map((flow) => ({
    exerciseId: `catchup-flow-${flow.id}`,
    name: flow.exerciseName,
    muscleGroup: "Full Body",
    sets: 1,
    reps: flow.reps,
    restSeconds: 0,
    notes: (flow.cues ?? "Optional continuous finisher catch-up.").slice(0, 1900),
  }));

  return [...working, ...flows];
}

/**
 * Extracts up to `maxChips` concise muscle-focus labels for a day's exercise list
 * (used on Today's Protocol hero cards).
 */
export function getProtocolMuscleChips(
  exercises: Array<{ exerciseName: string; optional?: boolean; cues?: string | null }>,
  maxChips = 4
): string[] {
  const counts = new Map<string, number>();
  for (const ex of exercises) {
    if (isContinuousTrainingExercise(ex.exerciseName) || isOptionalPlanExercise(ex)) continue;
    const group = classifyMuscleGroup(ex.exerciseName);
    if (group === "Accessories") continue;
    counts.set(group, (counts.get(group) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxChips)
    .map(([group]) => group);
}
