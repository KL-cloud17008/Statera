"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { ArrowUpRight, Check, ExternalLink, History, Pin, Sparkles, X } from "lucide-react";
import { getExerciseInsightSummary, type ExerciseInsightSummary } from "@/actions/workout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { getExerciseFormGuide } from "@/lib/exercise-form-guides";
import {
  getExerciseSetupNoteFromRaw,
  MAX_SETUP_NOTE_LENGTH,
  readSetupNotesSnapshot,
  setExerciseSetupNote,
} from "@/lib/workout-convenience";
import { subscribeWorkoutStorage } from "@/lib/workout-entry-state";
import type { ProgressionSuggestion } from "@/lib/workout-intelligence";

export function ExerciseInsightSheet({
  open,
  exerciseName,
  cues,
  suggestion = null,
  onApplySuggestion,
  onOpenChange,
}: {
  open: boolean;
  exerciseName: string | null;
  cues?: string | null;
  suggestion?: ProgressionSuggestion | null;
  onApplySuggestion?: () => void;
  onOpenChange: (open: boolean) => void;
}) {
  const [summary, setSummary] = useState<ExerciseInsightSummary | null>(null);
  const [loadedName, setLoadedName] = useState<string | null>(null);
  const [editingSetup, setEditingSetup] = useState(false);
  const [setupDraft, setSetupDraft] = useState("");
  const setupNotesRaw = useSyncExternalStore(subscribeWorkoutStorage, readSetupNotesSnapshot, () => "{}");
  const pinnedSetup = exerciseName ? getExerciseSetupNoteFromRaw(setupNotesRaw, exerciseName) : "";

  useEffect(() => {
    if (!open || !exerciseName || loadedName === exerciseName) return;
    let active = true;
    getExerciseInsightSummary(exerciseName)
      .then((result) => {
        if (!active) return;
        setSummary(result);
        setLoadedName(exerciseName);
      })
      .catch(() => {
        if (!active) return;
        setSummary(null);
        setLoadedName(exerciseName);
      });
    return () => {
      active = false;
    };
  }, [open, exerciseName, loadedName]);

  const guide = exerciseName ? getExerciseFormGuide(exerciseName) : undefined;
  const loading = Boolean(open && exerciseName && loadedName !== exerciseName);
  const activeSummary = loadedName === exerciseName ? summary : null;
  const maxE1rm = activeSummary?.sessions.length
    ? Math.max(1, ...activeSummary.sessions.map((s) => s.bestE1rmKg ?? 0))
    : 1;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-[min(34rem,94vw)] gap-0 overflow-y-auto bg-canvas p-0 sm:max-w-lg">
        <SheetHeader className="border-b border-rule bg-raised p-5 pr-14 text-left">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">Movement dossier</p>
          <SheetTitle className="mt-1 text-lg font-semibold leading-snug text-primary">
            {exerciseName ?? "Exercise"}
          </SheetTitle>
          <SheetDescription className="text-caption text-secondary">
            Form guidance, progression target, and recent logged sessions.
          </SheetDescription>
        </SheetHeader>

        <div className="space-y-5 p-5">
          {exerciseName ? (
            <div className="rounded-panel border border-rule bg-raised p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-tertiary">
                  <Pin className="size-3 text-accent" aria-hidden />
                  Pinned machine setup
                </span>
                {!editingSetup ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSetupDraft(pinnedSetup);
                      setEditingSetup(true);
                    }}
                    className="min-h-11 px-1 text-caption font-medium text-accent hover:underline"
                  >
                    {pinnedSetup ? "Edit" : "+ Pin setup"}
                  </button>
                ) : null}
              </div>
              {editingSetup ? (
                <div className="mt-2 flex items-center gap-1.5">
                  <Input
                    aria-label="Pinned machine setup note"
                    value={setupDraft}
                    maxLength={MAX_SETUP_NOTE_LENGTH}
                    placeholder="Seat pin, pad position, attachment…"
                    onChange={(event) => setSetupDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        setExerciseSetupNote(exerciseName, setupDraft);
                        setEditingSetup(false);
                      } else if (event.key === "Escape") {
                        setEditingSetup(false);
                      }
                    }}
                    className="min-h-touch flex-1 bg-raised text-caption"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    className="min-h-touch px-2.5"
                    onClick={() => {
                      setExerciseSetupNote(exerciseName, setupDraft);
                      setEditingSetup(false);
                    }}
                  >
                    <Check className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    aria-label="Cancel setup note edit"
                    className="min-h-touch px-2"
                    onClick={() => setEditingSetup(false)}
                  >
                    <X className="size-3.5" />
                  </Button>
                </div>
              ) : (
                <p className="mt-1 text-caption text-secondary">
                  {pinnedSetup || "No setup cue pinned yet. Pin your seat pin, back pad, or handle choice for every session."}
                </p>
              )}
            </div>
          ) : null}

          {suggestion ? (
            <div className="rounded-panel border border-accent/35 bg-accent-subtle/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-caption font-semibold text-accent">
                  <Sparkles className="size-3.5" aria-hidden />
                  Next target · {suggestion.headline}
                </span>
                {suggestion.canApply && onApplySuggestion ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="min-h-touch text-caption"
                    onClick={() => {
                      onApplySuggestion();
                      onOpenChange(false);
                    }}
                  >
                    Apply suggestion
                  </Button>
                ) : null}
              </div>
              <p className="mt-1.5 text-caption leading-relaxed text-secondary">{suggestion.rationale}</p>
            </div>
          ) : null}

          {guide || cues ? (
            <section aria-label="Form guidance" className="space-y-3 rounded-panel border border-rule bg-raised p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-2.5">
                <h3 className="text-caption font-semibold uppercase tracking-wider text-tertiary">Form &amp; setup</h3>
                {guide?.video ? (
                  <a
                    href={guide.video.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-touch items-center gap-1 rounded-control border border-rule-strong bg-sunken px-2.5 py-1 text-caption font-medium text-primary hover:bg-row-hover focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    {guide.video.label}
                    <ExternalLink className="size-3.5 text-tertiary" aria-hidden />
                  </a>
                ) : null}
              </div>
              {guide ? (
                <dl className="grid gap-2.5 text-caption leading-relaxed">
                  <div className="rounded-control border border-rule bg-sunken/40 p-3">
                    <dt className="font-semibold text-primary">Setup</dt>
                    <dd className="mt-0.5 text-secondary">{guide.setup}</dd>
                  </div>
                  <div className="rounded-control border border-rule bg-sunken/40 p-3">
                    <dt className="font-semibold text-primary">Movement</dt>
                    <dd className="mt-0.5 text-secondary">{guide.movement}</dd>
                  </div>
                  <div className="rounded-control border border-rule bg-sunken/40 p-3">
                    <dt className="font-semibold text-primary">Common mistake</dt>
                    <dd className="mt-0.5 text-secondary">{guide.commonMistake}</dd>
                  </div>
                </dl>
              ) : null}
              {cues ? (
                <p className="border-l-2 border-accent pl-3 text-caption leading-relaxed text-secondary">
                  <span className="block font-semibold text-primary">Programme cue</span>
                  {cues}
                </p>
              ) : null}
            </section>
          ) : null}

          <section aria-label="Recent logged performance" className="space-y-4 rounded-panel border border-rule bg-raised p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-caption font-semibold uppercase tracking-wider text-tertiary">
                <History className="size-3.5" aria-hidden />
                Logged history
              </h3>
              {exerciseName ? (
                <Link
                  href={`/workout/exercise/${encodeURIComponent(exerciseName)}`}
                  onClick={() => onOpenChange(false)}
                  className="inline-flex min-h-touch items-center gap-1 text-caption font-medium text-accent hover:underline"
                >
                  Full log <ArrowUpRight className="size-3.5" aria-hidden />
                </Link>
              ) : null}
            </div>

            {loading ? (
              <div className="space-y-3 py-2" role="status" aria-label="Loading exercise history">
                <span className="sr-only">Loading exercise history…</span>
                <div className="grid grid-cols-3 gap-2 rounded-control border border-rule bg-sunken/50 p-3">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
                <Skeleton className="h-16 w-full" />
                <div className="space-y-2.5 pt-1">
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                </div>
              </div>
            ) : activeSummary && activeSummary.sessions.length > 0 ? (
              <>
                <dl className="grid grid-cols-3 gap-2 rounded-control border border-rule bg-sunken/50 p-3">
                  <div>
                    <dt className="text-[11px] text-tertiary">Top load</dt>
                    <dd className="num mt-0.5 text-data-sm font-semibold text-primary">
                      {activeSummary.bestLoadKg != null ? `${activeSummary.bestLoadKg} kg` : "--"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-tertiary">Best e1RM</dt>
                    <dd className="num mt-0.5 text-data-sm font-semibold text-accent">
                      {activeSummary.bestE1rmKg != null ? `${activeSummary.bestE1rmKg} kg` : "--"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-tertiary">Sessions</dt>
                    <dd className="num mt-0.5 text-data-sm font-semibold text-primary">
                      {activeSummary.totalSessions}
                    </dd>
                  </div>
                </dl>

                {activeSummary.sessions.some((s) => s.bestE1rmKg != null) ? (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-medium text-tertiary">Estimated 1RM trend (recent sessions)</p>
                    <div className="flex h-16 items-end gap-1.5 rounded-control border border-rule bg-raised px-3 py-2">
                      {[...activeSummary.sessions]
                        .slice(0, 8)
                        .reverse()
                        .map((session) => {
                          const e1rm = session.bestE1rmKg ?? 0;
                          const heightPct = Math.max(14, Math.round((e1rm / maxE1rm) * 100));
                          return (
                            <div
                              key={session.date}
                              className="flex flex-1 flex-col items-center gap-1"
                              title={`${session.date}: ${e1rm ? `${e1rm} kg e1RM` : session.bestSetLabel}`}
                            >
                              <div className="flex h-9 w-full items-end">
                                <div
                                  className="w-full rounded-t-[2px] bg-accent/80"
                                  style={{ height: `${heightPct}%` }}
                                />
                              </div>
                              <span className="num text-[10px] text-tertiary">{session.date.slice(5)}</span>
                            </div>
                          );
                        })}
                    </div>
                  </div>
                ) : null}

                <div className="divide-y divide-rule border-t border-rule">
                  {activeSummary.sessions.map((session) => (
                    <div key={session.date} className="py-3">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="text-caption font-semibold text-primary">
                          {new Date(`${session.date}T12:00:00`).toLocaleDateString("en-US", {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                          })}
                        </span>
                        <span className="font-mono tabular-nums text-caption text-tertiary">
                          {session.bestE1rmKg != null ? `e1RM ${session.bestE1rmKg} kg · ` : ""}
                          {session.volumeKg > 0 ? `${session.volumeKg.toLocaleString()} kg vol` : session.bestSetLabel}
                        </span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {session.sets.map((set) => (
                          <Badge key={set.setNumber} variant="secondary" className="num font-normal">
                            S{set.setNumber}: {set.weightUsed ?? 0} kg ×{" "}
                            {set.repsCompleted != null ? set.repsCompleted : `${set.duration ?? 0}s`}
                            {set.actualRPE != null ? ` @${set.actualRPE}` : ""}
                          </Badge>
                        ))}
                      </div>
                      {session.sets.some((s) => s.notes) ? (
                        <p className="mt-1 text-caption text-tertiary">
                          {session.sets
                            .map((s) => s.notes)
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      ) : null}
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="py-4 text-caption text-secondary">
                No completed sets logged for this movement yet. Your sets will appear here after your first session.
              </p>
            )}
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}
