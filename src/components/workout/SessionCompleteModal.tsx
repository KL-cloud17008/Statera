"use client";

import { useState } from "react";
import { Award, CheckCircle2, Clock, ListChecks, Loader2, TrendingDown, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { SessionCompletionSummary } from "@/lib/workout-convenience";
import { cn } from "@/lib/utils";

const EFFORT_OPTIONS = [
  { value: 1, label: "1 · Easy" },
  { value: 2, label: "2 · Light" },
  { value: 3, label: "3 · Solid" },
  { value: 4, label: "4 · Hard" },
  { value: 5, label: "5 · Max" },
] as const;

export function SessionCompleteModal({
  open,
  sessionId,
  summary,
  onReturnDashboard,
  onViewHistory,
}: {
  open: boolean;
  sessionId: string;
  summary: SessionCompletionSummary;
  onReturnDashboard: () => void;
  onViewHistory: () => void;
}) {
  const [effort, setEffort] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [savedNote, setSavedNote] = useState(false);
  const [revision, setRevision] = useState("");

  async function persistCheckIn(nextEffort: number, nextNote: string) {
    if (savingNote) return;
    setSavingNote(true);
    try {
      const { saveWorkoutCheckIn } = await import("@/actions/training-journal");
      const form = new FormData();
      form.set("sessionId", sessionId);
      form.set("effort", String(nextEffort));
      form.set("notes", nextNote.trim());
      form.set("revision", revision);
      const res = await saveWorkoutCheckIn(form);
      if (res.error) {
        toast.error(res.error);
        return;
      }
      if (res.revision) setRevision(res.revision);
      setSavedNote(true);
    } catch {
      toast.error("Could not save session rating right now.");
    } finally {
      setSavingNote(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => { if (!nextOpen) onReturnDashboard(); }}>
      <DialogContent showCloseButton={false} className="max-w-lg gap-5 p-6">
        <DialogHeader className="text-left">
          <div className="inline-flex items-center gap-2 text-caption font-semibold uppercase tracking-wider text-accent">
            <CheckCircle2 className="size-4 shrink-0" aria-hidden />
            <span>Session complete</span>
          </div>
          <DialogTitle className="mt-1 text-xl font-semibold tracking-tight text-primary">
            {summary.sessionName.split(" — ")[0]}
          </DialogTitle>
          <DialogDescription className="text-caption text-secondary">
            {summary.sessionName.includes(" — ")
              ? summary.sessionName.split(" — ").slice(1).join(" — ")
              : "All logged sets are saved to your training ledger."}
          </DialogDescription>
        </DialogHeader>

        <dl className="grid grid-cols-3 gap-2.5 rounded-panel border border-rule bg-sunken/60 p-3.5">
          <div>
            <dt className="flex items-center gap-1 text-[11px] font-medium text-tertiary">
              <Clock className="size-3" aria-hidden />
              Duration
            </dt>
            <dd className="num mt-1 text-data-md font-semibold text-primary">
              {summary.durationMinutes} min
            </dd>
          </div>
          <div>
            <dt className="flex items-center gap-1 text-[11px] font-medium text-tertiary">
              <ListChecks className="size-3" aria-hidden />
              Mandatory sets
            </dt>
            <dd className="num mt-1 text-data-md font-semibold text-accent">
              {summary.mandatoryCompleted}/{summary.mandatoryPlanned}
            </dd>
            {summary.optionalCompleted > 0 || summary.flowsCompleted > 0 ? (
              <p className="num mt-0.5 text-[11px] text-tertiary">
                {summary.optionalCompleted > 0 ? `+${summary.optionalCompleted} opt` : ""}
                {summary.optionalCompleted > 0 && summary.flowsCompleted > 0 ? " · " : ""}
                {summary.flowsCompleted > 0 ? `${summary.flowsCompleted} flow` : ""}
              </p>
            ) : null}
          </div>
          <div>
            <dt className="text-[11px] font-medium text-tertiary">Volume</dt>
            <dd className="num mt-1 text-data-md font-semibold text-primary">
              {summary.totalVolumeKg.toLocaleString()} kg
            </dd>
            {summary.volumeDeltaKg != null ? (
              <p
                className={cn(
                  "num mt-0.5 inline-flex items-center gap-0.5 text-[11px] font-medium",
                  summary.volumeDeltaKg >= 0 ? "text-accent" : "text-ember"
                )}
              >
                {summary.volumeDeltaKg >= 0 ? (
                  <TrendingUp className="size-3" aria-hidden />
                ) : (
                  <TrendingDown className="size-3" aria-hidden />
                )}
                {summary.volumeDeltaKg >= 0 ? "+" : ""}
                {summary.volumeDeltaKg.toLocaleString()} kg
                {summary.volumeDeltaPercent != null
                  ? ` (${summary.volumeDeltaPercent >= 0 ? "+" : ""}${summary.volumeDeltaPercent}%)`
                  : ""}
              </p>
            ) : (
              <p className="mt-0.5 text-[11px] text-tertiary">First baseline</p>
            )}
          </div>
        </dl>

        {summary.prHighlights.length > 0 ? (
          <div className="rounded-panel border border-accent/35 bg-accent-subtle/55 p-3.5">
            <p className="flex items-center gap-1.5 text-caption font-semibold text-accent">
              <Award className="size-4 shrink-0" aria-hidden />
              Progression &amp; PR highlights ({summary.prHighlights.length})
            </p>
            <ul className="mt-2 space-y-1">
              {summary.prHighlights.slice(0, 5).map((item) => (
                <li key={item.exerciseName} className="flex items-baseline justify-between gap-2 text-caption">
                  <span className="truncate font-medium text-primary">{item.exerciseName}</span>
                  <span className="num shrink-0 font-semibold text-accent">{item.bestSetLabel}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="space-y-2.5 border-t border-rule pt-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-tertiary">
              Quick session feel (optional)
            </p>
            {savedNote ? (
              <span className="text-[11px] font-medium text-accent">Saved</span>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Session effort rating">
            {EFFORT_OPTIONS.map((option) => {
              const selected = effort === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  disabled={savingNote}
                  aria-pressed={selected}
                  onClick={() => {
                    setEffort(option.value);
                    setSavedNote(false);
                    void persistCheckIn(option.value, note);
                  }}
                  className={cn(
                    "min-h-10 rounded-control border px-2.5 py-1 text-caption font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60 motion-reduce:transition-none",
                    selected
                      ? "border-accent bg-accent-subtle text-accent"
                      : "border-rule bg-raised text-secondary hover:bg-sunken hover:text-primary"
                  )}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2">
            <Input
              aria-label="Quick session note"
              value={note}
              maxLength={240}
              placeholder="Optional quick note (energy, joint feel, machine tweak)…"
              onChange={(event) => {
                setNote(event.target.value);
                setSavedNote(false);
              }}
              className="min-h-11 flex-1"
            />
            {note.trim() && !savedNote ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="min-h-11 shrink-0"
                disabled={savingNote}
                onClick={() => void persistCheckIn(effort ?? 3, note)}
              >
                {savingNote ? <Loader2 className="size-3.5 animate-spin" /> : "Save note"}
              </Button>
            ) : null}
          </div>
        </div>

        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          <Button type="button" variant="secondary" onClick={onViewHistory} className="min-h-11">
            View session log
          </Button>
          <Button type="button" variant="primary" onClick={onReturnDashboard} className="min-h-11">
            Back to Dashboard
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
