import type { Metadata } from "next";
import { getTodayMobilityLogs } from "@/actions/mobility";
import { getLatestPainCheckIn } from "@/actions/pain";
import { getWeeklyCatchUpReport, getWorkoutPlanDayStatuses } from "@/actions/workout";
import { DashboardPageClient } from "@/components/dashboard/DashboardPageClient";
import { DashboardQuickCheckIn } from "@/components/dashboard/DashboardQuickCheckIn";
import { WeeklyCatchUpBuilder } from "@/components/workout/WeeklyCatchUpBuilder";
import { getOrCreateCurrentUser } from "@/lib/current-user";
import { getDashboardLedgerBrief } from "@/lib/dashboard-brief";
import { getTrainingDayOfWeek } from "@/lib/dates";
import { getOneOffWorkoutDayForDate } from "@/lib/one-off-workout-plans";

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
  const hasFixedOneOffToday = Boolean(getOneOffWorkoutDayForDate(ledgerBrief.todayDate));
  const showSaturdayCatchUp = Boolean(
    trainingDayOfWeek === 6 &&
      !hasFixedOneOffToday &&
      !hasOpenSession &&
      catchUpReport &&
      (catchUpReport.deficitExercises.length > 0 || catchUpReport.missedFlows.length > 0)
  );

  return (
    <DashboardPageClient
      workoutDayStatuses={workoutDayStatuses}
      mobilitySummary={{ completedTypes: todayMobilityLogs.map((log) => log.type) }}
      timezone={user.timezone}
      trainingDayOfWeek={trainingDayOfWeek}
      painCheckIn={painCheckIn}
      ledgerBrief={ledgerBrief}
      weekDayStatuses={catchUpReport?.dayBreakdown ?? null}
      catchUpSlot={
        showSaturdayCatchUp && catchUpReport ? (
          <WeeklyCatchUpBuilder report={catchUpReport} hasActiveSession={hasOpenSession} compact />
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
