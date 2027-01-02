import {
  DEFAULT_WORKOUT_PLAN,
  isBackPainGatedExercise,
  isFootPainGatedExercise,
  isOptionalPlanExercise,
  isSaturdayPumpFromLegacySunday,
} from "@/lib/default-workout-plan";
import { DAY_NAMES } from "@/lib/plan-preview";
import { isAtHomePrimerExerciseName, isContinuousTrainingExercise, isLoggableTrainingExercise } from "@/lib/training-session";
import { workoutLoadToKg } from "@/lib/units";
import { estimateOneRepMax } from "@/lib/workout-intelligence";
import { previousPerformanceAliases, previousPerformanceIdentity } from "@/lib/workout-prescription";
import { getWorkoutSessionLoadUnit, parseWorkoutSessionMeta } from "@/lib/workout-session-meta";
import { calculateSetVolume } from "@/lib/workout-stats";

export type AnalyticsSessionInput = {
  id: string;
  trainingDate: string; // YYYY-MM-DD
  completed: boolean;
  notes: string | null;
  workoutPlan?: {
    dayOfWeek: number;
    sessionName: string;
    exercises: Array<{
      exerciseName: string;
      sets: number;
      reps: string;
      exerciseType: string;
      cues?: string | null;
      optional?: boolean;
    }>;
  } | null;
  sets: Array<{
    exerciseName: string;
    setNumber: number;
    weightUsed: number | null;
    repsCompleted: number | null;
    duration?: number | null;
    actualRPE?: number | null;
  }>;
};

export type AnalyticsPainInput = {
  date: string; // YYYY-MM-DD
  footPain: number;
  lowerBackPain: number | null;
};

export type WeeklyCompliancePoint = {
  weekStart: string;
  weekLabel: string;
  plannedWorkingSets: number;
  completedWorkingSets: number;
  plannedFlows: number;
  completedFlows: number;
  completedSessions: number;
  plannedSessions: number;
  tonnageKg: number;
};

export type MuscleGroupVolume = {
  leadingExercise: string;
  muscleGroup: string;
  completedWorkingSets: number;
  weeklyAverageSets: number;
  tonnageKg: number;
};

export type DayComplianceSummary = {
  dayOfWeek: number;
  dayName: string;
  sessionName: string;
  plannedWorkingSets: number;
  plannedOptionalSets: number;
  plannedFlows: number;
  averageLoggedSets: number;
  sessionsLogged: number;
};

export type SkippedExerciseScope = "this-week" | "multi-week";

export type SkippedExerciseInsight = {
  exerciseName: string;
  scheduledCount: number;
  skippedCount: number;
  truncatedCount: number;
  missedSetsCount: number;
  plannedSetsCount: number;
  loggedSetsCount: number;
  sourceDays: string[];
  painCorrelatedCount: number;
  painType: "back" | "foot" | null;
  reasons: string[];
};

export type KeyLiftProgression = {
  exerciseName: string;
  sessionsCount: number;
  topWeightKg: number;
  bestSetLabel: string;
  latestE1rmKg: number | null;
  e1rmDeltaKg: number | null;
  lastLoggedDate: string;
  isRecentPR: boolean;
};

export type ExerciseDirectoryEntry = {
  exerciseName: string;
  muscleGroup: string;
  sessionsCount: number;
  topWeightKg: number;
  bestSetLabel: string;
  bestE1rmKg: number | null;
  latestE1rmKg: number | null;
  e1rmDeltaKg: number | null;
  lastLoggedDate: string | null;
  isRecentPR: boolean;
  inCurrentPlan: boolean;
};

export type TrainingAnalyticsReport = {
  todayDate: string;
  weeklyRecords: string[];
  plannedWeeklyWorkingSets: number;
  plannedWeeklyOptionalSets: number;
  plannedWeeklyFlows: number;
  weeks: WeeklyCompliancePoint[];
  muscleGroups: MuscleGroupVolume[];
  byDay: DayComplianceSummary[];
  skippedExercises: SkippedExerciseInsight[];
  thisWeekSkippedExercises: SkippedExerciseInsight[];
  keyLifts: KeyLiftProgression[];
  exerciseDirectory: ExerciseDirectoryEntry[];
  totals: {
    sessionsCompleted: number;
    workingSetsCompleted: number;
    flowsCompleted: number;
    tonnageKg: number;
    adherencePercent: number;
  };
};

