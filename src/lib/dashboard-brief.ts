import { prisma } from "@/lib/db";
import { addDaysToDateString, getTodayDateString, getTrainingDate } from "@/lib/dates";
import { DEFAULT_WORKOUT_PLAN, isOptionalPlanExercise } from "@/lib/default-workout-plan";
import { measurementDate } from "@/lib/measurement-input";
import { stepSyncInstalled } from "@/lib/step-sync/schema";
import { evaluateAutoSyncReadiness } from "@/lib/step-sync/status";
import { trainingJournalInstalled } from "@/lib/training-journal-storage";
import { isAtHomePrimerExerciseName, isContinuousTrainingExercise, isLoggableTrainingExercise } from "@/lib/training-session";

export type DashboardSupplementItem = {
  id: string;
  name: string;
  amount: string | null;
  time: string | null;
  notes: string | null;
  revision: string;
};

export type DashboardSupplementPreset = {
  name: string;
  amount: string | null;
};

export type DashboardLedgerBrief = {
  todayDate: string;
  recordedByDate: Record<string, string>;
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
  todayRecovery: {
    energy: number;
    soreness: number;
    sleepHours: number | null;
    notes: string | null;
    revision: string;
  } | null;
  todaySupplements: DashboardSupplementItem[];
  supplementPresets: DashboardSupplementPreset[];
  stepSync: {
    paired: boolean;
    deviceLabel: string | null;
    relativeSyncLabel: string;
    isStale: boolean;
    todayStatus: "auto" | "manual" | "pending";
    yesterdayStatus: "auto" | "manual" | "before-pairing" | "missing";
  } | null;
};

const DEFAULT_SUPPLEMENT_PRESETS: DashboardSupplementPreset[] = [
  { name: "Creatine", amount: "5 g" },
  { name: "Electrolytes", amount: "1 serving" },
  { name: "Vitamin D3", amount: "2000 IU" },
];

export async function getDashboardLedgerBrief(
  userId: string,
  timezone?: string
): Promise<DashboardLedgerBrief> {
  const plannedWorkingSets = DEFAULT_WORKOUT_PLAN.flatMap((d) => d.exercises)
    .filter(isLoggableTrainingExercise)
    .filter((ex) => !isContinuousTrainingExercise(ex.exerciseName) && !isOptionalPlanExercise(ex))
    .reduce((sum, ex) => sum + ex.sets, 0);

  const plannedFlows = DEFAULT_WORKOUT_PLAN.flatMap((d) => d.exercises)
    .filter(isLoggableTrainingExercise)
    .filter((ex) => isContinuousTrainingExercise(ex.exerciseName)).length;

  const todayStr = getTodayDateString(timezone);
  const currentTrainingDate = getTrainingDate(new Date(), timezone);
  const startOfWeek = new Date(currentTrainingDate);
  startOfWeek.setUTCDate(startOfWeek.getUTCDate() - ((startOfWeek.getUTCDay() + 6) % 7));

  const sevenDaysAgo = measurementDate(addDaysToDateString(todayStr, -6));
  const thirtyDaysAgo = measurementDate(addDaysToDateString(todayStr, -29));
  const todayUtc = measurementDate(todayStr);

  const [journalInstalled, syncInstalled] = await Promise.all([
    trainingJournalInstalled(),
    stepSyncInstalled(),
  ]);

  const [weekSessions, recentDailyLogs, latestRecovery, todayRecoveryRow, recentSupplements, syncConnection] =
    await Promise.all([
      prisma.workoutSession.findMany({
        where: {
          userId,
          completed: true,
          trainingDate: { gte: startOfWeek, lte: currentTrainingDate },
        },
        include: { sets: true },
        orderBy: { createdAt: "asc" },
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
      journalInstalled
        ? prisma.recoveryCheckIn.findUnique({
            where: { userId_date: { userId, date: todayUtc } },
          })
        : Promise.resolve(null),
      journalInstalled
        ? prisma.supplementEntry.findMany({
            where: { userId, date: { gte: thirtyDaysAgo, lte: todayUtc } },
            orderBy: { updatedAt: "desc" },
          })
        : Promise.resolve([]),
      syncInstalled
        ? prisma.stepSyncConnection.findUnique({
            where: { userId },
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

  const todaySupplements: DashboardSupplementItem[] = recentSupplements
    .filter((s) => s.date.toISOString().slice(0, 10) === todayStr)
    .map((s) => ({
      id: s.id,
      name: s.name,
      amount: s.amount,
      time: s.time,
      notes: s.notes,
      revision: s.updatedAt.toISOString(),
    }));

  const seenNames = new Set<string>();
  const supplementPresets: DashboardSupplementPreset[] = [];
  for (const item of [...recentSupplements, ...DEFAULT_SUPPLEMENT_PRESETS]) {
    const key = item.name.trim().toLowerCase();
    if (!key || seenNames.has(key)) continue;
    seenNames.add(key);
    supplementPresets.push({ name: item.name.trim(), amount: item.amount ?? null });
    if (supplementPresets.length >= 6) break;
  }

  let stepSync: DashboardLedgerBrief["stepSync"] = null;
  if (syncInstalled) {
    const entriesByDate: Record<string, number | null> = {};
    for (const d of recentDailyLogs) {
      entriesByDate[d.date.toISOString().slice(0, 10)] = d.steps;
    }
    const recordsByDate: Record<string, { lastSteps: number | null; blocked: boolean }> = {};
    if (syncConnection && typeof prisma.stepSyncRecord?.findMany === "function") {
      const records = await prisma.stepSyncRecord.findMany({
        where: { connectionId: syncConnection.id, date: { gte: sevenDaysAgo, lte: todayUtc } },
      });
      for (const r of records) {
        recordsByDate[r.date.toISOString().slice(0, 10)] = {
          lastSteps: r.lastSteps,
          blocked: r.blocked,
        };
      }
    }
    const evalSync = evaluateAutoSyncReadiness({
      paired: Boolean(syncConnection?.tokenHash),
      deviceLabel: syncConnection?.deviceLabel ?? null,
      timezone: timezone ?? "UTC",
      startedOn: syncConnection?.startedOn?.toISOString().slice(0, 10) ?? null,
      pairedAt: syncConnection?.pairedAt?.toISOString() ?? null,
      lastSyncAt: syncConnection?.lastSyncAt?.toISOString() ?? null,
      entriesByDate,
      recordsByDate,
    });
    stepSync = {
      paired: evalSync.paired,
      deviceLabel: evalSync.deviceLabel,
      relativeSyncLabel: evalSync.relativeSyncLabel,
      isStale: evalSync.isStale,
      todayStatus: evalSync.todayStatus,
      yesterdayStatus: evalSync.yesterdayStatus,
    };
  }

  return {
    todayDate: todayStr,
    recordedByDate: Object.fromEntries(weekSessions.map(session => [session.trainingDate.toISOString().slice(0, 10), session.id])),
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
    todayRecovery: todayRecoveryRow
      ? {
          energy: todayRecoveryRow.energy,
          soreness: todayRecoveryRow.soreness,
          sleepHours: todayRecoveryRow.sleepHours,
          notes: todayRecoveryRow.notes,
          revision: todayRecoveryRow.updatedAt.toISOString(),
        }
      : null,
    todaySupplements,
    supplementPresets,
    stepSync,
  };
}
