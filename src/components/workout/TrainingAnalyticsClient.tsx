"use client";

import Link from "next/link";
import { AlertTriangle, ArrowLeft, ArrowUpRight, Award, CheckCircle2, Dumbbell, History } from "lucide-react";
import { dispatchOpenExerciseInsight } from "@/components/layout/command-events";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Figure, Num, PageTitle, Row, Rows, Section, Sub } from "@/components/ui/ledger";
import { SKIP_REASON_LABELS, type SkipReasonCode } from "@/lib/workout-flexibility";
import type { TrainingAnalyticsReport } from "@/lib/training-analytics";

const WEEK_COLS = "minmax(0,1.2fr) minmax(0,1fr) minmax(0,0.8fr)";
const WEEK_COLS_MD = "minmax(0,1.4fr) minmax(0,1fr) minmax(0,0.8fr) minmax(0,0.8fr) minmax(0,1fr)";

const MUSCLE_COLS = "minmax(0,1.3fr) auto auto";
const DAY_COLS = "minmax(0,1.4fr) auto auto";
const SKIP_COLS = "minmax(0,1.5fr) auto auto";

export function TrainingAnalyticsClient({ report }: { report: TrainingAnalyticsReport }) {
  const currentWeek = report.weeks.at(-1);
  const maxWeekSets = Math.max(
    report.plannedWeeklyWorkingSets,
    ...report.weeks.map((w) => w.completedWorkingSets),
    1
  );
  const maxMuscleSets = Math.max(1, ...report.muscleGroups.map((m) => m.completedWorkingSets));

  return (
    <>
      <PageTitle
        eyebrow="Training Intelligence"
        title="Training analytics"
        lead={`Comparing logged workouts against your ${report.plannedWeeklyWorkingSets}-set${report.plannedWeeklyOptionalSets > 0 ? ` (+${report.plannedWeeklyOptionalSets} optional)` : ""} + ${report.plannedWeeklyFlows}-flow weekly programme over the last 6 weeks.`}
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

      <Section className="mt-2">
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Figure
            label="Current week sets"
            size="lg"
            tone="accent"
            value={`${currentWeek?.completedWorkingSets ?? 0} / ${report.plannedWeeklyWorkingSets}`}
            detail="Working sets & carry rounds"
          />
          <Figure
            label="Continuous flows"
            size="lg"
            value={`${currentWeek?.completedFlows ?? 0} / ${report.plannedWeeklyFlows}`}
            detail="Tracked separately from sets"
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
            Target: {report.plannedWeeklyWorkingSets} sets
            {report.plannedWeeklyOptionalSets > 0 ? ` (+${report.plannedWeeklyOptionalSets} opt)` : ""} +{" "}
            {report.plannedWeeklyFlows} flow / wk
          </span>
        }
      >
        <div className="grid grid-cols-6 gap-2 rounded-control border border-rule bg-raised p-4">
          {report.weeks.map((week) => {
            const pct = Math.min(100, Math.round((week.completedWorkingSets / maxWeekSets) * 100));
            const targetLinePct = Math.round((report.plannedWeeklyWorkingSets / maxWeekSets) * 100);
            return (
              <div key={week.weekStart} className="flex flex-col items-center gap-1.5">
                <span className="num text-[11px] font-medium text-primary">{week.completedWorkingSets}</span>
                <div className="relative flex h-24 w-full max-w-12 items-end rounded-t-[2px] bg-sunken">
                  <div
                    aria-hidden
                    className="absolute inset-x-0 border-t border-dashed border-tertiary/50"
                    style={{ bottom: `${targetLinePct}%` }}
                  />
                  <div
                    className="w-full rounded-t-[2px] bg-accent transition-all"
                    style={{ height: `${Math.max(week.completedWorkingSets > 0 ? 8 : 0, pct)}%` }}
                  />
                </div>
                <span className="text-[11px] font-medium text-secondary">{week.weekLabel}</span>
                <span className="num text-[10px] text-tertiary">
                  {week.completedFlows}/{week.plannedFlows} flow
                </span>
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
              <span className="text-right">Flows</span>
              <span className="hidden text-right md:block">Sessions</span>
              <span className="hidden text-right md:block">Tonnage</span>
            </>
          }
        >
          {[...report.weeks].reverse().map((week) => (
            <Row key={week.weekStart} columns={WEEK_COLS} mdColumns={WEEK_COLS_MD}>
              <span className="font-medium text-primary">{week.weekLabel}</span>
              <Num tone={week.completedWorkingSets >= week.plannedWorkingSets ? "accent" : "primary"}>
                {week.completedWorkingSets} / {week.plannedWorkingSets}
              </Num>
              <Num tone="secondary">
                {week.completedFlows} / {week.plannedFlows}
              </Num>
              <Num tone="secondary" className="hidden md:block">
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
                      <span className="block truncate font-medium text-primary">{group.muscleGroup}</span>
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

        <Section title="Programme day breakdown (Sun–Fri)" className="lg:col-span-6">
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
                  <span className="block truncate text-caption text-tertiary">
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
        {report.skippedExercises.length === 0 ? (
          <div className="flex items-center gap-2.5 rounded-control border border-rule bg-raised p-4 text-row text-secondary">
            <CheckCircle2 className="size-4 shrink-0 text-accent" aria-hidden />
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
                  <span className="block font-medium text-primary">{item.exerciseName}</span>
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

      <Section title="Key lift progression & personal records">
        {report.keyLifts.length === 0 ? (
          <EmptyState
            icon={Dumbbell}
            title="No completed lift history yet"
            description="Complete strength sessions to track top weights, best sets, and estimated 1RM trends."
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {report.keyLifts.map((lift) => (
              <div
                key={lift.exerciseName}
                className="flex flex-col justify-between rounded-control border border-rule bg-raised p-4"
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
                      <dt className="text-[11px] text-tertiary">Best set</dt>
                      <dd className="num mt-0.5 text-data-sm font-semibold text-primary">{lift.bestSetLabel}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-tertiary">Est. 1RM</dt>
                      <dd className="num mt-0.5 text-data-sm font-semibold text-accent">
                        {lift.latestE1rmKg != null ? `${lift.latestE1rmKg} kg` : "—"}
                        {lift.e1rmDeltaKg != null && lift.e1rmDeltaKg !== 0 ? (
                          <span className="ml-1 text-[11px] font-normal text-secondary">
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
                    className="inline-flex min-h-9 items-center gap-1 font-medium text-secondary hover:text-primary focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    <History className="size-3.5 text-tertiary" aria-hidden />
                    Trend drawer
                  </button>
                  <Link
                    href={`/workout/exercise/${encodeURIComponent(lift.exerciseName)}`}
                    className="inline-flex min-h-9 items-center gap-1 font-medium text-accent hover:underline"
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
  );
}
