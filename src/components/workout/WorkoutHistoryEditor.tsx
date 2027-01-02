"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { ArrowLeft, Loader2, Plus, Trash2 } from "lucide-react";
import { deleteCompletedWorkoutSet } from "@/actions/workout";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { PageTitle } from "@/components/ui/ledger";
import { SetRows } from "./SetRows";
import { ExerciseSelector } from "./ExerciseSelector";
import { revealEntry } from "./entry-viewport";
import { SetInput } from "@/components/workout/SetInput";
import { WorkoutHistoryDateEditor } from "@/components/workout/WorkoutHistoryDateEditor";
import { useConfirmAction } from "@/lib/confirm-action";
import { mergeSavedSessionExercises, type SessionExercise } from "@/lib/workout-session-exercises";
import { draftTargets, sessionDraftSnapshot, subscribeWorkoutStorage, workoutDraftKey, writeWorkoutStorage, type SavedEntry } from "@/lib/workout-entry-state";
import { isAtHomePrimerExerciseName, isContinuousTrainingExercise, isTimedTrainingExercise } from "@/lib/training-session";
import { cn } from "@/lib/utils";

export type HistoricalWorkoutSet = SavedEntry & {
  exerciseName: string;
  setNumber: number;
  duration: number | null;
  isAMRAP: boolean;
};
type Target = { exerciseName: string; setNumber: number };

