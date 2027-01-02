import type { Metadata } from "next";
import { getMobilityHistory, getTodayMobilityLogs } from "@/actions/mobility";
import { getHomeCoreWeek } from "@/actions/home-core";
import { getLatestPainCheckIn } from "@/actions/pain";
import { MobilityPageClient } from "@/components/mobility/MobilityPageClient";
import type { SerializedMobilityLog } from "@/components/mobility/mobility-history";
import { getTodayDateString, getTrainingDate, getTrainingDayOfWeek } from "@/lib/dates";
import { getOrCreateCurrentUser } from "@/lib/current-user";
import { resolveActiveTrainingSession } from "@/lib/active-training-session";
import { getMobilityProgramDay } from "@/lib/mobility";

export const metadata: Metadata = {
  title: "Mobility | Athanor",
  description: "Run mobility and recovery flows, practise beginner home core strength, and log completion.",
};

export default async function MobilityPage() {
  const user = await getOrCreateCurrentUser();
  if (!user) {
    return null;
  }

  const calendarDayOfWeek = getTrainingDayOfWeek(new Date(), user.timezone);
  const currentTrainingDate = getTrainingDate(new Date(), user.timezone);
  const todayDate = getTodayDateString(user.timezone);

  // The protocol follows the session being started or resumed, never the
  // calendar weekday — otherwise resuming an earlier session, or a week whose
  // training days have moved, serves a protocol for a different workout.
  const activeSession = await resolveActiveTrainingSession(
    user.id,
    user.timezone,
    currentTrainingDate
  );
  const dayOfWeek = getMobilityProgramDay(activeSession.sessionKey, calendarDayOfWeek);

  const [logs, history, painCheckIn, homeCoreWeek] = await Promise.all([
    getTodayMobilityLogs(user.id, user.timezone),
    getMobilityHistory(user.id, 60),
    getLatestPainCheckIn(user.id),
    getHomeCoreWeek(user.id),
  ]);

  const completedTypes = logs.map((log) => log.type);
  const recentHistory: SerializedMobilityLog[] = history.map((entry) => ({
    id: entry.id,
    date: entry.date.toISOString().slice(0, 10),
    type: entry.type,
    version: entry.version,
    completed: entry.completed,
  }));

  const todayFootPain =
    painCheckIn && painCheckIn.date === todayDate
      ? painCheckIn.footPain
      : null;

  const calendarDayName = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    timeZone: user.timezone || undefined,
  }).format(new Date());

  return (
    <MobilityPageClient
      dayOfWeek={dayOfWeek}
      dayLabel={calendarDayName}
      sessionName={activeSession.sessionName}
      isResumedSession={activeSession.isResumed}
      completedTypes={completedTypes}
      recentHistory={recentHistory}
      todayDate={todayDate}
      painCheckIn={painCheckIn}
      todayFootPain={todayFootPain}
      timezone={user.timezone}
      homeCoreWeek={homeCoreWeek}
    />
  );
}
