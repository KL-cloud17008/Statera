"use client";

import { useId, useMemo, useState } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useAppSettings } from "@/components/settings/AppSettingsProvider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/ledger";
import { normalizeGoalTargetDate } from "@/lib/app-settings";
import { formatDate, getTodayDateString, parseDate } from "@/lib/dates";
import {
  formatBodyweight,
  formatBodyweightRate,
  formatBodyweightSecondary,
  formatBodyweightWithConversions,
  poundsToKg,
} from "@/lib/units";
import { cn } from "@/lib/utils";
import {
  buildEnrichedChartData,
  computeRequiredWeeklyLossPace,
  type EnrichedChartPoint,
  type SerializedWeightEntry,
} from "@/lib/weight";

type ZoomRange = "1W" | "1M" | "3M" | "6M" | "ALL";

const ZOOM_RANGES: readonly ZoomRange[] = ["1W", "1M", "3M", "6M", "ALL"];

type WeightChartPoint = EnrichedChartPoint & {
  displayWeight: number | null;
  displayAvg7: number | null;
  targetPath: number | null;
};

type TargetDateSummary = {
  targetDate: string;
  requiredPace: number | null;
};

type TooltipPayloadItem = {
  dataKey?: string;
  value?: number | null;
  payload?: WeightChartPoint;
};

type WeightChartTooltipProps = {
  active?: boolean;
  payload?: ReadonlyArray<TooltipPayloadItem>;
  label?: string | number;
};

const STATUS_LABELS: Record<SerializedWeightEntry["status"], string> = {
  BASELINE: "Baseline",
  FASTING: "Fasting",
  NORMAL: "Normal",
};

const STATUS_VARIANTS: Record<
  SerializedWeightEntry["status"],
  "accent" | "secondary" | "outline"
> = {
  BASELINE: "accent",
  FASTING: "secondary",
  NORMAL: "outline",
};

