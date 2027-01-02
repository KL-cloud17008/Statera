import type { Metadata } from "next";
import Link from "next/link";
import { getLatestPainCheckIn } from "@/actions/pain";
import { getTrainingJournal } from "@/actions/training-journal";
import { getWorkoutPlans, getWorkoutPlanDayStatuses } from "@/actions/workout";
import { Button } from "@/components/ui/button";
import { PageTitle, Section } from "@/components/ui/ledger";
import { getOrCreateCurrentUser } from "@/lib/current-user";
import { getTodayDateString, getTrainingDayOfWeek } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { getSchedulePreview } from "@/lib/one-off-workout-plans";
import { suggestWorkout } from "@/lib/workout-suggestions";

export const metadata: Metadata = { title: "Workout suggestions | Athanor" };

export default async function WorkoutSuggestionsPage() {
  const user = await getOrCreateCurrentUser();
  if (!user) return null;
  const plans = await getWorkoutPlans(user.id);
  const [statuses, journal, latestPain, active] = await Promise.all([
    getWorkoutPlanDayStatuses(user.id, user.timezone),
    getTrainingJournal(""),
    getLatestPainCheckIn(user.id),
    prisma.workoutSession.findFirst({ where: { userId: user.id, completed: false }, select: { id: true } }),
  ]);
  const today = getTodayDateString(user.timezone);
  const pain = latestPain?.date === today ? latestPain : null;
  const special = getSchedulePreview(today);
  const todayPlans = special ? [
    ...plans.filter((plan) => plan.dayOfWeek !== special.dayOfWeek && statuses.some((s) => s.dayOfWeek === plan.dayOfWeek)),
    { ...special, id: statuses.find((s) => s.dayOfWeek === special.dayOfWeek)?.planId ?? special.id },
  ] : plans;
  const recovery = journal?.available ? journal.recovery : null;
  const suggestion = suggestWorkout({
    plans: todayPlans, statuses, dayOfWeek: getTrainingDayOfWeek(new Date(), user.timezone), active: Boolean(active), recovery,
    footPain: pain?.footPain ?? null, backPain: pain?.lowerBackPain ?? null,
  });
  return <>
    <PageTitle title="Workout suggestions" action={<Button asChild variant="secondary"><Link href="/workout">Back to Training</Link></Button>} />
    <Section title={suggestion.title} className="mt-6 min-w-0 rounded-panel border border-rule bg-raised p-5 sm:p-6">
      <p className="max-w-xl text-body text-secondary">{suggestion.details}</p>
      {recovery ? <p className="num mt-3 whitespace-normal rounded-control border border-rule bg-sunken p-3 text-caption text-secondary">Today’s check-in · Energy {recovery.energy}/5 · Soreness {recovery.soreness}/10{recovery.sleepHours == null ? "" : ` · ${recovery.sleepHours} h sleep`}</p> : null}
      <div className="mt-5 flex min-w-0 flex-wrap items-center gap-3 border-t border-rule pt-4">
        <Button asChild className="min-h-12"><Link href={suggestion.href}>{suggestion.action}</Link></Button>
        {journal?.available ? <Button asChild variant="secondary" className="min-h-12"><Link href="/workout/journal#recovery">{recovery ? "Review check-in" : "Log recovery"}</Link></Button> : null}
      </div>
    </Section>
  </>;
}
