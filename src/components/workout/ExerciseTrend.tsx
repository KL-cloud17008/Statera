"use client";

import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export function ExerciseTrend({ data }: { data: { date: string; kg: number }[] }) {
  return (
    <div className="mt-5 min-w-0 rounded-panel border border-rule bg-raised p-4 sm:p-5">
      <h2 className="mb-4 text-body font-semibold text-primary">Heaviest set by day · kg</h2>
      <div className="h-52 min-w-0">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <AreaChart data={data} margin={{ left: -18, right: 12, top: 8 }}>
            <defs>
              <linearGradient id="exerciseLoad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--color-chart-1)" stopOpacity={0.24} />
                <stop offset="100%" stopColor="var(--color-chart-1)" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="var(--rule)" strokeDasharray="3 3" />
            <XAxis dataKey="date" tickFormatter={date => date.slice(5)} minTickGap={28} fontSize={11} stroke="var(--text-secondary)" />
            <YAxis domain={["auto", "auto"]} fontSize={11} stroke="var(--text-secondary)" />
            <Tooltip contentStyle={{ background: "var(--surface-raised)", borderColor: "var(--rule)", borderRadius: 12 }} />
            <Area dataKey="kg" name="Top load" unit=" kg" type="monotone" isAnimationActive={false}
              stroke="var(--color-chart-1)" strokeWidth={2.5} dot={data.length < 30}
              fill="url(#exerciseLoad)" />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
