"use client";

import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { PeriodToggle } from "@/components/ui/period-toggle";
import { EmptyState } from "@/components/ui/empty-state";
import { BarChart3 } from "lucide-react";
import {
  buildDailyStepsData,
  buildMonthlyAggregateData,
  buildWeeklyAggregateData,
  type SerializedStepsEntry,
} from "@/lib/steps";
import type { StepDayProvenance } from "@/lib/step-sync/status";

type StepsView = "daily" | "weekly" | "monthly";

export function StepsChart({
  entries,
  goal,
  timezone,
  rollingAverage,
  provenanceByDate,
}: {
  entries: SerializedStepsEntry[];
  goal: number;
  timezone?: string;
  rollingAverage?: number;
  provenanceByDate?: Record<string, StepDayProvenance>;
}) {
  const [view, setView] = useState<StepsView>("daily");

  const daily = useMemo(
    () => buildDailyStepsData(entries, 7, timezone),
    [entries, timezone]
  );
  const weekly = useMemo(() => buildWeeklyAggregateData(entries), [entries]);
  const monthly = useMemo(() => buildMonthlyAggregateData(entries), [entries]);

  const config =
    view === "daily"
      ? { data: daily, xKey: "label", barKey: "steps", reference: goal }
      : view === "weekly"
        ? { data: weekly, xKey: "key", barKey: "steps", reference: null }
        : { data: monthly, xKey: "label", barKey: "steps", reference: null };

  if (entries.length === 0) {
    return (
      <EmptyState
        icon={BarChart3}
        title="No step trends yet"
        description="Log a few days and trend views will unlock."
      />
    );
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-secondary">
          {typeof rollingAverage === "number" ? (
            <span>
              7-day rolling avg:{" "}
              <strong className="num font-semibold text-primary">{rollingAverage.toLocaleString()}</strong>
            </span>
          ) : null}
          {view === "daily" && goal > 0 ? (
            <span className="text-tertiary">
              Daily goal: <span className="num text-secondary">{goal.toLocaleString()}</span>
            </span>
          ) : null}
        </div>
        <PeriodToggle
          value={view}
          onChange={setView}
          options={[
            { label: "7D", value: "daily" },
            { label: "Week", value: "weekly" },
            { label: "Month", value: "monthly" },
          ]}
        />
      </div>
      <div className="h-[280px]">
        <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={280}>
          <BarChart data={config.data} margin={{ top: 12, right: 10, left: -18, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" opacity={0.45} />
            <XAxis
              dataKey={config.xKey}
              tick={{ fill: "var(--color-muted-foreground)", fontSize: 12 }}
              axisLine={{ stroke: "var(--color-border)" }}
              tickLine={{ stroke: "var(--color-border)" }}
            />
            <YAxis
              tick={{ fill: "var(--color-muted-foreground)", fontSize: 12 }}
              axisLine={{ stroke: "var(--color-border)" }}
              tickLine={{ stroke: "var(--color-border)" }}
              tickFormatter={(value) =>
                value >= 1000 ? `${Math.round(value / 1000)}k` : String(value)
              }
            />
            <Tooltip
              cursor={{ fill: "var(--surface-row-hover)" }}
              contentStyle={{
                backgroundColor: "var(--color-popover)",
                border: "1px solid var(--color-border)",
                borderRadius: "0.375rem",
                boxShadow: "var(--shadow-overlay)",
              }}
              formatter={(value, _name, item) => {
                const count = Number(value);
                const payload = item?.payload as { date?: string } | undefined;
                const date = payload?.date;
                const source = date && provenanceByDate ? provenanceByDate[date] : undefined;
                const sourceLabel = source === "auto" ? "Auto-synced" : source === "manual" ? "Manual" : null;
                const goalDetail =
                  view === "daily" && goal > 0
                    ? count >= goal
                      ? "Goal met"
                      : `${(goal - count).toLocaleString()} to goal`
                    : null;
                const meta = [goalDetail, sourceLabel].filter(Boolean).join(" · ");
                return [count.toLocaleString(), meta ? `Steps (${meta})` : "Steps"];
              }}
            />
            {typeof config.reference === "number" ? (
              <ReferenceLine y={config.reference} stroke="var(--color-chart-2)" strokeDasharray="6 4" />
            ) : null}
            <Bar dataKey={config.barKey} radius={[3, 3, 0, 0]} isAnimationActive={false}>
              {config.data.map((point, index) => {
                const isToday = "isToday" in point && point.isToday;
                const stepsVal = Number((point as { steps?: number }).steps ?? 0);
                const goalHit = view === "daily" && goal > 0 && stepsVal >= goal;
                return (
                  <Cell
                    key={`${point[config.xKey as keyof typeof point]}-${index}`}
                    fill={isToday || goalHit ? "var(--color-chart-2)" : "var(--color-chart-1)"}
                    opacity={isToday ? 1 : goalHit ? 0.92 : 0.82}
                  />
                );
              })}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
