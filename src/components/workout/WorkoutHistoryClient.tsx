"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { AlertCircle, Award, CheckCircle2, ChevronLeft, ChevronRight, History, Pencil } from "lucide-react";
import { Input } from "@/components/ui/input";
import { filterHistory, type HistoryFilter } from "@/lib/training-review";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageTitle, Section } from "@/components/ui/ledger";
import { formatWorkoutVolume } from "@/lib/units";
import { cn } from "@/lib/utils";
import { buildWorkoutCalendar, type SessionCompletionStatus } from "@/lib/workout-stats";

type HistorySession = {
  id: string;
  trainingDate: string;
  label: string;
  setCount: number;
  plannedSets: number | null;
  loggedWorkingSets: number;
  missedSets: number;
  completionStatus: SessionCompletionStatus;
  completionLabel: string;
  volume: number;
  durationMinutes: number | null;
  prCount: number;
  exercises: string[];
  lifts: { name: string; dose: string; pr: boolean }[];
};

const FILTER_OPTIONS: ReadonlyArray<{ value: HistoryFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "complete", label: "Complete" },
  { value: "partial", label: "Partial / Missed" },
  { value: "prs", label: "Has PRs" },
];

type MonthGroup = {
  monthKey: string;
  monthLabel: string;
  sessions: HistorySession[];
  totalVolume: number;
};

function groupSessionsByMonth(sessions: HistorySession[]): MonthGroup[] {
  const map = new Map<string, HistorySession[]>();
  for (const session of sessions) {
    const monthKey = session.trainingDate.slice(0, 7);
    const bucket = map.get(monthKey) ?? [];
    bucket.push(session);
    map.set(monthKey, bucket);
  }
  return Array.from(map.entries()).map(([monthKey, items]) => {
    const [year, month] = monthKey.split("-").map(Number);
    const monthLabel = new Date(year, month - 1, 1).toLocaleDateString("en-US", {
      month: "long",
      year: "numeric",
    });
    const totalVolume = items.reduce((sum, s) => sum + s.volume, 0);
    return { monthKey, monthLabel, sessions: items, totalVolume };
  });
}