export function classifyMuscleGroup(exerciseName: string): string {
  const normalized = exerciseName.replace(/^[A-Z]\d+\s+/, "").toLowerCase();
  if (isContinuousTrainingExercise(exerciseName)) return "Continuous Flows";
  if (/pendulum|goblet|hack squat|dumbbell squat|lunge|split squat|leg extension|leg press/.test(normalized)) return "Quads";
  if (/leg curl/.test(normalized)) return "Hamstrings";
  if (/glute|hip abduction|hip adduction|hip thrust/.test(normalized)) return "Glutes & Hips";
  if (/calf/.test(normalized)) return "Calves";
  // Chest support describes the setup, not the muscle trained. Keep mixed
  // chest press / cable row circuits on their existing classification.
  if (/\bchest[\s\p{Pd}]+supported\b/u.test(normalized) && /\brows?\b/.test(normalized)) return "Back & Lats";
  if (/chest|pec deck|fly/.test(normalized) && !/reverse/.test(normalized)) return "Chest";
  if (/pulldown|row/.test(normalized)) return "Back & Lats";
  if (/lateral raise|reverse pec deck|reverse fly|reverse cable|shoulder press|cable external rotation|halo/.test(normalized)) return "Shoulders & Rear Delts";
  if (/curl|triceps|pressdown|farmer walk/.test(normalized)) return "Arms & Forearms";
  if (/back extension/.test(normalized)) return "Lower Back";
  if (/crunch|rotary torso|pallof press|plank|core|uppercut|leg raise|knee raise|captain/.test(normalized)) return "Core";
  return "Accessories";
}

function mondayWeekStart(dateStr: string): string {
  const date = new Date(`${dateStr}T00:00:00Z`);
  const offset = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - offset);
  return date.toISOString().slice(0, 10);
}

