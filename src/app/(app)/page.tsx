import type { Metadata } from "next";
import { getTodayMobilityLogs } from "@/actions/mobility";
import { getLatestPainCheckIn } from "@/actions/pain";
import { getWorkoutPlanDayStatuses } from "@/actions/workout";
import { DashboardPageClient } from "@/components/dashboard/DashboardPageClient";
import { DashboardQuickCheckIn } from "@/components/dashboard/DashboardQuickCheckIn";
import { getOrCreateCurrentUser } from "@/lib/current-user";
import { getDashboardLedgerBrief } from "@/lib/dashboard-brief";
import { getTrainingDayOfWeek } from "@/lib/dates";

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
  const [todayMobilityLogs, workoutDayStatuses, painCheckIn, ledgerBrief] = await Promise.all([
    getTodayMobilityLogs(user.id, user.timezone),
    getWorkoutPlanDayStatuses(user.id, user.timezone),
    getLatestPainCheckIn(user.id),
    getDashboardLedgerBrief(user.id, user.timezone),
  ]);

  const todayPain = painCheckIn?.date === ledgerBrief.todayDate ? painCheckIn : null;

  return (
    <DashboardPageClient
      workoutDayStatuses={workoutDayStatuses}
      mobilitySummary={{ completedTypes: todayMobilityLogs.map((log) => log.type) }}
      timezone={user.timezone}
      trainingDayOfWeek={trainingDayOfWeek}
      painCheckIn={painCheckIn}
      ledgerBrief={ledgerBrief}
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
