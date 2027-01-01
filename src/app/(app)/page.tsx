import type { Metadata } from "next";
import { getTodayMobilityLogs } from "@/actions/mobility";
import { getLatestPainCheckIn } from "@/actions/pain";
import { getWeeklyCatchUpReport, getWorkoutPlanDayStatuses } from "@/actions/workout";
import { DashboardPageClient } from "@/components/dashboard/DashboardPageClient";
import { DashboardQuickCheckIn } from "@/components/dashboard/DashboardQuickCheckIn";
import { RestSaunaCheckInButton } from "@/components/workout/RestSaunaCheckInButton";
import { WeeklyCatchUpBuilder } from "@/components/workout/WeeklyCatchUpBuilder";
import { getOrCreateCurrentUser } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import { getDashboardLedgerBrief } from "@/lib/dashboard-brief";
import { getTrainingDayOfWeek } from "@/lib/dates";
import { getPlanDayForDate } from "@/lib/plan-preview";

export const metadata: Metadata = {
  title: "Dashboard | Athanor",
  description: "Today's training programme and mobility routine.",
};

export default async function DashboardPage() {
  const user = await getOrCreateCurrentUser();
  if (!user) {
    return null;
  }

  const trainingDayOfWeek = getTrainingDayOfWeek(new Date(), user.timezone);
  const [todayMobilityLogs, workoutDayStatuses, painCheckIn, ledgerBrief, catchUpReport] = await Promise.all([
    getTodayMobilityLogs(user.id, user.timezone),
    getWorkoutPlanDayStatuses(user.id, user.timezone),
    getLatestPainCheckIn(user.id),
    getDashboardLedgerBrief(user.id, user.timezone),
    getWeeklyCatchUpReport(user.id, user.timezone),
  ]);

  const todayPain = painCheckIn?.date === ledgerBrief.todayDate ? painCheckIn : null;
  const hasOpenSession = workoutDayStatuses.some((d) => d.status === "resume");
  // The weekly brief only includes finished sessions. Read just the saved
  // targets for the plan being resumed, never a different open workout.
  const sessionId = workoutDayStatuses.find((day) => day.status === "resume")?.sessionId;
  const activeSets = sessionId
    ? await prisma.sessionSet.findMany({
        where: { workoutSessionId: sessionId, workoutSession: { userId: user.id, completed: false } },
        select: { exerciseName: true, setNumber: true, planExercise: { select: { exerciseName: true } } },
      })
    : null;
  const isRestDayToday = getPlanDayForDate(ledgerBrief.todayDate, trainingDayOfWeek) == null;
  const saunaRecoveryLogged = todayMobilityLogs.some((log) => log.type === "POST_WORKOUT");
  const showSundayCatchUp = Boolean(
    trainingDayOfWeek === 0 &&
      isRestDayToday &&
      !hasOpenSession &&
      catchUpReport &&
      (catchUpReport.deficitExercises.length > 0 || catchUpReport.missedFlows.length > 0)
  );

  return (
    <DashboardPageClient
      workoutDayStatuses={workoutDayStatuses}
      activeSets={activeSets}
      mobilitySummary={{ completedTypes: todayMobilityLogs.map((log) => log.type) }}
      timezone={user.timezone}
      trainingDayOfWeek={trainingDayOfWeek}
      painCheckIn={painCheckIn}
      ledgerBrief={ledgerBrief}
      weekDayStatuses={catchUpReport?.dayBreakdown ?? null}
      missedSetsThisWeek={catchUpReport?.totalDeficitSets ?? 0}
      catchUpSlot={
        showSundayCatchUp && catchUpReport ? (
          <details className="mt-3">
            <summary className="flex min-h-12 cursor-pointer items-center text-caption text-secondary">Review missed sets (optional)</summary>
            <WeeklyCatchUpBuilder report={catchUpReport} hasActiveSession={hasOpenSession} compact />
          </details>
        ) : null
      }
      restCheckInSlot={
        isRestDayToday && !hasOpenSession ? (
          <RestSaunaCheckInButton initialLogged={saunaRecoveryLogged} />
        ) : null
      }
      quickCheckInSlot={
        <DashboardQuickCheckIn
          todayDate={ledgerBrief.todayDate}
          todayPain={todayPain}
          todayRecovery={ledgerBrief.todayRecovery}
          todaySupplements={ledgerBrief.todaySupplements}
          supplementPresets={ledgerBrief.supplementPresets}
        />
      }
    />
  );
}
