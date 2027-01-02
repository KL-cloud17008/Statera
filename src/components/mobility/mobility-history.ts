import { addDaysToDateString } from "@/lib/dates";

export type SerializedMobilityLog = {
  id: string;
  date: string;
  type: string;
  version: string;
  completed: boolean;
};

export type ConsistencyDay = {
  date: string;
  shortWeekday: string;
  dayOfMonth: string;
  shortDate: string;
  isToday: boolean;
  count: number;
  types: string[];
};

export type MobilityConsistencySummary = {
  days: ConsistencyDay[];
  activeDays7d: number;
  activeDays14d: number;
  sessions7d: number;
  sessions14d: number;
  streakDays: number;
  weeklyPercent: number;
  typeCounts14d: {
    primer: number;
    recovery: number;
    homeCore: number;
    relief: number;
  };
};

const SHORT_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

function parseIsoParts(isoDate: string) {
  const [year, month, day] = isoDate.split("-").map(Number);
  return { year, month, day };
}

function getWeekdayIndex(isoDate: string): number {
  const { year, month, day } = parseIsoParts(isoDate);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function computeMobilityConsistency(
  history: SerializedMobilityLog[],
  todayDate: string,
  windowDays = 14
): MobilityConsistencySummary {
  const byDate = new Map<string, { count: number; types: Set<string> }>();

  for (const log of history) {
    if (!log.completed) continue;
    const entry = byDate.get(log.date) ?? { count: 0, types: new Set<string>() };
    entry.count += 1;
    entry.types.add(log.type);
    byDate.set(log.date, entry);
  }

  const days: ConsistencyDay[] = [];
  let activeDays7d = 0;
  let activeDays14d = 0;
  let sessions7d = 0;
  let sessions14d = 0;
  const typeCounts14d = {
    primer: 0,
    recovery: 0,
    homeCore: 0,
    relief: 0,
  };

  for (let offset = windowDays - 1; offset >= 0; offset -= 1) {
    const date = addDaysToDateString(todayDate, -offset);
    const { month, day } = parseIsoParts(date);
    const weekdayIdx = getWeekdayIndex(date);
    const record = byDate.get(date);
    const count = record?.count ?? 0;
    const types = record ? Array.from(record.types) : [];

    if (count > 0) {
      activeDays14d += 1;
      sessions14d += count;
      if (offset < 7) {
        activeDays7d += 1;
        sessions7d += count;
      }
    }

    days.push({
      date,
      shortWeekday: SHORT_WEEKDAYS[weekdayIdx] ?? "",
      dayOfMonth: String(day),
      shortDate: `${SHORT_MONTHS[(month - 1) % 12] ?? ""} ${day}`,
      isToday: offset === 0,
      count,
      types,
    });
  }

  // Breakdown across the 14-day window
  const cutoffDate = addDaysToDateString(todayDate, -(windowDays - 1));
  for (const log of history) {
    if (!log.completed || log.date < cutoffDate || log.date > todayDate) continue;
    if (log.type === "PRE_WORKOUT") typeCounts14d.primer += 1;
    else if (log.type === "POST_WORKOUT") typeCounts14d.recovery += 1;
    else if (log.type === "HOME_CORE") typeCounts14d.homeCore += 1;
    else if (log.type === "BACK_CARE" || log.type === "UNDO_SITTING") typeCounts14d.relief += 1;
  }

  // Active streak: consecutive calendar days ending today, or ending yesterday
  // if today has not been logged yet.
  let streakDays = 0;
  let cursor = byDate.has(todayDate) ? todayDate : addDaysToDateString(todayDate, -1);
  while (byDate.has(cursor) && streakDays < 365) {
    streakDays += 1;
    cursor = addDaysToDateString(cursor, -1);
  }

  const weeklyPercent = Math.min(100, Math.round((activeDays7d / 7) * 100));

  return {
    days,
    activeDays7d,
    activeDays14d,
    sessions7d,
    sessions14d,
    streakDays,
    weeklyPercent,
    typeCounts14d,
  };
}
