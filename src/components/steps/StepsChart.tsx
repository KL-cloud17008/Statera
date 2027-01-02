"use client";

import { useId, useMemo, useState } from "react";
import {
  Area,
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useAppSettings } from "@/components/settings/AppSettingsProvider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { DistanceUnit } from "@/lib/app-settings";
import { addDaysToDateString, formatDate, getTodayDateString, parseDate } from "@/lib/dates";
import { sortStepsAscending, type SerializedStepsEntry } from "@/lib/steps";
import type { StepDayProvenance } from "@/lib/step-sync/status";
import { formatDistance } from "@/lib/units";
import { cn } from "@/lib/utils";

type ZoomRange = "1W" | "1M" | "3M" | "ALL";

const ZOOM_RANGES: readonly ZoomRange[] = ["1W", "1M", "3M", "ALL"];

type StepsChartPoint = {
  date: string;
  steps: number;
  hasEntry: boolean;
  avg7: number | null;
  isToday: boolean;
  goalMet: boolean;
  source?: StepDayProvenance;
};

type TooltipPayloadItem = {
  dataKey?: string;
  value?: number | null;
  payload?: StepsChartPoint;
};

type StepsChartTooltipProps = {
  active?: boolean;
  payload?: ReadonlyArray<TooltipPayloadItem>;
  label?: string | number;
  goal: number;
  distanceUnit: DistanceUnit;
};

