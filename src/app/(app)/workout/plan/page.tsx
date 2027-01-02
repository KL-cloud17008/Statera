import type { Metadata } from "next";
import Link from "next/link";
import { BarChart3, ClipboardList, Moon } from "lucide-react";
import { getLatestPainCheckIn } from "@/actions/pain";
import { getWorkoutPlanDayStatuses, getWorkoutPlans } from "@/actions/workout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Notice, PageTitle, Section } from "@/components/ui/ledger";
import { SessionPrepStrip } from "@/components/workout/SessionPrepStrip";
import { ExerciseFormGuide } from "@/components/workout/ExerciseFormGuide";
import { PlanSearch } from "@/components/workout/PlanSearch";
import { PlanExerciseDrawerTrigger } from "@/components/workout/PlanExerciseDrawerTrigger";
import { WorkoutSessionActionButton } from "@/components/workout/WorkoutSessionActionButton";
import { WorkoutPlanResetButton } from "@/components/workout/WorkoutPlanResetButton";
import { getOrCreateCurrentUser } from "@/lib/current-user";
import { getTodayDateString, getTrainingDayOfWeek } from "@/lib/dates";
import {
  ADJUSTED_WEEK_HEADER_COPY,
  BACK_PAIN_RULES,
  DEFAULT_WORKOUT_PLAN_VERSION,
  FOOT_LOAD_RULES,
  LOWER_BODY_WARMUP,
  LOWER_B_BACK_PAIN_READINESS_NOTE,
  PROGRESSIVE_OVERLOAD_RULES,
  WEEKLY_SET_SUMMARY,
  getRestDayInfo,
  isBackPainGatedExercise,
  isOptionalPlanExercise,
} from "@/lib/default-workout-plan";
import { getMobilityProgram, getRequiredLaterRecoveryTitle } from "@/lib/mobility";
import { SUNDAY_DEC_27_2026_NAME, getSchedulePreview } from "@/lib/one-off-workout-plans";
import { DAY_NAMES } from "@/lib/plan-preview";
import { formatExerciseDose } from "@/lib/workout-prescription";
import { isContinuousTrainingExercise, isLoggableTrainingExercise } from "@/lib/training-session";
import { cn } from "@/lib/utils";

const PLAN_DAYS = [1, 2, 3, 4, 5, 6, 0] as const;

export const metadata: Metadata = {
  title: "Training Plan | Athanor",
  description: "Review the current training phase, weekly protocol rhythm, exercise order, and rest guidance.",
};