export function WorkoutHistoryEditor({ sessionId, sessionName, trainingDate, todayDate, exercises, existingSets }: {
  sessionId: string;
  sessionName: string;
  trainingDate: string;
  todayDate?: string;
  exercises: SessionExercise[];
  existingSets: HistoricalWorkoutSet[];
}) {
  const router = useRouter();
  const [loggedSets, setLoggedSets] = useState(existingSets);
  const [previousExistingSets, setPreviousExistingSets] = useState(existingSets);
  if (previousExistingSets !== existingSets) {
    setPreviousExistingSets(existingSets);
    setLoggedSets(existingSets);
  }
  const [extras, setExtras] = useState<SessionExercise[]>([]);
  const [setCounts, setSetCounts] = useState<Map<string, number>>(() => new Map());
  const [selected, setSelected] = useState<Target | null>(null);
  const [exerciseName, setExerciseName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [savingDate, setSavingDate] = useState(false);
  const confirmCtrl = useConfirmAction();
  const operationInFlight = useRef(false);
  const datePanel = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (datePanel.current && window.location?.hash === "#edit-date") datePanel.current.open = true;
  }, []);
  const editorRef = useRef<HTMLElement>(null);
  const revealRequested = useRef(false);
  useEffect(() => {
    if (!revealRequested.current) return;
    revealRequested.current = false;
    revealEntry(editorRef.current);
  }, [selected]);
  const draftRaw = useSyncExternalStore(subscribeWorkoutStorage, () => sessionDraftSnapshot(sessionId), () => "[]");
  const draftKeys: string[] = JSON.parse(draftRaw);
  const movements = useMemo(() => mergeSavedSessionExercises(
    [...exercises, ...extras.filter((extra) => !exercises.some((exercise) => exercise.exerciseName === extra.exerciseName))]
      .map((exercise) => ({ ...exercise, sets: Math.max(exercise.sets, setCounts.get(exercise.exerciseName) ?? 0) })),
    [...loggedSets, ...draftTargets(sessionId, JSON.parse(draftRaw))]
  ), [exercises, extras, setCounts, loggedSets, sessionId, draftRaw]);
  const targets = movements.flatMap((exercise) => Array.from({ length: exercise.sets }, (_, index) => ({ exerciseName: exercise.exerciseName, setNumber: index + 1 })));
  const isSaved = (target: Target) => loggedSets.some((set) => set.exerciseName === target.exerciseName && set.setNumber === target.setNumber);
  const target = targets.find((candidate) => candidate.exerciseName === selected?.exerciseName && candidate.setNumber === selected?.setNumber)
    ?? targets.find((candidate) => draftKeys.includes(workoutDraftKey(sessionId, candidate.exerciseName, candidate.setNumber)))
    ?? targets.find((candidate) => !isSaved(candidate)) ?? targets[0];
  const currentExercise = movements.find((exercise) => exercise.exerciseName === target?.exerciseName);
  const currentIsFlow = currentExercise ? isContinuousTrainingExercise(currentExercise.exerciseName) : false;
  const currentSet = loggedSets.find((set) => set.exerciseName === target?.exerciseName && set.setNumber === target?.setNumber) ?? null;
  const busy = saving || removing || savingDate;

  useEffect(() => {
    if (!draftKeys.length) return;
    const protectDraft = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", protectDraft);
    return () => window.removeEventListener("beforeunload", protectDraft);
  }, [draftKeys.length]);

  function selectExercise(name: string) {
    if (operationInFlight.current) return;
    setNotice(null);
    setSelected(targets.find((candidate) => candidate.exerciseName === name && !isSaved(candidate)) ?? { exerciseName: name, setNumber: 1 });
    setError(null);
    revealRequested.current = true;
  }

  function onSaved(_key: string, values: SavedEntry, advance = true) {
    if (!target) return;
    setLoggedSets((current) => [...current.filter((set) => !(set.exerciseName === target.exerciseName && set.setNumber === target.setNumber)), {
      ...target, duration: currentSet?.duration ?? null, isAMRAP: currentSet?.isAMRAP ?? false, ...values,
    }]);
    setNotice(currentIsFlow ? "Flow saved" : `Set ${target.setNumber} saved`);
    setError(null);
    setSelected(target);
    if (!currentSet && advance) {
      const remaining = targets.filter((candidate) => !isSaved(candidate) && !(candidate.exerciseName === target.exerciseName && candidate.setNumber === target.setNumber));
      const next = remaining.find((candidate) => candidate.exerciseName === target.exerciseName);
      if (next) setSelected(next);
    }
  }

  async function executeRemoveSet() {
    if (!target || !currentSet || operationInFlight.current) return;
    setSelected(target);
    operationInFlight.current = true;
    setRemoving(true);
    setError(null);
    try {
      const data = new FormData();
      data.set("sessionId", sessionId);
      data.set("exerciseName", target.exerciseName);
      data.set("setNumber", String(target.setNumber));
      data.set("expectedSet", JSON.stringify(currentSet));
      data.set("expectedDuration", JSON.stringify(currentSet.duration));
      data.set("expectedAMRAP", String(currentSet.isAMRAP));
      const result = await deleteCompletedWorkoutSet(data);
      if (result.error) throw new Error(result.error);
      setLoggedSets((current) => current.filter((set) => !(set.exerciseName === target.exerciseName && set.setNumber === target.setNumber)));
      writeWorkoutStorage(workoutDraftKey(sessionId, target.exerciseName, target.setNumber), null);
      setNotice("Set removed. The workout is still completed.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not remove this set. Try again.");
    } finally {
      operationInFlight.current = false;
      setRemoving(false);
    }
  }

  function removeSet() {
    if (!target || !currentSet || operationInFlight.current) return;
    const entry = currentIsFlow ? "flow" : `set ${target.setNumber}`;
    confirmCtrl.requestConfirm({
      title: `Remove saved ${entry}?`,
      description: `Remove saved ${entry} for ${target.exerciseName}? The workout will stay completed.`,
      confirmLabel: "Remove set",
      variant: "critical",
      onConfirm: executeRemoveSet,
    });
  }

  function addExercise(event: FormEvent) {
    event.preventDefault();
    if (operationInFlight.current) return;
    const name = exerciseName.trim();
    if (!name || name.length > 240 || isAtHomePrimerExerciseName(name)) {
      setError("Enter a training exercise name, up to 240 characters.");
      return;
    }
    if (!movements.some((exercise) => exercise.exerciseName === name)) {
      setExtras((current) => [...current, {
        id: `added-${crypto.randomUUID()}`, exerciseName: name, sets: 1, reps: "",
        tempo: null, restSeconds: null, targetRPE: null, cues: null, supersetGroup: null, exerciseType: "WORKING",
      }]);
    }
    setSelected({ exerciseName: name, setNumber: 1 });
    setExerciseName("");
    setError(null);
    revealRequested.current = true;
  }

  return <>
    <PageTitle title="Edit session" action={
      <Button asChild variant="secondary" className="min-h-11"><Link href="/workout/history" aria-label="Back to history" onClick={(event) => {
        if (operationInFlight.current) {
          event.preventDefault();
          return;
        }
        if (draftKeys.length) {
          event.preventDefault();
          confirmCtrl.requestConfirm({
            title: "Leave with unsaved drafts?",
            description: "You have unsaved drafts on this device. Leave the editor?",
            confirmLabel: "Leave editor",
            onConfirm: () => router.push("/workout/history"),
          });
        }
      }}><ArrowLeft className="size-4" aria-hidden />History</Link></Button>
    } />
    <div className="history-heading mb-4 min-w-0 rounded-panel border border-rule bg-raised p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="!text-body-lg !font-semibold !text-primary">{sessionName}</h2>
        <div className="history-counts !mb-0">
          <p className="text-caption text-secondary">
            <span className="num font-semibold text-primary">{loggedSets.length}</span>{" "}
            {loggedSets.length === 1 ? "set" : "sets"} saved
            {draftKeys.length ? ` · ${draftKeys.length} unsaved draft${draftKeys.length === 1 ? "" : "s"}` : ""}
          </p>
        </div>
      </div>
      <details id="edit-date" className="mt-1 scroll-mt-24" ref={datePanel}>
        <summary className="min-h-11 cursor-pointer text-caption font-medium text-secondary hover:text-primary">
          {new Date(`${trainingDate}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })} · Edit date
        </summary>
        <WorkoutHistoryDateEditor key={sessionId} sessionId={sessionId} trainingDate={trainingDate} maxDate={todayDate} disabled={saving || removing}
          onPendingChange={(pending) => { operationInFlight.current = pending; setSavingDate(pending); }} />
      </details>
      {notice ? <p role="status" className="mt-2 text-caption font-medium text-accent">{notice}</p> : <p role="status" className="sr-only" />}
    </div>
    {error ? <div role="alert" className="mb-4 rounded-panel border border-critical-line bg-critical-surface p-3.5 text-caption text-critical">
      <p>{error}</p><Button type="button" variant="link" disabled={busy} onClick={() => router.refresh()}>Reload saved values</Button>
    </div> : null}
    <div className="workout-workspace !gap-6">
      <section id="edit-sets" ref={editorRef} aria-label="Edit workout sets" className="exercise-editor scroll-mt-24 min-w-0 rounded-panel border border-rule bg-raised p-4 sm:p-5">
        {target && currentExercise ? <>
          <ExerciseSelector id="history-exercise" exercises={movements} index={movements.indexOf(currentExercise)}
            sets={loggedSets} disabled={busy} onSelect={i => selectExercise(movements[i].exerciseName)} />
          <div className="exercise-target">
            <span>{movements.indexOf(currentExercise) + 1}/{movements.length}</span>
            {currentIsFlow ? <span>Continuous flow</span> : null}
            {currentExercise.reps ? <span>{currentExercise.reps}</span> : null}
            {currentExercise.targetRPE ? <span>RPE {currentExercise.targetRPE}</span> : null}
          </div>
          <SetInput sessionId={sessionId} planExerciseId={null} exerciseName={target.exerciseName} setNumber={target.setNumber}
            isFinisher={currentExercise.exerciseType === "FINISHER"} timed={isTimedTrainingExercise(currentExercise)} logged={currentSet} previous={null} showPrevious={false} saveMode="history" disabled={removing || savingDate}
            onSaved={onSaved} onMissing={() => {
              setLoggedSets((current) => current.filter((set) => !(set.exerciseName === target.exerciseName && set.setNumber === target.setNumber)));
              setNotice("Saved values reloaded. This set was removed elsewhere.");
            }} onPendingChange={(pending) => { if (pending) setSelected(target); operationInFlight.current = pending; setSaving(pending); }} />
          <SetRows sessionId={sessionId} exerciseName={target.exerciseName} sets={loggedSets}
            active={target.setNumber} count={currentExercise.sets}
            timed={isTimedTrainingExercise(currentExercise)} disabled={busy}
            onSelect={setNumber => {
              if (operationInFlight.current) return;
              setSelected({ exerciseName: target.exerciseName, setNumber });
              revealRequested.current = true;
              setNotice(null);
              setError(null);
            }} />
          <div className="set-commands">
            {!currentIsFlow || currentExercise.sets > 1 ? (
            <Button type="button" variant="link" disabled={busy || currentExercise.sets >= 50} className="min-h-11 px-2" onClick={() => {
              if (operationInFlight.current) return;
              revealRequested.current = true;
              const count = currentExercise.sets + 1;
              setSetCounts((current) => new Map(current).set(target.exerciseName, count));
              setSelected({ exerciseName: target.exerciseName, setNumber: count });
            }}><Plus className="size-4" aria-hidden />Add set</Button>
            ) : null}
          {currentSet?.duration != null && !isTimedTrainingExercise(currentExercise) ? <p className="mt-3 text-caption text-secondary">Recorded duration: {currentSet.duration}s{currentSet.isAMRAP ? " · AMRAP" : ""}.</p> : null}
          {currentSet ? <Button type="button" variant="link" className="min-h-11 text-critical" disabled={busy || draftKeys.includes(workoutDraftKey(sessionId, target.exerciseName, target.setNumber))} onClick={() => void removeSet()}>
            {removing ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Trash2 className="size-4" aria-hidden />}{currentIsFlow ? "Remove saved flow" : "Remove saved set"}
          </Button> : null}
          </div>
        </> : <p className="text-body text-secondary">Add an exercise to enter what you did.</p>}
      </section>
      <aside className="exercise-list min-w-0 rounded-panel border border-rule bg-raised p-4 sm:p-5">
        <div className="mb-3 flex items-baseline justify-between gap-2 border-b border-rule pb-2.5">
          <h2 className="text-body font-semibold text-primary">Exercises</h2>
          <span className="num text-caption text-tertiary">{movements.length} movements</span>
        </div>
        <div className="space-y-1">
          {movements.map((exercise) => {
            const count = loggedSets.filter((set) => set.exerciseName === exercise.exerciseName).length;
            return <button key={exercise.exerciseName} type="button" disabled={busy} aria-pressed={exercise.exerciseName === target?.exerciseName} onClick={() => selectExercise(exercise.exerciseName)} className={cn(
              "history-exercise !mb-0 flex min-h-11 w-full items-center justify-between gap-3 rounded-control border-l-2 py-2 pr-3 pl-3 text-left text-caption transition-colors hover:bg-row-hover focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60",
              exercise.exerciseName === target?.exerciseName ? "border-accent bg-accent-subtle" : "border-transparent"
            )}><span className="min-w-0 font-medium text-primary">{exercise.exerciseName}</span><span className="num shrink-0 text-secondary">{isContinuousTrainingExercise(exercise.exerciseName) ? (count ? "Logged" : "Unlogged") : `${count}/${exercise.sets}`}</span></button>;
          })}
        </div>
        <form onSubmit={addExercise} className="mt-5 grid gap-3 border-t border-rule pt-4">
          <label htmlFor="extra-exercise" className="text-caption font-semibold text-primary">Did something else?</label>
          <Input id="extra-exercise" aria-label="Additional exercise name" value={exerciseName} onChange={(event) => setExerciseName(event.target.value)} disabled={busy} maxLength={240} required placeholder="Exercise name" className="min-h-12" />
          <Button type="submit" variant="secondary" disabled={busy || !exerciseName.trim()} className="min-h-12"><Plus className="size-4" aria-hidden />Add exercise</Button>
          <p className="text-caption text-tertiary">Adds to this workout when you save its first set.</p>
        </form>
      </aside>
    </div>
    {confirmCtrl.request ? (
      <ConfirmDialog
        open
        title={confirmCtrl.request.title}
        description={confirmCtrl.request.description}
        confirmLabel={confirmCtrl.request.confirmLabel}
        variant={confirmCtrl.request.variant}
        pending={confirmCtrl.pending}
        onConfirm={confirmCtrl.acceptConfirm}
        onCancel={confirmCtrl.cancelConfirm}
      />
    ) : null}
  </>;
}
