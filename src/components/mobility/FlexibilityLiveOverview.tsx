import Link from "next/link";
import { ArrowRight, CheckCircle2, Clock } from "lucide-react";
import { getHomeCoreWeek } from "@/actions/home-core";
import { getMobilityHistory, getTodayMobilityLogs } from "@/actions/mobility";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getOrCreateCurrentUser } from "@/lib/current-user";
import { getTodayDateString } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { MobilityConsistencyStrip } from "./MobilityConsistencyStrip";
import {
  computeMobilityConsistency,
  type SerializedMobilityLog,
} from "./mobility-history";

type FlexibilityMetrics = {
  dailyMinimumDuration: string;
  balanceDrillCount: number;
  footFlareDuration: string;
  totalSystemDrills: number;
};

export async function FlexibilityLiveOverview({
  metrics,
}: {
  metrics: FlexibilityMetrics;
}) {
  const user = await getOrCreateCurrentUser();

  let serializedHistory: SerializedMobilityLog[] = [];
  let todayLogsCount = 0;
  let coreWeekCount = 0;
  let coreCompletedToday = false;
  let todayDate: string | undefined;

  if (user) {
    todayDate = getTodayDateString(user.timezone);
    const [todayLogs, history, homeCoreWeek] = await Promise.all([
      getTodayMobilityLogs(user.id, user.timezone),
      getMobilityHistory(user.id, 60),
      getHomeCoreWeek(user.id),
    ]);
    todayLogsCount = todayLogs.length;
    coreWeekCount = homeCoreWeek?.completedDates.length ?? 0;
    coreCompletedToday = homeCoreWeek?.completedToday ?? false;
    serializedHistory = history.map((entry) => ({
      id: entry.id,
      date: entry.date.toISOString().slice(0, 10),
      type: entry.type,
      version: entry.version,
      completed: entry.completed,
    }));
  }

  const consistency = todayDate
    ? computeMobilityConsistency(serializedHistory, todayDate, 14)
    : null;

  const activeDays7d = consistency?.activeDays7d ?? 0;
  const sessions14d = consistency?.sessions14d ?? 0;
  const streakDays = consistency?.streakDays ?? 0;
  const weeklyPercent = consistency?.weeklyPercent ?? 0;
  const loggedToday = todayLogsCount > 0 || coreCompletedToday;

  return (
    <>
      {/* Editorial Hero Summary Card (Asymmetric 7 + 5 matching /weight & /mobility) */}
      <div className="mt-6 grid items-start gap-6 xl:grid-cols-12">
        {/* Left: System Rhythm & Weekly Consistency Hero */}
        <section
          aria-label="Flexibility and balance rhythm overview"
          className="min-w-0 rounded-panel border border-rule bg-raised p-5 sm:p-6 xl:col-span-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-caption font-medium text-tertiary">
                Movement standards
              </span>
              <span className="num inline-flex items-center gap-1 rounded-pill border border-rule bg-sunken px-2.5 py-0.5 text-caption font-medium text-secondary">
                <Clock className="size-3 text-tertiary" aria-hidden />
                {metrics.dailyMinimumDuration} daily base
              </span>
            </div>

            <span
              className={cn(
                "num inline-flex items-center gap-1 rounded-pill border px-3 py-0.5 text-caption font-medium",
                loggedToday
                  ? "border-emerald-600/25 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-400/15 dark:text-emerald-200"
                  : "border-rule bg-sunken text-secondary"
              )}
            >
              {loggedToday ? <CheckCircle2 className="size-3.5" aria-hidden /> : null}
              {loggedToday ? "Logged today" : "Open today"}
            </span>
          </div>

          <div className="mt-3 min-w-0">
            <h2 className="text-2xl font-semibold tracking-tight text-primary sm:text-3xl">
              Range, supported balance &amp; home core
            </h2>
            <p className="mt-1.5 text-row text-secondary">
              The standards and progression behind every mobility block. Perform and log your active routines on Mobility.
            </p>
          </div>

          {/* 3-Stat Strip */}
          <dl className="mt-6 grid grid-cols-1 gap-4 border-t border-rule pt-4 sm:grid-cols-3">
            <div className="min-w-0">
              <dt className="text-caption font-medium text-tertiary">Weekly consistency</dt>
              <dd className="num mt-1 text-xl font-semibold tracking-tight text-primary">
                {activeDays7d} / 7 days
              </dd>
              <dd className="num mt-0.5 text-caption text-tertiary whitespace-normal">
                {sessions14d} {sessions14d === 1 ? "session" : "sessions"} in 14d
              </dd>
            </div>

            <div className="min-w-0">
              <dt className="text-caption font-medium text-tertiary">Active streak</dt>
              <dd className="num mt-1 text-xl font-semibold tracking-tight text-accent">
                {streakDays} {streakDays === 1 ? "day" : "days"}
              </dd>
              <dd className="mt-0.5 text-caption text-tertiary">
                {streakDays > 0 ? "Consecutive active days" : "Log a session to start"}
              </dd>
            </div>

            <div className="min-w-0">
              <dt className="text-caption font-medium text-tertiary">Home core</dt>
              <dd className="num mt-1 text-xl font-semibold tracking-tight text-primary">
                {coreWeekCount} / wk
              </dd>
              <dd className="mt-0.5 text-caption text-tertiary">
                {coreCompletedToday ? "Logged today" : "Optional 1–2 sets"}
              </dd>
            </div>
          </dl>

          {/* Weekly Rhythm Progress Bar */}
          <div className="mt-5 border-t border-rule pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <span className="text-row font-medium text-primary">
                  Weekly movement rhythm
                </span>
                <span className="num text-caption text-secondary whitespace-normal">
                  {activeDays7d} of 7 days with logged mobility or core
                </span>
              </div>
              <span
                className={cn(
                  "num inline-flex items-center rounded-pill border px-2.5 py-0.5 text-caption font-medium",
                  weeklyPercent >= 70
                    ? "border-emerald-600/25 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-400/15 dark:text-emerald-200"
                    : "border-accent-line bg-accent-subtle text-accent"
                )}
              >
                {weeklyPercent}%
              </span>
            </div>

            <div
              role="progressbar"
              aria-label="Weekly movement consistency"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={weeklyPercent}
              className="mt-2.5 h-2 overflow-hidden rounded-pill bg-sunken"
            >
              <div
                className={cn(
                  "h-full rounded-pill transition-[width] duration-300 motion-reduce:transition-none",
                  weeklyPercent >= 70
                    ? "bg-emerald-600 dark:bg-emerald-400"
                    : "bg-accent"
                )}
                style={{ width: `${weeklyPercent}%` }}
              />
            </div>
          </div>
        </section>

        {/* Right: 2-Column KPI Bento + Primary Launch CTA */}
        <section
          aria-label="Movement system snapshot"
          className="min-w-0 rounded-panel border border-rule bg-raised p-5 sm:p-6 xl:col-span-5"
        >
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 border-b border-rule pb-3">
            <h2 className="text-body font-semibold tracking-normal text-primary">
              System snapshot
            </h2>
            <span className="num text-caption text-tertiary">6 reference blocks</span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex min-w-0 flex-col justify-between gap-1.5 rounded-control border border-rule bg-sunken p-3.5">
              <span className="text-caption font-medium text-tertiary">Daily minimum</span>
              <div className="min-w-0">
                <p className="num text-base font-semibold leading-tight tracking-tight text-primary whitespace-normal">
                  {metrics.dailyMinimumDuration}
                </p>
                <p className="mt-0.5 text-caption text-tertiary">Lower-leg base</p>
              </div>
            </div>

            <div className="flex min-w-0 flex-col justify-between gap-1.5 rounded-control border border-rule bg-sunken p-3.5">
              <span className="text-caption font-medium text-tertiary">Balance</span>
              <div className="min-w-0">
                <p className="num text-base font-semibold leading-tight tracking-tight text-primary">
                  {metrics.balanceDrillCount} drills
                </p>
                <p className="mt-0.5 text-caption text-tertiary">Supported control</p>
              </div>
            </div>

            <div className="flex min-w-0 flex-col justify-between gap-1.5 rounded-control border border-rule bg-sunken p-3.5">
              <span className="text-caption font-medium text-tertiary">Later recovery</span>
              <div className="min-w-0">
                <p className="num text-base font-semibold leading-tight tracking-tight text-primary">
                  6–16 min
                </p>
                <p className="mt-0.5 text-caption text-tertiary">Every training day</p>
              </div>
            </div>

            <div className="flex min-w-0 flex-col justify-between gap-1.5 rounded-control border border-rule bg-sunken p-3.5">
              <span className="text-caption font-medium text-tertiary">Foot comfort</span>
              <div className="min-w-0">
                <p className="num text-base font-semibold leading-tight tracking-tight text-primary whitespace-normal">
                  {metrics.footFlareDuration}
                </p>
                <p className="mt-0.5 text-caption text-tertiary">
                  {metrics.totalSystemDrills} total drills
                </p>
              </div>
            </div>
          </div>

          <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
            <Button asChild variant="primary" size="lg" className="min-h-12 flex-1">
              <Link href="/mobility#session">
                Run today&apos;s mobility
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            </Button>
            <Button asChild variant="secondary" size="lg" className="min-h-12 sm:w-auto">
              <Link href="/mobility#home-core">Home core</Link>
            </Button>
          </div>
        </section>
      </div>

      {/* 14-Day History & Consistency Strip */}
      {consistency ? (
        <MobilityConsistencyStrip
          summary={consistency}
          title="Mobility & core consistency"
          className="mt-6"
        />
      ) : null}
    </>
  );
}

