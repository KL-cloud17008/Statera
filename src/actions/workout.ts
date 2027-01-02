"use server";

import { prisma } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { getTrainingDate, isValidISODateString } from "@/lib/dates";
import { getPlanDayForDate } from "@/lib/plan-preview";
import { formText, measurementDate, validateMeasurementDate } from "@/lib/measurement-input";
import { getOrCreateCurrentUser } from "@/lib/current-user";
import {
  DEFAULT_WORKOUT_PLAN_VERSION,
  isOptionalPlanExercise,
  isSaturdayPumpFromLegacySunday,
  SATURDAY_ACCESSORY_TITLE,
  UPPER_ACCESSORY_TITLE,
} from "@/lib/default-workout-plan";
import {
  buildOneOffPlanPreview,
  getOneOffPlanIdForDate,
  getOneOffWorkoutDayForDate,
  isOneOffRestDate,
  parseOneOffPlanDateFromId,
} from "@/lib/one-off-workout-plans";
import { computeWeeklyCatchUpReport, type WeeklyCatchUpReport } from "@/lib/weekly-catch-up";
import {
  getWorkoutPlanContentHash,
  isCurrentWorkoutPlanContent,
} from "@/lib/workout-plan-version";
import { isCurrentPlanBackedWorkoutSession } from "@/lib/workout-session-state";
import {
  getWorkoutSessionLoadUnit,
  parseWorkoutSessionMeta,
  serializeWorkoutSessionMeta,
  type WorkoutSessionMeta,
} from "@/lib/workout-session-meta";
import { createDefaultWorkoutPlans, ensureDefaultWorkoutPlans } from "@/lib/workout-plan-seed";
import { isAtHomePrimerExerciseName, isLoggableTrainingExercise, KETTLEBELL_FLOWS } from "@/lib/training-session";
import { WORKOUT_LOAD_UNIT, poundsToKg, workoutLoadToKg } from "@/lib/units";
import type { MuscleGroup, WorkoutTemplateExercise } from "@/lib/exercise-library";
import { withWorkoutTransaction } from "@/lib/workout-transaction";
import { parseWorkoutSetBaseline, parseWorkoutSetInput, parseWorkoutSetTarget, sameSavedWorkoutSet, type SavedWorkoutSet } from "@/lib/workout-set-input";
import { estimateOneRepMax } from "@/lib/workout-intelligence";
import { SKIP_REASON_LABELS, type SkipReasonCode } from "@/lib/workout-flexibility";
import { previousPerformanceAliases, previousPerformanceIdentity } from "@/lib/workout-prescription";
import { calculateSetVolume } from "@/lib/workout-stats";

type WorkoutSessionActionResult = {
  error?: string;
  warning?: string;
  sessionId?: string;
};

type WorkoutMutationResult = {
  error?: string;
  conflict?: boolean;
  savedSet?: SavedWorkoutSet | null;
};

type WorkoutDateMutationResult = {
  error?: string;
  conflict?: boolean;
  trainingDate?: string;
};

export type WorkoutPlanDaySessionStatus = {
  planId: string;
  dayOfWeek: number;
  status: "start" | "resume" | "view";
  sessionId?: string;
  oneOffDate?: string;
};

type PlanStatusMatch = {
  id: string;
  dayOfWeek: number;
  sessionName: string;
  exercises: Array<{
    exerciseName: string;
    sets: number;
    reps: string;
    tempo: string | null;
    restSeconds: number | null;
    targetRPE: string | null;
    cues: string | null;
    supersetGroup: string | null;
    exerciseType: string;
    sortOrder?: number | null;
  }>;
};

type CompletedPlanSessionForStatus = {
  id: string;
  trainingDate: Date;
  workoutPlanId: string | null;
  notes: string | null;
  workoutPlan: PlanStatusMatch | null;
};

const WORKOUT_RESET_REVALIDATION_PATHS = [
  "/",
  "/workout",
  "/workout/plan",
  "/workout/history",
  "/mobility",
  "/flexibility-balance",
  "/steps",
  "/weight",
  "/settings",
] as const;

function revalidateWorkoutResetPaths() {
  for (const path of WORKOUT_RESET_REVALIDATION_PATHS) {
    revalidatePath(path);
  }
}

function revalidateWorkoutSessionPaths() {
  for (const path of ["/", "/workout", "/workout/plan", "/workout/history", "/workout/analytics", "/workout/suggestions", "/mobility", "/flexibility-balance"]) {
    revalidatePath(path);
  }
}

function completedSessionMatchesCurrentPlan(
  session: CompletedPlanSessionForStatus,
  plan: PlanStatusMatch
) {
  if (session.workoutPlanId === plan.id) {
    return true;
  }

  const meta = parseWorkoutSessionMeta(session.notes);
  const sessionDayOfWeek = meta?.dayOfWeek ?? session.workoutPlan?.dayOfWeek;
  // Show the original session on Saturday without rewriting its saved plan or date.
  if (plan.dayOfWeek === 6 && plan.sessionName === SATURDAY_ACCESSORY_TITLE &&
      isSaturdayPumpFromLegacySunday(sessionDayOfWeek, session.workoutPlan?.sessionName, session.trainingDate)) {
    return true;
  }
  if (sessionDayOfWeek !== plan.dayOfWeek) {
    return false;
  }

  if (meta?.planContentHash === getWorkoutPlanContentHash(plan)) {
    return true;
  }

  // A guidance edit or the retired Friday finisher must not reopen a finished workout.
  if (!session.workoutPlan ||
      !["six-day-sun-fri-v30", "six-day-mon-sat-v31"].includes(meta?.planTemplateVersion ?? "")) return false;
  const prescriptionHash = (day: PlanStatusMatch) => {
    const previousFriday = day.dayOfWeek === 5 &&
      day.sessionName === "Upper C — Chest, rear delts, glutes, carries and warrior flow";
    return getWorkoutPlanContentHash({
      ...day,
      sessionName: previousFriday ? UPPER_ACCESSORY_TITLE : day.sessionName,
      exercises: day.exercises
        .filter((ex) => !previousFriday || ex.exerciseName !== KETTLEBELL_FLOWS.fridayWarrior)
        .map((ex) => ({ ...ex, cues: isOptionalPlanExercise(ex) ? "Optional" : null })),
    });
  };
  return prescriptionHash(session.workoutPlan) === prescriptionHash(plan);
}

export async function getWorkoutPlans(userId: string) {
  const user = await getOrCreateCurrentUser();
  if (!user || user.id !== userId) return [];
  await ensureDefaultWorkoutPlans(prisma, userId);

  const plans = await prisma.workoutPlan.findMany({
    where: { userId, isActive: true },
    include: {
      exercises: { orderBy: { sortOrder: "asc" } },
    },
    orderBy: { dayOfWeek: "asc" },
  });

  return plans.map((plan) => ({
    ...plan,
    exercises: plan.exercises.filter(isLoggableTrainingExercise),
  }));
}

