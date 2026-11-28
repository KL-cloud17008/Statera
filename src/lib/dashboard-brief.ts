import { prisma } from "@/lib/db";
import { addDaysToDateString, getTodayDateString, getTrainingDate, parseDate } from "@/lib/dates";
import { DEFAULT_WORKOUT_PLAN } from "@/lib/default-workout-plan";
import { trainingJournalInstalled } from "@/lib/training-journal-storage";
import { isAtHomePrimerExerciseName, isContinuousTrainingExercise, isLoggableTrainingExercise } from "@/lib/training-session";

export type DashboardLedgerBrief = {
  plannedWorkingSets: number;
  completedWorkingSets: number;
  plannedFlows: number;
  completedFlows: number;
  sevenDayStepAvg: number | null;
  recentStepDaysLogged: number;
  recovery: {
    date: string;
    energy: number;
    soreness: number;
    sleepHours: number | null;
  } | null;
};

export async function getDashboardLedgerBrief(
  userId: string,
  timezone?: string
): Promise<DashboardLedgerBrief> {
  const plannedWorkingSets = DEFAULT_WORKOUT_PLAN.flatMap((d) => d.exercises)
    .filter(isLoggableTrainingExercise)
    .filter((ex) => !isContinuousTrainingExercise(ex.exerciseName))
    .reduce((sum, ex) => sum + ex.sets, 0);

  const plannedFlows = DEFAULT_WORKOUT_PLAN.flatMap((d) => d.exercises)
    .filter(isLoggableTrainingExercise)
    .filter((ex) => isContinuousTrainingExercise(ex.exerciseName)).length;

  const todayStr = getTodayDateString(timezone);
  const currentTrainingDate = getTrainingDate(new Date(), timezone);
  const startOfWeek = new Date(currentTrainingDate);
  startOfWeek.setUTCDate(startOfWeek.getUTCDate() - startOfWeek.getUTCDay());

  const sevenDaysAgo = parseDate(addDaysToDateString(todayStr, -6));
  const todayUtc = parseDate(todayStr);

  const journalInstalled = await trainingJournalInstalled();

  const [weekSessions, recentDailyLogs, latestRecovery] = await Promise.all([
    prisma.workoutSession.findMany({
      where: {
        userId,
        completed: true,
        trainingDate: { gte: startOfWeek, lte: currentTrainingDate },
      },
      include: { sets: true },
    }),
    prisma.dailyLog.findMany({
      where: {
        userId,
        date: { gte: sevenDaysAgo, lte: todayUtc },
      },
      orderBy: { date: "desc" },
    }),
    journalInstalled
      ? prisma.recoveryCheckIn.findFirst({
          where: { userId },
          orderBy: { date: "desc" },
        })
      : Promise.resolve(null),
  ]);

  let completedWorkingSets = 0;
  let completedFlows = 0;
  for (const session of weekSessions) {
    for (const set of session.sets) {
      if (isAtHomePrimerExerciseName(set.exerciseName)) continue;
      if (isContinuousTrainingExercise(set.exerciseName)) completedFlows += 1;
      else completedWorkingSets += 1;
    }
  }

  const loggedSteps = recentDailyLogs.filter((d) => d.steps != null);
  const sevenDayStepAvg =
    loggedSteps.length > 0
      ? Math.round(loggedSteps.reduce((sum, d) => sum + (d.steps ?? 0), 0) / loggedSteps.length)
      : null;

  return {
    plannedWorkingSets,
    completedWorkingSets,
    plannedFlows,
    completedFlows,
    sevenDayStepAvg,
    recentStepDaysLogged: loggedSteps.length,
    recovery: latestRecovery
      ? {
          date: latestRecovery.date.toISOString().slice(0, 10),
          energy: latestRecovery.energy,
          soreness: latestRecovery.soreness,
          sleepHours: latestRecovery.sleepHours,
        }
      : null,
  };
}