export function WeightChart({
  entries,
  goalWeight,
  timezone,
}: {
  entries: SerializedWeightEntry[];
  goalWeight: number | null;
  timezone?: string;
}) {
  const { settings } = useAppSettings();
  const [zoom, setZoom] = useState<ZoomRange>("1M");
  const rawId = useId();
  const gradientId = `weight-avg-fill-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;

  const allChartData = useMemo(() => buildEnrichedChartData(entries), [entries]);
  const targetDate = normalizeGoalTargetDate(settings.weightGoalTargetDate);
  // On short windows the far-off goal would crush the Y-axis and flatten real
  // progress; scale to visible data and annotate the goal in the header strip instead.
  const showFullGoal = zoom === "3M" || zoom === "6M" || zoom === "ALL";

  const targetSummary = useMemo<TargetDateSummary | null>(() => {
    if (!targetDate) {
      return null;
    }

    const lastPoint = allChartData[allChartData.length - 1];
    const currentWeight = lastPoint?.weight ?? lastPoint?.avg7 ?? null;
    return {
      targetDate,
      requiredPace: lastPoint
        ? computeRequiredWeeklyLossPace(currentWeight, goalWeight, lastPoint.date, targetDate)
        : null,
    };
  }, [allChartData, goalWeight, targetDate]);

  const filteredData = useMemo(() => {
    if (zoom === "ALL" || allChartData.length === 0) {
      return allChartData;
    }

    const now = parseDate(getTodayDateString(timezone));
    const cutoff = new Date(now);
    if (zoom === "1W") {
      cutoff.setDate(cutoff.getDate() - 7);
    } else if (zoom === "1M") {
      cutoff.setMonth(cutoff.getMonth() - 1);
    } else if (zoom === "3M") {
      cutoff.setMonth(cutoff.getMonth() - 3);
    } else if (zoom === "6M") {
      cutoff.setMonth(cutoff.getMonth() - 6);
    }

    const cutoffStr = formatDate(cutoff);
    return allChartData.filter((point) => point.date >= cutoffStr);
  }, [allChartData, zoom, timezone]);

  const chartData = useMemo<WeightChartPoint[]>(() => {
    const transformed: WeightChartPoint[] = filteredData.map((point) => ({
      ...point,
      displayWeight: point.weight,
      displayAvg7: point.avg7,
      targetPath: null,
    }));

    if (!showFullGoal || !targetDate || goalWeight == null || transformed.length === 0) {
      return transformed;
    }

    const lastPoint = transformed[transformed.length - 1];
    if (targetDate <= lastPoint.date) return transformed;
    const currentWeight = lastPoint.displayWeight ?? lastPoint.displayAvg7;
    const targetWeight = goalWeight;
    if (currentWeight == null) {
      return transformed;
    }

    const hasTarget = transformed.some((point) => point.date === targetDate);
    const base = transformed.map((point) => ({
      ...point,
      targetPath: point.date === lastPoint.date ? currentWeight : null,
    }));

    if (hasTarget) {
      return base.map((point) => ({
        ...point,
        targetPath:
          point.date === lastPoint.date
            ? currentWeight
            : point.date === targetDate
              ? targetWeight
              : point.targetPath,
      }));
    }

    return [
      ...base,
      {
        date: targetDate,
        weight: null,
        avg7: null,
        status: null,
        bodyFatPercent: null,
        deltaVsAvg7: null,
        displayWeight: null,
        displayAvg7: null,
        targetPath: targetWeight,
      },
    ].sort((a, b) => a.date.localeCompare(b.date));
  }, [filteredData, goalWeight, showFullGoal, targetDate]);

  if (entries.length === 0) {
    return (
      <div className="rounded-panel border border-rule bg-raised p-4 sm:p-5">
        <div className="flex h-44 items-center justify-center rounded-control border border-dashed border-rule bg-sunken px-4 text-center">
          <span className="text-row text-tertiary">Add weight entries to see your trend</span>
        </div>
        <TargetDateNote summary={targetSummary} />
      </div>
    );
  }

  const values = chartData.flatMap((point) =>
    [point.displayWeight, point.displayAvg7, point.targetPath].filter(
      (value): value is number => value != null
    )
  );
  if (showFullGoal && goalWeight != null) {
    values.push(goalWeight);
  }
  const minY = values.length > 0 ? Math.floor(Math.min(...values) - 2) : 0;
  const maxY = values.length > 0 ? Math.ceil(Math.max(...values) + 2) : 10;
  const goalKg = goalWeight != null ? poundsToKg(goalWeight) : null;
  const goalDirectionIndicator =
    !showFullGoal && goalWeight != null
      ? goalWeight < minY
        ? " ↓"
        : goalWeight > maxY
          ? " ↑"
          : ""
      : "";
  const hasTargetPath = chartData.some((point) => point.targetPath != null);

  return (
    <div className="rounded-panel border border-rule bg-raised p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 min-w-0">
          <p className="text-caption font-medium text-secondary">Weight · lb</p>
          {goalWeight != null ? (
            <span
              title={formatBodyweightWithConversions(goalWeight)}
              className="num inline-flex items-center gap-1 rounded-pill border border-rule bg-sunken px-2.5 py-0.5 text-caption text-secondary whitespace-normal"
            >
              Goal {formatBodyweight(goalWeight)}
              {goalKg != null ? ` (${goalKg.toFixed(1)} kg)` : ""}
              {goalDirectionIndicator}
            </span>
          ) : null}
        </div>
        <div
          role="group"
          aria-label="Weight chart period"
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
                  "min-h-11 rounded-control px-2.5 text-caption font-medium tabular-nums transition-colors sm:px-3",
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

      {filteredData.length === 0 ? (
        <div className="flex min-h-44 flex-col items-center justify-center gap-3 rounded-control border border-dashed border-rule bg-sunken px-4 text-center">
          <p className="text-row text-secondary">No weigh-ins in this period.</p>
          <Button type="button" variant="secondary" onClick={() => setZoom("ALL")}>
            View all history
          </Button>
        </div>
      ) : (
        <div className="h-[250px] w-full md:h-[320px]">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <ComposedChart
              data={chartData}
              margin={{ top: 8, right: 8, bottom: 4, left: -12 }}
            >
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-chart-2)" stopOpacity={0.22} />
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
                dataKey="date"
                tickFormatter={(value: string) => formatChartDate(value, zoom)}
                tick={{ fill: "var(--color-muted-foreground)", fontSize: 11 }}
                axisLine={{ stroke: "var(--color-border)" }}
                tickLine={false}
                interval="preserveStartEnd"
                minTickGap={42}
              />
              <YAxis
                domain={[minY, maxY]}
                tick={{ fill: "var(--color-muted-foreground)", fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                width={50}
              />
              <Tooltip
                content={<WeightChartTooltip />}
                cursor={{ stroke: "var(--color-rule-strong)", strokeDasharray: "3 3" }}
              />
              {showFullGoal && goalWeight != null ? (
                <ReferenceLine
                  y={goalWeight}
                  stroke="var(--color-chart-3)"
                  strokeDasharray="4 4"
                />
              ) : null}
              <Area
                isAnimationActive={false}
                dataKey="displayAvg7"
                type="monotone"
                stroke="none"
                fill={`url(#${gradientId})`}
                connectNulls
                tooltipType="none"
              />
              <Line
                isAnimationActive={false}
                dataKey="displayAvg7"
                stroke="var(--color-chart-2)"
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4, fill: "var(--color-chart-2)", stroke: "var(--surface-raised)", strokeWidth: 2 }}
                connectNulls
                type="monotone"
              />
              <Scatter
                isAnimationActive={false}
                dataKey="displayWeight"
                fill="var(--color-chart-1)"
                opacity={0.85}
                r={3.5}
              />
              <Line
                isAnimationActive={false}
                dataKey="targetPath"
                stroke="var(--color-chart-3)"
                strokeWidth={2}
                strokeDasharray="6 4"
                dot={{ r: 3 }}
                connectNulls
                type="linear"
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}

      <div
        className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-rule pt-3 text-caption text-secondary"
        aria-label="Chart legend"
      >
        <span className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="size-2 rounded-full bg-chart-1" />
          Weigh-ins
        </span>
        <span className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="h-0.5 w-5 bg-chart-2" />
          7-day average
        </span>
        {showFullGoal && goalWeight != null ? (
          <span className="inline-flex items-center gap-2">
            <span aria-hidden="true" className="w-5 border-t border-dashed border-chart-3" />
            Goal line
          </span>
        ) : null}
        {hasTargetPath ? (
          <span className="inline-flex items-center gap-2">
            <span aria-hidden="true" className="w-5 border-t-2 border-dashed border-chart-3" />
            Target path
          </span>
        ) : null}
      </div>

      <TargetDateNote summary={targetSummary} />
    </div>
  );
}

