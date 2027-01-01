import {
  DEFAULT_WORKOUT_PLAN,
  isOptionalPlanExercise,
  type DefaultPlanExercise,
  type DefaultWorkoutDay,
} from "@/lib/default-workout-plan";
import { DAY_NAMES, getPlanDayForDate } from "@/lib/plan-preview";
import { SUNDAY_DEC_27_2026_DATE } from "@/lib/one-off-workout-plans";
import { classifyMuscleGroup } from "@/lib/training-analytics";
import { isAtHomePrimerExerciseName, isContinuousTrainingExercise, isLoggableTrainingExercise } from "@/lib/training-session";
import { previousPerformanceAliases, previousPerformanceIdentity } from "@/lib/workout-prescription";
import type { SessionExercise } from "@/lib/workout-session-exercises";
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

export type CatchUpMissedDaySummary = {
  dayOfWeek: number;
  dayName: string;
  shortName: string;
  date: string;
  plannedSets: number;
  loggedSets: number;
  missedSets: number;
};

export type CatchUpDaySummary = {
  dayOfWeek: number;
  dayName: string;
  shortName: string;
  date: string;
  plannedSets: number;
  loggedSets: number;
  missedSets: number;
  status: "completed" | "partial" | "missed" | "upcoming" | "rest";
};

export type WeeklyCatchUpReport = {
  weekStart: string;
  trainingWeekEnd: string;
  weekEnd: string;
  todayDate: string;
  isSaturday: boolean;
  isSunday: boolean;
  isRestDay: boolean;
  evaluatedDaysCount: number;
  totalPlannedSoFar: number;
  totalLoggedWorkingSets: number;
  totalDeficitSets: number;
  deficitExercises: CatchUpDeficitExercise[];
  missedFlows: CatchUpMissedFlow[];
  dayBreakdown: CatchUpDaySummary[];
  missedDaySummaries: CatchUpMissedDaySummary[];
};

export type DatedPlanEntry = {
  date: string; // YYYY-MM-DD
  dayOfWeek: number;
  planDay: DefaultWorkoutDay | null;
};

export type CurrentWeekDayStatus = {
  dayOfWeek: number;
  dayName: string;
  shortName: string;
  date: string;
  plannedSets: number;
  loggedSets: number;
  missedSets: number;
  status: "complete" | "partial" | "missed" | "upcoming" | "rest";
};

export type CurrentWeekMissedSetsReport = {
  weekStart: string;
  trainingWeekEnd: string;
  weekEnd: string;
  todayDate: string;
  isSaturday: boolean;
  isSunday: boolean;
  isRestDay: boolean;
  monToSatDays: CurrentWeekDayStatus[];
  sundayRestDay: CurrentWeekDayStatus;
  dayBreakdown: CurrentWeekDayStatus[];
  missedDaySummaries: CatchUpMissedDaySummary[];
  totalPlannedSoFar: number;
  totalLoggedWorkingSets: number;
  totalMissedSets: number;
  missedExercises: CatchUpDeficitExercise[];
  missedFlows: CatchUpMissedFlow[];
};

export type CurrentWeekMissedSetsOptions = {
  includeTodayUncompleted?: boolean;
};

