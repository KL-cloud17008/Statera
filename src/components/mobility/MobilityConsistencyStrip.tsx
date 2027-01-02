import { Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  computeMobilityConsistency,
  type MobilityConsistencySummary,
  type SerializedMobilityLog,
} from "./mobility-history";

export function MobilityConsistencyStrip({
  history,
  todayDate,
  summary: providedSummary,
  title = "14-day consistency",
  className,
}: {
  history?: SerializedMobilityLog[];
  todayDate?: string;
  summary?: MobilityConsistencySummary;
  title?: string;
  className?: string;
}) {
  const summary =
    providedSummary ??
    (todayDate ? computeMobilityConsistency(history ?? [], todayDate, 14) : null);

  if (!summary) {
    return null;
  }

  const breakdownItems = [
    { label: "Primers", count: summary.typeCounts14d.primer },
    { label: "Recovery", count: summary.typeCounts14d.recovery },
    { label: "Home core", count: summary.typeCounts14d.homeCore },
    { label: "Relief & resets", count: summary.typeCounts14d.relief },
  ].filter((item) => item.count > 0);

  return (
    <section
      aria-label={title}
      className={cn(
        "min-w-0 rounded-panel border border-rule bg-raised p-4 sm:p-5",
        className
      )}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 className="text-body font-semibold tracking-normal text-primary">
            {title}
          </h2>
          <p className="num mt-0.5 text-caption text-tertiary whitespace-normal">
            {summary.activeDays7d} / 7 active days this week · {summary.sessions14d}{" "}
            {summary.sessions14d === 1 ? "session" : "sessions"} in the last 14 days
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              "num inline-flex items-center rounded-pill border px-2.5 py-0.5 text-caption font-medium",
              summary.streakDays > 0
                ? "border-emerald-600/25 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-400/15 dark:text-emerald-200"
                : "border-rule bg-sunken text-secondary"
            )}
          >
            {summary.streakDays > 0
              ? `${summary.streakDays}-day streak`
              : "No active streak"}
          </span>
          <span className="num inline-flex items-center rounded-pill border border-accent-line bg-accent-subtle px-2.5 py-0.5 text-caption font-medium text-accent">
            {summary.weeklyPercent}% 7d
          </span>
        </div>
      </div>

      <div
        role="list"
        aria-label="Recent daily mobility completion"
        className="mt-4 grid grid-cols-7 gap-1.5 sm:gap-2 lg:grid-cols-[repeat(14,minmax(0,1fr))]"
      >
        {summary.days.map((day) => {
          const isCompleted = day.count > 0;
          const dayStatus = isCompleted
            ? `${day.count} ${day.count === 1 ? "session" : "sessions"} logged`
            : day.isToday
              ? "Open today"
              : "No log";

          return (
            <div
              key={day.date}
              role="listitem"
              aria-label={`${day.shortWeekday}, ${day.shortDate}: ${dayStatus}`}
              title={`${day.shortWeekday}, ${day.shortDate} — ${dayStatus}`}
              className={cn(
                "flex min-w-0 flex-col items-center justify-between gap-1 rounded-control border px-1 py-2 text-center transition-colors",
                isCompleted
                  ? "border-emerald-600/25 bg-emerald-500/10 text-emerald-900 dark:border-emerald-400/30 dark:bg-emerald-400/15 dark:text-emerald-100"
                  : day.isToday
                    ? "border-accent-line bg-accent-subtle text-primary"
                    : "border-rule bg-sunken text-tertiary"
              )}
            >
              <span className="text-[11px] font-medium leading-none opacity-80">
                {day.shortWeekday.slice(0, 2)}
              </span>
              <span className="num text-caption font-semibold leading-none">
                {day.dayOfMonth}
              </span>
              <span className="flex h-3.5 items-center justify-center">
                {isCompleted ? (
                  day.count > 1 ? (
                    <span className="num text-[10px] font-semibold leading-none">
                      {day.count}×
                    </span>
                  ) : (
                    <Check className="size-3 stroke-[2.5]" aria-hidden />
                  )
                ) : day.isToday ? (
                  <span
                    aria-hidden
                    className="size-1.5 rounded-pill bg-accent"
                  />
                ) : (
                  <span
                    aria-hidden
                    className="size-1 rounded-pill bg-rule-strong opacity-60"
                  />
                )}
              </span>
            </div>
          );
        })}
      </div>

      {breakdownItems.length > 0 ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-rule pt-3">
          <span className="text-caption text-tertiary">14-day mix:</span>
          {breakdownItems.map((item) => (
            <Badge key={item.label} variant="secondary" className="num">
              {item.label}: {item.count}
            </Badge>
          ))}
        </div>
      ) : null}
    </section>
  );
}