export async function getWorkoutPlanDayStatuses(
  userId: string,
  timezone?: string
): Promise<WorkoutPlanDaySessionStatus[]> {
  const user = await getOrCreateCurrentUser();
  if (!user || user.id !== userId) return [];
  await ensureDefaultWorkoutPlans(prisma, userId);

  const plans = await prisma.workoutPlan.findMany({
    where: { userId, isActive: true },
    include: {
      exercises: { orderBy: { sortOrder: "asc" } },
    },
    orderBy: { dayOfWeek: "asc" },
  });
  const planIds = plans.map((plan) => plan.id);
  if (planIds.length === 0) {
    return [];
  }

  const currentTrainingDate = getTrainingDate(new Date(), user.timezone ?? timezone);
  const startOfWeek = new Date(currentTrainingDate);
  startOfWeek.setUTCDate(startOfWeek.getUTCDate() - ((startOfWeek.getUTCDay() + 6) % 7));

  const [openSessions, completedSessions] = await Promise.all([
    prisma.workoutSession.findMany({
      where: {
        userId,
        workoutPlanId: { not: null },
        completed: false,
      },
      include: {
        workoutPlan: {
          include: { exercises: { orderBy: { sortOrder: "asc" } } },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.workoutSession.findMany({
      where: {
        userId,
        workoutPlanId: { not: null },
        completed: true,
        trainingDate: { gte: startOfWeek, lte: currentTrainingDate },
      },
      include: {
        workoutPlan: {
          include: { exercises: { orderBy: { sortOrder: "asc" } } },
        },
      },
      orderBy: { trainingDate: "desc" },
    }),
  ]);

  const statuses: WorkoutPlanDaySessionStatus[] = plans.map((plan) => {
    const openSession = openSessions.find(
      (session) =>
        session.workoutPlanId === plan.id &&
        isCurrentPlanBackedWorkoutSession(session)
    );
    if (openSession) {
      return {
        planId: plan.id,
        dayOfWeek: plan.dayOfWeek,
        status: "resume" as const,
        sessionId: openSession.id,
      };
    }

    const completedSession = completedSessions.find((session) =>
      completedSessionMatchesCurrentPlan(session, plan)
    );
    return {
      planId: plan.id,
      dayOfWeek: plan.dayOfWeek,
      status: completedSession ? "view" as const : "start" as const,
      sessionId: completedSession?.id,
    };
  });

  const todayDateStr = currentTrainingDate.toISOString().slice(0, 10);
  const oneOffDay = getOneOffWorkoutDayForDate(todayDateStr);
  const oneOffSentinelId = getOneOffPlanIdForDate(todayDateStr);
  if (oneOffDay && oneOffSentinelId) {
    const oneOffHash = getWorkoutPlanContentHash(oneOffDay);
    const todaySessions = await prisma.workoutSession.findMany({
      where: {
        userId,
        trainingDate: { gte: currentTrainingDate, lte: currentTrainingDate },
      },
      include: {
        workoutPlan: {
          include: { exercises: { orderBy: { sortOrder: "asc" } } },
        },
      },
      orderBy: { createdAt: "desc" },
    });
    const matchesOneOff = (s: (typeof todaySessions)[number]) => {
      const meta = parseWorkoutSessionMeta(s.notes);
      if (meta?.oneOffDate === todayDateStr) return true;
      return Boolean(s.workoutPlan && getWorkoutPlanContentHash(s.workoutPlan) === oneOffHash);
    };
    const openOneOff = todaySessions.find((s) => !s.completed && matchesOneOff(s));
    const completedOneOff = todaySessions.find((s) => s.completed && matchesOneOff(s));
    const oneOffEntry: WorkoutPlanDaySessionStatus = openOneOff
      ? {
          planId: openOneOff.workoutPlanId ?? oneOffSentinelId,
          dayOfWeek: oneOffDay.dayOfWeek,
          status: "resume",
          sessionId: openOneOff.id,
        }
      : completedOneOff
        ? {
            planId: completedOneOff.workoutPlanId ?? oneOffSentinelId,
            dayOfWeek: oneOffDay.dayOfWeek,
            status: "view",
            sessionId: completedOneOff.id,
          }
        : {
            planId: oneOffSentinelId,
            dayOfWeek: oneOffDay.dayOfWeek,
            status: "start",
          };
    const existingIdx = statuses.findIndex((s) => s.dayOfWeek === oneOffDay.dayOfWeek);
    if (existingIdx >= 0) {
      statuses[existingIdx] = oneOffEntry;
    } else {
      statuses.push(oneOffEntry);
    }
  }

  // A one-off on a regular rest day can still be in progress after midnight.
  // Retain its own local date so the dashboard can use the right warm-up.
  for (const session of openSessions) {
    const oneOffDate = parseWorkoutSessionMeta(session.notes)?.oneOffDate;
    if (!oneOffDate || !session.workoutPlan || !isCurrentPlanBackedWorkoutSession(session)) continue;
    const { id, dayOfWeek } = session.workoutPlan;
    if (!statuses.some((entry) => entry.dayOfWeek === dayOfWeek)) {
      statuses.push({ planId: id, dayOfWeek, oneOffDate, status: "resume", sessionId: session.id });
      break;
    }
  }
  // Keep any real history or open draft accessible on a replacement rest day.
  return statuses.filter(({ dayOfWeek, status }) => {
    const date = new Date(startOfWeek);
    date.setUTCDate(date.getUTCDate() + (dayOfWeek + 6) % 7);
    return status !== "start" || !isOneOffRestDate(date.toISOString().slice(0, 10));
  });
}

export async function getTodaysOneOffPlan(userId: string, timezone?: string) {
  const user = await getOrCreateCurrentUser();
  if (!user || user.id !== userId) return null;

  return getDatedOneOffPlan(userId, getTrainingDate(new Date(), user.timezone ?? timezone));
}

async function getDatedOneOffPlan(userId: string, currentTrainingDate: Date) {
  const dateStr = currentTrainingDate.toISOString().slice(0, 10);
  const oneOffDay = getOneOffWorkoutDayForDate(dateStr);
  if (!oneOffDay) return null;

  const targetHash = getWorkoutPlanContentHash(oneOffDay);
  const existingPlans = await prisma.workoutPlan.findMany({
    where: { userId, dayOfWeek: oneOffDay.dayOfWeek, isActive: false },
    include: {
      exercises: { orderBy: { sortOrder: "asc" } },
    },
  });
  const matched = existingPlans.find((candidate) => getWorkoutPlanContentHash(candidate) === targetHash);
  // A completed one-off stays linked to its original record after a plan revision.
  const finished = await prisma.workoutSession.findMany({
    where: { userId, trainingDate: currentTrainingDate, completed: true },
    select: { id: true, notes: true, workoutPlanId: true },
  });
  const completed = finished.find((session) =>
    session.workoutPlanId === matched?.id || parseWorkoutSessionMeta(session.notes)?.oneOffDate === dateStr
  );
  if (matched) {
    return {
      ...matched,
      completedSessionId: completed?.id,
      exercises: matched.exercises.filter(isLoggableTrainingExercise),
    };
  }

  const preview = buildOneOffPlanPreview(dateStr);
  return preview
    ? {
        ...preview,
        completedSessionId: completed?.id,
        exercises: preview.exercises.filter(isLoggableTrainingExercise),
      }
    : null;
}

export async function getTodaysPlan(userId: string, timezone?: string) {
  const user = await getOrCreateCurrentUser();
  if (!user || user.id !== userId) return null;
  await ensureDefaultWorkoutPlans(prisma, userId);

  const today = getTrainingDate(new Date(), user.timezone ?? timezone);
  const date = today.toISOString().slice(0, 10);
  const day = getPlanDayForDate(date, today.getUTCDay());
  if (!day) return null;
  if (getOneOffPlanIdForDate(date)) return getDatedOneOffPlan(userId, today);

  const plan = await prisma.workoutPlan.findFirst({
    where: { userId, dayOfWeek: day.dayOfWeek, isActive: true },
    include: {
      exercises: { orderBy: { sortOrder: "asc" } },
    },
  });

  return plan
    ? {
        ...plan,
        exercises: plan.exercises.filter(isLoggableTrainingExercise),
      }
    : null;
}

export async function resetCurrentWorkoutPlan(): Promise<WorkoutMutationResult> {
  const user = await getOrCreateCurrentUser();
  if (!user) return { error: "Not authenticated" };
  const result = await withWorkoutTransaction(prisma, user.id, async (tx) => {
    const open = await tx.workoutSession.findFirst({ where: { userId: user.id, completed: false } });
    if (open) return { error: "Finish or discard your open session before starting a new plan." };
    await tx.workoutPlan.updateMany({ where: { userId: user.id, isActive: true }, data: { isActive: false } });
    await createDefaultWorkoutPlans(tx, user.id);
    return {};
  });
  if (!result.error) revalidateWorkoutResetPaths();
  return result;
}

export async function openTodaysWorkout() {
  const user = await getOrCreateCurrentUser();
  if (!user) return { error: "Sign in to start training." };
  const today = getTrainingDate(new Date(), user.timezone);
  const date = today.toISOString().slice(0, 10);
  if (!getPlanDayForDate(date, today.getUTCDay())) return { href: "/workout" };
  const statuses = await getWorkoutPlanDayStatuses(user.id, user.timezone);
  const target = statuses.find(day => day.dayOfWeek === today.getUTCDay());
  if (!target || statuses.some(day => day.status === "resume")) return { href: "/workout" };
  if (target.status === "view") return { href: `/workout/history/${target.sessionId}` };
  const result = await startWorkoutSession(target.planId);
  return { href: "/workout", error: result.error };
}

export async function startWorkoutSession(planId: string): Promise<WorkoutSessionActionResult> {
  const user = await getOrCreateCurrentUser();
  if (!user) return { error: "Not authenticated" };
  const result = await withWorkoutTransaction(prisma, user.id, async (tx) => {
    const now = new Date();
    const trainingDate = getTrainingDate(now, user.timezone);
    const todayDateStr = trainingDate.toISOString().slice(0, 10);
    const requestedOneOffDate = parseOneOffPlanDateFromId(planId);
    // A stale Start button can submit either a preview ID or the stored plan ID.
    const completedOneOff = (workoutPlanId: string) => tx.workoutSession.findFirst({
      where: { userId: user.id, trainingDate, workoutPlanId, completed: true },
      select: { id: true },
    });

    if (requestedOneOffDate) {
      const oneOffDay = requestedOneOffDate === todayDateStr ? getOneOffWorkoutDayForDate(requestedOneOffDate) : null;
      if (!oneOffDay) {
        return { error: "This one-off catch-up session is only available on its scheduled date." };
      }

      const existing = await tx.workoutSession.findFirst({
        where: { userId: user.id, completed: false },
        orderBy: { createdAt: "desc" },
      });
      if (existing) {
        const existingMeta = parseWorkoutSessionMeta(existing.notes);
        return {
          sessionId: existing.id,
          warning:
            existingMeta?.oneOffDate === requestedOneOffDate
              ? "Resumed existing session"
              : "Another session is already in progress; resumed it",
        };
      }

      const targetHash = getWorkoutPlanContentHash(oneOffDay);
      const candidates = await tx.workoutPlan.findMany({
        where: { userId: user.id, dayOfWeek: oneOffDay.dayOfWeek, isActive: false },
        include: { exercises: { orderBy: { sortOrder: "asc" } } },
      });
      let oneOffPlan = candidates.find((c) => getWorkoutPlanContentHash(c) === targetHash) ?? null;
      if (!oneOffPlan) {
        oneOffPlan = await tx.workoutPlan.create({
          data: {
            userId: user.id,
            dayOfWeek: oneOffDay.dayOfWeek,
            sessionName: oneOffDay.sessionName,
            weekNumber: 1,
            isActive: false,
            exercises: {
              create: oneOffDay.exercises.map((exercise, index) => ({
                exerciseName: exercise.exerciseName,
                sets: exercise.sets,
                reps: exercise.reps,
                tempo: exercise.tempo,
                restSeconds: exercise.restSeconds,
                targetRPE: exercise.targetRPE,
                cues: exercise.cues,
                supersetGroup: exercise.supersetGroup,
                exerciseType: exercise.exerciseType,
                sortOrder: index,
              })),
            },
          },
          include: { exercises: { orderBy: { sortOrder: "asc" } } },
        });
      }

      const finished = await completedOneOff(oneOffPlan.id);
      if (finished) return { sessionId: finished.id, warning: "This session is already complete." };

      const session = await tx.workoutSession.create({
        data: {
          userId: user.id,
          workoutPlanId: oneOffPlan.id,
          date: now,
          trainingDate,
          startTime: now,
          weekNumber: 1,
          notes: serializeWorkoutSessionMeta({
            label: oneOffPlan.sessionName,
            source: "plan",
            loadUnit: WORKOUT_LOAD_UNIT,
            oneOffDate: requestedOneOffDate,
            planTemplateVersion: DEFAULT_WORKOUT_PLAN_VERSION,
            planContentHash: getWorkoutPlanContentHash(oneOffPlan),
            generatedAt: now.toISOString(),
            dayOfWeek: oneOffPlan.dayOfWeek,
            workoutPlanId: oneOffPlan.id,
          }),
        },
      });
      return { sessionId: session.id };
    }

    let plan = await tx.workoutPlan.findFirst({
      where: { id: planId, userId: user.id, isActive: true },
      include: { exercises: { orderBy: { sortOrder: "asc" } } },
    });
    let matchedOneOffDate: string | undefined;
    if (!plan) {
      const todayOneOff = getOneOffWorkoutDayForDate(todayDateStr);
      if (todayOneOff) {
        const candidate = await tx.workoutPlan.findFirst({
          where: { id: planId, userId: user.id, isActive: false },
          include: { exercises: { orderBy: { sortOrder: "asc" } } },
        });
        if (candidate && getWorkoutPlanContentHash(candidate) === getWorkoutPlanContentHash(todayOneOff)) {
          plan = candidate;
          matchedOneOffDate = todayDateStr;
        }
      }
    }
    if (!plan) return { error: "Plan not found. Refresh Training and try again." };
    // Resume takes precedence even if a plan update occurred during the session.
    const existing = await tx.workoutSession.findFirst({
      where: { userId: user.id, completed: false }, orderBy: { createdAt: "desc" },
    });
    if (existing) return {
      sessionId: existing.id,
      warning: existing.workoutPlanId === plan.id ? "Resumed existing session" : "Another session is already in progress; resumed it",
    };
    if (!matchedOneOffDate && !isCurrentWorkoutPlanContent(plan)) {
      return { error: "This saved plan is out of date. Refresh Training and try again." };
    }
    if (matchedOneOffDate) {
      const finished = await completedOneOff(plan.id);
      if (finished) return { sessionId: finished.id, warning: "This session is already complete." };
    }
    const session = await tx.workoutSession.create({
      data: {
        userId: user.id, workoutPlanId: plan.id, date: now,
        trainingDate, startTime: now, weekNumber: 1,
        notes: serializeWorkoutSessionMeta({
          label: plan.sessionName, source: "plan", loadUnit: WORKOUT_LOAD_UNIT,
          ...(matchedOneOffDate ? { oneOffDate: matchedOneOffDate } : {}),
          planTemplateVersion: DEFAULT_WORKOUT_PLAN_VERSION,
          planContentHash: getWorkoutPlanContentHash(plan), generatedAt: now.toISOString(),
          dayOfWeek: plan.dayOfWeek, workoutPlanId: plan.id,
        }),
      },
    });
    return { sessionId: session.id };
  });
  if (!result.error) revalidateWorkoutSessionPaths();
  return result;
}

export async function startCustomWorkoutSession(formData: FormData): Promise<WorkoutSessionActionResult> {
  const user = await getOrCreateCurrentUser();
  if (!user) return { error: "Not authenticated" };
  const rawLabel = formData.get("label");
  const label = (typeof rawLabel === "string" ? rawLabel.trim() : "") || "Custom Session";
  const source = formData.get("source") || "free";
  if (label.length > 120 || (source !== "template" && source !== "free")) return { error: "Invalid workout definition" };
  let exercises: WorkoutTemplateExercise[];
  try { exercises = JSON.parse(String(formData.get("exercises"))); }
  catch { return { error: "Invalid workout definition" }; }
  if (!Array.isArray(exercises) || exercises.length < 1 || exercises.length > 50 || exercises.some((exercise) =>
    !exercise || typeof exercise.name !== "string" || !exercise.name.trim() || exercise.name.length > 240 ||
    isAtHomePrimerExerciseName(exercise.name) || !Number.isInteger(exercise.sets) || exercise.sets < 1 || exercise.sets > 50 ||
    typeof exercise.reps !== "string" || !exercise.reps.trim() || exercise.reps.length > 80 ||
    !Number.isInteger(exercise.restSeconds) || exercise.restSeconds < 0 || exercise.restSeconds > 7200 ||
    (exercise.supersetGroup != null && (typeof exercise.supersetGroup !== "string" || exercise.supersetGroup.length > 20)) ||
    (exercise.notes != null && (typeof exercise.notes !== "string" || exercise.notes.length > 2000))
  ) || new Set(exercises.map((exercise) => exercise.name.trim())).size !== exercises.length) {
    return { error: "Add valid exercises, sets, reps and rest times before starting a session" };
  }
  const result = await withWorkoutTransaction(prisma, user.id, async (tx) => {
    const existing = await tx.workoutSession.findFirst({ where: { userId: user.id, completed: false }, orderBy: { createdAt: "desc" } });
    if (existing) return { sessionId: existing.id, warning: "Resumed existing session" };
    const now = new Date();
    const session = await tx.workoutSession.create({ data: {
      userId: user.id, date: now, trainingDate: getTrainingDate(now, user.timezone), startTime: now, weekNumber: 1,
      notes: serializeWorkoutSessionMeta({ label, source, loadUnit: WORKOUT_LOAD_UNIT,
        exercises: exercises.map((exercise) => ({
          exerciseId: typeof exercise.exerciseId === "string" ? exercise.exerciseId : exercise.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
          name: exercise.name.trim(), muscleGroup: exercise.muscleGroup,
          sets: exercise.sets, reps: exercise.reps.trim(), restSeconds: exercise.restSeconds, notes: exercise.notes,
          supersetGroup: exercise.supersetGroup?.trim() || undefined,
        })),
      }),
    } });
    return { sessionId: session.id };
  });
  revalidateWorkoutSessionPaths();
  return result;
}

export async function logSet(formData: FormData): Promise<WorkoutMutationResult> {
  return saveWorkoutSet(formData, false);
}

/** Explicit corrections to completed history never reopen or re-date a session. */
export async function saveCompletedWorkoutSet(formData: FormData): Promise<WorkoutMutationResult> {
  return saveWorkoutSet(formData, true);
}

async function saveWorkoutSet(formData: FormData, editingHistory: boolean): Promise<WorkoutMutationResult> {
  const user = await getOrCreateCurrentUser();
  if (!user) return { error: "Not authenticated" };
  const parsed = parseWorkoutSetInput(formData);
  if (!parsed.value) return { error: parsed.error };
  const { sessionId, exerciseName, setNumber, weightUsed, repsCompleted, actualRPE, duration, notes, isAMRAP, expectedSet, hasDuration, hasAMRAP } = parsed.value;
  if (editingHistory && expectedSet === undefined) return { error: "Reload this saved workout before making changes." };
  if (isAtHomePrimerExerciseName(exerciseName)) return { error: "Session prep is not a loggable training exercise" };
  const result = await withWorkoutTransaction(prisma, user.id, async (tx): Promise<WorkoutMutationResult> => {
    const session = await tx.workoutSession.findFirst({
      where: { id: sessionId, userId: user.id },
      include: { sets: true, workoutPlan: { include: { exercises: true } } },
    });
    if (!session) return { error: "Session not found" };
    if (session.completed !== editingHistory) return { error: editingHistory
      ? "This session is still open. Use Training to log it."
      : "This session is complete. Saved history has not been changed." };
    const meta = parseWorkoutSessionMeta(session.notes);
    const planExercise = session.workoutPlan?.exercises.find((exercise) => exercise.exerciseName === exerciseName);
    const existingSet = session.sets.find((set) => set.exerciseName === exerciseName && set.setNumber === setNumber);
    // Derive the foreign key from the owned session. Never trust a submitted planExerciseId.
    const isAuthorizedSwap = Boolean(meta?.swaps?.some((swap) => swap.swappedExerciseName === exerciseName));
    if (
      !editingHistory &&
      !planExercise &&
      !isAuthorizedSwap &&
      !meta?.retainedExerciseNames?.includes(exerciseName) &&
      !meta?.exercises?.some((exercise) => exercise.name === exerciseName) &&
      !meta?.addedExercises?.some((exercise) => exercise.name === exerciseName) &&
      !session.sets.some((set) => set.exerciseName === exerciseName)
    ) {
      return { error: "Exercise not found in this session. Refresh Training and try again." };
    }
    const loadUnit = getWorkoutSessionLoadUnit(session.notes);
    const current: SavedWorkoutSet | null = existingSet ? {
      weightUsed: workoutLoadToKg(existingSet.weightUsed, loadUnit), repsCompleted: existingSet.repsCompleted,
      actualRPE: existingSet.actualRPE, notes: existingSet.notes,
      ...(hasDuration || expectedSet?.duration !== undefined ? { duration: existingSet.duration ?? null } : {}),
    } : null;
    const savedSet = { weightUsed, repsCompleted, actualRPE, notes, ...(hasDuration ? { duration } : {}) };
    const savedDuration = hasDuration ? duration : existingSet?.duration ?? null;
    const savedAMRAP = hasAMRAP ? isAMRAP : existingSet?.isAMRAP ?? false;
    const identical = sameSavedWorkoutSet(current, savedSet) && existingSet?.duration === savedDuration && existingSet.isAMRAP === savedAMRAP;
    // A retry after a lost response is successful; a different edit from another tab requires review.
    if (identical) return { savedSet };
    // A missing baseline can create a set, but cannot overwrite an existing one.
    // The current snapshot includes timing only when the editor uses it.
    if (!sameSavedWorkoutSet(current, expectedSet ?? null) ||
      (current?.duration ?? null) !== (expectedSet?.duration ?? null)) {
      return { error: "This set changed in another tab or device. Review the saved values before replacing them.", conflict: true, savedSet: current };
    }
    if (loadUnit !== WORKOUT_LOAD_UNIT) {
      const normalizedMeta: WorkoutSessionMeta = meta ? { ...meta, loadUnit: WORKOUT_LOAD_UNIT } : {
        label: session.workoutPlan?.sessionName || session.notes || "Free Session", source: session.workoutPlanId ? "plan" : "free", loadUnit: WORKOUT_LOAD_UNIT,
      };
      for (const set of session.sets) {
        if (set.weightUsed != null) await tx.sessionSet.update({ where: { id: set.id }, data: { weightUsed: poundsToKg(set.weightUsed) } });
      }
      await tx.workoutSession.update({ where: { id: session.id }, data: { notes: serializeWorkoutSessionMeta(normalizedMeta) } });
    }
    const data = { weightUsed, repsCompleted, actualRPE, duration: savedDuration, isAMRAP: savedAMRAP, notes };
    if (existingSet) await tx.sessionSet.update({ where: { id: existingSet.id }, data });
    else await tx.sessionSet.create({ data: { workoutSessionId: session.id, planExerciseId: planExercise?.id ?? null, exerciseName, setNumber, ...data } });
    return { savedSet };
  });
  if (!result.error) {
    revalidateWorkoutSessionPaths();
    if (editingHistory) {
      revalidatePath(`/workout/history/${sessionId}`);
      revalidatePath(`/workout/exercise/${encodeURIComponent(exerciseName)}`);
    }
  }
  return result;
}

export async function deleteCompletedWorkoutSet(formData: FormData): Promise<WorkoutMutationResult> {
  const user = await getOrCreateCurrentUser();
  if (!user) return { error: "Not authenticated" };
  const target = parseWorkoutSetTarget(formData);
  const baseline = parseWorkoutSetBaseline(formData);
  if (!target.value) return { error: target.error };
  if (baseline.error || !baseline.expectedSet) return { error: baseline.error || "Reload the saved set before removing it." };
  let expectedDuration: number | null;
  const expectedAMRAP = formData.get("expectedAMRAP");
  try {
    const rawDuration = formData.get("expectedDuration");
    if (typeof rawDuration !== "string") throw new Error("Missing duration");
    expectedDuration = JSON.parse(rawDuration);
    if ((expectedDuration !== null && (!Number.isInteger(expectedDuration) || expectedDuration < 0)) ||
      (expectedAMRAP !== "true" && expectedAMRAP !== "false")) throw new Error("Invalid details");
  } catch {
    return { error: "Reload the saved set before removing it." };
  }
  const { sessionId, exerciseName, setNumber } = target.value;
  const result = await withWorkoutTransaction(prisma, user.id, async (tx): Promise<WorkoutMutationResult> => {
    const session = await tx.workoutSession.findFirst({
      where: { id: sessionId, userId: user.id }, include: { sets: true },
    });
    if (!session) return { error: "Session not found" };
    if (!session.completed) return { error: "This session is still open. Use Training to log it." };
    const set = session.sets.find((set) => set.exerciseName === exerciseName && set.setNumber === setNumber);
    if (!set) return {}; // A lost-response retry is already complete.
    const current: SavedWorkoutSet = {
      weightUsed: workoutLoadToKg(set.weightUsed, getWorkoutSessionLoadUnit(session.notes)),
      repsCompleted: set.repsCompleted, actualRPE: set.actualRPE, notes: set.notes,
    };
    if (!sameSavedWorkoutSet(current, baseline.expectedSet!) || set.duration !== expectedDuration || set.isAMRAP !== (expectedAMRAP === "true")) {
      return { error: "This set changed in another tab or device. Reload the session before removing it.", conflict: true, savedSet: current };
    }
    await tx.sessionSet.delete({ where: { id: set.id } });
    return {};
  });
  if (!result.error) {
    revalidateWorkoutSessionPaths();
    revalidatePath(`/workout/history/${sessionId}`);
    revalidatePath(`/workout/exercise/${encodeURIComponent(exerciseName)}`);
  }
  return result;
}

/** Correct the logged training day without changing the workout or its timing. */
export async function updateCompletedWorkoutDate(formData: FormData): Promise<WorkoutDateMutationResult> {
  const user = await getOrCreateCurrentUser();
  if (!user) return { error: "Not authenticated" };
  const sessionId = formText(formData, "sessionId");
  const trainingDate = formText(formData, "trainingDate");
  const expectedTrainingDate = formText(formData, "expectedTrainingDate");
  if (!sessionId || sessionId.length > 200) return { error: "Choose a saved workout." };
  const dateError = validateMeasurementDate(trainingDate, user.timezone);
  if (dateError) return { error: dateError };
  if (!isValidISODateString(expectedTrainingDate)) return { error: "Reload this workout before changing its date." };

  let exerciseNames: string[] = [];
  const result = await withWorkoutTransaction(prisma, user.id, async (tx): Promise<WorkoutDateMutationResult> => {
    const session = await tx.workoutSession.findFirst({
      where: { id: sessionId, userId: user.id }, include: { sets: true },
    });
    if (!session) return { error: "Session not found" };
    if (!session.completed) return { error: "Finish this session before changing its history date." };
    const currentDate = session.trainingDate.toISOString().slice(0, 10);
    exerciseNames = [...new Set(session.sets.map(set => set.exerciseName))];
    // A lost-response retry is already saved; other edits require review.
    if (currentDate === trainingDate) return { trainingDate: currentDate };
    if (currentDate !== expectedTrainingDate) return {
      error: "The date changed in another tab or device. Review the saved date before replacing it.",
      conflict: true, trainingDate: currentDate,
    };
    await tx.workoutSession.update({
      where: { id: session.id, userId: user.id, completed: true },
      data: { trainingDate: measurementDate(trainingDate) },
    });
    return { trainingDate };
  });
  if (!result.error) {
    revalidateWorkoutSessionPaths();
    revalidatePath(`/workout/history/${sessionId}`);
    for (const name of exerciseNames) revalidatePath(`/workout/exercise/${encodeURIComponent(name)}`);
  }
  return result;
}

export async function completeSession(sessionId: string): Promise<WorkoutMutationResult> {
  const user = await getOrCreateCurrentUser();
  if (!user) return { error: "Not authenticated" };
  const result = await withWorkoutTransaction(prisma, user.id, async (tx) => {
    const session = await tx.workoutSession.findFirst({ where: { id: sessionId, userId: user.id }, include: { _count: { select: { sets: true } } } });
    if (!session) return { error: "Session not found" };
    if (session.completed) return {};
    if (session._count.sets === 0) return { error: "Log at least one set before completing the session" };
    await tx.workoutSession.update({ where: { id: sessionId }, data: { completed: true, endTime: new Date() } });
    return {};
  });
  if (!result.error) revalidateWorkoutSessionPaths();
  return result;
}

export async function discardWorkoutSession(sessionId: string): Promise<WorkoutMutationResult> {
  const user = await getOrCreateCurrentUser();
  if (!user) return { error: "Not authenticated" };
  const result = await withWorkoutTransaction(prisma, user.id, async (tx) => {
    const session = await tx.workoutSession.findFirst({ where: { id: sessionId, userId: user.id } });
    // Already discarded is also a successful retry; completed history is never discarded here.
    if (!session) return {};
    if (session.completed) return { error: "Completed sessions cannot be discarded here" };
    await tx.workoutSession.delete({ where: { id: sessionId } });
    return {};
  });
  if (!result.error) revalidateWorkoutSessionPaths();
  return result;
}

export async function getSessionWithSets(sessionId: string) {
  const user = await getOrCreateCurrentUser();
  if (!user) return null;
  return prisma.workoutSession.findFirst({
    where: { id: sessionId, userId: user.id },
    include: {
      sets: { orderBy: [{ exerciseName: "asc" }, { setNumber: "asc" }] },
      workoutPlan: {
        include: { exercises: { orderBy: { sortOrder: "asc" } } },
      },
    },
  });
}

export async function getRecentSessions(userId: string, limit = 30) {
  const user = await getOrCreateCurrentUser();
  if (!user || user.id !== userId) return [];
  return prisma.workoutSession.findMany({
    where: { userId, completed: true },
    include: {
      sets: true,
      workoutPlan: {
        include: { exercises: { orderBy: { sortOrder: "asc" } } },
      },
    },
    orderBy: { trainingDate: "desc" },
    take: Number.isFinite(limit) ? Math.max(1, Math.min(100, Math.trunc(limit))) : 30,
  });
}

export async function getPreviousSessionSets(
  userId: string,
  planId: string
): Promise<
  Array<{
    exerciseName: string;
    setNumber: number;
    weightUsed: number | null;
    repsCompleted: number | null;
    actualRPE: number | null;
    duration?: number | null;
    notes?: string | null;
  }>
> {
  const user = await getOrCreateCurrentUser();
  if (!user || user.id !== userId) return [];
  const plan = await prisma.workoutPlan.findFirst({
    where: { id: planId, userId },
    include: { exercises: { orderBy: { sortOrder: "asc" } } },
  });
  if (!plan) return [];

  // Saturday moved from Sunday. One-off plans also draw lifts from multiple days.
  if (plan.dayOfWeek === 6 || (plan.dayOfWeek === 0 && !plan.isActive)) {
    const recentSessions = await prisma.workoutSession.findMany({
      where: { userId, completed: true },
      orderBy: { trainingDate: "desc" },
      take: 18,
      include: {
        sets: { orderBy: [{ exerciseName: "asc" }, { setNumber: "asc" }] },
      },
    });
    const seenIdentities = new Set<string>();
    const collected: Array<{
      exerciseName: string;
      setNumber: number;
      weightUsed: number | null;
      repsCompleted: number | null;
      actualRPE: number | null;
      duration?: number | null;
      notes?: string | null;
    }> = [];

    for (const session of recentSessions) {
      const loadUnit = getWorkoutSessionLoadUnit(session.notes);
      const newIdentities = new Set<string>();
      for (const set of session.sets) {
        if (isAtHomePrimerExerciseName(set.exerciseName)) continue;
        const hasRealPerformance =
          (set.repsCompleted != null && set.repsCompleted > 0) ||
          (set.duration != null && set.duration > 1);
        if (!hasRealPerformance) continue;
        const identity = previousPerformanceIdentity(set.exerciseName);
        if (seenIdentities.has(identity)) continue;
        newIdentities.add(identity);
        collected.push({
          exerciseName: set.exerciseName,
          setNumber: set.setNumber,
          weightUsed: workoutLoadToKg(set.weightUsed, loadUnit),
          repsCompleted: set.repsCompleted,
          actualRPE: set.actualRPE,
          notes: set.notes,
          ...(set.duration != null ? { duration: set.duration } : {}),
        });
      }
      for (const id of newIdentities) seenIdentities.add(id);
    }
    return collected;
  }

  const prevSession = await prisma.workoutSession.findFirst({
    where: {
      userId,
      workoutPlan: { userId, dayOfWeek: plan.dayOfWeek },
      completed: true,
    },
    orderBy: { trainingDate: "desc" },
    include: {
      sets: { orderBy: [{ exerciseName: "asc" }, { setNumber: "asc" }] },
    },
  });

  const sameDaySets = prevSession
    ? prevSession.sets
        .filter((set) => {
          if (isAtHomePrimerExerciseName(set.exerciseName)) return false;
          return (
            (set.repsCompleted != null && set.repsCompleted > 0) ||
            (set.duration != null && set.duration > 1)
          );
        })
        .map((set) => ({
          exerciseName: set.exerciseName,
          setNumber: set.setNumber,
          weightUsed: workoutLoadToKg(set.weightUsed, getWorkoutSessionLoadUnit(prevSession.notes)),
          repsCompleted: set.repsCompleted,
          actualRPE: set.actualRPE,
          notes: set.notes,
          ...(set.duration != null ? { duration: set.duration } : {}),
        }))
    : [];

  const planExercises = Array.isArray(plan.exercises) ? plan.exercises.filter(isLoggableTrainingExercise) : [];
  if (planExercises.length === 0) {
    return sameDaySets;
  }

  const sameDayIdentities = new Set(sameDaySets.map((set) => previousPerformanceIdentity(set.exerciseName)));
  const missingExerciseNames = planExercises
    .filter((exercise) => !previousPerformanceAliases(exercise.exerciseName).some((id) => sameDayIdentities.has(id)))
    .map((exercise) => exercise.exerciseName);

  if (missingExerciseNames.length === 0) {
    return sameDaySets;
  }

  const supplemental = await getPreviousSetsForExercises(userId, missingExerciseNames);
  return [...sameDaySets, ...supplemental];
}

export async function getExerciseHistory(userId: string, exerciseName: string) {
  const user = await getOrCreateCurrentUser();
  if (!user || user.id !== userId) return [];
  return prisma.sessionSet.findMany({
    where: {
      exerciseName,
      workoutSession: { userId },
    },
    include: {
      workoutSession: {
        select: { trainingDate: true, date: true, notes: true },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
}

export type ExerciseInsightSession = {
  date: string;
  sessionLabel: string;
  sets: Array<{
    setNumber: number;
    weightUsed: number | null;
    repsCompleted: number | null;
    duration: number | null;
    actualRPE: number | null;
    notes: string | null;
  }>;
  bestSetLabel: string;
  bestE1rmKg: number | null;
  volumeKg: number;
};

export type ExerciseInsightSummary = {
  exerciseName: string;
  totalSessions: number;
  totalSets: number;
  bestLoadKg: number | null;
  bestE1rmKg: number | null;
  bestVolumeSetKg: number;
  sessions: ExerciseInsightSession[];
};

export async function getExerciseInsightSummary(exerciseName: string): Promise<ExerciseInsightSummary | null> {
  const user = await getOrCreateCurrentUser();
  if (!user || !exerciseName?.trim()) return null;

  const targetIdentities = new Set(previousPerformanceAliases(exerciseName.trim()));
  const completedSessions = await prisma.workoutSession.findMany({
    where: { userId: user.id, completed: true },
    include: {
      sets: { orderBy: { setNumber: "asc" } },
      workoutPlan: { select: { sessionName: true } },
    },
    orderBy: { trainingDate: "desc" },
    take: 90,
  });

  const matchedSessions: ExerciseInsightSession[] = [];
  let totalSets = 0;
  let bestLoadKg: number | null = null;
  let bestE1rmKg: number | null = null;
  let bestVolumeSetKg = 0;

  for (const session of completedSessions) {
    const matchingSets = session.sets.filter(
      (set) =>
        set.exerciseName === exerciseName.trim() ||
        targetIdentities.has(previousPerformanceIdentity(set.exerciseName))
    );
    if (!matchingSets.length) continue;

    const loadUnit = getWorkoutSessionLoadUnit(session.notes);
    const meta = parseWorkoutSessionMeta(session.notes);
    const sessionLabel = meta?.label || session.workoutPlan?.sessionName || "Training session";

    let sessionVolume = 0;
    let sessionBestE1rm: number | null = null;
    let sessionBestWeight = -1;
    let sessionBestLabel = "--";

    const normalizedSets = matchingSets.map((set) => {
      const weightKg = workoutLoadToKg(set.weightUsed, loadUnit);
      const roundedWeight = weightKg != null ? Math.round(weightKg * 100) / 100 : null;
      const vol = calculateSetVolume(roundedWeight, set.repsCompleted, "kg");
      const e1rm = estimateOneRepMax(roundedWeight, set.repsCompleted);

      totalSets += 1;
      sessionVolume += vol;
      if (roundedWeight != null && (bestLoadKg == null || roundedWeight > bestLoadKg)) {
        bestLoadKg = roundedWeight;
      }
      if (e1rm != null && (bestE1rmKg == null || e1rm > bestE1rmKg)) {
        bestE1rmKg = e1rm;
      }
      if (vol > bestVolumeSetKg) {
        bestVolumeSetKg = Math.round(vol);
      }
      if (e1rm != null && (sessionBestE1rm == null || e1rm > sessionBestE1rm)) {
        sessionBestE1rm = e1rm;
      }
      const score = roundedWeight ?? 0;
      if (score >= sessionBestWeight) {
        sessionBestWeight = score;
        sessionBestLabel =
          set.repsCompleted != null
            ? `${roundedWeight ?? 0} kg × ${set.repsCompleted}`
            : set.duration != null
              ? `${roundedWeight ?? 0} kg × ${set.duration}s`
              : `${roundedWeight ?? 0} kg`;
      }

      return {
        setNumber: set.setNumber,
        weightUsed: roundedWeight,
        repsCompleted: set.repsCompleted,
        duration: set.duration ?? null,
        actualRPE: set.actualRPE,
        notes: set.notes,
      };
    });

    matchedSessions.push({
      date: session.trainingDate.toISOString().slice(0, 10),
      sessionLabel,
      sets: normalizedSets,
      bestSetLabel: sessionBestLabel,
      bestE1rmKg: sessionBestE1rm,
      volumeKg: Math.round(sessionVolume),
    });
  }

  return {
    exerciseName: exerciseName.trim(),
    totalSessions: matchedSessions.length,
    totalSets,
    bestLoadKg,
    bestE1rmKg,
    bestVolumeSetKg,
    sessions: matchedSessions.slice(0, 10),
  };
}

export async function updateOpenSessionFlexibility(formData: FormData): Promise<{ error?: string }> {
  const user = await getOrCreateCurrentUser();
  if (!user) return { error: "Not authenticated" };

  const sessionId = formText(formData, "sessionId");
  const action = formText(formData, "action");
  const exerciseName = formText(formData, "exerciseName");
  if (!sessionId || !exerciseName || exerciseName.length > 240 || isAtHomePrimerExerciseName(exerciseName)) {
    return { error: "Invalid exercise adjustment." };
  }

  const result = await withWorkoutTransaction(prisma, user.id, async (tx) => {
    const session = await tx.workoutSession.findFirst({
      where: { id: sessionId, userId: user.id },
      include: { workoutPlan: true },
    });
    if (!session) return { error: "Session not found" };
    if (session.completed) return { error: "Completed sessions cannot be modified here." };

    const meta: WorkoutSessionMeta = parseWorkoutSessionMeta(session.notes) ?? {
      label: session.workoutPlan?.sessionName || "Training Session",
      source: session.workoutPlanId ? "plan" : "free",
      loadUnit: WORKOUT_LOAD_UNIT,
    };

    const nowIso = new Date().toISOString();

    if (action === "swap") {
      const targetName = formText(formData, "swappedExerciseName");
      if (!targetName || targetName.length > 240 || isAtHomePrimerExerciseName(targetName)) {
        return { error: "Choose a valid substitute exercise." };
      }
      const existingSwaps = (meta.swaps ?? []).filter((s) => s.originalExerciseName !== exerciseName);
      meta.swaps =
        targetName === exerciseName
          ? existingSwaps
          : [...existingSwaps, { originalExerciseName: exerciseName, swappedExerciseName: targetName, swappedAt: nowIso }];
    } else if (action === "skip") {
      const reason = formText(formData, "reason") as SkipReasonCode;
      if (!(reason in SKIP_REASON_LABELS)) return { error: "Choose a valid skip reason." };
      const others = (meta.skippedExercises ?? []).filter((s) => s.exerciseName !== exerciseName);
      meta.skippedExercises = [...others, { exerciseName, reason, skippedAt: nowIso }];
    } else if (action === "unskip") {
      meta.skippedExercises = (meta.skippedExercises ?? []).filter((s) => s.exerciseName !== exerciseName);
    } else if (action === "extra_sets") {
      const delta = Number(formText(formData, "extraSets"));
      if (!Number.isInteger(delta) || delta < 0 || delta > 10) return { error: "Invalid extra set count." };
      meta.extraSetsByExercise = { ...(meta.extraSetsByExercise ?? {}), [exerciseName]: delta };
    } else {
      return { error: "Unsupported flexibility action." };
    }

    await tx.workoutSession.update({
      where: { id: session.id },
      data: { notes: serializeWorkoutSessionMeta(meta) },
    });
    return {};
  });

  if (!result.error) {
    revalidateWorkoutSessionPaths();
  }
  return result;
}

/** Undo only the save that produced this toast. A later correction must win. */
export async function undoOpenWorkoutSet(formData: FormData): Promise<WorkoutMutationResult> {
  const target = parseWorkoutSetTarget(formData);
  if (!target.value) return { error: target.error };
  const { sessionId, exerciseName, setNumber } = target.value;
  const { expectedSet } = parseWorkoutSetBaseline(formData);
  const rawRestore = formData.get("restoreSet");
  if (!expectedSet || typeof rawRestore !== "string") {
    return { error: "Could not verify this save. Review the set before changing it." };
  }
  if (rawRestore !== "null") {
    // Restoring an edit is another in-place correction. Use the same validation,
    // owner lock and baseline check as logging, including timed and legacy sets.
    const form = new FormData();
    form.set("expectedSet", rawRestore);
    const { expectedSet: previous } = parseWorkoutSetBaseline(form);
    if (!previous) return { error: "Could not verify the previous set values." };
    form.set("sessionId", sessionId);
    form.set("exerciseName", exerciseName);
    form.set("setNumber", String(setNumber));
    form.set("expectedSet", JSON.stringify(expectedSet));
    for (const field of ["weightUsed", "repsCompleted", "actualRPE", "notes"] as const) {
      if (previous[field] != null) form.set(field, String(previous[field]));
    }
    if (expectedSet.duration !== undefined && previous.duration !== undefined) {
      form.set("duration", String(previous.duration ?? ""));
    }
    return logSet(form);
  }

  const user = await getOrCreateCurrentUser();
  if (!user) return { error: "Not authenticated" };
  const result = await withWorkoutTransaction(prisma, user.id, async (tx): Promise<WorkoutMutationResult> => {
    const session = await tx.workoutSession.findFirst({
      where: { id: sessionId, userId: user.id },
      include: { sets: true },
    });
    if (!session) return { error: "Session not found" };
    if (session.completed) return { error: "This session is already complete." };

    const existing = session.sets.find((s) => s.exerciseName === exerciseName && s.setNumber === setNumber);
    if (!existing) return {}; // Already removed after a lost response.
    const current: SavedWorkoutSet = {
      weightUsed: workoutLoadToKg(existing.weightUsed, getWorkoutSessionLoadUnit(session.notes)),
      repsCompleted: existing.repsCompleted,
      actualRPE: existing.actualRPE,
      duration: existing.duration,
      notes: existing.notes,
    };
    if (!sameSavedWorkoutSet(current, expectedSet) || (current.duration ?? null) !== (expectedSet.duration ?? null)) {
      return { error: "This set changed after you saved it. The newer values were kept.", conflict: true, savedSet: current };
    }
    await tx.sessionSet.delete({ where: { id: existing.id } });
    return {};
  });

  if (!result.error) revalidateWorkoutSessionPaths();
  return result;
}

/**
 * Fetches most recent completed sets for an arbitrary list of exercises (used by one-off / catch-up sessions).
 */
export async function getPreviousSetsForExercises(
  userId: string,
  exerciseNames: string[]
): Promise<
  Array<{
    exerciseName: string;
    setNumber: number;
    weightUsed: number | null;
    repsCompleted: number | null;
    actualRPE: number | null;
    duration?: number | null;
    notes?: string | null;
  }>
> {
  const user = await getOrCreateCurrentUser();
  if (!user || user.id !== userId || exerciseNames.length === 0) return [];

  const wantedIdentities = new Set(exerciseNames.flatMap(previousPerformanceAliases));
  const recentSessions = await prisma.workoutSession.findMany({
    where: { userId, completed: true },
    orderBy: { trainingDate: "desc" },
    take: 24,
    include: {
      sets: { orderBy: [{ exerciseName: "asc" }, { setNumber: "asc" }] },
    },
  });

  const seenIdentities = new Set<string>();
  const collected: Array<{
    exerciseName: string;
    setNumber: number;
    weightUsed: number | null;
    repsCompleted: number | null;
    actualRPE: number | null;
    duration?: number | null;
    notes?: string | null;
  }> = [];

  for (const session of recentSessions) {
    const loadUnit = getWorkoutSessionLoadUnit(session.notes);
    const addedThisSession = new Set<string>();
    for (const set of session.sets) {
      if (isAtHomePrimerExerciseName(set.exerciseName)) continue;
      const hasRealPerformance =
        (set.repsCompleted != null && set.repsCompleted > 0) ||
        (set.duration != null && set.duration > 1);
      if (!hasRealPerformance) continue;
      const identity = previousPerformanceIdentity(set.exerciseName);
      if (!wantedIdentities.has(identity) || seenIdentities.has(identity)) continue;
      addedThisSession.add(identity);
      collected.push({
        exerciseName: set.exerciseName,
        setNumber: set.setNumber,
        weightUsed: workoutLoadToKg(set.weightUsed, loadUnit),
        repsCompleted: set.repsCompleted,
        actualRPE: set.actualRPE,
        notes: set.notes,
        ...(set.duration != null ? { duration: set.duration } : {}),
      });
    }
    for (const id of addedThisSession) seenIdentities.add(id);
    if (seenIdentities.size >= wantedIdentities.size) break;
  }

  return collected;
}

/**
 * Computes the current Mon–Sun week's missed/under-volume mandatory sets for the Weekly Catch-Up Generator.
 */
export async function getWeeklyCatchUpReport(
  userId: string,
  timezone?: string
): Promise<WeeklyCatchUpReport | null> {
  const user = await getOrCreateCurrentUser();
  if (!user || user.id !== userId) return null;

  const effectiveTz = user.timezone ?? timezone;
  const currentTrainingDate = getTrainingDate(new Date(), effectiveTz);
  const todayDate = currentTrainingDate.toISOString().slice(0, 10);
  const startOfWeek = new Date(currentTrainingDate);
  startOfWeek.setUTCDate(startOfWeek.getUTCDate() - ((startOfWeek.getUTCDay() + 6) % 7));
  const endOfWeek = new Date(startOfWeek);
  endOfWeek.setUTCDate(endOfWeek.getUTCDate() + 6);

  const completedSessions = await prisma.workoutSession.findMany({
    where: {
      userId,
      completed: true,
      trainingDate: { gte: startOfWeek, lte: endOfWeek },
    },
    include: {
      sets: { orderBy: { setNumber: "asc" } },
      workoutPlan: { select: { dayOfWeek: true, sessionName: true } },
    },
    orderBy: { trainingDate: "asc" },
  });

  return computeWeeklyCatchUpReport({
    todayDate,
    completedSessions: completedSessions.map((session) => ({
      id: session.id,
      trainingDate: session.trainingDate.toISOString().slice(0, 10),
      completed: session.completed,
      notes: session.notes,
      workoutPlan: session.workoutPlan,
      sets: session.sets.map((s) => ({
        exerciseName: s.exerciseName,
        setNumber: s.setNumber,
        weightUsed: s.weightUsed,
        repsCompleted: s.repsCompleted,
        duration: s.duration,
      })),
    })),
  });
}

const VALID_CATCH_UP_MUSCLE_GROUPS = new Set<string>([
  "Chest",
  "Back",
  "Legs",
  "Shoulders",
  "Arms",
  "Core",
  "Cardio",
  "Full Body",
]);

/**
 * Merges missed weekly catch-up sets into an open workout session's metadata
 * (combining extra sets for matching exercises and appending distinct catch-up
 * movements) without touching logged sets, swaps, or skip states.
 */
export async function addCatchUpExercisesToOpenSession(
  formData: FormData
): Promise<{ error?: string; addedSetCount?: number }> {
  const user = await getOrCreateCurrentUser();
  if (!user) return { error: "Not authenticated" };

  const sessionId = formText(formData, "sessionId");
  if (!sessionId || sessionId.length > 200) {
    return { error: "Choose an active workout session." };
  }

  const validatedExtraSets: Record<string, number> = {};
  const rawExtra = formData.get("extraSetsByExercise");
  if (rawExtra != null && String(rawExtra).trim() !== "") {
    let parsedExtra: unknown;
    try {
      parsedExtra = JSON.parse(String(rawExtra));
    } catch {
      return { error: "Invalid extra sets payload." };
    }
    if (!parsedExtra || typeof parsedExtra !== "object" || Array.isArray(parsedExtra)) {
      return { error: "Invalid extra sets payload." };
    }
    const entries = Object.entries(parsedExtra as Record<string, unknown>);
    if (entries.length > 50) {
      return { error: "Too many exercise adjustments in one request." };
    }
    for (const [rawName, rawDelta] of entries) {
      const name = rawName.trim();
      if (!name || name.length > 240 || isAtHomePrimerExerciseName(name)) {
        return { error: "Invalid exercise name for catch-up sets." };
      }
      if (typeof rawDelta !== "number" || !Number.isInteger(rawDelta) || rawDelta < 0 || rawDelta > 20) {
        return { error: "Invalid extra set count." };
      }
      if (rawDelta > 0) {
        validatedExtraSets[name] = rawDelta;
      }
    }
  }

  const validatedAppended: WorkoutTemplateExercise[] = [];
  const rawAppended = formData.get("appendedExercises");
  if (rawAppended != null && String(rawAppended).trim() !== "") {
    let parsedAppended: unknown;
    try {
      parsedAppended = JSON.parse(String(rawAppended));
    } catch {
      return { error: "Invalid catch-up exercises payload." };
    }
    if (!Array.isArray(parsedAppended) || parsedAppended.length > 25) {
      return { error: "Invalid catch-up exercises payload." };
    }
    for (const item of parsedAppended) {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        return { error: "Invalid catch-up exercise entry." };
      }
      const ex = item as Record<string, unknown>;
      if (
        typeof ex.name !== "string" ||
        !ex.name.trim() ||
        ex.name.length > 240 ||
        isAtHomePrimerExerciseName(ex.name) ||
        typeof ex.sets !== "number" ||
        !Number.isInteger(ex.sets) ||
        ex.sets < 1 ||
        ex.sets > 20 ||
        typeof ex.reps !== "string" ||
        !ex.reps.trim() ||
        ex.reps.length > 80 ||
        typeof ex.restSeconds !== "number" ||
        !Number.isInteger(ex.restSeconds) ||
        ex.restSeconds < 0 ||
        ex.restSeconds > 7200 ||
        (ex.supersetGroup != null && (typeof ex.supersetGroup !== "string" || ex.supersetGroup.length > 20)) ||
        (ex.notes != null && (typeof ex.notes !== "string" || ex.notes.length > 2000))
      ) {
        return { error: "Invalid catch-up exercise entry." };
      }
      const name = ex.name.trim();
      const muscleGroup: MuscleGroup =
        typeof ex.muscleGroup === "string" && VALID_CATCH_UP_MUSCLE_GROUPS.has(ex.muscleGroup)
          ? (ex.muscleGroup as MuscleGroup)
          : "Full Body";
      const exerciseId =
        typeof ex.exerciseId === "string" && ex.exerciseId.trim()
          ? ex.exerciseId.trim().slice(0, 120)
          : `catchup-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
      validatedAppended.push({
        exerciseId,
        name,
        muscleGroup,
        sets: ex.sets,
        reps: ex.reps.trim(),
        restSeconds: ex.restSeconds,
        ...(typeof ex.supersetGroup === "string" && ex.supersetGroup.trim()
          ? { supersetGroup: ex.supersetGroup.trim() }
          : {}),
        ...(typeof ex.notes === "string" && ex.notes.trim() ? { notes: ex.notes.trim() } : {}),
      });
    }
  }

  if (Object.keys(validatedExtraSets).length === 0 && validatedAppended.length === 0) {
    return { error: "Select at least one catch-up exercise to add." };
  }

  const result = await withWorkoutTransaction(prisma, user.id, async (tx) => {
    const session = await tx.workoutSession.findFirst({
      where: { id: sessionId, userId: user.id },
      include: { workoutPlan: true },
    });
    if (!session) return { error: "Session not found" };
    if (session.completed) return { error: "Completed sessions cannot be modified here." };

    const meta: WorkoutSessionMeta = parseWorkoutSessionMeta(session.notes) ?? {
      label: session.workoutPlan?.sessionName || "Training Session",
      source: session.workoutPlanId ? "plan" : "free",
      loadUnit: WORKOUT_LOAD_UNIT,
    };

    let addedSetCount = 0;

    const nextExtraSets: Record<string, number> = { ...(meta.extraSetsByExercise ?? {}) };
    for (const [name, delta] of Object.entries(validatedExtraSets)) {
      const current = Number.isInteger(nextExtraSets[name]) && nextExtraSets[name] > 0 ? nextExtraSets[name] : 0;
      const updated = Math.min(20, current + delta);
      const actualAdded = updated - current;
      if (actualAdded > 0) {
        nextExtraSets[name] = updated;
        addedSetCount += actualAdded;
      }
    }
    if (Object.keys(nextExtraSets).length > 0) {
      meta.extraSetsByExercise = nextExtraSets;
    }

    const nextAdded: WorkoutTemplateExercise[] = (meta.addedExercises ?? []).map((ex) => ({ ...ex }));
    for (const incoming of validatedAppended) {
      const incomingId = previousPerformanceIdentity(incoming.name);
      const existingIdx = nextAdded.findIndex((ex) => previousPerformanceIdentity(ex.name) === incomingId);
      if (existingIdx >= 0) {
        const existing = nextAdded[existingIdx];
        const updatedSets = Math.min(20, existing.sets + incoming.sets);
        const actualAdded = updatedSets - existing.sets;
        nextAdded[existingIdx] = { ...existing, sets: updatedSets };
        addedSetCount += actualAdded;
      } else {
        nextAdded.push(incoming);
        addedSetCount += incoming.sets;
      }
    }
    if (nextAdded.length > 0) {
      meta.addedExercises = nextAdded;
    }

    await tx.workoutSession.update({
      where: { id: session.id },
      data: { notes: serializeWorkoutSessionMeta(meta) },
    });

    return { addedSetCount };
  });

  if (!result.error) {
    revalidateWorkoutSessionPaths();
  }
  return result;
}