export function StepsChart({
  entries,
  goal,
  timezone,
  provenanceByDate,
}: {
  entries: SerializedStepsEntry[];
  goal: number;
  timezone?: string;
  rollingAverage?: number;
  provenanceByDate?: Record<string, StepDayProvenance>;
}) {
  const { settings } = useAppSettings();
  const [zoom, setZoom] = useState<ZoomRange>("1M");
  const rawId = useId();
  const avgGradientId = `steps-avg-fill-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const areaGradientId = `steps-area-fill-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;

  const today = getTodayDateString(timezone);

  const sortedEntries = useMemo(() => sortStepsAscending(entries), [entries]);

  const byDate = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of sortedEntries) {
      map.set(entry.date, entry.steps);
    }
    return map;
  }, [sortedEntries]);

  const chartData = useMemo<StepsChartPoint[]>(() => {
    if (sortedEntries.length === 0) return [];

    // Helper to compute 7-day rolling average for a given date
    function computeAvg7(targetDate: string): number | null {
      let sum = 0;
      let count = 0;
      for (let offset = 6; offset >= 0; offset -= 1) {
        const d = addDaysToDateString(targetDate, -offset);
        const val = byDate.get(d);
        if (val != null) {
          sum += val;
          count += 1;
        }
      }
      return count > 0 ? Math.round(sum / 7) : null;
    }

    if (zoom === "1W" || zoom === "1M") {
      const windowDays = zoom === "1W" ? 7 : 30;
      const points: StepsChartPoint[] = [];
      let hasAnyInWindow = false;
      for (let offset = windowDays - 1; offset >= 0; offset -= 1) {
        const date = addDaysToDateString(today, -offset);
        const logged = byDate.get(date);
        const hasEntry = logged != null;
        if (hasEntry) hasAnyInWindow = true;
        const steps = logged ?? 0;
        points.push({
          date,
          steps,
          hasEntry,
          avg7: computeAvg7(date),
          isToday: date === today,
          goalMet: hasEntry && goal > 0 && steps >= goal,
          source: provenanceByDate?.[date],
        });
      }
      return hasAnyInWindow ? points : [];
    }

    if (zoom === "3M") {
      const cutoff = parseDate(today);
      cutoff.setMonth(cutoff.getMonth() - 3);
      const cutoffStr = formatDate(cutoff);
      return sortedEntries
        .filter((entry) => entry.date >= cutoffStr)
        .map((entry) => ({
          date: entry.date,
          steps: entry.steps,
          hasEntry: true,
          avg7: computeAvg7(entry.date),
          isToday: entry.date === today,
          goalMet: goal > 0 && entry.steps >= goal,
          source: provenanceByDate?.[entry.date],
        }));
    }

    return sortedEntries.map((entry) => ({
      date: entry.date,
      steps: entry.steps,
      hasEntry: true,
      avg7: computeAvg7(entry.date),
      isToday: entry.date === today,
      goalMet: goal > 0 && entry.steps >= goal,
      source: provenanceByDate?.[entry.date],
    }));
  }, [sortedEntries, byDate, zoom, today, goal, provenanceByDate]);

  const periodAvg = useMemo(() => {
    const logged = chartData.filter((point) => point.hasEntry);
    if (logged.length === 0) return null;
    const sum = logged.reduce((acc, point) => acc + point.steps, 0);
    return Math.round(sum / logged.length);
  }, [chartData]);

  if (entries.length === 0) {
    return (
      <div className="rounded-panel border border-rule bg-raised p-4 sm:p-5">
        <div className="flex h-44 items-center justify-center rounded-control border border-dashed border-rule bg-sunken px-4 text-center">
          <span className="text-row text-tertiary">Add step entries to see your trend</span>
        </div>
      </div>
    );
  }

  const maxStepValue = Math.max(
    goal > 0 ? goal : 0,
    ...chartData.map((point) => Math.max(point.steps, point.avg7 ?? 0))
  );
  const maxY = Math.max(1000, Math.ceil((maxStepValue * 1.12) / 1000) * 1000);
  const useBars = zoom === "1W" || zoom === "1M";

  return (
    <div className="rounded-panel border border-rule bg-raised p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
          <p className="text-caption font-medium text-secondary">Steps · daily</p>
          {goal > 0 ? (
            <span className="num inline-flex items-center gap-1 rounded-pill border border-rule bg-sunken px-2.5 py-0.5 text-caption text-secondary whitespace-normal">
              Goal {goal.toLocaleString()}
            </span>
          ) : null}
          {periodAvg != null ? (
            <span className="num text-caption text-tertiary">
              Avg {periodAvg.toLocaleString()}/day
            </span>
          ) : null}
        </div>

        <div
          role="group"
          aria-label="Steps chart period"
          className="inline-flex max-w-full flex-wrap items-center gap-0.5 rounded-control border border-rule bg-sunken p-0.5"
        >
          {ZOOM_RANGES.map((range) => {
            const active = zoom === range;
            return (
              <button
                key={range}
                type="button"
                aria-pressed={active}
                onClick={() => setZoom(range)}
                className={cn(
                  "min-h-11 min-w-11 rounded-control px-2.5 text-caption font-medium tabular-nums transition-colors sm:px-3",
                  active
                    ? "bg-ink text-on-ink"
                    : "text-secondary hover:bg-row-hover hover:text-primary"
                )}
              >
                {range}
              </button>
            );
          })}
        </div>
      </div>

      {chartData.length === 0 ? (
        <div className="flex min-h-44 flex-col items-center justify-center gap-3 rounded-control border border-dashed border-rule bg-sunken px-4 text-center">
          <p className="text-row text-secondary">No step entries in this period.</p>
          <Button type="button" variant="secondary" onClick={() => setZoom("ALL")}>
            View all history
          </Button>
        </div>
      ) : (
        <div className="h-[250px] w-full md:h-[320px]">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <ComposedChart data={chartData} margin={{ top: 8, right: 8, bottom: 4, left: -12 }}>
              <defs>
                <linearGradient id={avgGradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-chart-2)" stopOpacity={0.2} />
                  <stop offset="100%" stopColor="var(--color-chart-2)" stopOpacity={0.01} />
                </linearGradient>
                <linearGradient id={areaGradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-chart-1)" stopOpacity={0.22} />
                  <stop offset="100%" stopColor="var(--color-chart-1)" stopOpacity={0.02} />
                </linearGradient>
              </defs>

              <CartesianGrid
                vertical={false}
                strokeDasharray="3 3"
                stroke="var(--color-border)"
                opacity={0.5}
              />
              <XAxis
                dataKey="date"
                tickFormatter={(value: string) => formatChartDate(value, zoom)}
                tick={{ fill: "var(--color-muted-foreground)", fontSize: 11 }}
                axisLine={{ stroke: "var(--color-border)" }}
                tickLine={false}
                interval="preserveStartEnd"
                minTickGap={zoom === "1W" ? 18 : 36}
              />
              <YAxis
                domain={[0, maxY]}
                tickFormatter={(value: number) =>
                  value >= 1000 ? `${Math.round(value / 1000)}k` : String(value)
                }
                tick={{ fill: "var(--color-muted-foreground)", fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                width={46}
              />
              <Tooltip
                content={<StepsChartTooltip goal={goal} distanceUnit={settings.distanceUnit} />}
                cursor={
                  useBars
                    ? { fill: "var(--surface-row-hover)" }
                    : { stroke: "var(--color-rule-strong)", strokeDasharray: "3 3" }
                }
              />

              {goal > 0 ? (
                <ReferenceLine
                  y={goal}
                  stroke="var(--color-chart-3)"
                  strokeDasharray="4 4"
                />
              ) : null}

              {useBars ? (
                <>
                  <Area
                    isAnimationActive={false}
                    dataKey="avg7"
                    type="monotone"
                    stroke="none"
                    fill={`url(#${avgGradientId})`}
                    connectNulls
                    tooltipType="none"
                  />
                  <Bar
                    dataKey="steps"
                    radius={[3, 3, 0, 0]}
                    maxBarSize={zoom === "1W" ? 36 : 16}
                    isAnimationActive={false}
                  >
                    {chartData.map((point) => (
                      <Cell
                        key={point.date}
                        fill={
                          point.goalMet || point.isToday
                            ? "var(--color-chart-2)"
                            : "var(--color-chart-1)"
                        }
                        opacity={
                          !point.hasEntry
                            ? 0.14
                            : point.isToday
                              ? 1
                              : point.goalMet
                                ? 0.9
                                : 0.65
                        }
                      />
                    ))}
                  </Bar>
                  <Line
                    isAnimationActive={false}
                    dataKey="avg7"
                    stroke="var(--color-chart-2)"
                    strokeWidth={2}
                    dot={false}
                    activeDot={{
                      r: 4,
                      fill: "var(--color-chart-2)",
                      stroke: "var(--surface-raised)",
                      strokeWidth: 2,
                    }}
                    connectNulls
                    type="monotone"
                  />
                </>
              ) : (
                <>
                  <Area
                    isAnimationActive={false}
                    dataKey="steps"
                    type="monotone"
                    stroke="var(--color-chart-1)"
                    strokeWidth={1.5}
                    strokeOpacity={0.65}
                    fill={`url(#${areaGradientId})`}
                    dot={false}
                    activeDot={{
                      r: 4,
                      fill: "var(--color-chart-1)",
                      stroke: "var(--surface-raised)",
                      strokeWidth: 2,
                    }}
                  />
                  <Line
                    isAnimationActive={false}
                    dataKey="avg7"
                    stroke="var(--color-chart-2)"
                    strokeWidth={2}
                    dot={false}
                    activeDot={{
                      r: 4,
                      fill: "var(--color-chart-2)",
                      stroke: "var(--surface-raised)",
                      strokeWidth: 2,
                    }}
                    connectNulls
                    type="monotone"
                  />
                </>
              )}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}

      <div
        className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-rule pt-3 text-caption text-secondary"
        aria-label="Chart legend"
      >
        {useBars ? (
          <>
            <span className="inline-flex items-center gap-2">
              <span aria-hidden="true" className="size-2.5 rounded-[2px] bg-chart-2" />
              Goal met / Today
            </span>
            <span className="inline-flex items-center gap-2">
              <span aria-hidden="true" className="size-2.5 rounded-[2px] bg-chart-1 opacity-65" />
              Below goal
            </span>
          </>
        ) : (
          <span className="inline-flex items-center gap-2">
            <span aria-hidden="true" className="size-2 rounded-full bg-chart-1" />
            Daily steps
          </span>
        )}
        <span className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="h-0.5 w-5 bg-chart-2" />
          7-day average
        </span>
        {goal > 0 ? (
          <span className="inline-flex items-center gap-2">
            <span aria-hidden="true" className="w-5 border-t border-dashed border-chart-3" />
            Daily goal
          </span>
        ) : null}
      </div>
    </div>
  );
}

function StepsChartTooltip({
  active,
  payload,
  label,
  goal,
  distanceUnit,
}: StepsChartTooltipProps) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }

  const point = payload.find((item) => item.payload)?.payload;
  const dateStr = point?.date ?? (label != null ? String(label) : "");
  if (!point || !dateStr) {
    return null;
  }

  const steps = point.steps;
  const delta = goal > 0 ? steps - goal : null;
  const pct = goal > 0 ? Math.round((steps / goal) * 100) : null;

  const deltaLabel =
    !point.hasEntry
      ? "Not logged"
      : delta == null
        ? null
        : delta > 0
          ? `+${delta.toLocaleString()} over goal (${pct}%)`
          : delta === 0
            ? "Goal reached (100%)"
            : `${Math.abs(delta).toLocaleString()} to goal (${pct}%)`;

  const deltaToneClass =
    !point.hasEntry
      ? "text-tertiary"
      : delta != null && delta >= 0
        ? "text-emerald-700 dark:text-emerald-300"
        : "text-secondary";

  return (
    <div className="min-w-[13rem] rounded-panel border border-rule bg-overlay px-3 py-2.5 text-caption shadow-overlay">
      <div className="flex items-center justify-between gap-2 border-b border-rule pb-1.5">
        <span className="font-medium text-primary">{formatTooltipDate(dateStr)}</span>
        {point.source ? (
          <Badge
            variant={point.source === "auto" ? "secondary" : "accent"}
            className="px-1.5 py-0 text-[11px]"
          >
            {point.source === "auto" ? "Auto" : "Manual"}
          </Badge>
        ) : null}
      </div>

      <div className="mt-2 space-y-1.5">
        <div>
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-tertiary">Steps</span>
            <span className="num font-semibold text-primary">
              {point.hasEntry ? steps.toLocaleString() : "—"}
            </span>
          </div>
          {point.hasEntry ? (
            <p className="num text-right text-[11px] text-tertiary">
              {formatDistance(steps, distanceUnit)}
            </p>
          ) : null}
        </div>

        {deltaLabel ? (
          <p className={cn("num text-[12px] font-medium", deltaToneClass)}>{deltaLabel}</p>
        ) : null}

        {point.avg7 != null ? (
          <div className="flex items-baseline justify-between gap-4 border-t border-rule pt-1.5">
            <span className="text-tertiary">7-day avg</span>
            <span className="num font-medium text-primary">{point.avg7.toLocaleString()}</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function formatTooltipDate(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatChartDate(dateStr: string, zoom: ZoomRange): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  if (zoom === "1W") {
    return date.toLocaleDateString("en-US", { weekday: "short" });
  }
  if (zoom === "ALL") {
    return date.toLocaleDateString("en-US", { month: "short", year: "2-digit" });
  }

  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}
