import { DEFAULT_WORKOUT_PLAN_VERSION } from "@/lib/default-workout-plan";
import { getOneOffWorkoutDayForDate } from "@/lib/one-off-workout-plans";
import {
  getWorkoutPlanContentHash,
  isCurrentWorkoutPlanContent,
  type WorkoutPlanForHash,
} from "@/lib/workout-plan-version";
import { parseWorkoutSessionMeta } from "@/lib/workout-session-meta";

type SessionWithOptionalPlan = {
  id: string;
  workoutPlanId: string | null;
  notes: string | null;
  workoutPlan?: (WorkoutPlanForHash & { isActive: boolean }) | null;
};

export function isCurrentPlanBackedWorkoutSession(session: SessionWithOptionalPlan) {
  if (!session.workoutPlanId) {
    return true;
  }

  const plan = session.workoutPlan;
  const meta = parseWorkoutSessionMeta(session.notes);
  if (meta?.oneOffDate) {
    const oneOffDay = getOneOffWorkoutDayForDate(meta.oneOffDate);
    if (!plan || !oneOffDay) return false;
    return getWorkoutPlanContentHash(plan) === getWorkoutPlanContentHash(oneOffDay);
  }

  if (!plan?.isActive || !isCurrentWorkoutPlanContent(plan)) {
    return false;
  }

  if (!meta?.planTemplateVersion && !meta?.planContentHash) {
    return true;
  }

  return (
    meta.planTemplateVersion === DEFAULT_WORKOUT_PLAN_VERSION &&
    meta.planContentHash === getWorkoutPlanContentHash(plan)
  );
}

export function getStaleOpenPlanSessionIds(sessions: SessionWithOptionalPlan[]) {
  return sessions
    .filter((session) => session.workoutPlanId && !isCurrentPlanBackedWorkoutSession(session))
    .map((session) => session.id);
}