function WeightChartTooltip({ active, payload, label }: WeightChartTooltipProps) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }

  const point = payload.find((item) => item.payload)?.payload;
  const dateStr = point?.date ?? (label != null ? String(label) : "");
  if (!point || !dateStr) {
    return null;
  }

  const weight = point.displayWeight;
  const avg7 = point.displayAvg7;
  const delta = point.deltaVsAvg7;
  const secondaryWeight = weight != null ? formatBodyweightSecondary(weight) : "";
  const formattedDelta =
    delta == null
      ? null
      : delta < 0
        ? `−${Math.abs(delta).toFixed(1)} lb vs 7d avg`
        : delta > 0
          ? `+${delta.toFixed(1)} lb vs 7d avg`
          : "On 7d avg";

  const deltaToneClass =
    delta == null || Math.abs(delta) < 0.2
      ? "text-secondary"
      : delta < 0
        ? "text-emerald-700 dark:text-emerald-300"
        : "text-amber-800 dark:text-amber-300";

  return (
    <div className="min-w-[12.5rem] rounded-panel border border-rule bg-overlay px-3 py-2.5 text-caption shadow-overlay">
      <div className="flex items-center justify-between gap-2 border-b border-rule pb-1.5">
        <span className="font-medium text-primary">{formatTooltipDate(dateStr)}</span>
        {point.status ? (
          <Badge variant={STATUS_VARIANTS[point.status]} className="px-1.5 py-0 text-[11px]">
            {STATUS_LABELS[point.status]}
          </Badge>
        ) : null}
      </div>

      <div className="mt-2 space-y-1.5">
        {weight != null ? (
          <div>
            <div className="flex items-baseline justify-between gap-4">
              <span className="text-tertiary">Weigh-in</span>
              <span className="num font-semibold text-primary">{formatBodyweight(weight)}</span>
            </div>
            {secondaryWeight ? (
              <p className="num text-right text-[11px] text-tertiary">{secondaryWeight}</p>
            ) : null}
          </div>
        ) : null}

        {avg7 != null ? (
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-tertiary">7-day avg</span>
            <span className="num font-medium text-primary">{formatBodyweight(avg7)}</span>
          </div>
        ) : null}

        {formattedDelta ? (
          <p className={cn("num text-[12px] font-medium", deltaToneClass)}>{formattedDelta}</p>
        ) : null}

        {point.bodyFatPercent != null ? (
          <div className="flex items-baseline justify-between gap-4 border-t border-rule pt-1.5">
            <span className="text-tertiary">Body fat</span>
            <span className="num font-medium text-secondary">
              {point.bodyFatPercent.toFixed(1)}%
            </span>
          </div>
        ) : null}

        {weight == null && avg7 == null && point.targetPath != null ? (
          <div>
            <div className="flex items-baseline justify-between gap-4">
              <span className="text-tertiary">Target path</span>
              <span className="num font-semibold text-primary">
                {formatBodyweight(point.targetPath)}
              </span>
            </div>
            <p className="num text-right text-[11px] text-tertiary">
              {formatBodyweightSecondary(point.targetPath)}
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function TargetDateNote({ summary }: { summary: TargetDateSummary | null }) {
  if (!summary) {
    return null;
  }

  const paceCopy =
    summary.requiredPace != null
      ? `Required pace: about ${formatBodyweightRate(-summary.requiredPace)}. ${
          summary.requiredPace >= 2
            ? "This is an aggressive target; use the trend as guidance, not medical advice."
            : "Use the trend as guidance, not medical advice."
        }`
      : "Log current weight and goal weight to estimate the required pace.";

  const isAggressive = summary.requiredPace != null && summary.requiredPace >= 2;

  return (
    <Notice tone={isAggressive ? "ember" : "accent"} className="mt-4">
      Target date: {formatTargetDate(summary.targetDate)}. {paceCopy} The target path connects your
      latest reading to your chosen goal; it is not a prediction.
    </Notice>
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

function formatTargetDate(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}
