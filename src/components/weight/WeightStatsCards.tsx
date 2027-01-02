import { Section } from "@/components/ui/ledger";
import { getTodayDateString } from "@/lib/dates";
import { formatBodyweight } from "@/lib/units";
import {
  compute30DayRange, computeWeeklyConsistency, getBmiCategory, startTrackingDate,
  type SerializedWeightEntry, type WeightStats,
} from "@/lib/weight";

export function WeightStatsCards({ stats, entries, timezone }: {
  stats: WeightStats;
  entries: SerializedWeightEntry[];
  timezone?: string;
}) {
  const today = getTodayDateString(timezone);
  const first = startTrackingDate(entries);
  const days = new Set(entries.filter(e => first && e.date >= first).map(e => e.date)).size;
  const { low30, high30, allTimeLow, allTimeLowDate } = compute30DayRange(entries, today);
  const { loggedDays, windowDays } = computeWeeklyConsistency(entries, today);
  const dateLabel = (date: string | null) => date
    ? new Date(date + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
    : "No entries yet";
  const cards = [
    ["Days tracked", days, dateLabel(first)],
    ["Consistency", `${loggedDays} / ${windowDays}`, "Days this past week"],
    ["30-day range", low30 == null || high30 == null ? "—" : `${low30.toFixed(1)}–${high30.toFixed(1)}`, "Low to high · lb"],
    ["Lowest recorded", formatBodyweight(allTimeLow), dateLabel(allTimeLowDate)],
    ["BMI", stats.bmi?.toFixed(1) ?? "—", getBmiCategory(stats.bmi) ?? "Needs weight and height"],
    ["Total weigh-ins", entries.length, "All entries"],
  ];
  return (
    <Section title="Progress insights">
      <dl className="grid grid-cols-2 gap-3">
        {cards.map(([label, value, note]) => (
          <div key={label} className="min-w-0 rounded-panel border border-rule bg-raised p-3.5">
            <dt className="text-caption text-secondary">{label}</dt>
            <dd className="num mt-2 whitespace-normal text-lg font-semibold tracking-tight text-primary">{value}</dd>
            <dd className="num mt-1 whitespace-normal text-caption text-tertiary">{note}</dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}