export function WorkoutHistoryClient({ sessions }: { sessions: HistorySession[] }) {
  const [monthDate, setMonthDate] = useState(() => new Date());
  const [query, setQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<HistoryFilter>("all");
  const [visibleCount, setVisibleCount] = useState(20);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const sessionMap = useMemo(() => {
    const map = new Map<string, HistorySession[]>();
    for (const session of sessions) {
      const bucket = map.get(session.trainingDate) ?? [];
      bucket.push(session);
      map.set(session.trainingDate, bucket);
    }
    return map;
  }, [sessions]);

  const calendar = useMemo(() => {
    return buildWorkoutCalendar(
      sessions.map((session) => ({
        id: session.id,
        trainingDate: new Date(`${session.trainingDate}T12:00:00`),
        notes: session.label,
        sets: [],
      })),
      monthDate
    );
  }, [monthDate, sessions]);

  const matches = useMemo(() => filterHistory(sessions, query, "all"), [sessions, query]);
  const filteredSessions = useMemo(() => filterHistory(
    selectedDate ? matches.filter(s => s.trainingDate === selectedDate) : matches,
    "", activeFilter
  ), [matches, selectedDate, activeFilter]);

  const visibleSessions = selectedDate ? filteredSessions : filteredSessions.slice(0, visibleCount);
  const monthGroups = useMemo(() => groupSessionsByMonth(visibleSessions), [visibleSessions]);

  const overviewStats = useMemo(() => {
    const totalVolume = sessions.reduce((sum, s) => sum + s.volume, 0);
    const totalPrs = sessions.reduce((sum, s) => sum + s.prCount, 0);
    const completeCount = sessions.filter((s) => s.completionStatus === "complete").length;
    const avgSets = sessions.length
      ? Math.round(sessions.reduce((sum, s) => sum + s.setCount, 0) / sessions.length)
      : 0;
    return { totalVolume, totalPrs, completeCount, avgSets };
  }, [sessions]);

  function handleSelectFilter(nextFilter: HistoryFilter) {
    setActiveFilter(nextFilter);
    setSelectedDate(null);
    setVisibleCount(20);
  }

  return (
    <>
      <PageTitle
        title="History"
        action={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="secondary" size="sm" className="min-h-11">
              <Link href="/workout/analytics">Analytics</Link>
            </Button>
            <Button asChild variant="secondary" size="sm" className="min-h-11">
              <Link href="/workout">Training</Link>
            </Button>
          </div>
        }
      />

      {sessions.length === 0 ? (
        <Section>
          <EmptyState
            icon={History}
            title="No completed sessions yet"
            description="Completed sessions will appear here."
          />
        </Section>
      ) : (
        <div className="grid items-start gap-6 xl:grid-cols-12">
          {/* Left: Sticky Calendar & Quick Summary Bento */}
          <div className="min-w-0 space-y-4 xl:col-span-4 xl:sticky xl:top-6">
            <section
              aria-label="Training calendar"
              className="min-w-0 rounded-panel border border-rule bg-raised px-2 py-4 sm:px-4 sm:py-5"
            >
              <div className="mb-3 flex items-center justify-between gap-2 border-b border-rule pb-3">
                <h2 className="text-body font-semibold text-primary">
                  {monthDate.toLocaleDateString("en-US", { month: "long", year: "numeric" })}
                </h2>
                <div className="flex gap-1.5">
                  <Button
                    type="button"
                    variant="secondary"
                    size="icon-sm"
                    className="size-11"
                    onClick={() => {
                      setSelectedDate(null);
                      setMonthDate((current) => new Date(current.getFullYear(), current.getMonth() - 1, 1));
                    }}
                  >
                    <ChevronLeft className="size-4" />
                    <span className="sr-only">Previous month</span>
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="icon-sm"
                    className="size-11"
                    onClick={() => {
                      setSelectedDate(null);
                      setMonthDate((current) => new Date(current.getFullYear(), current.getMonth() + 1, 1));
                    }}
                  >
                    <ChevronRight className="size-4" />
                    <span className="sr-only">Next month</span>
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-0.5 border-b border-rule pb-2 text-center text-caption font-medium text-tertiary">
                {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
                  <div key={day}>{day}</div>
                ))}
              </div>
              <div className="mt-2 grid grid-cols-7 gap-0.5">
                {Array.from({ length: calendar[0]?.weekday ?? 0 }).map((_, index) => (
                  <div key={`pad-${index}`} className="min-h-touch" />
                ))}
                {calendar.map((day) => {
                  const daySessions = sessionMap.get(day.date) ?? [];
                  const isSelected = selectedDate === day.date;
                  const label = new Date(`${day.date}T12:00:00`).toLocaleDateString("en-US", {
                    weekday: "long",
                    month: "long",
                    day: "numeric",
                  });

                  return (
                    <button
                      key={day.date}
                      type="button"
                      aria-pressed={isSelected}
                      aria-label={`${label}, ${daySessions.length} ${daySessions.length === 1 ? "session" : "sessions"}`}
                      onClick={() => { setActiveFilter("all"); setSelectedDate(isSelected ? null : day.date); }}
                      className={cn(
                        "flex min-h-touch flex-col items-center justify-center gap-1 rounded-control border px-1 py-1.5",
                        "transition-colors duration-(--duration-fast) ease-(--ease-out) motion-reduce:transition-none",
                        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                        isSelected
                          ? "border-ink bg-ink text-on-ink"
                          : daySessions.length > 0
                            ? "border-transparent bg-sunken/50 hover:bg-row-hover"
                            : "border-transparent hover:bg-row-hover"
                      )}
                    >
                      <span className={cn("num text-row font-medium", isSelected ? "text-on-ink" : "text-primary")}>
                        {day.day}
                      </span>
                      <span className="flex h-1.5 items-center gap-0.5">
                        {daySessions.slice(0, 4).map((session) => (
                          <span
                            key={session.id}
                            className={cn(
                              "size-1.5 rounded-full",
                              isSelected ? "bg-current" : "bg-accent"
                            )}
                          />
                        ))}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 2-Column Summary Bento */}
            <div className="grid grid-cols-2 gap-3">
              <article className="min-w-0 rounded-panel border border-rule bg-raised p-3.5">
                <p className="text-caption font-medium text-tertiary">Logged sessions</p>
                <p className="num mt-1 text-lg font-semibold text-primary">{sessions.length}</p>
                <p className="num mt-0.5 text-caption text-tertiary whitespace-normal">{overviewStats.completeCount} full protocol</p>
              </article>
              <article className="min-w-0 rounded-panel border border-rule bg-raised p-3.5">
                <p className="text-caption font-medium text-tertiary">Total volume</p>
                <p className="num mt-1 text-lg font-semibold text-primary whitespace-normal break-words">
                  {formatWorkoutVolume(overviewStats.totalVolume)}
                </p>
                <p className="num mt-0.5 text-caption text-tertiary whitespace-normal">~{overviewStats.avgSets} sets / session</p>
              </article>
            </div>
          </div>

          {/* Right: Filter Bar + Month-Grouped Session Ledger */}
          <div className="min-w-0 xl:col-span-8">
            <Input className="mb-3 h-12 bg-raised" type="search" aria-label="Find a session or exercise"
              value={query} placeholder="Find a session or exercise…"
              onChange={event => { setQuery(event.target.value); setVisibleCount(20); setSelectedDate(null); }} />
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div
                role="group"
                aria-label="Filter training history"
                className="flex flex-wrap gap-1.5"
              >
                {FILTER_OPTIONS.map((option) => {
                  const active = !selectedDate && activeFilter === option.value;
                  const count = filterHistory(matches, "", option.value).length;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleSelectFilter(option.value)}
                      className={cn(
                        "inline-flex min-h-11 items-center gap-1.5 rounded-control border px-3 text-caption font-medium tabular-nums transition-colors",
                        active
                          ? "border-transparent bg-ink text-on-ink"
                          : "border-rule bg-raised text-secondary hover:border-rule-strong hover:bg-row-hover hover:text-primary"
                      )}
                    >
                      <span>{option.label}</span>
                      <span
                        className={cn(
                          "text-[11px]",
                          active ? "text-on-ink/80" : "text-tertiary"
                        )}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {selectedDate ? (
                <div className="flex items-center gap-2">
                  <span className="text-caption font-medium text-secondary">
                    {new Date(`${selectedDate}T12:00:00`).toLocaleDateString("en-US", {
                      weekday: "short",
                      month: "short",
                      day: "numeric",
                    })}
                  </span>
                  <Button type="button" variant="secondary" size="sm" onClick={() => setSelectedDate(null)} className="min-h-11 text-caption">
                    Clear date
                  </Button>
                </div>
              ) : null}
            </div>

            {filteredSessions.length === 0 ? (
              <div className="flex min-h-36 flex-col items-center justify-center gap-3 rounded-panel border border-dashed border-rule bg-sunken px-4 py-6 text-center">
                <p className="text-row text-secondary">No completed sessions match this filter.</p>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => { setQuery(""); handleSelectFilter("all"); }}
                >
                  Show all sessions
                </Button>
              </div>
            ) : (
              <div className="overflow-x-clip rounded-panel border border-rule bg-raised">
                {monthGroups.map((group) => (
                  <div key={group.monthKey}>
                    <div className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-10 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-y border-rule bg-sunken px-4 py-2 first:border-t-0 md:top-0">
                      <span className="text-row font-semibold text-primary">
                        {group.monthLabel}
                      </span>
                      <span className="num text-caption text-secondary whitespace-normal">
                        {group.sessions.length} {group.sessions.length === 1 ? "session" : "sessions"} ·{" "}
                        {formatWorkoutVolume(group.totalVolume)}
                      </span>
                    </div>

                    <div className="divide-y divide-rule">
                      {group.sessions.map((session) => (
                        <article
                          key={session.id}
                          className="min-w-0 p-4 transition-colors hover:bg-row-hover/60 sm:px-5"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="text-body font-semibold leading-snug text-primary break-words">
                                  <Link href={`/workout/history/${session.id}`} className="inline-flex min-h-11 items-center hover:text-accent">{session.label}</Link>
                                </h3>
                              </div>
                              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                                <Link className="inline-flex min-h-11 items-center gap-1 text-accent" href={`/workout/history/${session.id}#edit-date`} title="Edit session date">
                                <time
                                  dateTime={session.trainingDate}
                                  className="num text-caption font-medium text-secondary"
                                >
                                  {new Date(`${session.trainingDate}T12:00:00`).toLocaleDateString("en-US", {
                                    weekday: "short",
                                    month: "short",
                                    day: "numeric",
                                  })}
                                </time><Pencil className="size-3" aria-hidden /><span className="sr-only">Edit date</span></Link>
                                <span
                                  className="completion-badge"
                                  data-status={session.completionStatus}
                                >
                                  {session.completionStatus === "complete" ? (
                                    <CheckCircle2 className="size-3.5 shrink-0" aria-hidden />
                                  ) : session.completionStatus === "partial" ? (
                                    <AlertCircle className="size-3.5 shrink-0" aria-hidden />
                                  ) : null}
                                  <span>{session.completionLabel}</span>
                                </span>
                                {session.prCount > 0 ? (
                                  <span className="num inline-flex items-center gap-1 rounded-pill border border-accent-line bg-accent-subtle px-2 py-0.5 text-[11px] font-medium text-accent">
                                    <Award className="size-3" aria-hidden />
                                    {session.prCount} {session.prCount === 1 ? "PR" : "PRs"}
                                  </span>
                                ) : null}
                              </div>
                            </div>

                            <Button asChild variant="secondary" size="icon-sm" className="size-11 shrink-0">
                              <Link
                                href={`/workout/history/${session.id}#edit-sets`}
                                aria-label={`Edit session · ${session.label} · ${session.trainingDate}`}
                              >
                                <Pencil className="size-4" aria-hidden />
                              </Link>
                            </Button>
                          </div>

                          <dl className="mt-3.5 grid grid-cols-2 gap-3 rounded-control border border-rule bg-sunken/40 px-3 py-2.5 sm:grid-cols-4">
                            <div className="min-w-0">
                              <dt className="text-[11px] font-medium text-tertiary">Sets</dt>
                              <dd className="num mt-0.5 text-row font-semibold text-primary">
                                {session.plannedSets != null
                                  ? `${session.loggedWorkingSets}/${session.plannedSets}`
                                  : session.setCount}
                              </dd>
                            </div>
                            <div className="min-w-0">
                              <dt className="text-[11px] font-medium text-tertiary">Volume</dt>
                              <dd className="num mt-0.5 text-row font-semibold text-primary">
                                {formatWorkoutVolume(session.volume)}
                              </dd>
                            </div>
                            <div className="min-w-0">
                              <dt className="text-[11px] font-medium text-tertiary">Duration</dt>
                              <dd className="num mt-0.5 text-row font-semibold text-primary">
                                {session.durationMinutes != null ? `${session.durationMinutes}m` : "—"}
                              </dd>
                            </div>
                            <div className="min-w-0">
                              <dt className="text-[11px] font-medium text-tertiary">Movements</dt>
                              <dd className="num mt-0.5 text-row font-semibold text-primary">
                                {session.exercises.length}
                              </dd>
                            </div>
                          </dl>

                          <details className="group mt-2">
                            <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 text-caption font-medium text-secondary hover:text-primary">
                              Top lifts &amp; PRs · {session.exercises.length} movements
                              <span aria-hidden="true" className="text-lg text-accent group-open:rotate-180">⌄</span>
                            </summary>
                            <div className="flex flex-wrap gap-1.5 pt-1 pb-1">
                              {session.lifts.map(lift => (
                                <Link key={lift.name} href={`/workout/exercise/${encodeURIComponent(lift.name)}`}
                                  className="flex min-h-11 w-full min-w-0 flex-wrap items-center justify-between gap-1 border-t border-rule text-caption text-secondary hover:text-accent">
                                  <span className="min-w-0">{lift.name} {lift.pr && <strong className="text-accent">PR</strong>}</span>
                                  <span className="num whitespace-normal">{lift.dose}</span>
                                </Link>
                              ))}
                            </div>
                          </details>
                        </article>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {!selectedDate && filteredSessions.length > visibleCount ? (
              <Button
                type="button"
                variant="secondary"
                className="mt-4 min-h-11 w-full sm:w-auto"
                onClick={() => setVisibleCount((count) => count + 20)}
              >
                Show 20 more sessions{" "}
                <span className="num text-caption text-secondary">
                  ({filteredSessions.length - visibleCount} remaining)
                </span>
              </Button>
            ) : null}
          </div>
        </div>
      )}
    </>
  );
}