function addDaysUtc(dateStr: string, days: number): string {
  const date = new Date(`${dateStr}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const SHORT_DAY_ORDER = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

export function computeSkippedExerciseInsights({
  sessions,
  painCheckIns = [],
  todayDate,
  scope = "multi-week",
  weekCount = 6,
}: {
  sessions: AnalyticsSessionInput[];
  painCheckIns?: AnalyticsPainInput[];
  todayDate: string;
  scope?: SkippedExerciseScope;
  weekCount?: number;
}): SkippedExerciseInsight[] {
  const currentWeekMonday = mondayWeekStart(todayDate);
  const windowStart =
    scope === "this-week"
      ? currentWeekMonday
      : addDaysUtc(currentWeekMonday, -(Math.max(1, weekCount) - 1) * 7);

  const painByDate = new Map<string, AnalyticsPainInput>();
  for (const checkIn of painCheckIns) {
    painByDate.set(checkIn.date, checkIn);
  }

  const completedInWindow = sessions.filter(
    (s) => s.completed && s.trainingDate >= windowStart && s.trainingDate <= todayDate
  );

  const skipTracker = new Map<
    string,
    {
      scheduledCount: number;
      skippedCount: number;
      truncatedCount: number;
      missedSetsCount: number;
      plannedSetsCount: number;
      loggedSetsCount: number;
      sourceDays: Set<string>;
      painCorrelatedCount: number;
      painType: "back" | "foot" | null;
      reasons: Set<string>;
    }
  >();

  for (const session of completedInWindow) {
    const meta = parseWorkoutSessionMeta(session.notes);
    const sessionDay = meta?.dayOfWeek ?? session.workoutPlan?.dayOfWeek;
    const plannedExercises =
      session.workoutPlan?.exercises?.length
        ? session.workoutPlan.exercises.filter(isLoggableTrainingExercise)
        : sessionDay != null
          ? DEFAULT_WORKOUT_PLAN.find((d) => d.dayOfWeek === sessionDay)?.exercises.filter(isLoggableTrainingExercise)
          : undefined;
    if (!plannedExercises?.length) continue;

    const pain = painByDate.get(session.trainingDate);
    const resolvedDow = sessionDay ?? new Date(`${session.trainingDate}T00:00:00Z`).getUTCDay();
    const shortDay = DAY_NAMES[resolvedDow]?.slice(0, 3);

    const swappedOrigins = new Map<string, string>();
    for (const swap of meta?.swaps ?? []) {
      swappedOrigins.set(swap.originalExerciseName, swap.swappedExerciseName);
      swappedOrigins.set(previousPerformanceIdentity(swap.originalExerciseName), swap.swappedExerciseName);
    }
    const explicitSkips = new Map((meta?.skippedExercises ?? []).map((s) => [s.exerciseName, s.reason]));

    for (const planned of plannedExercises) {
      if (isOptionalPlanExercise(planned)) continue;
      const plannedIdentity = previousPerformanceIdentity(planned.exerciseName);
      const swappedTo = swappedOrigins.get(planned.exerciseName) ?? swappedOrigins.get(plannedIdentity);
      const matchIdentities = new Set<string>(previousPerformanceAliases(planned.exerciseName));
      if (swappedTo) {
        for (const alias of previousPerformanceAliases(swappedTo)) {
          matchIdentities.add(alias);
        }
      }

      const rawLoggedCount = session.sets.filter((s) => {
        if (isAtHomePrimerExerciseName(s.exerciseName)) return false;
        if (s.exerciseName === planned.exerciseName) return true;
        if (swappedTo && s.exerciseName === swappedTo) return true;
        return matchIdentities.has(previousPerformanceIdentity(s.exerciseName));
      }).length;
      const isFlow = isContinuousTrainingExercise(planned.exerciseName);
      const expectedCount = isFlow ? 1 : planned.sets;
      const loggedCount = isFlow ? Math.min(1, rawLoggedCount) : rawLoggedCount;
      const backGated = isBackPainGatedExercise(planned.exerciseName);
      const footGated = isFootPainGatedExercise(planned.exerciseName);

      const record = skipTracker.get(planned.exerciseName) ?? {
        scheduledCount: 0,
        skippedCount: 0,
        truncatedCount: 0,
        missedSetsCount: 0,
        plannedSetsCount: 0,
        loggedSetsCount: 0,
        sourceDays: new Set<string>(),
        painCorrelatedCount: 0,
        painType: backGated ? "back" : footGated ? "foot" : null,
        reasons: new Set<string>(),
      };
      record.scheduledCount += 1;
      record.plannedSetsCount += expectedCount;
      record.loggedSetsCount += loggedCount;

      if (loggedCount < expectedCount) {
        record.missedSetsCount += expectedCount - loggedCount;
        if (shortDay) record.sourceDays.add(shortDay);
      }

      if (loggedCount === 0) {
        record.skippedCount += 1;
        const explicitReason = explicitSkips.get(planned.exerciseName) ?? (swappedTo ? explicitSkips.get(swappedTo) : undefined);
        if (explicitReason) record.reasons.add(explicitReason);
        if ((backGated && (pain?.lowerBackPain ?? 0) >= 3) || (footGated && (pain?.footPain ?? 0) >= 3)) {
          record.painCorrelatedCount += 1;
          record.reasons.add(backGated ? "Lower-back pain ≥3/10" : "Foot pain ≥3/10");
        }
      } else if (loggedCount < expectedCount) {
        record.truncatedCount += 1;
      }

      skipTracker.set(planned.exerciseName, record);
    }
  }

  return [...skipTracker.entries()]
    .filter(([, data]) => data.skippedCount > 0 || data.truncatedCount > 0)
    .map(([exerciseName, data]) => ({
      exerciseName,
      scheduledCount: data.scheduledCount,
      skippedCount: data.skippedCount,
      truncatedCount: data.truncatedCount,
      missedSetsCount: data.missedSetsCount,
      plannedSetsCount: data.plannedSetsCount,
      loggedSetsCount: data.loggedSetsCount,
      sourceDays: SHORT_DAY_ORDER.filter((day) => data.sourceDays.has(day)),
      painCorrelatedCount: data.painCorrelatedCount,
      painType: data.painType,
      reasons: [...data.reasons],
    }))
    .sort((a, b) => b.skippedCount - a.skippedCount || b.truncatedCount - a.truncatedCount || b.missedSetsCount - a.missedSetsCount);
}

export function buildTrainingAnalytics({
  sessions,
  painCheckIns = [],
  todayDate,
  weekCount = 6,
}: {
  sessions: AnalyticsSessionInput[];
  painCheckIns?: AnalyticsPainInput[];
  todayDate: string;
  weekCount?: number;
}): TrainingAnalyticsReport {
  const allPlannedNonFlow = DEFAULT_WORKOUT_PLAN.flatMap((d) => d.exercises)
    .filter(isLoggableTrainingExercise)
    .filter((ex) => !isContinuousTrainingExercise(ex.exerciseName));

  const plannedWeeklyWorkingSets = allPlannedNonFlow
    .filter((ex) => !isOptionalPlanExercise(ex))
    .reduce((sum, ex) => sum + ex.sets, 0);

  const plannedWeeklyOptionalSets = allPlannedNonFlow
    .filter((ex) => isOptionalPlanExercise(ex))
    .reduce((sum, ex) => sum + ex.sets, 0);

  const plannedWeeklyFlows = DEFAULT_WORKOUT_PLAN.flatMap((d) => d.exercises)
    .filter(isLoggableTrainingExercise)
    .filter((ex) => isContinuousTrainingExercise(ex.exerciseName)).length;

  const currentWeekMonday = mondayWeekStart(todayDate);
  const weekStarts = Array.from({ length: weekCount }, (_, idx) =>
    addDaysUtc(currentWeekMonday, -(weekCount - 1 - idx) * 7)
  );
  const earliestDate = weekStarts[0];

  const completedInWindow = sessions.filter(
    (s) => s.completed && s.trainingDate >= earliestDate && s.trainingDate <= todayDate
  );

  // 1. Weekly working sets vs. continuous flows
  const weeks: WeeklyCompliancePoint[] = weekStarts.map((weekStart) => {
    const weekEnd = addDaysUtc(weekStart, 6);
    const weekSessions = completedInWindow.filter(
      (s) => s.trainingDate >= weekStart && s.trainingDate <= weekEnd
    );
    let completedWorkingSets = 0;
    let completedFlows = 0;
    let tonnageKg = 0;

    for (const session of weekSessions) {
      const loadUnit = getWorkoutSessionLoadUnit(session.notes);
      for (const set of session.sets) {
        if (isAtHomePrimerExerciseName(set.exerciseName)) continue;
        if (isContinuousTrainingExercise(set.exerciseName)) {
          completedFlows += 1;
        } else {
          completedWorkingSets += 1;
          tonnageKg += calculateSetVolume(set.weightUsed, set.repsCompleted, loadUnit);
        }
      }
    }

    const labelDate = new Date(`${weekStart}T12:00:00Z`);
    const weekLabel = labelDate.toLocaleDateString("en-US", { month: "short", day: "numeric" });

    return {
      weekStart,
      weekLabel,
      plannedWorkingSets: plannedWeeklyWorkingSets,
      completedWorkingSets,
      plannedFlows: plannedWeeklyFlows,
      completedFlows,
      completedSessions: weekSessions.length,
      plannedSessions: DEFAULT_WORKOUT_PLAN.length,
      tonnageKg: Math.round(tonnageKg),
    };
  });

  // 2. Per-muscle-group volume (excluding continuous flows from working-set totals)
  const muscleMap = new Map<string, { sets: number; tonnageKg: number; lifts: Map<string, number> }>();
  for (const session of completedInWindow) {
    const loadUnit = getWorkoutSessionLoadUnit(session.notes);
    for (const set of session.sets) {
      if (isAtHomePrimerExerciseName(set.exerciseName)) continue;
      if (isContinuousTrainingExercise(set.exerciseName)) continue;
      const group = classifyMuscleGroup(set.exerciseName);
      const existing = muscleMap.get(group) ?? { sets: 0, tonnageKg: 0, lifts: new Map<string, number>() };
      existing.lifts.set(set.exerciseName, (existing.lifts.get(set.exerciseName) ?? 0) + 1);
      existing.sets += 1;
      existing.tonnageKg += calculateSetVolume(set.weightUsed, set.repsCompleted, loadUnit);
      muscleMap.set(group, existing);
    }
  }
  const activeWeekDivisor = Math.max(1, weeks.filter((w) => w.completedSessions > 0).length);
  const muscleGroups: MuscleGroupVolume[] = [...muscleMap.entries()]
    .map(([muscleGroup, data]) => ({
      muscleGroup,
      leadingExercise: [...data.lifts].sort((a, b) => b[1] - a[1])[0][0],
      completedWorkingSets: data.sets,
      weeklyAverageSets: Math.round((data.sets / activeWeekDivisor) * 10) / 10,
      tonnageKg: Math.round(data.tonnageKg),
    }))
    .sort((a, b) => b.completedWorkingSets - a.completedWorkingSets);

  // 3. Per-day volume & compliance (dynamically derived from DEFAULT_WORKOUT_PLAN in Mon..Sun order)
  const sessionsByPlanDay = new Map<number, AnalyticsSessionInput[]>();
  for (const session of completedInWindow) {
    const meta = parseWorkoutSessionMeta(session.notes);
    const originalDay = meta?.dayOfWeek ?? session.workoutPlan?.dayOfWeek;
    if (originalDay == null) continue;
    const day = isSaturdayPumpFromLegacySunday(
      originalDay,
      session.workoutPlan?.sessionName ?? meta?.label,
      new Date(session.trainingDate)
    ) ? 6 : originalDay;
    const matching = sessionsByPlanDay.get(day) ?? [];
    matching.push(session);
    sessionsByPlanDay.set(day, matching);
  }
  const orderedPlanDays = [1, 2, 3, 4, 5, 6, 0].filter((dayOfWeek) =>
    DEFAULT_WORKOUT_PLAN.some((d) => d.dayOfWeek === dayOfWeek)
  );
  const byDay: DayComplianceSummary[] = orderedPlanDays.map((dayOfWeek) => {
    const template = DEFAULT_WORKOUT_PLAN.find((d) => d.dayOfWeek === dayOfWeek)!;
    const loggable = template.exercises.filter(isLoggableTrainingExercise);
    const plannedWorkingSets = loggable
      .filter((ex) => !isContinuousTrainingExercise(ex.exerciseName) && !isOptionalPlanExercise(ex))
      .reduce((sum, ex) => sum + ex.sets, 0);
    const plannedOptionalSets = loggable
      .filter((ex) => !isContinuousTrainingExercise(ex.exerciseName) && isOptionalPlanExercise(ex))
      .reduce((sum, ex) => sum + ex.sets, 0);
    const plannedFlows = loggable.filter((ex) => isContinuousTrainingExercise(ex.exerciseName)).length;

    const matchingSessions = sessionsByPlanDay.get(dayOfWeek) ?? [];

    const totalLoggedWorkingSets = matchingSessions.reduce(
      (sum, s) =>
        sum +
        s.sets.filter(
          (set) => !isAtHomePrimerExerciseName(set.exerciseName) && !isContinuousTrainingExercise(set.exerciseName)
        ).length,
      0
    );

    return {
      dayOfWeek,
      dayName: DAY_NAMES[dayOfWeek],
      sessionName: template.sessionName,
      plannedWorkingSets,
      plannedOptionalSets,
      plannedFlows,
      averageLoggedSets: matchingSessions.length
        ? Math.round((totalLoggedWorkingSets / matchingSessions.length) * 10) / 10
        : 0,
      sessionsLogged: matchingSessions.length,
    };
  });

  // 4. Skipped-exercise detector + pain check-in correlation
  const skippedExercises = computeSkippedExerciseInsights({
    sessions,
    painCheckIns,
    todayDate,
    scope: "multi-week",
    weekCount,
  });
  const thisWeekSkippedExercises = computeSkippedExerciseInsights({
    sessions,
    painCheckIns,
    todayDate,
    scope: "this-week",
    weekCount,
  });

  // 5. Key lift progression cards (across all completed sessions chronologically)
  const completedAllAsc = [...sessions]
    .filter((s) => s.completed && s.trainingDate <= todayDate)
    .sort((a, b) => a.trainingDate.localeCompare(b.trainingDate));

  const byLift = new Map<
    string,
    {
      displayName: string;
      sessions: Array<{
        date: string;
        topWeightKg: number;
        bestSetLabel: string;
        bestE1rmKg: number | null;
      }>;
    }
  >();

  for (const session of completedAllAsc) {
    const loadUnit = getWorkoutSessionLoadUnit(session.notes);
    const perSessionLift = new Map<
      string,
      { displayName: string; topWeightKg: number; bestSetLabel: string; bestVolume: number; bestE1rmKg: number | null }
    >();

    for (const set of session.sets) {
      if (isAtHomePrimerExerciseName(set.exerciseName) || isContinuousTrainingExercise(set.exerciseName)) continue;
      const weightKg = workoutLoadToKg(set.weightUsed, loadUnit) ?? 0;
      if (weightKg <= 0 && set.repsCompleted == null) continue;
      const identity = previousPerformanceIdentity(set.exerciseName);
      const e1rm = estimateOneRepMax(weightKg, set.repsCompleted);
      const vol = calculateSetVolume(weightKg, set.repsCompleted, "kg");
      const label =
        set.repsCompleted != null
          ? `${weightKg} kg × ${set.repsCompleted}`
          : set.duration != null
            ? `${weightKg} kg × ${set.duration}s`
            : `${weightKg} kg`;

      const prev = perSessionLift.get(identity);
      if (!prev || weightKg > prev.topWeightKg || (weightKg === prev.topWeightKg && vol > prev.bestVolume)) {
        perSessionLift.set(identity, {
          displayName: set.exerciseName,
          topWeightKg: Math.max(prev?.topWeightKg ?? 0, weightKg),
          bestSetLabel: label,
          bestVolume: Math.max(prev?.bestVolume ?? 0, vol),
          bestE1rmKg:
            e1rm != null && (prev?.bestE1rmKg == null || e1rm > prev.bestE1rmKg) ? e1rm : (prev?.bestE1rmKg ?? null),
        });
      } else if (e1rm != null && (prev.bestE1rmKg == null || e1rm > prev.bestE1rmKg)) {
        prev.bestE1rmKg = e1rm;
      }
    }

    for (const [identity, summary] of perSessionLift) {
      const bucket = byLift.get(identity) ?? { displayName: summary.displayName, sessions: [] };
      bucket.displayName = summary.displayName;
      bucket.sessions.push({
        date: session.trainingDate,
        topWeightKg: summary.topWeightKg,
        bestSetLabel: summary.bestSetLabel,
        bestE1rmKg: summary.bestE1rmKg,
      });
      byLift.set(identity, bucket);
    }
  }

  const weeklyRecords: string[] = [];
  const allLoggedLifts = [...byLift.entries()].map(([identity, { displayName, sessions: liftSessions }]) => {
    const latest = liftSessions.at(-1)!;
    const first = liftSessions[0]!;
    const allTimeTop = Math.max(...liftSessions.map((s) => s.topWeightKg));
    // Include records followed by another workout later in the same week.
    const beforeWeek = liftSessions.filter(lift => lift.date < currentWeekMonday);
    const priorBest = Math.max(first.topWeightKg, ...beforeWeek.map(lift => lift.topWeightKg));
    if (allTimeTop > priorBest) weeklyRecords.push(`${displayName} · ${Number(allTimeTop.toFixed(2))} kg`);
    const priorTop = liftSessions.length > 1 ? Math.max(...liftSessions.slice(0, -1).map((s) => s.topWeightKg)) : 0;
    const bestOverall = liftSessions.reduce((best, curr) => (curr.topWeightKg >= best.topWeightKg ? curr : best), first);
    const bestE1rmKg = liftSessions.reduce<number | null>(
      (best, curr) => (curr.bestE1rmKg != null && (best == null || curr.bestE1rmKg > best) ? curr.bestE1rmKg : best),
      null
    );
    const e1rmDelta =
      latest.bestE1rmKg != null && first.bestE1rmKg != null && liftSessions.length > 1
        ? Math.round((latest.bestE1rmKg - first.bestE1rmKg) * 10) / 10
        : null;

    return {
      identity,
      exerciseName: displayName,
      sessionsCount: liftSessions.length,
      topWeightKg: allTimeTop,
      bestSetLabel: bestOverall.bestSetLabel,
      bestE1rmKg,
      latestE1rmKg: latest.bestE1rmKg,
      e1rmDeltaKg: e1rmDelta,
      lastLoggedDate: latest.date,
      isRecentPR: liftSessions.length > 1 && latest.topWeightKg > priorTop,
    };
  });

  const keyLifts: KeyLiftProgression[] = [...allLoggedLifts]
    .sort((a, b) => b.sessionsCount - a.sessionsCount || b.topWeightKg - a.topWeightKg)
    .slice(0, 12)
    .map((lift) => ({
      exerciseName: lift.exerciseName,
      sessionsCount: lift.sessionsCount,
      topWeightKg: lift.topWeightKg,
      bestSetLabel: lift.bestSetLabel,
      latestE1rmKg: lift.latestE1rmKg,
      e1rmDeltaKg: lift.e1rmDeltaKg,
      lastLoggedDate: lift.lastLoggedDate,
      isRecentPR: lift.isRecentPR,
    }));

  // Full searchable PR Wall & Exercise Directory (all logged exercises + current programme exercises)
  const planIdentities = new Map<string, string>();
  for (const day of DEFAULT_WORKOUT_PLAN) {
    for (const ex of day.exercises) {
      if (!isLoggableTrainingExercise(ex) || isContinuousTrainingExercise(ex.exerciseName)) continue;
      const id = previousPerformanceIdentity(ex.exerciseName);
      if (!planIdentities.has(id)) planIdentities.set(id, ex.exerciseName);
    }
  }
  const loggedIdentities = new Set(allLoggedLifts.map((l) => l.identity));
  const exerciseDirectory: ExerciseDirectoryEntry[] = [
    ...allLoggedLifts.map((lift) => ({
      exerciseName: lift.exerciseName,
      muscleGroup: classifyMuscleGroup(lift.exerciseName),
      sessionsCount: lift.sessionsCount,
      topWeightKg: lift.topWeightKg,
      bestSetLabel: lift.bestSetLabel,
      bestE1rmKg: lift.bestE1rmKg,
      latestE1rmKg: lift.latestE1rmKg,
      e1rmDeltaKg: lift.e1rmDeltaKg,
      lastLoggedDate: lift.lastLoggedDate,
      isRecentPR: lift.isRecentPR,
      inCurrentPlan: planIdentities.has(lift.identity),
    })),
    ...[...planIdentities.entries()]
      .filter(([id]) => !loggedIdentities.has(id))
      .map(([, name]) => ({
        exerciseName: name,
        muscleGroup: classifyMuscleGroup(name),
        sessionsCount: 0,
        topWeightKg: 0,
        bestSetLabel: "Not logged yet",
        bestE1rmKg: null,
        latestE1rmKg: null,
        e1rmDeltaKg: null,
        lastLoggedDate: null,
        isRecentPR: false,
        inCurrentPlan: true,
      })),
  ].sort((a, b) => b.sessionsCount - a.sessionsCount || b.topWeightKg - a.topWeightKg || a.exerciseName.localeCompare(b.exerciseName));

  const totalCompletedSets = weeks.reduce((sum, w) => sum + w.completedWorkingSets, 0);
  const totalCompletedFlows = weeks.reduce((sum, w) => sum + w.completedFlows, 0);
  const totalTonnage = weeks.reduce((sum, w) => sum + w.tonnageKg, 0);
  const totalSessions = weeks.reduce((sum, w) => sum + w.completedSessions, 0);
  const adherencePercent = Math.min(
    100,
    Math.round((totalCompletedSets / Math.max(1, plannedWeeklyWorkingSets * weekCount)) * 100)
  );

  return {
    todayDate,
    weeklyRecords,
    plannedWeeklyWorkingSets,
    plannedWeeklyOptionalSets,
    plannedWeeklyFlows,
    weeks,
    muscleGroups,
    byDay,
    skippedExercises,
    thisWeekSkippedExercises,
    keyLifts,
    exerciseDirectory,
    totals: {
      sessionsCompleted: totalSessions,
      workingSetsCompleted: totalCompletedSets,
      flowsCompleted: totalCompletedFlows,
      tonnageKg: totalTonnage,
      adherencePercent,
    },
  };
}