export default async function WorkoutPlanPage() {
  const user = await getOrCreateCurrentUser();
  if (!user) {
    return null;
  }

  // Both plan readers ensure the active snapshot matches the canonical
  // template. Seed once before reading statuses so two concurrent rotations
  // cannot race when this page is rendered or prefetched on mobile.
  const plans = await getWorkoutPlans(user.id);
  const [dayStatuses, painCheckIn] = await Promise.all([
    getWorkoutPlanDayStatuses(user.id, user.timezone),
    getLatestPainCheckIn(user.id),
  ]);
  const todayBackPain =
    painCheckIn && painCheckIn.date === getTodayDateString(user.timezone)
      ? (painCheckIn.lowerBackPain ?? null)
      : null;
  const backPainGateActive = todayBackPain != null && todayBackPain >= 3;
  const plansByDay = new Map(plans.map((plan) => [plan.dayOfWeek, plan]));
  const statusByDay = new Map(dayStatuses.map((status) => [status.dayOfWeek, status]));
  const special = getSchedulePreview(getTodayDateString(user.timezone));
  const christmas = special?.sessionName === SUNDAY_DEC_27_2026_NAME;
  const shownPlan = (day: number) => special?.dayOfWeek === day ? special
    : christmas && !statusByDay.has(day) ? undefined : plansByDay.get(day);
  const trainingDayOfWeek = getTrainingDayOfWeek(new Date(), user.timezone);

  const allLoggableNonFlow = plans
    .flatMap((p) => p.exercises)
    .filter(isLoggableTrainingExercise)
    .filter((ex) => !isContinuousTrainingExercise(ex.exerciseName));
  const weeklyWorkingSets = allLoggableNonFlow
    .filter((ex) => !isOptionalPlanExercise(ex))
    .reduce((sum, ex) => sum + ex.sets, 0);
  const weeklyOptionalSets = allLoggableNonFlow
    .filter((ex) => isOptionalPlanExercise(ex))
    .reduce((sum, ex) => sum + ex.sets, 0);
  const scheduled = (day: number) => christmas ? !!shownPlan(day) : plansByDay.has(day);
  const trainingDayNames = PLAN_DAYS.filter(scheduled).map((dayOfWeek) =>
    DAY_NAMES[dayOfWeek].slice(0, 3)
  );
  const restDayNames = PLAN_DAYS.filter((dayOfWeek) => !scheduled(dayOfWeek)).map((dayOfWeek) =>
    DAY_NAMES[dayOfWeek].slice(0, 3)
  );
  const trainingDaySummary =
    trainingDayNames.join(",") === "Mon,Tue,Wed,Thu,Fri,Sat" ? "Mon–Sat" : trainingDayNames.join(", ");
  const restDaySummary = restDayNames.join(" & ") || "None";

  return (
    <>
      <PageTitle
        title="Full plan"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="secondary" size="sm" className="min-h-11">
              <Link href="/workout/analytics">
                <BarChart3 className="size-4" />
                Analytics
              </Link>
            </Button>
          </div>
        }
      />

      {plans.length > 0 && (
        <div className="mb-4 min-w-0 space-y-2">
          <nav
            aria-label="Plan days"
            className="grid grid-cols-7 gap-0.5 rounded-control border border-rule bg-sunken p-1"
          >
            {PLAN_DAYS.map((dayOfWeek) => {
              const day = DAY_NAMES[dayOfWeek];
              const dayPlan = shownPlan(dayOfWeek);
              const dayLoggable = dayPlan?.exercises.filter(isLoggableTrainingExercise) ?? [];
              const daySets = dayLoggable
                .filter((ex) => !isContinuousTrainingExercise(ex.exerciseName) && !isOptionalPlanExercise(ex))
                .reduce((s, ex) => s + ex.sets, 0);
              const dayOptionalSets = dayLoggable
                .filter((ex) => !isContinuousTrainingExercise(ex.exerciseName) && isOptionalPlanExercise(ex))
                .reduce((s, ex) => s + ex.sets, 0);
              const dayFlowCount = dayLoggable.filter((ex) => isContinuousTrainingExercise(ex.exerciseName)).length;
              const isToday = dayOfWeek === trainingDayOfWeek;
              return (
                <a
                  key={day}
                  aria-label={isToday ? `${day} · Today` : day}
                  aria-current={isToday ? "location" : undefined}
                  href={`#${day.toLowerCase()}`}
                  className={cn(
                    "inline-flex min-h-12 flex-col items-center justify-center rounded-control px-1 py-1.5 text-caption font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent",
                    isToday
                      ? "bg-ink text-on-ink"
                      : "text-secondary hover:bg-raised hover:text-primary"
                  )}
                >
                  <span className="lg:hidden">{day.slice(0, 3)}</span>
                  <span className="hidden lg:inline">{day}</span>
                  <span
                    className={cn(
                      "num text-[11px] font-normal md:inline",
                      !isToday && "hidden",
                      isToday ? "text-on-ink/80" : "text-tertiary"
                    )}
                  >
                    {isToday ? "Today" : dayPlan
                      ? `${daySets}s${dayOptionalSets ? `+${dayOptionalSets}` : ""}${dayFlowCount ? ` + ${dayFlowCount}F` : ""}`
                      : "Rest"}
                  </span>
                </a>
              );
            })}
          </nav>
          <PlanSearch days={PLAN_DAYS.map(day => ({
            name: DAY_NAMES[day],
            movements: shownPlan(day)?.exercises.filter(isLoggableTrainingExercise).map(ex => ex.exerciseName) ?? [],
          }))} />
        </div>
      )}
      {plans.length > 0 ? (
        <section
          aria-label="Weekly programme overview"
          className="min-w-0 rounded-panel border border-rule bg-raised p-5 sm:p-6"
        >
          <div className="flex flex-col items-start justify-between gap-3 sm:flex-row">
            <div className="min-w-0 flex-1">
              <p className="text-caption font-medium text-tertiary">Weekly protocol</p>
              <p className="mt-1.5 max-w-3xl text-body leading-relaxed text-secondary">
                {christmas
                  ? "Rest on 25 and 26 December. Sunday’s session counts towards your usual weekly target. Lower A resumes on Monday."
                  : ADJUSTED_WEEK_HEADER_COPY}
              </p>
            </div>
            <span className="num shrink-0 rounded-pill border border-rule bg-sunken px-2.5 py-0.5 font-mono text-caption text-secondary">
              {DEFAULT_WORKOUT_PLAN_VERSION}
            </span>
          </div>

          <dl className="mt-5 grid grid-cols-1 gap-4 border-t border-rule pt-4 sm:grid-cols-3">
            <div className="min-w-0">
              <dt className="text-caption font-medium text-tertiary">Weekly sets</dt>
              <dd className="num mt-1 text-2xl font-semibold tracking-tight text-accent sm:text-3xl">
                {weeklyWorkingSets} sets
              </dd>
              <dd className="num mt-0.5 text-caption text-tertiary whitespace-normal">
                {weeklyOptionalSets > 0 ? `+ ${weeklyOptionalSets} optional · carries included` : "Carry rounds included"}
              </dd>
            </div>

            <div className="min-w-0">
              <dt className="text-caption font-medium text-tertiary">Training rhythm</dt>
              <dd className="num mt-1 text-2xl font-semibold tracking-tight text-primary sm:text-3xl">
                {trainingDaySummary}
              </dd>
              <dd className="num mt-0.5 text-caption text-tertiary whitespace-normal">
                {trainingDayNames.length} strength sessions / week
              </dd>
            </div>

            <div className="min-w-0">
              <dt className="text-caption font-medium text-tertiary">Complete rest</dt>
              <dd className="num mt-1 text-2xl font-semibold tracking-tight text-primary sm:text-3xl">
                {restDaySummary}
              </dd>
              <dd className="mt-0.5 text-caption text-tertiary">
                Sleep &amp; stay home · no lifting, no sauna
              </dd>
            </div>
          </dl>


        </section>
      ) : (
        <Section className="mt-6">
          <EmptyState
            icon={ClipboardList}
            title="No saved training plan"
            description="Use the custom session builder on the Training page to start immediately."
          />
        </Section>
      )}

      {special ? (
        <Notice tone="accent" className="mt-5">
          {christmas ? "27 December only" : "Today only"} · <a className="inline-flex min-h-11 max-w-full items-center underline" href={`#${DAY_NAMES[special.dayOfWeek].toLowerCase()}`}>{special.sessionName}</a>.
          {" "}The weekly targets above stay the same.
        </Notice>
      ) : null}

      <div className="mt-5 min-w-0 rounded-panel border border-rule bg-raised px-4 py-1 sm:px-5">
        <details>
          <summary className="flex min-h-12 cursor-pointer items-center text-body font-medium text-primary focus-visible:outline-2 focus-visible:outline-accent">
            Load rules, progression &amp; preparation
          </summary>
          <div className="space-y-6 border-t border-rule pt-4 pb-5">
            <div className="grid gap-x-8 gap-y-6 lg:grid-cols-2">
              <RuleList title="Foot-load rules" rules={FOOT_LOAD_RULES} />
              <RuleList title="Back-pain rules" rules={BACK_PAIN_RULES} />
            </div>

            <div className="border-t border-rule pt-4">
              <p className="text-caption font-semibold uppercase tracking-wider text-tertiary">Progressive overload</p>
              <div className="mt-2.5 grid gap-2 md:grid-cols-2">
                {PROGRESSIVE_OVERLOAD_RULES.map((rule) => (
                  <p key={rule} className="text-row text-secondary">
                    {rule}
                  </p>
                ))}
              </div>
            </div>

            <div className="border-t border-rule pt-4">
              <p className="mb-2 text-caption font-semibold uppercase tracking-wider text-tertiary">Session prep</p>
              <SessionPrepStrip note="Use controlled ramp-up sets before working sets." />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-4">
              <WorkoutPlanResetButton />
              <span className="font-mono text-caption text-tertiary">{DEFAULT_WORKOUT_PLAN_VERSION}</span>
            </div>
          </div>
        </details>
      </div>

      <div className="mt-6 grid items-start gap-6 xl:grid-cols-2">
        {PLAN_DAYS.map((dayOfWeek) => {
          const day = DAY_NAMES[dayOfWeek];
          const plan = shownPlan(dayOfWeek);
          const status = statusByDay.get(dayOfWeek);
          const loggableExercises = plan?.exercises.filter(isLoggableTrainingExercise) ?? [];
          const workingCount = loggableExercises.length;
          const flows = loggableExercises.filter((exercise) => isContinuousTrainingExercise(exercise.exerciseName));
          const totalSets = loggableExercises
            .filter((exercise) => !isContinuousTrainingExercise(exercise.exerciseName) && !isOptionalPlanExercise(exercise))
            .reduce((sum, exercise) => sum + exercise.sets, 0);
          const optionalSets = loggableExercises
            .filter((exercise) => !isContinuousTrainingExercise(exercise.exerciseName) && isOptionalPlanExercise(exercise))
            .reduce((sum, exercise) => sum + exercise.sets, 0);
          const showBackReadiness = loggableExercises.some((exercise) => isBackPainGatedExercise(exercise.exerciseName));
          const restInfo = !plan ? getRestDayInfo(dayOfWeek) : null;
          const isToday = dayOfWeek === trainingDayOfWeek;

          if (!plan) {
            return (
              <section
                key={day}
                id={day.toLowerCase()}
                aria-label={`${day} complete rest day`}
                className={cn(
                  "min-w-0 scroll-mt-20 rounded-panel border bg-raised p-5 sm:p-6 xl:col-span-2",
                  isToday ? "border-accent ring-1 ring-accent/25" : "border-rule"
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Moon className="size-4 text-tertiary" aria-hidden />
                    <h2 className="text-body-lg font-semibold text-primary">{day}</h2>
                    {isToday ? <Badge variant="accent">Today</Badge> : null}
                  </div>
                  <Badge variant="secondary">Complete Rest</Badge>
                </div>
                <p className="mt-3 text-body font-medium text-primary">
                  {restInfo?.title ?? "Complete Rest Day — Sleep & Stay Home"}
                </p>
                <p className="mt-1.5 max-w-3xl text-row leading-relaxed text-secondary">
                  {restInfo?.description ?? "No lifting and no sauna today. Sleep in and stay home."}
                </p>
              </section>
            );
          }

          return (
            <section
              key={day}
              id={day.toLowerCase()}
              aria-label={`${day} training protocol`}
              className={cn(
                "min-w-0 scroll-mt-20 rounded-panel border bg-raised p-5 sm:p-6",
                isToday ? "border-accent ring-1 ring-accent/25" : "border-rule"
              )}
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-rule pb-3.5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-body-lg font-semibold text-primary">{day}</h2>
                    {isToday ? <Badge variant="accent">Today</Badge> : null}
                    <span className="num rounded-pill border border-rule bg-sunken px-2.5 py-0.5 text-caption font-medium text-secondary whitespace-normal">
                      {totalSets} sets{optionalSets > 0 ? ` +${optionalSets} opt` : ""}{flows.length > 0 ? ` · ${flows.length} flow` : ""}
                    </span>
                  </div>
                  <p className="mt-1.5 text-body font-medium leading-snug text-primary">
                    {plan.sessionName}
                  </p>
                  <p className="num mt-1 text-caption text-tertiary whitespace-normal">
                    {workingCount} exercises · Later recovery: {getRequiredLaterRecoveryTitle("standard", getMobilityProgram(dayOfWeek, plan.sessionName).dayOfWeek)}
                  </p>
                </div>

                {plan !== special || isToday ? (
                  <WorkoutSessionActionButton
                    planId={status?.planId ?? plan.id}
                    status={status?.status ?? "start"}
                    sessionId={status?.sessionId}
                    prominent={isToday}
                    className="min-h-11 shrink-0"
                  />
                ) : null}
              </div>

              {dayOfWeek === 1 || dayOfWeek === 3 ? (
                <p className="mt-3 rounded-control border border-rule bg-sunken/40 px-3 py-2 text-caption leading-relaxed text-secondary">
                  {LOWER_BODY_WARMUP}
                </p>
              ) : null}

              {showBackReadiness && backPainGateActive ? (
                <Notice tone="accent" className="mt-3">
                  {LOWER_B_BACK_PAIN_READINESS_NOTE}
                </Notice>
              ) : null}

              <ol className="mt-3 divide-y divide-rule">
                {loggableExercises.map((exercise, idx) => {
                  const optional = isOptionalPlanExercise(exercise);
                  const isGated = backPainGateActive && isBackPainGatedExercise(exercise.exerciseName);
                  const doseParts = [
                    formatExerciseDose(exercise, " × "),
                    exercise.targetRPE ? `RPE ${exercise.targetRPE}` : null,
                    exercise.restSeconds != null && exercise.restSeconds > 0
                      ? `${exercise.restSeconds}s rest`
                      : exercise.supersetGroup
                        ? "Superset · 0s"
                        : null,
                  ].filter(Boolean);

                  return (
                    <li
                      key={exercise.id}
                      id={`${day.toLowerCase()}-${idx}`}
                      className="scroll-mt-24 py-3 first:pt-1 last:pb-0"
                      data-kind={optional ? "optional" : exercise.exerciseType === "TIMED" ? "timed" : exercise.supersetGroup ? "paired" : "working"}
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="num text-caption font-medium text-tertiary">
                              {String(idx + 1).padStart(2, "0")}
                            </span>
                            <span className="text-row font-semibold text-primary">
                              {exercise.exerciseName}
                            </span>
                            {exercise.supersetGroup ? (
                              <Badge variant="accent" className="px-2 py-0 text-[11px]">
                                {exercise.supersetGroup}
                              </Badge>
                            ) : null}
                            {optional ? (
                              <Badge variant="outline" className="px-2 py-0 text-[11px]">
                                Optional
                              </Badge>
                            ) : null}
                            {exercise.exerciseType === "FINISHER" ? (
                              <Badge variant="secondary" className="px-2 py-0 text-[11px]">
                                Finisher
                              </Badge>
                            ) : null}
                            {isGated ? (
                              <Badge variant="ember" className="px-2 py-0 text-[11px]">
                                Removed — lower-back ≥3/10
                              </Badge>
                            ) : null}
                          </div>
                        </div>

                        <span className="num shrink-0 text-caption font-medium text-secondary whitespace-normal">
                          {doseParts.join(" · ")}
                        </span>
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-0.5 pl-6">
                        <Link className="inline-flex min-h-11 items-center text-caption font-medium text-accent hover:underline"
                          href={`/workout/exercise/${encodeURIComponent(exercise.exerciseName)}`}>Progression ↗</Link>
                        <PlanExerciseDrawerTrigger exerciseName={exercise.exerciseName} cues={exercise.cues} />
                        <ExerciseFormGuide name={exercise.exerciseName} cues={exercise.cues} />
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          );
        })}
      </div>

      <section
        aria-label="Weekly set breakdown"
        className="mt-8 min-w-0 rounded-panel border border-rule bg-raised p-5 sm:p-6"
      >
        <h2 className="border-b border-rule pb-3 text-body font-semibold text-primary">
          Weekly set summary
        </h2>
        <div className="mt-3.5 grid gap-2.5 md:grid-cols-2">
          {WEEKLY_SET_SUMMARY.map((item) => (
            <p key={item} className="text-row leading-relaxed text-secondary">
              {item}
            </p>
          ))}
        </div>
      </section>
    </>
  );
}

function RuleList({ title, rules }: { title: string; rules: readonly string[] }) {
  return (
    <div className="min-w-0">
      <p className="text-caption font-semibold uppercase tracking-wider text-tertiary">{title}</p>
      <ul className="mt-2.5 space-y-1.5">
        {rules.map((rule) => (
          <li key={rule} className="flex items-start gap-2 text-row text-secondary">
            <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-pill bg-accent" />
            <span>{rule}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
