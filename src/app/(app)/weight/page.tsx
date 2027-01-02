import type { Metadata } from "next";
import { getWeightEntries } from "@/actions/weight";
import { WeightChart } from "@/components/weight/WeightChart";
import { WeightEntryForm } from "@/components/weight/WeightEntryForm";
import { WeightHistoryList } from "@/components/weight/WeightHistoryList";
import { WeightPageActions } from "@/components/weight/WeightPageActions";
import { WeightStatsCards } from "@/components/weight/WeightStatsCards";
import { PageTitle, Section } from "@/components/ui/ledger";
import { getOrCreateCurrentUser } from "@/lib/current-user";
import {
  formatBodyweight,
  formatBodyweightDeltaPrimary,
  formatBodyweightSecondary,
} from "@/lib/units";
import { computeWeightStats, firstTrackingEntry } from "@/lib/weight";

export const metadata: Metadata = {
  title: "Weight | Athanor",
  description:
    "Track weigh-ins, review your history, and see progress toward your goal.",
};

export default async function WeightPage() {
  const user = await getOrCreateCurrentUser();
  if (!user) {
    return null;
  }

  const entries = await getWeightEntries(user.id);

  const serializedEntries = entries.map((entry) => ({
    id: entry.id,
    userId: entry.userId,
    date: entry.date.toISOString().split("T")[0],
    weight: entry.weight,
    bodyFatPercent: entry.bodyFatPercent,
    status: entry.status,
    timeOfDay: entry.timeOfDay,
    notes: entry.notes,
    createdAt: entry.createdAt.toISOString(),
  }));

  const first = firstTrackingEntry(serializedEntries);
  const started = first && new Date(first.date + "T12:00:00").toLocaleDateString("en-US", {
    month: "short", day: "numeric", year: "numeric",
  });
  const stats = computeWeightStats(serializedEntries, {
    startWeight: user.startWeight ?? first?.weight ?? null,
    heightInches: user.heightInches,
    goalWeight: user.goalWeight,
  });

  const progress = getWeightProgress(stats.startWeight, stats.currentWeight, stats.goalWeight);
  const goalWeightSecondary = formatBodyweightSecondary(stats.goalWeight);
  const currentSecondary = formatBodyweightSecondary(stats.currentWeight);
  const remainingToGoal =
    stats.currentWeight != null && stats.goalWeight != null
      ? Math.round((stats.currentWeight - stats.goalWeight) * 10) / 10
      : null;

  const goalDirectionIsGain =
    stats.startWeight != null && stats.goalWeight != null && stats.goalWeight > stats.startWeight;
  const remainingMagnitude =
    remainingToGoal == null
      ? null
      : goalDirectionIsGain
        ? Math.max(0, -remainingToGoal)
        : Math.max(0, remainingToGoal);

  return (
    <>
      <PageTitle title="Weight" action={<WeightPageActions />} />

      <div className="grid items-start gap-6 xl:grid-cols-12">
        {/* Left: Hero Bodyweight Card */}
        <section
          aria-label="Current bodyweight overview"
          className="min-w-0 rounded-panel border border-rule bg-raised p-5 sm:p-6 xl:col-span-7"
        >
          <dl className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3">
            <div className="min-w-0">
              <dt className="text-caption font-medium text-secondary">Start weight</dt>
              <dd className="num mt-1 text-2xl font-semibold tracking-tight text-primary">
                {formatBodyweight(stats.startWeight)}
              </dd>
              <dd className="num mt-1 whitespace-normal text-caption text-tertiary">
                {started ? `Started ${started}` : "No entries yet"}
              </dd>
            </div>
            <div className="order-first col-span-2 min-w-0 sm:order-none sm:col-span-1">
              <dt className="text-caption font-medium text-secondary">Current weight</dt>
              <dd className="num mt-1 text-4xl font-semibold tracking-tight text-primary sm:text-2xl">
                {formatBodyweight(stats.currentWeight)}
              </dd>
              <dd className="num mt-1 whitespace-normal text-caption text-tertiary">
                {currentSecondary || "Log your first weigh-in"}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-caption font-medium text-secondary">Total change</dt>
              <dd className="num mt-1 whitespace-normal text-2xl font-semibold tracking-tight text-accent">
                {formatBodyweightDeltaPrimary(stats.totalChange)}
              </dd>
              <dd className="mt-1 text-caption text-tertiary">Since start</dd>
            </div>
          </dl>

          {/* Goal Progress Module (single cohesive home for Goal & Remaining) */}
          {stats.goalWeight != null ? (
            <div className="mt-5 border-t border-rule pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 min-w-0">
                  <span className="text-row font-medium text-primary">Goal progress</span>
                  {remainingMagnitude != null ? (
                    <span className="num text-caption text-secondary">
                      {remainingMagnitude === 0
                        ? "Goal reached"
                        : `${formatBodyweight(remainingMagnitude)} to goal`}
                    </span>
                  ) : null}
                </div>
                <span className="num inline-flex items-center rounded-pill border border-accent-line bg-accent-subtle px-2.5 py-0.5 text-caption font-medium text-accent">
                  {progress}%
                </span>
              </div>

              <div
                role="progressbar"
                aria-label="Progress to goal weight"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progress}
                className="mt-2.5 h-2 overflow-hidden rounded-pill bg-sunken"
              >
                <div
                  className="h-full rounded-pill bg-accent transition-[width] duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>

              <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-caption text-secondary">
                <span className="num">
                  Start {formatBodyweight(stats.startWeight)}
                </span>
                <span className="num text-right whitespace-normal">
                  Goal {formatBodyweight(stats.goalWeight)}
                  {goalWeightSecondary ? ` · ${goalWeightSecondary}` : ""}
                </span>
              </div>
            </div>
          ) : null}
        </section>

        {/* Right: Elevated Quick-Log Card */}
        <section
          id="quick-add"
          aria-labelledby="quick-add-heading"
          className="min-w-0 scroll-mt-24 rounded-panel border border-rule bg-raised p-5 sm:p-6 xl:col-span-5"
        >
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 border-b border-rule pb-3">
            <h2 id="quick-add-heading" className="text-body font-semibold text-primary">
              Log weigh-in
            </h2>
            <span className="text-caption text-tertiary">
              {stats.lastEntryDate
                ? `Last logged ${formatLastLoggedDate(stats.lastEntryDate)}`
                : "No entries yet"}
            </span>
          </div>

          <WeightEntryForm
            timezone={user.timezone}
            lastWeight={stats.currentWeight}
            lastEntryDate={stats.lastEntryDate}
          />
        </section>
      </div>

      <div className="mt-8 grid items-start gap-6 xl:grid-cols-12">
        <Section title="Trend" className="xl:col-span-8">
          <WeightChart
            entries={serializedEntries}
            goalWeight={user.goalWeight}
            timezone={user.timezone}
          />
        </Section>

        <div className="min-w-0 xl:col-span-4">
          <WeightStatsCards
            stats={stats}
            entries={serializedEntries}
            timezone={user.timezone}
          />
        </div>
      </div>

      <Section title="History" className="mt-8">
        <WeightHistoryList entries={serializedEntries} timezone={user.timezone} />
      </Section>
    </>
  );
}

function getWeightProgress(start: number | null, current: number | null, goal: number | null) {
  if (start == null || current == null || goal == null || start === goal) {
    return 0;
  }

  const progress = ((start - current) / (start - goal)) * 100;
  return Math.min(100, Math.max(0, Math.round(progress)));
}

function formatLastLoggedDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}
