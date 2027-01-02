"use client";

import { toast } from "sonner";
import { filterPrWall, formatWeeklySummary, PR_FILTERS, PR_SORTS, type PrFilter, type PrSort } from "@/lib/training-review";
import Link from "next/link";
import { useId, useMemo, useState, useSyncExternalStore } from "react";
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Award,
  CheckCircle2,
  History,
  ListChecks,
  Pin,
  Search,
  X,
} from "lucide-react";
import { dispatchOpenExerciseInsight } from "@/components/layout/command-events";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Num, PageTitle, Row, Rows, Section, Sub } from "@/components/ui/ledger";
import { getExerciseSetupNoteFromRaw, readSetupNotesSnapshot } from "@/lib/workout-convenience";
import { subscribeWorkoutStorage } from "@/lib/workout-entry-state";
import { SKIP_REASON_LABELS, type SkipReasonCode } from "@/lib/workout-flexibility";
import type { SkippedExerciseScope, TrainingAnalyticsReport } from "@/lib/training-analytics";
import { formatWorkoutLoad } from "@/lib/units";
import { cn } from "@/lib/utils";

const WEEK_COLS = "minmax(0,1.2fr) minmax(0,1fr) auto";
const WEEK_COLS_MD = "minmax(0,1.4fr) minmax(0,1fr) minmax(0,0.8fr) minmax(0,1fr)";

const MUSCLE_COLS = "minmax(0,1.3fr) auto auto";
const DAY_COLS = "minmax(0,1.4fr) auto auto";
const SKIP_COLS = "minmax(0,1.5fr) auto auto";
const SKIP_WEEK_COLS = "minmax(0,1.5fr) auto auto";

type WeekChartPoint = TrainingAnalyticsReport["weeks"][number];

type WeeklyTooltipProps = {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: WeekChartPoint }>;
};

// Legacy loads converted from lb can carry many decimal places in the report.
function displayBestSet(label: string) {
  return label.replace(/^(\d+\.\d{3,}) kg/, (_, load) => formatWorkoutLoad(Number(load), "kg", 2));
}

