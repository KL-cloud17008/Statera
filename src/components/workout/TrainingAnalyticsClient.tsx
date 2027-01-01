"use client";

import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import { AlertTriangle, ArrowLeft, ArrowUpRight, Award, CheckCircle2, ListChecks, History, Pin, Search, X } from "lucide-react";
import { dispatchOpenExerciseInsight } from "@/components/layout/command-events";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Figure, Num, PageTitle, Row, Rows, Section, Sub } from "@/components/ui/ledger";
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
  const [selectedMuscle, setSelectedMuscle] = useState<string>("All");
  const setupNotesRaw = useSyncExternalStore(subscribeWorkoutStorage, readSetupNotesSnapshot, () => "{}");

  const currentWeek = report.weeks.at(-1);
  const maxWeekSets = Math.max(
    report.plannedWeeklyWorkingSets,
    ...report.weeks.map((w) => w.completedWorkingSets),
    1
  );
  const maxMuscleSets = Math.max(1, ...report.muscleGroups.map((m) => m.completedWorkingSets));

  const directoryMuscleGroups = useMemo(() => {
    const groups = new Set<string>();
    for (const item of report.exerciseDirectory) {
      groups.add(item.muscleGroup);
    }
    return ["All", ...[...groups].sort((a, b) => a.localeCompare(b))];
  }, [report.exerciseDirectory]);

  const filteredDirectory = useMemo(() => {
    const q = prSearch.trim().toLowerCase();
    return report.exerciseDirectory.filter((item) => {
      if (selectedMuscle !== "All" && item.muscleGroup !== selectedMuscle) return false;
      if (!q) return true;
      const setupNote = getExerciseSetupNoteFromRaw(setupNotesRaw, item.exerciseName).toLowerCase();
      return (
        item.exerciseName.toLowerCase().includes(q) ||
        item.muscleGroup.toLowerCase().includes(q) ||
        setupNote.includes(q)
      );
    });
  }, [report.exerciseDirectory, prSearch, selectedMuscle, setupNotesRaw]);

  return (
    <>
      <PageTitle
        title="Training analytics"
        lead={`Your last six weeks against a weekly target of ${report.plannedWeeklyWorkingSets} working sets and carry rounds.`}
        action={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="secondary" size="sm">
              <Link href="/workout">
                <ArrowLeft className="size-4" />
                Training
              </Link>
            </Button>
            <Button asChild variant="secondary" size="sm">
              <Link href="/workout/plan">Full plan</Link>
            </Button>
          </div>
        }
      />

      <div
        role="tablist"
        aria-label="Analytics views"
        className="mb-4 grid w-full max-w-lg grid-cols-2 gap-1 rounded-control border border-rule bg-sunken p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "overview"}
          onClick={() => setActiveTab("overview")}
          className={cn(
            "min-h-touch rounded-md px-2 py-1.5 text-caption font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent",
            activeTab === "overview"
              ? "bg-ink text-on-ink"
              : "text-secondary hover:text-primary"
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
            "inline-flex min-h-touch items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-caption font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent",
            activeTab === "prs"
              ? "bg-ink text-on-ink"
              : "text-secondary hover:text-primary"
          )}
        >
          PR Wall <span className="hidden sm:inline">&amp; directory</span>
          <span className="text-xs text-tertiary tabular-nums">({report.exerciseDirectory.length})</span>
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
          <div className="space-y-3">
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

            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by muscle group">
              {directoryMuscleGroups.map((group) => {
                const active = selectedMuscle === group;
                return (
                  <button
                    key={group}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedMuscle(group)}
                    className={cn(
                      "min-h-touch min-w-touch rounded-control border px-3 py-1 text-caption font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent",
                      active
                        ? "border-accent bg-accent-subtle text-accent"
                        : "border-rule bg-raised text-secondary hover:bg-sunken hover:text-primary"
                    )}
                  >
                    {group}
                  </button>
                );
              })}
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
                  <button
                    key={entry.exerciseName}
                    type="button"
                    onClick={() => dispatchOpenExerciseInsight({ exerciseName: entry.exerciseName })}
                    className="group flex flex-col justify-between border-t border-rule bg-row-hover p-3 text-left transition-colors hover:border-accent/55 hover:bg-row-hover/50 focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    <div className="w-full">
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
                        <div>
                          <dt className="text-xs text-tertiary">All-time best set</dt>
                          <dd className="mt-0.5 text-data-sm tabular-nums break-words font-semibold text-primary">
                            {displayBestSet(entry.bestSetLabel)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-tertiary">Best est. 1RM</dt>
                          <dd className="mt-0.5 text-data-sm tabular-nums break-words font-semibold text-accent">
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
                        Insights <ArrowUpRight className="size-3.5" aria-hidden />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </Section>
      ) : (
        <>

      <Section className="mt-2">
        <dl className="summary-figures">
          <Figure
            label="Current week sets"
            size="lg"
            tone="accent"
            value={`${currentWeek?.completedWorkingSets ?? 0} / ${report.plannedWeeklyWorkingSets}`}
            detail="Working sets & carry rounds"
          />
          <Figure
            label="6-wk adherence"
            size="lg"
            value={`${report.totals.adherencePercent}%`}
            detail={`${report.totals.sessionsCompleted} sessions logged`}
          />
          <Figure
            label="6-wk tonnage"
            size="lg"
            value={`${report.totals.tonnageKg.toLocaleString()} kg`}
            detail={`${report.totals.workingSetsCompleted} total working sets`}
          />
        </dl>
      </Section>

      <Section
        title="Weekly volume & compliance (6 weeks)"
        action={
          <span className="text-caption text-tertiary">
            {report.plannedWeeklyWorkingSets} sets per week
          </span>
        }
      >
        <div className="grid grid-cols-6 gap-2 border-y border-rule py-3 sm:py-4">
          {report.weeks.map((week) => {
            const pct = Math.min(100, Math.round((week.completedWorkingSets / maxWeekSets) * 100));
            const targetLinePct = Math.round((report.plannedWeeklyWorkingSets / maxWeekSets) * 100);
            return (
              <div key={week.weekStart} className="flex flex-col items-center gap-1.5">
                <span className="num text-xs font-medium text-primary">{week.completedWorkingSets}</span>
                <div className="relative flex h-24 w-full max-w-12 items-end rounded-t-[2px] bg-sunken">
                  <div
                    aria-hidden
                    className="absolute inset-x-0 border-t border-dashed border-tertiary/50"
                    style={{ bottom: `${targetLinePct}%` }}
                  />
                  <div
                    className="w-full bg-chart-accent transition-colors"
                    style={{ height: `${Math.max(week.completedWorkingSets > 0 ? 8 : 0, pct)}%` }}
                  />
                </div>
                <span className="text-xs font-medium text-secondary">{week.weekLabel}</span>
              </div>
            );
          })}
        </div>

        <Rows
          className="mt-4"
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
            <Row key={week.weekStart} columns={WEEK_COLS} mdColumns={WEEK_COLS_MD}>
              <span className="font-medium text-primary">
                {week.weekLabel}
                {week.completedFlows > 0 ? <Sub className="block">{week.completedFlows} timed {week.completedFlows === 1 ? "flow" : "flows"} logged</Sub> : null}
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
      </Section>

      <div className="mt-8 grid items-start gap-8 lg:grid-cols-12">
        <Section title="Volume by muscle group" className="lg:col-span-6">
          {report.muscleGroups.length === 0 ? (
            <p className="py-4 text-row text-secondary">Complete a workout session to populate muscle-group volume.</p>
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
                  <Row key={group.muscleGroup} columns={MUSCLE_COLS}>
                    <div className="min-w-0">
                      <span className="block break-words font-medium text-primary">{group.muscleGroup}</span>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-pill bg-sunken">
                        <div className="h-full bg-accent/80" style={{ width: `${barPct}%` }} />
                      </div>
                    </div>
                    <Num tone="accent">{group.weeklyAverageSets}</Num>
                    <Num tone="secondary">{group.completedWorkingSets}</Num>
                  </Row>
                );
              })}
            </Rows>
          )}
        </Section>

        <Section title="Programme day breakdown (Mon–Sat)" className="lg:col-span-6">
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
              <Row key={day.dayOfWeek} columns={DAY_COLS}>
                <div className="min-w-0">
                  <span className="block font-medium text-primary">{day.dayName}</span>
                  <span className="block break-words text-caption text-tertiary">
                    {day.sessionName.split(" — ")[1] ?? day.sessionName} · {day.sessionsLogged} logged
                  </span>
                </div>
                <Num tone={day.averageLoggedSets >= day.plannedWorkingSets && day.sessionsLogged > 0 ? "accent" : "primary"}>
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
        </Section>
      </div>

      <Section
        title="Skipped & truncated exercise detector"
        action={<Link href="/mobility#pain-check-in" className="text-caption text-accent hover:underline">Pain check-in →</Link>}
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div
            role="group"
            aria-label="Skipped exercise timeframe"
            className="grid w-full max-w-sm grid-cols-2 gap-1 rounded-control border border-rule bg-sunken p-1"
          >
            <button
              type="button"
              aria-pressed={skippedScope === "this-week"}
              onClick={() => setSkippedScope("this-week")}
              className={cn(
                "inline-flex min-h-touch items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-caption font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent",
                skippedScope === "this-week"
                  ? "bg-ink text-on-ink"
                  : "text-secondary hover:text-primary"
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
                "inline-flex min-h-touch items-center justify-center rounded-md px-2.5 py-1.5 text-caption font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent",
                skippedScope === "multi-week"
                  ? "bg-ink text-on-ink"
                  : "text-secondary hover:text-primary"
              )}
            >
              Multi-week (6 wks)
            </button>
          </div>

          {skippedScope === "this-week" && report.thisWeekSkippedExercises.length > 0 ? (
            <Link
              href="/workout#missed-this-week"
              className="inline-flex min-h-touch items-center gap-1 text-caption font-medium text-accent hover:underline focus-visible:outline-2 focus-visible:outline-accent"
            >
              Catch up on Training →
            </Link>
          ) : null}
        </div>

        {skippedScope === "this-week" ? (
          report.thisWeekSkippedExercises.length === 0 ? (
            <div className="flex items-center gap-2.5 rounded-control border border-rule bg-raised p-4 text-row text-secondary">
              <CheckCircle2 className="status-icon-complete size-4 shrink-0" aria-hidden />
              <span>No missed or partial sets detected so far this week.</span>
            </div>
          ) : (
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
                <Row key={item.exerciseName} columns={SKIP_WEEK_COLS}>
                  <div className="min-w-0">
                    <span className="block break-words font-medium text-primary">{item.exerciseName}</span>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className="num text-caption text-tertiary">
                        {item.loggedSetsCount}/{item.plannedSetsCount} logged · {item.missedSetsCount}{" "}
                        {item.missedSetsCount === 1 ? "set" : "sets"} missed
                      </span>
                      {item.sourceDays.map((day) => (
                        <Badge key={`${item.exerciseName}-${day}`} variant="secondary" className="px-1.5 py-0 text-xs">
                          {day}
                        </Badge>
                      ))}
                      {item.painCorrelatedCount > 0 ? (
                        <Badge variant="ember">
                          <AlertTriangle className="size-3" aria-hidden />
                          {item.painCorrelatedCount}× with {item.painType === "back" ? "lower-back" : "foot"} pain ≥3/10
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
          )
        ) : report.skippedExercises.length === 0 ? (
          <div className="flex items-center gap-2.5 rounded-control border border-rule bg-raised p-4 text-row text-secondary">
            <CheckCircle2 className="status-icon-complete size-4 shrink-0" aria-hidden />
            <span>
              {report.totals.sessionsCompleted > 0
                ? "No skipped or truncated exercises detected across completed programme workouts in the last 6 weeks."
                : "Skipped movements and pain-gating correlations appear here as programme workouts are completed."}
            </span>
          </div>
        ) : (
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
              <Row key={item.exerciseName} columns={SKIP_COLS}>
                <div className="min-w-0">
                  <span className="block break-words font-medium text-primary">{item.exerciseName}</span>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <span className="text-caption text-tertiary">Scheduled {item.scheduledCount}×</span>
                    {item.painCorrelatedCount > 0 ? (
                      <Badge variant="ember">
                        <AlertTriangle className="size-3" aria-hidden />
                        {item.painCorrelatedCount}× with {item.painType === "back" ? "lower-back" : "foot"} pain ≥3/10
                      </Badge>
                    ) : null}
                    {item.reasons.map((reason) => (
                      <Badge key={reason} variant="secondary">
                        {SKIP_REASON_LABELS[reason as SkipReasonCode] ?? reason}
                      </Badge>
                    ))}
                  </div>
                </div>
                <Num tone={item.skippedCount > 0 ? "ember" : "secondary"}>{item.skippedCount}</Num>
                <Num tone="secondary">{item.truncatedCount}</Num>
                <Sub hideOnDesktop className="col-span-full">
                  {item.painCorrelatedCount > 0
                    ? `Correlated ${item.painCorrelatedCount}× with pain check-in ≥3/10`
                    : `${item.scheduledCount} sessions evaluated`}
                </Sub>
              </Row>
            ))}
          </Rows>
        )}
      </Section>

      <Section
        title="Key lift progression & personal records"
        action={
          <button
            type="button"
            onClick={() => setActiveTab("prs")}
            className="min-h-touch text-caption font-medium text-accent hover:underline"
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
              <div
                key={lift.exerciseName}
                className="flex flex-col justify-between border-t border-rule bg-row-hover p-3"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-row font-semibold leading-snug text-primary">{lift.exerciseName}</h3>
                    {lift.isRecentPR ? (
                      <Badge variant="accent" className="shrink-0">
                        <Award className="size-3" aria-hidden />
                        PR
                      </Badge>
                    ) : null}
                  </div>
                  <p className="mt-1 text-caption text-tertiary">
                    {lift.sessionsCount} {lift.sessionsCount === 1 ? "session" : "sessions"} · Last {lift.lastLoggedDate}
                  </p>

                  <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-rule pt-3">
                    <div>
                      <dt className="text-xs text-tertiary">Best set</dt>
                      <dd className="mt-0.5 text-data-sm tabular-nums break-words font-semibold text-primary">{displayBestSet(lift.bestSetLabel)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-tertiary">Est. 1RM</dt>
                      <dd className="mt-0.5 text-data-sm tabular-nums break-words font-semibold text-accent">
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
                    onClick={() => dispatchOpenExerciseInsight({ exerciseName: lift.exerciseName })}
                    className="inline-flex min-h-touch items-center gap-1 font-medium text-secondary hover:text-primary focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    <History className="size-3.5 text-tertiary" aria-hidden />
                    Trend drawer
                  </button>
                  <Link
                    href={`/workout/exercise/${encodeURIComponent(lift.exerciseName)}`}
                    className="inline-flex min-h-touch items-center gap-1 font-medium text-accent hover:underline"
                  >
                    Full history <ArrowUpRight className="size-3.5" aria-hidden />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>
        </>
      )}
    </>
  );
}
