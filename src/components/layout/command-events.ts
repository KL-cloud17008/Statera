import type { ProgressionSuggestion } from "@/lib/workout-intelligence";

export const OPEN_COMMAND_PALETTE_EVENT = "athanor:open-command-palette";
export const OPEN_EXERCISE_INSIGHT_EVENT = "athanor:open-exercise-insight";

export type OpenExerciseInsightDetail = {
  exerciseName: string;
  cues?: string | null;
  suggestion?: ProgressionSuggestion | null;
  onApplySuggestion?: () => void;
};

export function dispatchOpenExerciseInsight(detail: OpenExerciseInsightDetail) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<OpenExerciseInsightDetail>(OPEN_EXERCISE_INSIGHT_EVENT, { detail }));
}