export type ActiveSessionCatchUpMerge = {
  mergedExercises: SessionExercise[];
  extraSetsByExercise: Record<string, number>;
  appendedExercises: WorkoutTemplateExercise[];
  addedSetCount: number;
  combinedCount: number;
  appendedCount: number;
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

function countCreditedMandatorySetsForDay(
  loggableExercises: readonly DefaultPlanExercise[],
  dateIdentityCounts: ReadonlyMap<string, number> | undefined
): number {
  if (!dateIdentityCounts || dateIdentityCounts.size === 0) return 0;

  const dayMandatoryByIdentity = new Map<string, { plannedSets: number; aliases: Set<string> }>();
  for (const ex of loggableExercises) {
    if (isContinuousTrainingExercise(ex.exerciseName) || isOptionalPlanExercise(ex)) continue;
    const identity = previousPerformanceIdentity(ex.exerciseName);
    const bucket = dayMandatoryByIdentity.get(identity) ?? {
      plannedSets: 0,
      aliases: new Set<string>(),
    };
    bucket.plannedSets += ex.sets;
    for (const alias of previousPerformanceAliases(ex.exerciseName)) {
      bucket.aliases.add(alias);
    }
    dayMandatoryByIdentity.set(identity, bucket);
  }

  const available = new Map(dateIdentityCounts);
  let credited = 0;
  for (const bucket of dayMandatoryByIdentity.values()) {
    let matched = 0;
    for (const alias of bucket.aliases) {
      const avail = available.get(alias) ?? 0;
      if (avail <= 0) continue;
      const take = Math.min(avail, bucket.plannedSets - matched);
      matched += take;
      available.set(alias, avail - take);
      if (matched >= bucket.plannedSets) break;
    }
    credited += matched;
  }
  return credited;
}

function computeWeeklyCatchUpInternal({
  todayDate,
  completedSessions,
  planDays = DEFAULT_WORKOUT_PLAN,
  datedPlanByDate,
  includeTodayUncompleted = false,
}: {
  todayDate: string;
  completedSessions: readonly CatchUpSessionInput[];
  planDays?: readonly DefaultWorkoutDay[];
  datedPlanByDate?: ReadonlyMap<string, DefaultWorkoutDay | null>;
  includeTodayUncompleted?: boolean;
}): WeeklyCatchUpReport {
  const weekStart = mondayWeekStartUtc(todayDate);
  const trainingWeekEnd = addDaysUtc(weekStart, 5); // Saturday
  const weekEnd = addDaysUtc(weekStart, 6); // Sunday
  const todayDow = getDayOfWeekUtc(todayDate);
  const isSaturday = todayDow === 6;
  const isSunday = todayDow === 0;

  const weekCompleted = completedSessions.filter(
    (s) => s.completed && s.trainingDate >= weekStart && s.trainingDate <= weekEnd
  );

  // Track which dates already have a completed programmed session (free catch-up
  // sessions logged earlier in the day must not mark today's scheduled workout missed).
  const completedPlanDates = new Set<string>();
  const completedDaysOfWeek = new Set<number>();
  for (const session of weekCompleted) {
    const meta = parseWorkoutSessionMeta(session.notes);
    const dow = meta?.dayOfWeek ?? session.workoutPlan?.dayOfWeek;
    if (dow != null) completedDaysOfWeek.add(dow);
    const isUnboundFreeOrTemplate =
      (meta?.source === "free" || meta?.source === "template") && session.workoutPlan == null && dow == null;
    if (!isUnboundFreeOrTemplate) {
      completedPlanDates.add(session.trainingDate);
    }
  }

  // Credit logged working sets across the week by canonical identity, resolving swaps back to original planned names
  const loggedSetsByIdentity = new Map<string, number>();
  const loggedFlowsByIdentity = new Set<string>();
  const loggedSetsByDate = new Map<string, number>();
  const loggedSetsByDateAndIdentity = new Map<string, Map<string, number>>();

  for (const session of weekCompleted) {
    const meta = parseWorkoutSessionMeta(session.notes);
    // Reverse map: swappedExerciseName -> originalExerciseName
    const reverseSwaps = new Map<string, string>();
    for (const swap of meta?.swaps ?? []) {
      reverseSwaps.set(previousPerformanceIdentity(swap.swappedExerciseName), swap.originalExerciseName);
    }

    let dateCount = loggedSetsByDate.get(session.trainingDate) ?? 0;
    const dateIdentityMap = loggedSetsByDateAndIdentity.get(session.trainingDate) ?? new Map<string, number>();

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
      dateIdentityMap.set(identity, (dateIdentityMap.get(identity) ?? 0) + 1);
      dateCount += 1;
    }
    loggedSetsByDate.set(session.trainingDate, dateCount);
    loggedSetsByDateAndIdentity.set(session.trainingDate, dateIdentityMap);
  }

  // Aggregate planned mandatory exercises across evaluated Mon–Sun days
  const plannedByIdentity = new Map<
    string,
    {
      exercise: DefaultPlanExercise;
      plannedSets: number;
      aliases: Set<string>;
      sourceDays: Set<string>;
      deficitSourceDays: Set<string>;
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
  const christmasWeek =
    !datedPlanByDate && weekEnd === SUNDAY_DEC_27_2026_DATE && planDays === DEFAULT_WORKOUT_PLAN;
  let evaluatedDaysCount = 0;
  let totalPlannedSoFar = 0;

  for (let offset = 0; offset <= 6; offset++) {
    const date = addDaysUtc(weekStart, offset);
    const dayOfWeek = getDayOfWeekUtc(date); // Mon=1..Sat=6, Sun=0
    const dayName = DAY_NAMES[dayOfWeek];
    const shortName = dayName.slice(0, 3);
    const planDay = datedPlanByDate
      ? (datedPlanByDate.get(date) ?? null)
      : (planDays.find((d) => d.dayOfWeek === dayOfWeek) ?? null);

    // Show the dated schedule, but compare sets with the original weekly
    // prescription. The catch-up recovers existing work without adding a target.
    const scheduled = christmasWeek ? getPlanDayForDate(date, dayOfWeek) : planDay;
    const scheduledLoggable = scheduled ? scheduled.exercises.filter(isLoggableTrainingExercise) : [];
    const dayPlannedSets = scheduled ? mandatorySetCount(scheduledLoggable) : 0;
    const dayLoggedSets = loggedSetsByDate.get(date) ?? 0;

    const isEvaluated =
      date < todayDate ||
      (date === todayDate && (includeTodayUncompleted || completedPlanDates.has(date) || completedDaysOfWeek.has(dayOfWeek)));

    const dayCreditedMandatorySets = scheduled
      ? countCreditedMandatorySetsForDay(scheduledLoggable, loggedSetsByDateAndIdentity.get(date))
      : 0;
    const rawDayMissedSets = scheduled ? Math.max(0, dayPlannedSets - dayCreditedMandatorySets) : 0;

    let status: CatchUpDaySummary["status"];
    let missedSets: number;
    if (!scheduled) {
      status = "rest";
      missedSets = 0;
    } else if (date > todayDate) {
      status = "upcoming";
      missedSets = 0;
    } else if (date === todayDate && !isEvaluated && (dayLoggedSets === 0 || dayCreditedMandatorySets === 0)) {
      status = "upcoming";
      missedSets = 0;
    } else if (dayPlannedSets > 0 && rawDayMissedSets === 0) {
      status = "completed";
      missedSets = 0;
    } else if (dayLoggedSets > 0) {
      status = "partial";
      missedSets = isEvaluated ? rawDayMissedSets : 0;
    } else {
      status = "missed";
      missedSets = rawDayMissedSets;
    }

    dayBreakdown.push({
      dayOfWeek,
      dayName,
      shortName,
      date,
      plannedSets: dayPlannedSets,
      loggedSets: dayLoggedSets,
      missedSets,
      status,
    });

    if (!planDay || !isEvaluated) continue;

    const loggable = planDay.exercises.filter(isLoggableTrainingExercise);
    evaluatedDaysCount += 1;
    totalPlannedSoFar += scheduled === planDay ? dayPlannedSets : mandatorySetCount(loggable);

    const dateIdentityMap = loggedSetsByDateAndIdentity.get(date);
    const dayPlannedByIdentity = new Map<string, { planned: number; aliases: Set<string> }>();
    for (const exercise of loggable) {
      if (isContinuousTrainingExercise(exercise.exerciseName) || isOptionalPlanExercise(exercise)) continue;
      const id = previousPerformanceIdentity(exercise.exerciseName);
      const entry = dayPlannedByIdentity.get(id) ?? { planned: 0, aliases: new Set<string>() };
      entry.planned += exercise.sets;
      for (const alias of previousPerformanceAliases(exercise.exerciseName)) entry.aliases.add(alias);
      dayPlannedByIdentity.set(id, entry);
    }

    for (const exercise of loggable) {
      const identity = previousPerformanceIdentity(exercise.exerciseName);

      if (isContinuousTrainingExercise(exercise.exerciseName)) {
        const flowBucket = plannedFlowsByIdentity.get(identity) ?? {
          exercise,
          sourceDays: new Set<string>(),
        };
        flowBucket.sourceDays.add(shortName);
        plannedFlowsByIdentity.set(identity, flowBucket);
        continue;
      }

      // Exclude unlogged optional exercises from mandatory catch-up volume
      if (isOptionalPlanExercise(exercise)) continue;

      const bucket = plannedByIdentity.get(identity) ?? {
        exercise,
        plannedSets: 0,
        aliases: new Set<string>(),
        sourceDays: new Set<string>(),
        deficitSourceDays: new Set<string>(),
      };
      bucket.plannedSets += exercise.sets;
      for (const alias of previousPerformanceAliases(exercise.exerciseName)) {
        bucket.aliases.add(alias);
      }
      bucket.sourceDays.add(shortName);
      const dayTarget = dayPlannedByIdentity.get(identity);
      const dayLoggedForExercise = dayTarget
        ? [...dayTarget.aliases].reduce((sum, alias) => sum + (dateIdentityMap?.get(alias) ?? 0), 0)
        : 0;
      if (!dayTarget || dayLoggedForExercise < dayTarget.planned) {
        bucket.deficitSourceDays.add(shortName);
      }
      // Prefer the cleanest non-prefixed display name if available
      if (/^[A-Z]\d+\s+/.test(bucket.exercise.exerciseName) && !/^[A-Z]\d+\s+/.test(exercise.exerciseName)) {
        bucket.exercise = exercise;
      }
      plannedByIdentity.set(identity, bucket);
    }
  }

  const deficitExercises: CatchUpDeficitExercise[] = [];
  for (const [identity, bucket] of plannedByIdentity) {
    const loggedSets = [...bucket.aliases].reduce((sum, alias) => sum + (loggedSetsByIdentity.get(alias) ?? 0), 0);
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
      sourceDays: bucket.deficitSourceDays.size > 0 ? [...bucket.deficitSourceDays] : [...bucket.sourceDays],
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

  const remainingByShortDay = new Map<string, number>();
  for (const deficit of deficitExercises) {
    for (const shortDay of deficit.sourceDays) {
      remainingByShortDay.set(shortDay, (remainingByShortDay.get(shortDay) ?? 0) + deficit.remainingSets);
    }
  }

  const missedDaySummaries: CatchUpMissedDaySummary[] = dayBreakdown
    .filter((day) => day.dayOfWeek !== 0 && day.missedSets > 0)
    .flatMap(({ dayOfWeek, dayName, shortName, date, plannedSets, loggedSets, missedSets }) => {
      const remainingForDay = Math.min(missedSets, remainingByShortDay.get(shortName) ?? 0);
      if (remainingForDay <= 0) return [];
      return [
        {
          dayOfWeek,
          dayName,
          shortName,
          date,
          plannedSets,
          loggedSets,
          missedSets: remainingForDay,
        },
      ];
    });

  const totalDeficitSets = deficitExercises.reduce((sum, item) => sum + item.remainingSets, 0);
  const totalLoggedWorkingSets = [...loggedSetsByIdentity.values()].reduce((sum, n) => sum + n, 0);

  return {
    weekStart,
    trainingWeekEnd,
    weekEnd,
    todayDate,
    isSaturday,
    isSunday,
    isRestDay: dayBreakdown.find((day) => day.dayOfWeek === todayDow)?.status === "rest",
    evaluatedDaysCount,
    totalPlannedSoFar,
    totalLoggedWorkingSets,
    totalDeficitSets,
    deficitExercises,
    missedFlows,
    dayBreakdown,
    missedDaySummaries,
  };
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
  return computeWeeklyCatchUpInternal({
    todayDate,
    completedSessions,
    planDays,
    includeTodayUncompleted,
  });
}

function isDatedPlanEntries(
  plans: readonly DefaultWorkoutDay[] | readonly DatedPlanEntry[]
): plans is readonly DatedPlanEntry[] {
  return plans.length > 0 && "date" in plans[0];
}

/**
 * Pure, deterministic Mon–Sat training week + Sunday rest evaluator anchored
 * to the account-local YYYY-MM-DD `todayLocal`.
 */
export function getCurrentWeekMissedSets(
  datedPlans: readonly DefaultWorkoutDay[] | readonly DatedPlanEntry[] | null | undefined,
  loggedSessions: readonly CatchUpSessionInput[],
  todayLocal: string,
  options?: CurrentWeekMissedSetsOptions
): CurrentWeekMissedSetsReport {
  let report: WeeklyCatchUpReport;

  if (!datedPlans || datedPlans.length === 0) {
    report = computeWeeklyCatchUpInternal({
      todayDate: todayLocal,
      completedSessions: loggedSessions,
      planDays: DEFAULT_WORKOUT_PLAN,
      includeTodayUncompleted: options?.includeTodayUncompleted ?? false,
    });
  } else if (isDatedPlanEntries(datedPlans)) {
    const byDate = new Map<string, DefaultWorkoutDay | null>();
    for (const entry of datedPlans) {
      byDate.set(entry.date, entry.planDay);
    }
    report = computeWeeklyCatchUpInternal({
      todayDate: todayLocal,
      completedSessions: loggedSessions,
      datedPlanByDate: byDate,
      includeTodayUncompleted: options?.includeTodayUncompleted ?? false,
    });
  } else {
    report = computeWeeklyCatchUpInternal({
      todayDate: todayLocal,
      completedSessions: loggedSessions,
      planDays: datedPlans,
      includeTodayUncompleted: options?.includeTodayUncompleted ?? false,
    });
  }

  const dayBreakdown: CurrentWeekDayStatus[] = report.dayBreakdown.map((day) => ({
    dayOfWeek: day.dayOfWeek,
    dayName: day.dayName,
    shortName: day.shortName,
    date: day.date,
    plannedSets: day.plannedSets,
    loggedSets: day.loggedSets,
    missedSets: day.missedSets,
    status: day.status === "completed" ? "complete" : day.status,
  }));

  const monToSatDays = dayBreakdown.filter((day) => day.dayOfWeek !== 0);
  const sundayRestDay = dayBreakdown.find((day) => day.dayOfWeek === 0) ?? {
    dayOfWeek: 0,
    dayName: DAY_NAMES[0],
    shortName: DAY_NAMES[0].slice(0, 3),
    date: report.weekEnd,
    plannedSets: 0,
    loggedSets: 0,
    missedSets: 0,
    status: "rest" as const,
  };

  return {
    weekStart: report.weekStart,
    trainingWeekEnd: report.trainingWeekEnd,
    weekEnd: report.weekEnd,
    todayDate: report.todayDate,
    isSaturday: report.isSaturday,
    isSunday: report.isSunday,
    isRestDay: report.isRestDay,
    monToSatDays,
    sundayRestDay,
    dayBreakdown,
    missedDaySummaries: report.missedDaySummaries,
    totalPlannedSoFar: report.totalPlannedSoFar,
    totalLoggedWorkingSets: report.totalLoggedWorkingSets,
    totalMissedSets: report.totalDeficitSets,
    missedExercises: report.deficitExercises,
    missedFlows: report.missedFlows,
  };
}

/**
 * Purely merges missed weekly exercises into an active session's exercise list
 * without mutating any inputs: overlapping exercises combine set counts (capped
 * at 50) while distinct missed movements are appended as an extra catch-up block.
 */
export function buildCatchUpExercisesForActiveSession(
  activeExercises: ReadonlyArray<SessionExercise>,
  deficitExercises: ReadonlyArray<CatchUpDeficitExercise>,
  missedFlows: ReadonlyArray<CatchUpMissedFlow> = []
): ActiveSessionCatchUpMerge {
  const mergedExercises: SessionExercise[] = activeExercises.map((ex) => ({ ...ex }));
  const activeIndexByAlias = new Map<string, number>();

  for (let i = 0; i < mergedExercises.length; i++) {
    const ex = mergedExercises[i];
    const primary = previousPerformanceIdentity(ex.exerciseName);
    if (!activeIndexByAlias.has(primary)) activeIndexByAlias.set(primary, i);
    for (const alias of previousPerformanceAliases(ex.exerciseName)) {
      if (!activeIndexByAlias.has(alias)) activeIndexByAlias.set(alias, i);
    }
  }

  const extraSetsByExercise: Record<string, number> = {};
  const appendedExercises: WorkoutTemplateExercise[] = [];
  const appendedIndexByAlias = new Map<string, { mergedIdx: number; templateIdx: number }>();

  let addedSetCount = 0;
  let combinedCount = 0;
  let appendedCount = 0;

  for (const item of deficitExercises) {
    const setsToAdd = Math.max(0, Math.trunc(item.remainingSets));
    if (setsToAdd <= 0 || isAtHomePrimerExerciseName(item.exerciseName)) continue;

    const itemAliases = new Set<string>([
      item.canonicalName,
      previousPerformanceIdentity(item.exerciseName),
      ...previousPerformanceAliases(item.exerciseName),
    ]);

    let activeMatchIdx: number | undefined;
    for (const alias of itemAliases) {
      const idx = activeIndexByAlias.get(alias);
      if (idx !== undefined) {
        activeMatchIdx = idx;
        break;
      }
    }

    if (activeMatchIdx !== undefined) {
      const target = mergedExercises[activeMatchIdx];
      const nextSets = Math.min(50, target.sets + setsToAdd);
      const delta = nextSets - target.sets;
      if (delta > 0) {
        mergedExercises[activeMatchIdx] = { ...target, sets: nextSets };
        extraSetsByExercise[target.exerciseName] = (extraSetsByExercise[target.exerciseName] ?? 0) + delta;
        addedSetCount += delta;
        combinedCount += 1;
      }
      continue;
    }

    let appendedMatch: { mergedIdx: number; templateIdx: number } | undefined;
    for (const alias of itemAliases) {
      const found = appendedIndexByAlias.get(alias);
      if (found) {
        appendedMatch = found;
        break;
      }
    }

    if (appendedMatch) {
      const existingMerged = mergedExercises[appendedMatch.mergedIdx];
      const existingTemplate = appendedExercises[appendedMatch.templateIdx];
      const nextSets = Math.min(20, existingTemplate.sets + setsToAdd);
      const delta = nextSets - existingTemplate.sets;
      if (delta > 0) {
        mergedExercises[appendedMatch.mergedIdx] = { ...existingMerged, sets: Math.min(50, existingMerged.sets + delta) };
        appendedExercises[appendedMatch.templateIdx] = { ...existingTemplate, sets: nextSets };
        addedSetCount += delta;
      }
      continue;
    }

    const clampedSets = Math.min(20, Math.max(1, setsToAdd));
    const restSeconds = Math.min(600, Math.max(0, Math.trunc(item.restSeconds > 0 ? item.restSeconds : 60)));
    const sourcePrefix = item.sourceDays.length > 0 ? `Catch-up (${item.sourceDays.join(", ")})` : "Catch-up";
    const cuesText = item.cues?.trim()
      ? `${sourcePrefix}. ${item.cues.trim()}`.slice(0, 1900)
      : sourcePrefix;

    const mergedIdx = mergedExercises.length;
    mergedExercises.push({
      id: `catchup-${item.id}`,
      exerciseName: item.exerciseName,
      sets: clampedSets,
      reps: item.reps,
      tempo: "controlled",
      restSeconds,
      targetRPE: item.targetRPE || null,
      cues: cuesText,
      supersetGroup: null,
      exerciseType: item.exerciseType || "ACCESSORY",
    });

    const templateIdx = appendedExercises.length;
    appendedExercises.push({
      exerciseId: `catchup-${item.id}`,
      name: item.exerciseName,
      muscleGroup: mapToLibraryMuscleGroup(item.muscleGroup),
      sets: clampedSets,
      reps: item.reps,
      restSeconds,
      notes: cuesText,
    });

    for (const alias of itemAliases) {
      appendedIndexByAlias.set(alias, { mergedIdx, templateIdx });
    }
    addedSetCount += clampedSets;
    appendedCount += 1;
  }

  for (const flow of missedFlows) {
    if (isAtHomePrimerExerciseName(flow.exerciseName)) continue;
    const flowAliases = previousPerformanceAliases(flow.exerciseName);
    if (flowAliases.some((alias) => activeIndexByAlias.has(alias) || appendedIndexByAlias.has(alias))) {
      continue;
    }

    const sourcePrefix = flow.sourceDays.length > 0 ? `Catch-up (${flow.sourceDays.join(", ")})` : "Catch-up";
    const cuesText = flow.cues?.trim()
      ? `${sourcePrefix}. ${flow.cues.trim()}`.slice(0, 1900)
      : `${sourcePrefix}. Optional continuous finisher.`;

    const mergedIdx = mergedExercises.length;
    mergedExercises.push({
      id: `catchup-flow-${flow.id}`,
      exerciseName: flow.exerciseName,
      sets: 1,
      reps: flow.reps,
      tempo: null,
      restSeconds: 0,
      targetRPE: null,
      cues: cuesText,
      supersetGroup: null,
      exerciseType: "TIMED",
    });

    const templateIdx = appendedExercises.length;
    appendedExercises.push({
      exerciseId: `catchup-flow-${flow.id}`,
      name: flow.exerciseName,
      muscleGroup: "Full Body",
      sets: 1,
      reps: flow.reps,
      restSeconds: 0,
      notes: cuesText,
    });

    for (const alias of flowAliases) {
      appendedIndexByAlias.set(alias, { mergedIdx, templateIdx });
    }
    addedSetCount += 1;
    appendedCount += 1;
  }

  return {
    mergedExercises,
    extraSetsByExercise,
    appendedExercises,
    addedSetCount,
    combinedCount,
    appendedCount,
  };
}

/**
 * Formats a concise plain-text bulleted checklist of missed sets (and any missed
 * timed flows) for one-tap clipboard copy.
 */
export function formatMissedSetsChecklist(
  report: WeeklyCatchUpReport | CurrentWeekMissedSetsReport
): string {
  const totalMissed = "totalMissedSets" in report ? report.totalMissedSets : report.totalDeficitSets;
  const exercises = "missedExercises" in report ? report.missedExercises : report.deficitExercises;
  const flows = report.missedFlows;

  if (totalMissed <= 0 && flows.length === 0) {
    return "All planned sets complete for this week.";
  }

  const lines: string[] = [];

  if (totalMissed > 0) {
    const setWord = totalMissed === 1 ? "set" : "sets";
    const daySummary = report.missedDaySummaries
      .map((day) => `${day.shortName} ${day.missedSets}`)
      .join(", ");
    lines.push(
      daySummary
        ? `Missed This Week (${totalMissed} ${setWord} · ${daySummary})`
        : `Missed This Week (${totalMissed} ${setWord})`
    );
  } else {
    const flowWord = flows.length === 1 ? "flow" : "flows";
    lines.push(`Missed This Week (${flows.length} timed ${flowWord})`);
  }

  for (const ex of exercises) {
    const leftWord = ex.remainingSets === 1 ? "set" : "sets";
    const days = ex.sourceDays.join(", ");
    lines.push(
      `- ${ex.exerciseName} — ${ex.loggedSets}/${ex.plannedSets} logged (${ex.remainingSets} ${leftWord} left${days ? ` · ${days}` : ""})`
    );
  }

  if (flows.length > 0) {
    if (exercises.length > 0) {
      lines.push("");
      lines.push("Missed Timed Flows:");
    }
    for (const flow of flows) {
      const days = flow.sourceDays.join(", ");
      lines.push(`- ${flow.exerciseName} — ${flow.reps}${days ? ` (${days})` : ""}`);
    }
  }

  return lines.join("\n");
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