export function TrainingAnalyticsClient({ report }: { report: TrainingAnalyticsReport }) {
  const [activeTab, setActiveTab] = useState<"overview" | "prs">("overview");
  const [skippedScope, setSkippedScope] = useState<SkippedExerciseScope>(() =>
    report.thisWeekSkippedExercises.length > 0 ? "this-week" : "multi-week"
  );
  const [prSearch, setPrSearch] = useState("");
  const [prFilter, setPrFilter] = useState<PrFilter>("All");
  const [prSort, setPrSort] = useState<PrSort>("Most recent");
  const [selectedMuscle, setSelectedMuscle] = useState<string>("All");
  const setupNotesRaw = useSyncExternalStore(subscribeWorkoutStorage, readSetupNotesSnapshot, () => "{}");
  const rawId = useId();
  const barGradientId = `analytics-sets-bar-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const areaGradientId = `analytics-sets-area-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;

  const currentWeek = report.weeks.at(-1);
  const maxWeekSets = Math.max(
    report.plannedWeeklyWorkingSets,
    ...report.weeks.map((w) => w.completedWorkingSets),
    1
  );
  const chartMaxY = Math.ceil((maxWeekSets + 10) / 10) * 10;
  const maxMuscleSets = Math.max(1, ...report.muscleGroups.map((m) => m.completedWorkingSets));
  const avgWeeklySets = report.weeks.length
    ? Math.round(
        report.weeks.reduce((sum, w) => sum + w.completedWorkingSets, 0) / report.weeks.length
      )
    : 0;
  const topMuscle = report.muscleGroups[0] ?? null;

  const directoryMuscleGroups = useMemo(() => {
    const groups = new Set<string>();
    for (const item of report.exerciseDirectory) {
      groups.add(item.muscleGroup);
    }
    return ["All", ...[...groups].sort((a, b) => a.localeCompare(b))];
  }, [report.exerciseDirectory]);

  const filteredDirectory = useMemo(() => {
    const q = prSearch.trim().toLowerCase();
    const matches = report.exerciseDirectory.filter((item) => {
      if (selectedMuscle !== "All" && item.muscleGroup !== selectedMuscle) return false;
      if (!q) return true;
      const setupNote = getExerciseSetupNoteFromRaw(setupNotesRaw, item.exerciseName).toLowerCase();
      return (
        item.exerciseName.toLowerCase().includes(q) ||
        item.muscleGroup.toLowerCase().includes(q) ||
        setupNote.includes(q)
      );
    });
    return filterPrWall(matches, prFilter, prSort, report.todayDate);
  }, [report.exerciseDirectory, report.todayDate, prSearch, selectedMuscle, setupNotesRaw, prFilter, prSort]);

  async function copySummary() {
    if (!currentWeek) return;
    try {
      await navigator.clipboard.writeText(formatWeeklySummary(currentWeek, report.weeklyRecords));
      toast.success("Weekly summary copied");
    } catch {
      toast.error("Clipboard unavailable. Allow clipboard access to copy the summary.");
    }
  }

  return (
    <>
      <PageTitle
        title="Training analytics"
        lead={`Your last six weeks against a weekly target of ${report.plannedWeeklyWorkingSets} working sets and carry rounds.`}
        action={
          <div className="flex flex-wrap gap-2">
            <Button type="button" className="min-h-11" onClick={copySummary} disabled={!currentWeek}>
              Copy weekly summary
            </Button>
            <Button asChild variant="secondary" size="sm" className="min-h-11">
              <Link href="/workout">
                <ArrowLeft className="size-4" />
                Training
              </Link>
            </Button>
            <Button asChild variant="secondary" size="sm" className="min-h-11">
              <Link href="/workout/plan">Full plan</Link>
            </Button>
          </div>
        }
      />

      <div
        role="tablist"
        aria-label="Analytics views"
        className="mb-6 inline-grid w-full max-w-md grid-cols-2 gap-0.5 rounded-control border border-rule bg-sunken p-0.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "overview"}
          onClick={() => setActiveTab("overview")}
          className={cn(
            "min-h-11 rounded-control px-3 text-caption font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent",
            activeTab === "overview"
              ? "bg-ink text-on-ink"
              : "text-secondary hover:bg-row-hover hover:text-primary"
          )}
        >
          Volume &amp; targets
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "prs"}
          onClick={() => setActiveTab("prs")}
          className={cn(
            "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-control px-3 text-caption font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent",
            activeTab === "prs"
              ? "bg-ink text-on-ink"
              : "text-secondary hover:bg-row-hover hover:text-primary"
          )}
        >
          <span>
            PR Wall <span className="hidden sm:inline">&amp; directory</span>
          </span>
          <span
            className={cn(
              "num text-[11px]",
              activeTab === "prs" ? "text-on-ink/80" : "text-tertiary"
            )}
          >
            ({report.exerciseDirectory.length})
          </span>
        </button>
      </div>

      {activeTab === "prs" ? (
        <Section
          id="pr-wall"
          title="Personal records & exercise directory"
          action={
            <span className="num text-caption text-tertiary">
              {filteredDirectory.length} of {report.exerciseDirectory.length} movements
            </span>
          }
        >
          <div className="space-y-3 rounded-panel border border-rule bg-raised p-4 sm:p-5">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-tertiary" aria-hidden />
              <Input
                value={prSearch}
                onChange={(event) => setPrSearch(event.target.value)}
                placeholder="Search exercise, muscle group, or pinned setup note…"
                aria-label="Search exercises and personal records"
                className="h-12 pr-12 pl-9"
              />
              {prSearch ? (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setPrSearch("")}
                  className="absolute top-1/2 right-0.5 flex size-touch -translate-y-1/2 items-center justify-center rounded-control text-tertiary hover:bg-sunken hover:text-primary"
                >
                  <X className="size-4" />
                </button>
              ) : null}
            </div>

            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap gap-1" role="group" aria-label="Filter PR Wall">
                {PR_FILTERS.map(filter => (
                  <button key={filter} type="button" aria-pressed={prFilter === filter}
                    onClick={() => { setPrFilter(filter); setSelectedMuscle("All"); }}
                    className="min-h-11 min-w-11 rounded-control px-2.5 text-caption text-secondary hover:bg-sunken aria-pressed:bg-ink aria-pressed:text-on-ink">
                    {filter}
                  </button>
                ))}
              </div>
              <div className="flex min-w-0 flex-wrap gap-2">
                <select className="min-h-11 min-w-0 max-w-full rounded-control border border-rule bg-sunken px-2 text-caption"
                  aria-label="Filter by muscle group" value={selectedMuscle} onChange={e => setSelectedMuscle(e.target.value)}>
                  {directoryMuscleGroups.map(name => <option key={name} value={name}>{name === "All" ? "All muscles" : name}</option>)}
                </select>
                <select className="min-h-11 rounded-control border border-rule bg-sunken px-2 text-caption"
                  aria-label="Sort PR Wall" value={prSort} onChange={e => setPrSort(e.target.value as PrSort)}>
                  {PR_SORTS.map(sort => <option key={sort}>{sort}</option>)}
                </select>
              </div>
            </div>
          </div>

          {filteredDirectory.length === 0 ? (
            <EmptyState
              icon={ListChecks}
              title="No matching movements"
              description="Try clearing your filter or searching with a shorter keyword."
              className="mt-4"
            />
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {filteredDirectory.map((entry) => {
                const pinnedNote = getExerciseSetupNoteFromRaw(setupNotesRaw, entry.exerciseName);
                return (
                  <Link
                    key={entry.exerciseName}
                    href={`/workout/exercise/${encodeURIComponent(entry.exerciseName)}`}
                    className="group flex min-w-0 flex-col justify-between rounded-panel border border-rule bg-raised p-4 text-left transition-colors hover:border-rule-strong hover:bg-row-hover/60 focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    <div className="w-full min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-row font-semibold leading-snug text-primary group-hover:text-accent">
                          {entry.exerciseName}
                        </h3>
                        {entry.isRecentPR ? (
                          <Badge variant="accent" className="shrink-0">
                            <Award className="size-3" aria-hidden />
                            PR
                          </Badge>
                        ) : null}
                      </div>
                      <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-caption text-tertiary tabular-nums">
                        <span>{entry.muscleGroup}</span>
                        <span>·</span>
                        <span>
                          {entry.lastLoggedDate
                            ? `Last ${entry.lastLoggedDate}`
                            : entry.inCurrentPlan
                              ? "In programme"
                              : "No sessions"}
                        </span>
                      </p>

                      <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-rule pt-3">
                        <div className="min-w-0">
                          <dt className="text-[11px] font-medium text-tertiary">All-time best set</dt>
                          <dd className="num mt-0.5 text-data-sm font-semibold text-primary whitespace-normal break-words">
                            {displayBestSet(entry.bestSetLabel)}
                          </dd>
                        </div>
                        <div className="min-w-0">
                          <dt className="text-[11px] font-medium text-tertiary">Best est. 1RM</dt>
                          <dd className="num mt-0.5 text-data-sm font-semibold text-accent whitespace-normal break-words">
                            {entry.bestE1rmKg != null ? `${entry.bestE1rmKg} kg` : "—"}
                          </dd>
                        </div>
                      </dl>

                      {pinnedNote ? (
                        <p className="mt-2.5 flex items-start gap-1.5 rounded-control border border-accent/25 bg-accent-subtle/40 px-2.5 py-1.5 text-xs text-secondary">
                          <Pin className="mt-0.5 size-3 shrink-0 text-accent" aria-hidden />
                          <span className="line-clamp-2">{pinnedNote}</span>
                        </p>
                      ) : null}
                    </div>

                    <div className="mt-3 flex w-full items-center justify-between border-t border-rule pt-2.5 text-caption">
                      <span className="num text-tertiary">
                        {entry.sessionsCount} {entry.sessionsCount === 1 ? "session" : "sessions"}
                      </span>
                      <span className="inline-flex items-center gap-1 font-medium text-accent">
                        Progression <ArrowUpRight className="size-3.5" aria-hidden />
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </Section>
      ) : (
        <>
          {/* Asymmetric Top Hero: Weekly Volume Chart (8 cols) + 2-Col KPI Bento (4 cols) */}
          <div className="grid items-start gap-6 xl:grid-cols-12">
            <div className="min-w-0 space-y-4 xl:col-span-8">
              <section
                aria-label="Weekly volume and compliance chart"
                className="min-w-0 rounded-panel border border-rule bg-raised p-4 sm:p-5"
              >
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-body font-semibold text-primary">
                      Weekly volume &amp; compliance
                    </h2>
                    <p className="text-caption text-tertiary">Working sets &amp; carry rounds · last 6 weeks</p>
                  </div>
                  <span className="num inline-flex items-center rounded-pill border border-rule bg-sunken px-2.5 py-0.5 text-caption text-secondary">
                    Target {report.plannedWeeklyWorkingSets} sets/wk
                  </span>
                </div>

                <div className="h-[240px] w-full md:h-[280px]">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <ComposedChart
                      data={report.weeks}
                      margin={{ top: 10, right: 8, bottom: 4, left: -16 }}
                    >
                      <defs>
                        <linearGradient id={barGradientId} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="var(--color-chart-2)" stopOpacity={0.9} />
                          <stop offset="100%" stopColor="var(--color-chart-2)" stopOpacity={0.45} />
                        </linearGradient>
                        <linearGradient id={areaGradientId} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="var(--color-chart-2)" stopOpacity={0.18} />
                          <stop offset="100%" stopColor="var(--color-chart-2)" stopOpacity={0.01} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid
                        vertical={false}
                        strokeDasharray="3 3"
                        stroke="var(--color-border)"
                        opacity={0.5}
                      />
                      <XAxis
                        dataKey="weekLabel"
                        tick={{ fill: "var(--color-muted-foreground)", fontSize: 11 }}
                        axisLine={{ stroke: "var(--color-border)" }}
                        tickLine={false}
                      />
                      <YAxis
                        domain={[0, chartMaxY]}
                        tick={{ fill: "var(--color-muted-foreground)", fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                        width={46}
                      />
                      <Tooltip
                        content={<WeeklyVolumeTooltip />}
                        cursor={{ fill: "var(--surface-row-hover)", opacity: 0.6 }}
                      />
                      <ReferenceLine
                        y={report.plannedWeeklyWorkingSets}
                        stroke="var(--color-chart-3)"
                        strokeDasharray="4 4"
                      />
                      <Area
                        isAnimationActive={false}
                        type="monotone"
                        dataKey="completedWorkingSets"
                        stroke="none"
                        fill={`url(#${areaGradientId})`}
                        tooltipType="none"
                      />
                      <Bar
                        isAnimationActive={false}
                        dataKey="completedWorkingSets"
                        fill={`url(#${barGradientId})`}
                        radius={[4, 4, 0, 0]}
                        maxBarSize={42}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>

                <div
                  className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-rule pt-3 text-caption text-secondary"
                  aria-label="Chart legend"
                >
                  <span className="inline-flex items-center gap-2">
                    <span aria-hidden="true" className="size-2.5 rounded-[2px] bg-chart-2" />
                    Completed sets
                  </span>
                  <span className="inline-flex items-center gap-2">
                    <span aria-hidden="true" className="w-5 border-t border-dashed border-chart-3" />
                    Weekly target ({report.plannedWeeklyWorkingSets})
                  </span>
                </div>
              </section>

              <div className="overflow-x-clip rounded-panel border border-rule bg-raised">
                <Rows
                  columns={WEEK_COLS}
                  mdColumns={WEEK_COLS_MD}
                  head={
                    <>
                      <span>Week starting</span>
                      <span className="text-right">Working sets</span>
                      <span className="text-right">Sessions</span>
                      <span className="hidden text-right md:block">Tonnage</span>
                    </>
                  }
                >
                  {[...report.weeks].reverse().map((week) => (
                    <Row key={week.weekStart} columns={WEEK_COLS} mdColumns={WEEK_COLS_MD} className="px-3">
                      <span className="font-medium text-primary">
                        {week.weekLabel}
                        {week.completedFlows > 0 ? (
                          <Sub className="block">
                            {week.completedFlows} timed {week.completedFlows === 1 ? "flow" : "flows"} logged
                          </Sub>
                        ) : null}
                      </span>
                      <Num tone={week.completedWorkingSets >= week.plannedWorkingSets ? "accent" : "primary"}>
                        {week.completedWorkingSets} / {week.plannedWorkingSets}
                      </Num>
                      <Num tone="secondary">
                        {week.completedSessions} / {week.plannedSessions}
                      </Num>
                      <Num tone="secondary" className="hidden md:block">
                        {week.tonnageKg.toLocaleString()} kg
                      </Num>
                    </Row>
                  ))}
                </Rows>
              </div>
            </div>

            {/* Right: 2-Column KPI Bento (matching WeightStatsCards) */}
            <aside aria-label="Training summary KPIs" className="min-w-0 xl:col-span-4">
              <div className="grid grid-cols-2 gap-3">
                <article className="flex min-w-0 flex-col justify-between gap-2 rounded-panel border border-rule bg-raised p-4">
                  <span className="text-caption font-medium text-tertiary">Current week</span>
                  <div className="min-w-0">
                    <p className="num text-lg font-semibold leading-tight tracking-tight text-accent sm:text-xl">
                      {currentWeek?.completedWorkingSets ?? 0} / {report.plannedWeeklyWorkingSets}
                    </p>
                    <p className="mt-1 text-caption text-tertiary">Working sets &amp; carries</p>
                  </div>
                </article>

                <article className="flex min-w-0 flex-col justify-between gap-2 rounded-panel border border-rule bg-raised p-4">
                  <span className="text-caption font-medium text-tertiary">6-wk adherence</span>
                  <div className="min-w-0">
                    <p className="num text-lg font-semibold leading-tight tracking-tight text-primary sm:text-xl">
                      {report.totals.adherencePercent}%
                    </p>
                    <p className="num mt-1 text-caption text-tertiary whitespace-normal">
                      {report.totals.sessionsCompleted} sessions logged
                    </p>
                  </div>
                </article>

                <article className="flex min-w-0 flex-col justify-between gap-2 rounded-panel border border-rule bg-raised p-4">
                  <span className="text-caption font-medium text-tertiary">6-wk tonnage</span>
                  <div className="min-w-0">
                    <p className="num text-lg font-semibold leading-tight tracking-tight text-primary whitespace-normal break-words sm:text-xl">
                      {report.totals.tonnageKg.toLocaleString()} kg
                    </p>
                    <p className="num mt-1 text-caption text-tertiary whitespace-normal">
                      {report.totals.workingSetsCompleted} total sets
                    </p>
                  </div>
                </article>

                <article className="flex min-w-0 flex-col justify-between gap-2 rounded-panel border border-rule bg-raised p-4">
                  <span className="text-caption font-medium text-tertiary">Weekly average</span>
                  <div className="min-w-0">
                    <p className="num text-lg font-semibold leading-tight tracking-tight text-primary sm:text-xl">
                      {avgWeeklySets} sets
                    </p>
                    <p className="mt-1 text-caption text-tertiary">Across 6-week window</p>
                  </div>
                </article>

                <article className="flex min-w-0 flex-col justify-between gap-2 rounded-panel border border-rule bg-raised p-4">
                  <span className="text-caption font-medium text-tertiary">Top muscle group</span>
                  <div className="min-w-0">
                    <p className="text-base font-semibold leading-tight tracking-tight text-primary break-words sm:text-lg">
                      {topMuscle ? topMuscle.muscleGroup : "—"}
                    </p>
                    <p className="num mt-1 text-caption text-tertiary whitespace-normal">
                      {topMuscle ? `${topMuscle.weeklyAverageSets} sets/wk avg` : "No logged sets"}
                    </p>
                  </div>
                </article>

                <article className="flex min-w-0 flex-col justify-between gap-2 rounded-panel border border-rule bg-raised p-4">
                  <span className="text-caption font-medium text-tertiary">This week missed</span>
                  <div className="min-w-0">
                    <p
                      className={cn(
                        "num text-lg font-semibold leading-tight tracking-tight sm:text-xl",
                        report.thisWeekSkippedExercises.length > 0
                          ? "text-amber-900 dark:text-amber-300"
                          : "text-emerald-700 dark:text-emerald-300"
                      )}
                    >
                      {report.thisWeekSkippedExercises.length > 0
                        ? `${report.thisWeekSkippedExercises.reduce((s, item) => s + item.missedSetsCount, 0)} sets`
                        : "On track"}
                    </p>
                    <p className="mt-1 text-caption text-tertiary">
                      {report.thisWeekSkippedExercises.length > 0
                        ? `${report.thisWeekSkippedExercises.length} movements partial`
                        : "Zero missed sets"}
                    </p>
                  </div>
                </article>
              </div>
            </aside>
          </div>

          {/* Second Row: Muscle Group Volume + Programme Day Breakdown */}
          <div className="mt-8 grid items-start gap-6 xl:grid-cols-12">
            <Section title="Volume by muscle group" className="xl:col-span-6">
              <div className="overflow-x-clip rounded-panel border border-rule bg-raised">
                {report.muscleGroups.length === 0 ? (
                  <p className="p-5 text-row text-secondary">
                    Complete a workout session to populate muscle-group volume.
                  </p>
                ) : (
                  <Rows
                    columns={MUSCLE_COLS}
                    head={
                      <>
                        <span>Muscle group</span>
                        <span className="text-right">Avg / wk</span>
                        <span className="text-right">6-wk sets</span>
                      </>
                    }
                  >
                    {report.muscleGroups.map((group) => {
                      const barPct = Math.round((group.completedWorkingSets / maxMuscleSets) * 100);
                      return (
                        <Link key={group.muscleGroup} className="block min-h-11 hover:bg-row-hover"
                          href={`/workout/exercise/${encodeURIComponent(group.leadingExercise)}`}>
                          <Row columns={MUSCLE_COLS} className="px-3">
                            <div className="min-w-0">
                              <span className="block break-words font-medium text-primary">
                                {group.muscleGroup}
                              </span>
                              <span className="block truncate text-caption text-secondary">{group.leadingExercise} ↗</span>
                              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-pill bg-sunken">
                                <div
                                  className="h-full rounded-pill bg-accent/85"
                                  style={{ width: `${barPct}%` }}
                                />
                              </div>
                            </div>
                            <Num tone="accent">{group.weeklyAverageSets}</Num>
                            <Num tone="secondary">{group.completedWorkingSets}</Num>
                          </Row>
                        </Link>
                      );
                    })}
                  </Rows>
                )}
              </div>
            </Section>

            <Section title="Programme day breakdown (Mon–Sat)" className="xl:col-span-6">
              <div className="overflow-x-clip rounded-panel border border-rule bg-raised">
                <Rows
                  columns={DAY_COLS}
                  head={
                    <>
                      <span>Day</span>
                      <span className="text-right">Avg logged</span>
                      <span className="text-right">Planned</span>
                    </>
                  }
                >
                  {report.byDay.map((day) => (
                    <Row key={day.dayOfWeek} columns={DAY_COLS} className="px-3">
                      <div className="min-w-0">
                        <span className="block font-medium text-primary">{day.dayName}</span>
                        <span className="block break-words text-caption text-tertiary">
                          {day.sessionName.split(" — ")[1] ?? day.sessionName} · {day.sessionsLogged} logged
                        </span>
                      </div>
                      <Num
                        tone={
                          day.averageLoggedSets >= day.plannedWorkingSets && day.sessionsLogged > 0
                            ? "accent"
                            : "primary"
                        }
                      >
                        {day.sessionsLogged > 0 ? day.averageLoggedSets : "—"}
                      </Num>
                      <Num tone="secondary">
                        {day.plannedWorkingSets}
                        {day.plannedOptionalSets > 0 ? `+${day.plannedOptionalSets}` : ""}
                        {day.plannedFlows > 0 ? ` + ${day.plannedFlows}F` : ""}
                      </Num>
                    </Row>
                  ))}
                </Rows>
              </div>
            </Section>
          </div>

          {/* Skipped & Truncated Exercise Detector */}
          <Section
            title="Skipped & truncated exercise detector"
            className="mt-8"
            action={
              <Link href="/mobility#pain-check-in" className="text-caption text-accent hover:underline">
                Pain check-in →
              </Link>
            }
          >
            <div className="rounded-panel border border-rule bg-raised p-4 sm:p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div
                  role="group"
                  aria-label="Skipped exercise timeframe"
                  className="inline-grid w-full max-w-sm grid-cols-2 gap-0.5 rounded-control border border-rule bg-sunken p-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={skippedScope === "this-week"}
                    onClick={() => setSkippedScope("this-week")}
                    className={cn(
                      "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-control px-3 text-caption font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent",
                      skippedScope === "this-week"
                        ? "bg-ink text-on-ink"
                        : "text-secondary hover:bg-row-hover hover:text-primary"
                    )}
                  >
                    <span>This week</span>
                    {report.thisWeekSkippedExercises.length > 0 ? (
                      <span
                        data-active={skippedScope === "this-week" ? "true" : "false"}
                        className="skipped-count-pill"
                      >
                        {report.thisWeekSkippedExercises.length}
                      </span>
                    ) : null}
                  </button>
                  <button
                    type="button"
                    aria-pressed={skippedScope === "multi-week"}
                    onClick={() => setSkippedScope("multi-week")}
                    className={cn(
                      "inline-flex min-h-11 items-center justify-center rounded-control px-3 text-caption font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent",
                      skippedScope === "multi-week"
                        ? "bg-ink text-on-ink"
                        : "text-secondary hover:bg-row-hover hover:text-primary"
                    )}
                  >
                    Multi-week (6 wks)
                  </button>
                </div>

                {skippedScope === "this-week" && report.thisWeekSkippedExercises.length > 0 ? (
                  <Link
                    href="/workout#missed-this-week"
                    className="inline-flex min-h-11 items-center gap-1 text-caption font-medium text-accent hover:underline focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    Catch up on Training →
                  </Link>
                ) : null}
              </div>

              {skippedScope === "this-week" ? (
                report.thisWeekSkippedExercises.length === 0 ? (
                  <div className="flex items-center gap-2.5 rounded-control border border-rule bg-sunken/40 p-4 text-row text-secondary">
                    <CheckCircle2 className="status-icon-complete size-4 shrink-0" aria-hidden />
                    <span>No missed or partial sets detected so far this week.</span>
                  </div>
                ) : (
                  <div className="overflow-x-clip rounded-control border border-rule">
                    <Rows
                      columns={SKIP_WEEK_COLS}
                      head={
                        <>
                          <span>Movement</span>
                          <span className="text-right">Logged</span>
                          <span className="text-right">Missed</span>
                        </>
                      }
                    >
                      {report.thisWeekSkippedExercises.map((item) => (
                        <Row key={item.exerciseName} columns={SKIP_WEEK_COLS} className="px-3">
                          <div className="min-w-0">
                            <span className="block break-words font-medium text-primary">
                              {item.exerciseName}
                            </span>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              <span className="num text-caption text-tertiary whitespace-normal">
                                {item.loggedSetsCount}/{item.plannedSetsCount} logged · {item.missedSetsCount}{" "}
                                {item.missedSetsCount === 1 ? "set" : "sets"} missed
                              </span>
                              {item.sourceDays.map((day) => (
                                <Badge
                                  key={`${item.exerciseName}-${day}`}
                                  variant="secondary"
                                  className="px-1.5 py-0 text-xs"
                                >
                                  {day}
                                </Badge>
                              ))}
                              {item.painCorrelatedCount > 0 ? (
                                <Badge variant="ember">
                                  <AlertTriangle className="size-3" aria-hidden />
                                  {item.painCorrelatedCount}× with{" "}
                                  {item.painType === "back" ? "lower-back" : "foot"} pain ≥3/10
                                </Badge>
                              ) : null}
                              {item.reasons.map((reason) => (
                                <Badge key={reason} variant="secondary">
                                  {SKIP_REASON_LABELS[reason as SkipReasonCode] ?? reason}
                                </Badge>
                              ))}
                            </div>
                          </div>
                          <Num tone="secondary">
                            {item.loggedSetsCount}/{item.plannedSetsCount}
                          </Num>
                          <Num className="status-text-partial font-semibold">{item.missedSetsCount}</Num>
                        </Row>
                      ))}
                    </Rows>
                  </div>
                )
              ) : report.skippedExercises.length === 0 ? (
                <div className="flex items-center gap-2.5 rounded-control border border-rule bg-sunken/40 p-4 text-row text-secondary">
                  <CheckCircle2 className="status-icon-complete size-4 shrink-0" aria-hidden />
                  <span>
                    {report.totals.sessionsCompleted > 0
                      ? "No skipped or truncated exercises detected across completed programme workouts in the last 6 weeks."
                      : "Skipped movements and pain-gating correlations appear here as programme workouts are completed."}
                  </span>
                </div>
              ) : (
                <div className="overflow-x-clip rounded-control border border-rule">
                  <Rows
                    columns={SKIP_COLS}
                    head={
                      <>
                        <span>Movement</span>
                        <span className="text-right">Skipped</span>
                        <span className="text-right">Truncated</span>
                      </>
                    }
                  >
                    {report.skippedExercises.slice(0, 12).map((item) => (
                      <Row key={item.exerciseName} columns={SKIP_COLS} className="px-3">
                        <div className="min-w-0">
                          <span className="block break-words font-medium text-primary">
                            {item.exerciseName}
                          </span>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <span className="text-caption text-tertiary">
                              Scheduled {item.scheduledCount}×
                            </span>
                            {item.painCorrelatedCount > 0 ? (
                              <Badge variant="ember">
                                <AlertTriangle className="size-3" aria-hidden />
                                {item.painCorrelatedCount}× with{" "}
                                {item.painType === "back" ? "lower-back" : "foot"} pain ≥3/10
                              </Badge>
                            ) : null}
                            {item.reasons.map((reason) => (
                              <Badge key={reason} variant="secondary">
                                {SKIP_REASON_LABELS[reason as SkipReasonCode] ?? reason}
                              </Badge>
                            ))}
                          </div>
                        </div>
                        <Num tone={item.skippedCount > 0 ? "ember" : "secondary"}>
                          {item.skippedCount}
                        </Num>
                        <Num tone="secondary">{item.truncatedCount}</Num>
                        <Sub hideOnDesktop className="col-span-full">
                          {item.painCorrelatedCount > 0
                            ? `Correlated ${item.painCorrelatedCount}× with pain check-in ≥3/10`
                            : `${item.scheduledCount} sessions evaluated`}
                        </Sub>
                      </Row>
                    ))}
                  </Rows>
                </div>
              )}
            </div>
          </Section>

          {/* Key Lift Progression & PRs */}
          <Section
            title="Key lift progression & personal records"
            className="mt-8"
            action={
              <button
                type="button"
                onClick={() => setActiveTab("prs")}
                className="min-h-11 text-caption font-medium text-accent hover:underline"
              >
                Search all {report.exerciseDirectory.length} movements →
              </button>
            }
          >
            {report.keyLifts.length === 0 ? (
              <EmptyState
                icon={ListChecks}
                title="No completed lift history yet"
                description="Complete strength sessions to track top weights, best sets, and estimated 1RM trends."
              />
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {report.keyLifts.map((lift) => (
                  <article
                    key={lift.exerciseName}
                    className="flex min-w-0 flex-col justify-between rounded-panel border border-rule bg-raised p-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-row font-semibold leading-snug text-primary">
                          {lift.exerciseName}
                        </h3>
                        {lift.isRecentPR ? (
                          <Badge variant="accent" className="shrink-0">
                            <Award className="size-3" aria-hidden />
                            PR
                          </Badge>
                        ) : null}
                      </div>
                      <p className="mt-1 text-caption text-tertiary">
                        {lift.sessionsCount} {lift.sessionsCount === 1 ? "session" : "sessions"} · Last{" "}
                        {lift.lastLoggedDate}
                      </p>

                      <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-rule pt-3">
                        <div className="min-w-0">
                          <dt className="text-[11px] font-medium text-tertiary">Best set</dt>
                          <dd className="num mt-0.5 text-data-sm font-semibold text-primary whitespace-normal break-words">
                            {displayBestSet(lift.bestSetLabel)}
                          </dd>
                        </div>
                        <div className="min-w-0">
                          <dt className="text-[11px] font-medium text-tertiary">Est. 1RM</dt>
                          <dd className="num mt-0.5 text-data-sm font-semibold text-accent whitespace-normal break-words">
                            {lift.latestE1rmKg != null ? `${lift.latestE1rmKg} kg` : "—"}
                            {lift.e1rmDeltaKg != null && lift.e1rmDeltaKg !== 0 ? (
                              <span className="ml-1 text-xs font-normal text-secondary">
                                ({lift.e1rmDeltaKg > 0 ? `+${lift.e1rmDeltaKg}` : lift.e1rmDeltaKg})
                              </span>
                            ) : null}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-rule pt-2.5 text-caption">
                      <button
                        type="button"
                        onClick={() =>
                          dispatchOpenExerciseInsight({ exerciseName: lift.exerciseName })
                        }
                        className="inline-flex min-h-11 items-center gap-1 font-medium text-secondary hover:text-primary focus-visible:outline-2 focus-visible:outline-accent"
                      >
                        <History className="size-3.5 text-tertiary" aria-hidden />
                        Trend drawer
                      </button>
                      <Link
                        href={`/workout/exercise/${encodeURIComponent(lift.exerciseName)}`}
                        className="inline-flex min-h-11 items-center gap-1 font-medium text-accent hover:underline"
                      >
                        Full history <ArrowUpRight className="size-3.5" aria-hidden />
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </Section>
        </>
      )}
    </>
  );
}

function WeeklyVolumeTooltip({ active, payload }: WeeklyTooltipProps) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }

  const week = payload.find((item) => item.payload)?.payload;
  if (!week) {
    return null;
  }

  const adherencePct =
    week.plannedWorkingSets > 0
      ? Math.round((week.completedWorkingSets / week.plannedWorkingSets) * 100)
      : 0;

  return (
    <div className="min-w-[12.5rem] rounded-panel border border-rule bg-overlay px-3 py-2.5 text-caption shadow-overlay">
      <div className="flex items-center justify-between gap-2 border-b border-rule pb-1.5">
        <span className="font-semibold text-primary">Week of {week.weekLabel}</span>
        <span className="num font-semibold text-accent">{adherencePct}%</span>
      </div>
      <div className="mt-2 space-y-1.5">
        <div className="flex items-baseline justify-between gap-4">
          <span className="text-tertiary">Working sets</span>
          <span className="num font-semibold text-primary">
            {week.completedWorkingSets} / {week.plannedWorkingSets}
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-4">
          <span className="text-tertiary">Sessions</span>
          <span className="num font-medium text-primary">
            {week.completedSessions} / {week.plannedSessions}
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-4">
          <span className="text-tertiary">Tonnage</span>
          <span className="num font-medium text-secondary">
            {week.tonnageKg.toLocaleString()} kg
          </span>
        </div>
        {week.completedFlows > 0 ? (
          <div className="flex items-baseline justify-between gap-4 border-t border-rule pt-1.5">
            <span className="text-tertiary">Timed flows</span>
            <span className="num font-medium text-secondary">{week.completedFlows}</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}