export function FlexibilityLiveOverviewFallback() {
  return (
    <div className="mt-6 space-y-6" aria-hidden>
      <div className="grid items-start gap-6 xl:grid-cols-12">
        <div className="space-y-5 rounded-panel border border-rule bg-raised p-5 sm:p-6 xl:col-span-7">
          <div className="flex items-center justify-between gap-3">
            <Skeleton className="h-5 w-44" />
            <Skeleton className="h-6 w-24 rounded-pill" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-8 w-72" />
            <Skeleton className="h-4 w-full max-w-md" />
          </div>
          <div className="grid grid-cols-1 gap-4 border-t border-rule pt-4 sm:grid-cols-3">
            {Array.from({ length: 3 }, (_, idx) => (
              <div key={idx} className="space-y-2">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-7 w-24" />
                <Skeleton className="h-3.5 w-28" />
              </div>
            ))}
          </div>
          <div className="space-y-2 border-t border-rule pt-4">
            <Skeleton className="h-4 w-56" />
            <Skeleton className="h-2 w-full rounded-pill" />
          </div>
        </div>
        <div className="space-y-4 rounded-panel border border-rule bg-raised p-5 sm:p-6 xl:col-span-5">
          <Skeleton className="h-5 w-36" />
          <div className="grid grid-cols-2 gap-3">
            {Array.from({ length: 4 }, (_, idx) => (
              <Skeleton key={idx} className="h-20 w-full rounded-control" />
            ))}
          </div>
          <Skeleton className="h-12 w-full" />
        </div>
      </div>
      <div className="rounded-panel border border-rule bg-raised p-4 sm:p-5">
        <Skeleton className="h-5 w-48" />
        <div className="mt-4 grid grid-cols-7 gap-2 lg:grid-cols-[repeat(14,minmax(0,1fr))]">
          {Array.from({ length: 14 }, (_, idx) => (
            <Skeleton key={idx} className="h-14 w-full rounded-control" />
          ))}
        </div>
      </div>
    </div>
  );
}
