import type { Metadata } from "next";
import { getTodayMobilityLogs } from "@/actions/mobility";
import { getLatestPainCheckIn } from "@/actions/pain";
import { prisma } from "@/lib/db";
import { getTodayDateString, getTrainingDate, getTrainingDayOfWeek } from "@/lib/dates";
import { getOrCreateCurrentUser } from "@/lib/current-user";
import { getWorkoutSessionLoadUnit, parseWorkoutSessionMeta } from "@/lib/workout-session-meta";
import { workoutLoadToKg } from "@/lib/units";
import {
  getPreviousSessionSets,
  getPreviousSetsForExercises,
  getTodaysPlan,
  getWeeklyCatchUpReport,
} from "@/actions/workout";
import { WorkoutPageClient } from "@/components/workout/WorkoutPageClient";
import { isCurrentPlanBackedWorkoutSession } from "@/lib/workout-session-state";
import { isAtHomePrimerExerciseName, isContinuousTrainingExercise, isLoggableTrainingExercise, KETTLEBELL_FLOWS } from "@/lib/training-session";
import { mergeSavedSessionExercises } from "@/lib/workout-session-exercises";
import { previousPerformanceIdentity } from "@/lib/workout-prescription";

export const metadata: Metadata = {
  title: "Training | Athanor",
  description: "Run today's programmed training session, build custom sessions, save templates, and log every set.",
};

export default async function WorkoutPage() {
  const user = await getOrCreateCurrentUser();
  if (!user) {
    return null;
  }

  const [todayPlan, painCheckIn, catchUpReport, todayMobilityLogs] = await Promise.all([
    getTodaysPlan(user.id, user.timezone),
    getLatestPainCheckIn(user.id),
    getWeeklyCatchUpReport(user.id, user.timezone),
    getTodayMobilityLogs(user.id, user.timezone),
  ]);
  const todaysPain = painCheckIn?.date === getTodayDateString(user.timezone) ? painCheckIn : null;
  const saunaRecoveryLogged = todayMobilityLogs.some((log) => log.type === "POST_WORKOUT");
  const now = new Date();
  const currentTrainingDate = getTrainingDate(now, user.timezone);
  const trainingDayOfWeek = getTrainingDayOfWeek(now, user.timezone);
  const oneOff = todayPlan && "completedSessionId" in todayPlan ? todayPlan : null;

  const openSessions = await prisma.workoutSession.findMany({
    where: {
      userId: user.id,
      completed: false,
    },
    include: {
      // Keep the last performed set discoverable after a reload, even in a superset.
      sets: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
      workoutPlan: {
        include: {
          exercises: { orderBy: { sortOrder: "asc" } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });
  const openSession = openSessions.find(isCurrentPlanBackedWorkoutSession) ?? openSessions[0] ?? null;

  let activeSession = null;
  if (openSession) {
    const meta = parseWorkoutSessionMeta(openSession.notes);
    const loadUnit = getWorkoutSessionLoadUnit(openSession.notes);
    const baseExercises = (
      openSession.workoutPlan?.exercises ??
      meta?.exercises?.map((exercise, index) => ({
        id: `${exercise.exerciseId}-${index}`,
        exerciseName: exercise.name,
        sets: exercise.sets,
        reps: exercise.reps,
        tempo: null,
        restSeconds: exercise.restSeconds,
        targetRPE: null,
        cues: exercise.notes ?? null,
        supersetGroup: exercise.supersetGroup ?? null,
        exerciseType: "WORKING",
      })) ??
      []
    ).filter(isLoggableTrainingExercise).filter((exercise) =>
      !meta?.oneOffDate || exercise.exerciseName !== KETTLEBELL_FLOWS.fridayWarrior ||
      openSession.sets.some((set) => set.exerciseName === exercise.exerciseName)
    );

    const baseExerciseNames = new Set(
      baseExercises.map((exercise) => exercise.exerciseName.trim().toLowerCase())
    );
    const addedExercises = (meta?.addedExercises ?? [])
      .filter((exercise) => !baseExerciseNames.has(exercise.name.trim().toLowerCase()))
      .map((exercise, index) => ({
        id: exercise.exerciseId || `catchup-added-${index}`,
        exerciseName: exercise.name,
        sets: exercise.sets,
        reps: exercise.reps,
        tempo: null,
        restSeconds: exercise.restSeconds,
        targetRPE: null,
        cues: exercise.notes ?? null,
        supersetGroup: exercise.supersetGroup ?? null,
        exerciseType: isContinuousTrainingExercise(exercise.name) ? "TIMED" : "ACCESSORY",
      }))
      .filter(isLoggableTrainingExercise);

    const exercises = [...baseExercises, ...addedExercises];

    let previousSets = openSession.workoutPlanId
      ? await getPreviousSessionSets(user.id, openSession.workoutPlanId)
      : await getPreviousSetsForExercises(
          user.id,
          exercises.map((ex) => ex.exerciseName)
        );

    if (openSession.workoutPlanId && addedExercises.length > 0) {
      const addedPrevSets = await getPreviousSetsForExercises(
        user.id,
        addedExercises.map((ex) => ex.exerciseName)
      );
      if (addedPrevSets.length > 0) {
        const seenPrev = new Set(
          previousSets.map((set) => `${previousPerformanceIdentity(set.exerciseName)}:${set.setNumber}`)
        );
        previousSets = [
          ...previousSets,
          ...addedPrevSets.filter(
            (set) => !seenPrev.has(`${previousPerformanceIdentity(set.exerciseName)}:${set.setNumber}`)
          ),
        ];
      }
    }

    activeSession = {
      id: openSession.id,
      sessionName: meta?.label || openSession.workoutPlan?.sessionName || "Custom Session",
      startTime: openSession.startTime?.toISOString() ?? new Date().toISOString(),
      trainingDate: openSession.trainingDate.toISOString().split("T")[0],
      isStale: openSession.trainingDate.getTime() !== currentTrainingDate.getTime(),
      exercises: mergeSavedSessionExercises(exercises, openSession.sets.filter((set) => !isAtHomePrimerExerciseName(set.exerciseName))),
      sets: openSession.sets
        .filter((set) => !isAtHomePrimerExerciseName(set.exerciseName))
        .map((set) => ({
          exerciseName: set.exerciseName,
          setNumber: set.setNumber,
          weightUsed: workoutLoadToKg(set.weightUsed, loadUnit),
          repsCompleted: set.repsCompleted,
          actualRPE: set.actualRPE,
          notes: set.notes,
          duration: set.duration,
        })),
      previousSets,
      initialFlexibility: {
        swaps: meta?.swaps ?? [],
        skipped: meta?.skippedExercises ?? [],
        extraSets: meta?.extraSetsByExercise ?? {},
      },
    };
  }

  return (
    <WorkoutPageClient
      offlineAccountId={user.supabaseUserId}
      todayPlan={todayPlan ? {
        id: todayPlan.id,
        completedSessionId: oneOff?.completedSessionId,
        dayOfWeek: todayPlan.dayOfWeek,
        sessionName: todayPlan.sessionName,
        exercises: todayPlan.exercises.filter(isLoggableTrainingExercise),
      } : null}
      activeSession={activeSession}
      catchUpReport={oneOff ? null : catchUpReport}
      trainingDayOfWeek={trainingDayOfWeek}
      todayBackPain={todaysPain?.lowerBackPain}
      footPainGateActive={(todaysPain?.footPain ?? 0) >= 3}
      saunaRecoveryLogged={saunaRecoveryLogged}
    />
  );
}
