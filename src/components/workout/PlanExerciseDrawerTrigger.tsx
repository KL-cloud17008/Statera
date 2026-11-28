"use client";

import { History } from "lucide-react";
import { dispatchOpenExerciseInsight } from "@/components/layout/command-events";

export function PlanExerciseDrawerTrigger({
  exerciseName,
  cues,
}: {
  exerciseName: string;
  cues?: string | null;
}) {
  return (
    <button
      type="button"
      onClick={() => dispatchOpenExerciseInsight({ exerciseName, cues })}
      className="inline-flex min-h-9 items-center gap-1.5 rounded-control border border-rule bg-raised px-2.5 py-1 text-caption font-medium text-secondary transition-colors hover:border-control-border hover:bg-sunken hover:text-primary focus-visible:outline-2 focus-visible:outline-accent"
    >
      <History className="size-3.5 text-accent" aria-hidden />
      <span>Guide &amp; history</span>
    </button>
  );
}
