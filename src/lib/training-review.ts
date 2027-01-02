import { diffDays } from "@/lib/dates";
import type { ExerciseDirectoryEntry, WeeklyCompliancePoint } from "@/lib/training-analytics";

export type HistoryFilter = "all" | "complete" | "partial" | "prs";

type SearchSession = {
  label: string;
  exercises: string[];
  completionStatus: string;
  missedSets: number;
  prCount: number;
};

export function filterHistory<T extends SearchSession>(sessions: T[], query: string, filter: HistoryFilter) {
  const needle = query.trim().toLowerCase();
  return sessions.filter(session => {
    if (filter === "complete" && session.completionStatus !== "complete") return false;
    if (filter === "partial" && session.completionStatus !== "partial" && !session.missedSets) return false;
    if (filter === "prs" && !session.prCount) return false;
    return !needle || [session.label, ...session.exercises].some(name => name.toLowerCase().includes(needle));
  });
}

export const PR_FILTERS = ["All", "Recent 30d", "Compounds", "Upper", "Lower"] as const;
export const PR_SORTS = ["Most recent", "Heaviest", "Est. 1RM"] as const;
export type PrFilter = typeof PR_FILTERS[number];
export type PrSort = typeof PR_SORTS[number];

export function filterPrWall(entries: ExerciseDirectoryEntry[], filter: PrFilter, sort: PrSort, today: string) {
  const upper = ["Chest", "Back & Lats", "Shoulders & Rear Delts", "Arms & Forearms"];
  const lower = ["Quads", "Hamstrings", "Glutes & Hips", "Calves", "Lower Back"];
  return entries.filter(entry => {
    switch (filter) {
      case "Recent 30d": {
        const age = entry.lastLoggedDate ? diffDays(entry.lastLoggedDate, today) : null;
        return age != null && age >= 0 && age < 30;
      }
      case "Compounds":
        return /\b(squats?|lunges?|deadlifts?|rows?|pulldowns?|pull[- ]?ups?|chin[- ]?ups?|dips?|hip thrusts?|push[- ]?ups?|press)\b/i.test(entry.exerciseName) &&
          !/pallof|pressdown/i.test(entry.exerciseName);
      case "Upper": return upper.includes(entry.muscleGroup);
      case "Lower": return lower.includes(entry.muscleGroup);
      default: return true;
    }
  }).sort((a, b) => {
    const recent = (b.lastLoggedDate ?? "").localeCompare(a.lastLoggedDate ?? "");
    const rank = sort === "Heaviest" ? b.topWeightKg - a.topWeightKg :
      sort === "Est. 1RM" ? (b.bestE1rmKg ?? -1) - (a.bestE1rmKg ?? -1) : recent;
    return rank || recent || a.exerciseName.localeCompare(b.exerciseName);
  });
}

export function formatWeeklySummary(week: WeeklyCompliancePoint, records: string[]) {
  const { weekStart, completedWorkingSets: done, plannedWorkingSets: target, completedSessions } = week;
  const compliance = target ? `${Math.round(done / target * 100)}% of plan` : "No set target";
  return [
    `Training · Week of ${weekStart}`,
    `${completedSessions} completed session${completedSessions === 1 ? "" : "s"} · ${done}/${target} working sets · ${compliance}`,
    records.length ? `Load PRs (${records.length})\n${records.map(name => "- " + name).join("\n")}` : "No new load PRs",
  ].join("\n");
}
