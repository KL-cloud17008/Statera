import { isContinuousTrainingExercise } from "@/lib/training-session";
import { poundsToKg, WORKOUT_LOAD_UNIT, workoutLoadToKg } from "@/lib/units";
import { estimateOneRepMax } from "@/lib/workout-intelligence";
import { getWorkoutSessionLoadUnit, parseWorkoutSessionMeta } from "@/lib/workout-session-meta";
import { calculateSetVolume } from "@/lib/workout-stats";

export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatCsvRow(cells: Array<string | number | boolean | null | undefined>): string {
  return cells.map(escapeCsvCell).join(",");
}

export type ExportableWorkoutSession = {
  id: string;
  trainingDate: Date | string;
  startTime?: Date | string | null;
  endTime?: Date | string | null;
  completed: boolean;
  notes: string | null;
  workoutPlan?: { sessionName: string } | null;
  sets: Array<{
    exerciseName: string;
    setNumber: number;
    weightUsed: number | null;
    repsCompleted: number | null;
    duration?: number | null;
    actualRPE?: number | null;
    notes?: string | null;
  }>;
};

function isoDate(value: Date | string): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}

export function formatWorkoutsPortableCsv(sessions: ExportableWorkoutSession[]): string {
  const header = formatCsvRow([
    "Training Date",
    "Session",
    "Source",
    "Completed",
    "Duration (min)",
    "Exercise",
    "Entry Type",
    "Set",
    `Weight (${WORKOUT_LOAD_UNIT})`,
    "Reps",
    "Duration (s)",
    "RPE",
    `Est 1RM (${WORKOUT_LOAD_UNIT})`,
    `Volume (${WORKOUT_LOAD_UNIT})`,
    "Notes",
  ]);

  const rows: string[] = [header];

  for (const session of sessions) {
    const dateStr = isoDate(session.trainingDate);
    const meta = parseWorkoutSessionMeta(session.notes);
    const label = meta?.label || session.workoutPlan?.sessionName || "Free Session";
    const source = meta?.source ?? (session.workoutPlan ? "plan" : "free");
    const loadUnit = getWorkoutSessionLoadUnit(session.notes);
    const durationMin =
      session.startTime && session.endTime
        ? Math.max(
            0,
            Math.round((new Date(session.endTime).getTime() - new Date(session.startTime).getTime()) / 60000)
          )
        : null;

    for (const set of session.sets) {
      const weightKg = workoutLoadToKg(set.weightUsed, loadUnit);
      const roundedWeight = weightKg != null ? Math.round(weightKg * 100) / 100 : null;
      const isFlow = isContinuousTrainingExercise(set.exerciseName);
      const entryType = isFlow
        ? "CONTINUOUS_FLOW"
        : set.duration != null && set.repsCompleted == null
          ? "TIMED_SET"
          : "WORKING_SET";
      const e1rm = isFlow ? null : estimateOneRepMax(roundedWeight, set.repsCompleted);
      const vol = isFlow ? null : Math.round(calculateSetVolume(roundedWeight, set.repsCompleted, "kg") * 100) / 100;

      rows.push(
        formatCsvRow([
          dateStr,
          label,
          source,
          session.completed,
          durationMin,
          set.exerciseName,
          entryType,
          set.setNumber,
          roundedWeight,
          set.repsCompleted,
          set.duration ?? null,
          set.actualRPE ?? null,
          e1rm,
          vol && vol > 0 ? vol : null,
          set.notes ?? "",
        ])
      );
    }

    for (const skipped of meta?.skippedExercises ?? []) {
      rows.push(
        formatCsvRow([
          dateStr,
          label,
          source,
          session.completed,
          durationMin,
          skipped.exerciseName,
          "SKIPPED",
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          skipped.reason,
        ])
      );
    }
  }

  return rows.join("\n");
}

export function formatStepsPortableCsv(
  logs: Array<{
    date: Date | string;
    steps: number | null;
    sleepHours?: number | null;
    moodRating?: number | null;
    notes?: string | null;
  }>
): string {
  const header = formatCsvRow(["Date", "Steps", "Sleep Hours", "Mood Rating", "Notes"]);
  const rows = logs.map((log) =>
    formatCsvRow([
      isoDate(log.date),
      log.steps ?? null,
      log.sleepHours ?? null,
      log.moodRating ?? null,
      log.notes ?? "",
    ])
  );
  return [header, ...rows].join("\n");
}

export function formatWeightPortableCsv(
  entries: Array<{
    date: Date | string;
    weight: number;
    bodyFatPercent?: number | null;
    status?: string | null;
    timeOfDay?: string | null;
    notes?: string | null;
  }>
): string {
  const header = formatCsvRow([
    "Date",
    "Weight (lb)",
    "Weight (kg)",
    "Body Fat (%)",
    "Status",
    "Time of Day",
    "Notes",
  ]);
  const rows = entries.map((entry) => {
    const kg = poundsToKg(entry.weight);
    return formatCsvRow([
      isoDate(entry.date),
      Math.round(entry.weight * 10) / 10,
      kg != null ? Math.round(kg * 10) / 10 : null,
      entry.bodyFatPercent ?? null,
      entry.status ?? "NORMAL",
      entry.timeOfDay ?? "",
      entry.notes ?? "",
    ]);
  });
  return [header, ...rows].join("\n");
}
