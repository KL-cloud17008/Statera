import type { Metadata } from "next";
import Link from "next/link";
import { BarChart3, ClipboardList } from "lucide-react";
import { getLatestPainCheckIn } from "@/actions/pain";
import { getWorkoutPlanDayStatuses, getWorkoutPlans } from "@/actions/workout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Figure, Notice, PageTitle, Row, Rows, Section, Sub } from "@/components/ui/ledger";
import { SessionPrepStrip } from "@/components/workout/SessionPrepStrip";
import { ExerciseFormGuide } from "@/components/workout/ExerciseFormGuide";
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
import { CHRISTMAS_CATCH_UP_NAME, getSchedulePreview } from "@/lib/one-off-workout-plans";
import { DAY_NAMES } from "@/lib/plan-preview";
import { formatExerciseDose } from "@/lib/workout-prescription";
import { isContinuousTrainingExercise, isLoggableTrainingExercise } from "@/lib/training-session";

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
  const christmas = special?.sessionName === CHRISTMAS_CATCH_UP_NAME;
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
        lead={christmas ? "Rest on 25 and 26 December. Sunday’s catch-up counts towards your usual weekly target. Lower A resumes on Monday." : ADJUSTED_WEEK_HEADER_COPY}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="secondary" size="sm">
              <Link href="/workout/analytics">
                <BarChart3 className="size-4" />
                Analytics
              </Link>
            </Button>
          </div>
        }
      />

      {plans.length > 0 ? (
        <dl className="plan-overview mb-2 grid grid-cols-3 gap-1">
          <Figure
            label="Weekly sets"
            value={weeklyWorkingSets}
            tone="accent"
            size="md"
            detail={weeklyOptionalSets > 0 ? `+ ${weeklyOptionalSets} optional · carries included` : "Carry rounds included"}
          />
          <Figure label="Training" value={`${trainingDayNames.length} / wk`} size="md" detail={trainingDaySummary} />
          <Figure label="Rest" value={restDaySummary} size="md" detail="Optional sauna only" />
        </dl>
      ) : null}

      {plans.length === 0 ? (
        <Section className="mt-6">
          <EmptyState
            icon={ClipboardList}
            title="No saved training plan"
            description="Use the custom session builder on the Training page to start immediately."
          />
        </Section>
      ) : null}

      {special ? (
        <Notice tone="accent">
          {christmas ? "27 December only" : "Today only"} · <a className="underline" href={`#${DAY_NAMES[special.dayOfWeek].toLowerCase()}`}>{special.sessionName}</a>.
          {" "}The weekly targets above stay the same.
        </Notice>
      ) : null}
      <nav aria-label="Plan days" className="plan-day-index my-3 grid grid-cols-7 gap-0.5">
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
          return (
            <a
              key={day}
              aria-label={day}
              aria-current={dayOfWeek === trainingDayOfWeek ? "location" : undefined}
              href={`#${day.toLowerCase()}`}
              className="inline-flex min-h-12 flex-col items-center justify-center rounded-control px-1 py-1.5 text-caption font-medium aria-[current=location]:bg-accent-subtle aria-[current=location]:text-accent hover:bg-sunken focus-visible:outline-2 focus-visible:outline-accent"
            >
              <span className="lg:hidden">{day.slice(0, 3)}</span>
              <span className="hidden lg:inline">{day}</span>
              <span className="num hidden text-[11px] font-normal text-tertiary md:inline">
                {dayPlan
                  ? `${daySets}s${dayOptionalSets ? `+${dayOptionalSets}` : ""}${dayFlowCount ? ` + ${dayFlowCount}F` : ""}`
                  : "Rest"}
              </span>
            </a>
          );
        })}
      </nav>

      <details className="border-y border-rule">
        <summary className="flex min-h-14 cursor-pointer items-center text-body font-medium focus-visible:outline-2 focus-visible:outline-accent">
          Load rules, progression &amp; preparation
        </summary>
        <Section title="Load rules">
          <div className="grid gap-x-8 gap-y-6 lg:grid-cols-2">
            <RuleList title="Foot-load rules" rules={FOOT_LOAD_RULES} />
            <RuleList title="Back-pain rules" rules={BACK_PAIN_RULES} />
          </div>
        </Section>

        <Section title="Progressive overload">
          <div className="grid gap-2 md:grid-cols-2">
            {PROGRESSIVE_OVERLOAD_RULES.map((rule) => (
              <p key={rule} className="text-row text-secondary">
                {rule}
              </p>
            ))}
          </div>
        </Section>

        <Section title="Session prep">
          <SessionPrepStrip note="Use controlled ramp-up sets before working sets." />
        </Section>

        <Section title="Plan management">
          <WorkoutPlanResetButton />
          <p className="mt-2 font-mono text-caption text-tertiary">{DEFAULT_WORKOUT_PLAN_VERSION}</p>
        </Section>
      </details>

      <div className="mt-6">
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

          return (
            <Section
              key={day}
              id={day.toLowerCase()}
              title={day}
              action={<span className="text-caption text-secondary">{plan ? "Strength Protocol" : "Rest & Sauna"}</span>}
            >
              <p className="text-body font-medium text-primary">
                {plan?.sessionName ?? restInfo?.title ?? "Rest & Recovery — Sauna Only"}
              </p>

              {plan ? (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                  <dl className="flex flex-wrap gap-x-6 gap-y-3">
                    <Figure label="Exercises" value={workingCount} />
                    <Figure
                      label="Working sets"
                      value={totalSets}
                      detail={optionalSets > 0 ? `+ ${optionalSets} optional` : undefined}
                    />
                    {flows.length > 0 ? <Figure label="Flows" value={flows.length} detail="Optional" /> : null}
                  </dl>
                  {plan !== special || dayOfWeek === trainingDayOfWeek ? (
                    <WorkoutSessionActionButton
                      planId={status?.planId ?? plan.id}
                      status={status?.status ?? "start"}
                      sessionId={status?.sessionId}
                      prominent={plan.dayOfWeek === trainingDayOfWeek}
                      fullWidth
                      className="sm:w-auto sm:min-w-40"
                    />
                  ) : null}
                </div>
              ) : null}

              <details className="mt-2" open={dayOfWeek === trainingDayOfWeek}>
                <summary className="flex min-h-12 cursor-pointer items-center text-row font-medium focus-visible:outline-2 focus-visible:outline-accent">
                  {plan ? "Exercises & guidance" : "Rest-day guidance"}
                </summary>
                {dayOfWeek === 1 || dayOfWeek === 3 ? (
                  <p className="mt-3 max-w-2xl text-row text-secondary">{LOWER_BODY_WARMUP}</p>
                ) : null}
                {plan ? (
                  <p className="mt-2 max-w-2xl text-row text-secondary">
                    Later recovery · {getRequiredLaterRecoveryTitle("standard", getMobilityProgram(dayOfWeek, plan.sessionName).dayOfWeek)}
                  </p>
                ) : null}
                {showBackReadiness ? (
                  <Notice tone="accent" className="mt-3">
                    {LOWER_B_BACK_PAIN_READINESS_NOTE}
                  </Notice>
                ) : null}

                {plan ? (
                  <Rows className="plan-exercises mt-3" columns={PLAN_COLUMNS} mdColumns={PLAN_COLUMNS_MD}>
                    {loggableExercises.map((exercise) => {
                      const programming = `${formatExerciseDose(exercise, " x ")}${
                        exercise.tempo ? `, tempo ${exercise.tempo}` : ""
                      }${exercise.targetRPE ? `, RPE ${exercise.targetRPE}` : ""}${
                        exercise.restSeconds != null && exercise.restSeconds > 0 ? `, rest ${exercise.restSeconds}s` : ""
                      }`;

                      return (
                        <Row key={exercise.id} columns={PLAN_COLUMNS} mdColumns={PLAN_COLUMNS_MD} className="items-start">
                          <div className="min-w-0" data-kind={isOptionalPlanExercise(exercise) ? "optional" : exercise.exerciseType === "TIMED" ? "timed" : exercise.supersetGroup ? "paired" : "working"}>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-row font-medium text-primary">{exercise.exerciseName}</span>
                              {isOptionalPlanExercise(exercise) ? <Badge variant="outline">Optional</Badge> : null}
                              {exercise.supersetGroup ? <Badge variant="secondary">Block {exercise.supersetGroup}</Badge> : null}
                              {exercise.exerciseType === "ACCESSORY" ? <Badge variant="secondary">Low-dose accessory</Badge> : null}
                              {exercise.exerciseType === "FINISHER" ? <Badge variant="secondary">Finisher</Badge> : null}
                              {backPainGateActive && isBackPainGatedExercise(exercise.exerciseName) ? (
                                <Badge variant="ember">Removed — lower-back ≥3/10</Badge>
                              ) : null}
                            </div>
                            <div className="plan-links">
                              <PlanExerciseDrawerTrigger exerciseName={exercise.exerciseName} cues={exercise.cues} />
                              <ExerciseFormGuide name={exercise.exerciseName} cues={exercise.cues} />
                            </div>
                            <Sub className="mt-1 block md:hidden">{programming}</Sub>
                          </div>
                          <span className="hidden text-row text-secondary tabular-nums md:block md:text-right">{programming}</span>
                        </Row>
                      );
                    })}
                  </Rows>
                ) : (
                  <p className="mt-5 border-t border-rule pt-4 text-row text-secondary">
                    {restInfo?.description ?? "No lifting today. Optional sauna or gentle recovery mobility only if time permits."}
                  </p>
                )}
              </details>
            </Section>
          );
        })}
      </div>

      <Section title="Weekly set summary">
        <div className="grid gap-2 md:grid-cols-2">
          {WEEKLY_SET_SUMMARY.map((item) => (
            <p key={item} className="text-row text-secondary">
              {item}
            </p>
          ))}
        </div>
      </Section>
    </>
  );
}

/* Movement plus programming; the programming folds onto a second line on
   mobile rather than being crushed into a narrow third column. */
const PLAN_COLUMNS = "minmax(0,1fr)";
const PLAN_COLUMNS_MD = "minmax(0,1fr) minmax(15rem,auto)";

function RuleList({ title, rules }: { title: string; rules: readonly string[] }) {
  return (
    <div>
      <p className="text-caption text-tertiary">{title}</p>
      <ul className="mt-2 space-y-1.5">
        {rules.map((rule) => (
          <li key={rule} className="flex items-start gap-2 text-row text-secondary">
            <span aria-hidden className="mt-1.5 size-1 shrink-0 rounded-pill bg-accent" />
            {rule}
          </li>
        ))}
      </ul>
    </div>
  );
}
