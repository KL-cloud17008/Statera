import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { getOrCreateCurrentUser } from "@/lib/current-user";
import { getTodayDateString } from "@/lib/dates";
import { buildTrainingAnalytics } from "@/lib/training-analytics";
import { TrainingAnalyticsClient } from "@/components/workout/TrainingAnalyticsClient";

export const metadata: Metadata = {
  title: "Training Analytics | Athanor",
  description: "Weekly working-set compliance, muscle-group volume, skipped-exercise tracking, pain correlation, and key lift progression.",
};

export default async function TrainingAnalyticsPage() {
  const user = await getOrCreateCurrentUser();
  if (!user) {
    return null;
  }

  const todayDate = getTodayDateString(user.timezone);

  const [sessions, painCheckIns] = await Promise.all([
    prisma.workoutSession.findMany({
      where: { userId: user.id, completed: true },
      include: {
        sets: { orderBy: { setNumber: "asc" } },
        workoutPlan: {
          include: {
            exercises: { orderBy: { sortOrder: "asc" } },
          },
        },
      },
      orderBy: { trainingDate: "desc" },
      take: 140,
    }),
    prisma.painCheckIn.findMany({
      where: { userId: user.id },
      orderBy: { date: "desc" },
      take: 90,
    }),
  ]);

  const report = buildTrainingAnalytics({
    sessions: sessions.map((session) => ({
      id: session.id,
      trainingDate: session.trainingDate.toISOString().slice(0, 10),
      completed: session.completed,
      notes: session.notes,
      workoutPlan: session.workoutPlan
        ? {
            dayOfWeek: session.workoutPlan.dayOfWeek,
            sessionName: session.workoutPlan.sessionName,
            exercises: session.workoutPlan.exercises.map((ex) => ({
              exerciseName: ex.exerciseName,
              sets: ex.sets,
              reps: ex.reps,
              exerciseType: ex.exerciseType,
              cues: ex.cues,
            })),
          }
        : null,
      sets: session.sets.map((set) => ({
        exerciseName: set.exerciseName,
        setNumber: set.setNumber,
        weightUsed: set.weightUsed,
        repsCompleted: set.repsCompleted,
        duration: set.duration,
        actualRPE: set.actualRPE,
      })),
    })),
    painCheckIns: painCheckIns.map((p) => ({
      date: p.date.toISOString().slice(0, 10),
      footPain: p.footPain,
      lowerBackPain: p.lowerBackPain,
    })),
    todayDate,
    weekCount: 6,
  });

  return <TrainingAnalyticsClient report={report} />;
}
