"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Calculator, Check, Copy, Loader2, RotateCcw } from "lucide-react";
import { logSet, saveCompletedWorkoutSet } from "@/actions/workout";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { useConfirmAction } from "@/lib/confirm-action";
import {
  getExerciseVariationConfig,
  getLastExerciseVariationFromRaw,
  readLastVariationsSnapshot,
  rememberLastExerciseVariation,
  splitVariationAndNote,
} from "@/lib/workout-convenience";
import { isContinuousTrainingExercise } from "@/lib/training-session";
import {
  acknowledgeSubmittedDraft,
  discardWorkoutEdit,
  editWorkoutDraft,
  entryFields,
  isWorkoutStorageDurable,
  parseEntry,
  parseWorkoutDraft,
  readWorkoutStorage,
  subscribeWorkoutStorage,
  workoutDraftKey,
  workoutSetForm,
  writeWorkoutStorage,
  type EntryFields,
  type SavedEntry,
  type WorkoutDraft,
} from "@/lib/workout-entry-state";
import {
  computeSetDelta,
  computeWarmupRampAndPlates,
  getWeightStepperIncrement,
  stepNumericFieldValue,
  type ProgressionSuggestion,
} from "@/lib/workout-intelligence";
import { useEntryViewport } from "./entry-viewport";
import { cn } from "@/lib/utils";

type SetData = SavedEntry & { setNumber: number };
type PrevSet = Pick<SavedEntry, "weightUsed" | "repsCompleted" | "duration"> & {
  actualRPE?: number | null;
  notes?: string | null;
};

export const COPY_PREVIOUS_SHORTCUT_EVENT = "athanor:shortcut-copy-previous";

export function SetInput({
  sessionId,
  planExerciseId,
  exerciseName,
  setNumber,
  isFinisher,
  timed = false,
  isMainLift = false,
  logged,
  previous,
  suggestion = null,
  prefill = null,
  disabled = false,
  saveMode = "live",
  showPrevious = true,
  offlineLogging = false,
  offlineMode = false,
  onSaved,
  onMissing,
  onCancelEdit,
  onPendingChange,
  className,
}: {
  sessionId: string;
  planExerciseId: string | null;
  exerciseName: string;
  setNumber: number;
  isFinisher: boolean;
  timed?: boolean;
  isMainLift?: boolean;
  logged: SetData | null;
  previous: PrevSet | null;
  suggestion?: ProgressionSuggestion | null;
  prefill?: (PrevSet & { notes?: string | null }) | null;
  disabled?: boolean;
  saveMode?: "live" | "history";
  showPrevious?: boolean;
  offlineLogging?: boolean;
  offlineMode?: boolean;
  onSaved: (
    setKey: string,
    values: SavedEntry,
    advance?: boolean,
    queued?: boolean,
    previousLogged?: SavedEntry | null
  ) => void;
  onMissing?: () => void;
  /** In-session correction. The live set remains mounted behind this form. */
  onCancelEdit?: () => void;
  onPendingChange?: (pending: boolean) => void;
  className?: string;
}) {
  const key = workoutDraftKey(sessionId, exerciseName, setNumber);
  const rawDraft = useSyncExternalStore(subscribeWorkoutStorage, () => readWorkoutStorage(key), () => null);
  const rawLastVariations = useSyncExternalStore(subscribeWorkoutStorage, readLastVariationsSnapshot, () => "{}");
  const draft = parseWorkoutDraft(rawDraft);
  const variationConfig = getExerciseVariationConfig(exerciseName);
  const variations = variationConfig?.options ?? null;
  const hasVariationPicker = variations !== null;
  const rememberedVariation =
    hasVariationPicker && saveMode === "live"
      ? getLastExerciseVariationFromRaw(rawLastVariations, exerciseName, variations) ||
        (previous?.notes ? splitVariationAndNote(previous.notes, variations).variation : "") ||
        variationConfig?.defaultOption ||
        ""
      : "";
  const isFlow = isContinuousTrainingExercise(exerciseName);
  const baseFields =
    draft?.fields ??
    entryFields(
      logged ??
        (prefill
          ? {
              ...prefill,
              duration: timed && !isFlow ? (prefill.duration ?? null) : null,
              actualRPE: null,
              notes: hasVariationPicker
                ? splitVariationAndNote(prefill.notes ?? "", variations).variation || rememberedVariation || null
                : null,
            }
          : rememberedVariation
            ? {
                weightUsed: null,
                repsCompleted: null,
                actualRPE: null,
                notes: rememberedVariation,
              }
            : null),
      timed
    );
  const fields = baseFields;
  const { variation, note } = hasVariationPicker
    ? splitVariationAndNote(fields.notes, variations)
    : { variation: "", note: fields.notes };
  const [pending, setPending] = useState(false);
  const requestInFlight = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [localConflict, setConflict] = useState<{ savedSet: SavedEntry | null } | null>(null);
  const [storageUnavailable, setStorageUnavailable] = useState(!isWorkoutStorageDurable(key));
  const [showNotes, setShowNotes] = useState(Boolean(note));
  const [showWarmup, setShowWarmup] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  useEntryViewport(formRef);
  const confirmCtrl = useConfirmAction();
  const repsRef = useRef<HTMLInputElement>(null);
  const rpeRef = useRef<HTMLInputElement>(null);
  const idSuffix = `${planExerciseId ?? "custom"}-${setNumber}${onCancelEdit ? "-edit" : ""}`;
  const statusId = `set-status-${idSuffix}`;
  const weightInputId = `set-weight-${idSuffix}`;
  const repsInputId = `set-reps-${idSuffix}`;
  const rpeInputId = `set-rpe-${idSuffix}`;
  const hasValue = Object.values({ ...fields, notes: note }).some((value) => value.trim());
  const isSaved = Boolean(logged) && !draft;
  const queued = draft?.status === "queued" && !onCancelEdit;
  const unchanged = isSaved || draft?.status === "queued";
  const [hadDraft, setHadDraft] = useState(() => Boolean(draft && draft.status !== "queued"));
  const [lastEdit, setLastEdit] = useState<string | null>(null);
  const keepDraft = draft && !unchanged && (
    hadDraft || draft.revision !== lastEdit || draft.status !== "draft"
  );
  const conflict = localConflict ?? draft?.conflict;
  const entryName = `${exerciseName} ${isFlow ? "flow" : `set ${setNumber}`}`;
  const weightLabel = isFinisher
    ? "Score"
    : isFlow
      ? "Bell · kg"
      : timed && /farmer walk/i.test(exerciseName)
        ? "kg per hand"
        : "kg";
  const measurement = isFinisher ? "notes" : timed ? "duration" : "reps";
  const measurementLabel = isFinisher ? "Notes" : timed ? "Seconds" : "Reps";

  const deltaBadge = computeSetDelta(fields, previous, timed);
  const workingWeightNum = Number(fields.weight) || suggestion?.targetWeightKg || previous?.weightUsed || 0;
  const warmupData = isMainLift && !timed && !isFinisher ? computeWarmupRampAndPlates(workingWeightNum) : null;
  const weightStep = getWeightStepperIncrement(
    exerciseName,
    isMainLift,
    Number(fields.weight) || prefill?.weightUsed || previous?.weightUsed || null
  );
  const repStep = timed ? 5 : 1;

  // Keep the input DOM mounted while isolating transient UI per draft.
  const [entryKey, setEntryKey] = useState(key);
  if (entryKey !== key) {
    setEntryKey(key);
    setError(null);
    setConflict(null);
    setStorageUnavailable(!isWorkoutStorageDurable(key));
    setHadDraft(Boolean(draft && draft.status !== "queued"));
    setLastEdit(null);
    setShowNotes(Boolean(note));
    setShowWarmup(false);
  }

  function copyPerformance(source: PrevSet, repeat = false) {
    if (pending || disabled || queued || logged || draft) return;
    updateFields({
      ...fields,
      weight: source.weightUsed?.toString() ?? "",
      ...(timed
        ? { duration: source.duration?.toString() ?? "" }
        : { reps: source.repsCompleted?.toString() ?? "" }),
      rpe: repeat ? source.actualRPE?.toString() ?? "" : fields.rpe,
    });
  }

  useEffect(() => {
    if (saveMode !== "live" || onCancelEdit) return;
    const onShortcutCopy = () => {
      if (previous) copyPerformance(previous);
    };
    window.addEventListener(COPY_PREVIOUS_SHORTCUT_EVENT, onShortcutCopy);
    return () => window.removeEventListener(COPY_PREVIOUS_SHORTCUT_EVENT, onShortcutCopy);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saveMode, onCancelEdit, previous, pending, disabled, queued, key, logged, rawDraft, fields.weight, fields.reps, fields.duration, fields.rpe, fields.notes]);

  function store(next: WorkoutDraft) {
    const durable = writeWorkoutStorage(key, JSON.stringify(editWorkoutDraft(draft, next)));
    setStorageUnavailable(!durable);
    return durable;
  }

  function updateFields(next: EntryFields) {
    if (readWorkoutStorage(key) !== rawDraft) {
      setError("This draft changed. Review the latest values before editing.");
      return;
    }
    setError(null);
    setConflict(null);
    const revision = crypto.randomUUID();
    setLastEdit(revision);
    store({
      version: 1,
      fields: next,
      baseline: draft ? draft.baseline : logged ? savedValues(logged, timed) : null,
      revision,
      status: "draft",
    });
  }

  function updateNotes(nextVariation: string, nextNote: string) {
    updateFields({ ...fields, notes: [nextVariation, nextNote].filter(Boolean).join("\n") });
  }

  function applySuggestion(target: ProgressionSuggestion) {
    if (pending || disabled || queued || draft || logged || !target.canApply) return;
    updateFields({
      ...fields,
      weight: target.targetWeightKg != null ? String(target.targetWeightKg) : fields.weight,
      ...(timed
        ? {
            duration:
              target.targetDurationSeconds != null
                ? String(target.targetDurationSeconds)
                : fields.duration ?? "",
          }
        : {
            reps: target.targetReps != null ? String(target.targetReps) : fields.reps,
          }),
    });
  }

  async function handleSave(overrideBaseline?: SavedEntry | null) {
    if (requestInFlight.current || disabled || unchanged || !hasValue) return;
    if (readWorkoutStorage(key) !== rawDraft) {
      setError("This draft changed. Review the latest values before saving.");
      return;
    }
    const parsed = parseEntry(fields, isFinisher, timed);
    if ("error" in parsed) {
      setError(parsed.error);
      return;
    }
    const submitted: WorkoutDraft = {
      version: 1,
      fields,
      revision: overrideBaseline === undefined ? (draft?.revision ?? crypto.randomUUID()) : crypto.randomUUID(),
      status: "pending",
      baseline:
        overrideBaseline !== undefined
          ? overrideBaseline
          : draft
            ? draft.baseline
            : logged
              ? savedValues(logged, timed)
              : null,
    };
    const previousLoggedSnapshot = overrideBaseline !== undefined ? overrideBaseline : logged ? savedValues(logged, timed) : null;
    const setKey = `${exerciseName}:${setNumber}`;
    function persistRememberedVariation() {
      if (hasVariationPicker && variation && saveMode === "live" && !onCancelEdit) {
        rememberLastExerciseVariation(exerciseName, variation);
      }
    }
    function queueForSync(values: SavedEntry) {
      if (store({ ...submitted, status: "queued", upload: values })) {
        persistRememberedVariation();
        onSaved(setKey, values, true, true, previousLoggedSnapshot);
      } else {
        store({
          ...submitted,
          status: "error",
          error: "Browser storage is unavailable. Keep this page open and retry when connected.",
        });
      }
    }
    setError(null);
    setConflict(null);
    if (offlineLogging && (offlineMode || navigator.onLine === false)) {
      queueForSync(parsed.values);
      return;
    }
    store(submitted);
    requestInFlight.current = true;
    onPendingChange?.(true);
    setPending(true);
    try {
      const formData = workoutSetForm(sessionId, exerciseName, setNumber, submitted, parsed.values, planExerciseId);
      const result = await (saveMode === "history" ? saveCompletedWorkoutSet : logSet)(formData);
      if (result.error) {
        const latest = parseWorkoutDraft(readWorkoutStorage(key));
        if (latest?.revision === submitted.revision) {
          store({
            ...submitted,
            status: "error",
            error: result.error,
            conflict: result.conflict ? { savedSet: result.savedSet ?? null } : undefined,
          });
        }
        setError(result.error);
        return;
      }
      const values = result.savedSet ?? parsed.values;
      persistRememberedVariation();
      // A second tab or a newer edit may have changed this draft while saving.
      const cleared = acknowledgeSubmittedDraft(key, submitted.revision, values, draft?.previousQueued?.revision);

      onSaved(setKey, values, cleared, false, previousLoggedSnapshot);
      if (!cleared) setError("This set saved. Your newer draft is still here; review it before saving again.");
    } catch (cause) {
      const latest = parseWorkoutDraft(readWorkoutStorage(key));
      if (offlineLogging && latest?.revision === submitted.revision) {
        queueForSync(parsed.values);
        return;
      }
      const message =
        cause instanceof Error ? cause.message : "Save interrupted. Your draft is still here. Retry when connected.";
      setError(message);
      if (latest?.revision === submitted.revision) store({ ...submitted, status: "error", error: message });
    } finally {
      requestInFlight.current = false;
      setPending(false);
      onPendingChange?.(false);
    }
  }

  const statusText = pending
    ? "Saving…"
    : draft?.status === "queued"
      ? "Saved on this device · waiting to sync"
      : (error ??
        draft?.error ??
        (draft?.status === "pending"
          ? "Save unconfirmed. Retry to check and save this draft."
          : draft
            ? "Draft saved on this device"
            : isSaved
              ? onCancelEdit ? "Change a value to update this set." : "Saved"
              : "Ready to log"));

  return (
    <form
      ref={formRef}
      className={cn("set-entry", className)}
      onSubmit={(event) => {
        event.preventDefault();
        void handleSave();
      }}
      aria-busy={pending}
    >
      {showPrevious && (previous || prefill) ? (
        <div className="entry-previous mb-1.5 rounded-control border border-rule bg-sunken/50 px-3">
          <span className="num min-w-0 truncate">
            {previous ? <>Previous: {formatPerformance(previous, timed)}{previous.actualRPE != null ? ` · RPE ${previous.actualRPE}` : ""}</> :
              prefill ? `Last: ${formatPerformance(prefill, timed)}` : null}
          </span>
          {previous && !logged && !draft ? (
            <Button type="button" variant="link" className="min-h-12 shrink-0 px-1 text-caption" disabled={pending || disabled}
              aria-label="Match last session" title="Fill load and reps from the last session"
              onClick={() => copyPerformance(previous)}>Use previous</Button>
          ) : deltaBadge ? (
            <span
              className={cn(
                "num shrink-0 rounded-pill border px-2 py-0.5 text-[11px] font-medium",
                deltaBadge.tone === "positive"
                  ? "border-emerald-600/25 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-400/15 dark:text-emerald-200"
                  : "border-rule bg-raised text-secondary"
              )}
            >
              {deltaBadge.label}
            </span>
          ) : null}
        </div>
      ) : null}
      {hasVariationPicker && variationConfig ? (
        <label className="entry-variation mb-1.5 rounded-control border border-rule bg-sunken/40 px-3 py-1.5">
          <span className="text-caption font-medium text-secondary">{variationConfig.label}</span>
          <select
            value={variation}
            onChange={(event) => updateNotes(event.target.value, note)}
            disabled={pending || disabled || queued}
            className="h-11 min-w-0 rounded-control border border-control-border bg-raised px-3 text-row text-primary"
          >
            <option value="">Choose variation</option>
            {variations.map((option) => (
              <option key={option} value={option}>
                {variationConfig.optionLabels?.[option] ?? option}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      {prefill && !logged && !draft ? (
        <Button type="button" className="mb-2 min-h-11 w-full text-caption" variant="secondary"
          disabled={pending || disabled} aria-label="Copy previous set" onClick={() => copyPerformance(prefill, true)}>
          <Copy className="size-3.5" aria-hidden />Repeat last set
        </Button>
      ) : null}
      <fieldset disabled={pending || disabled || queued} className="entry-fields set-grid">
        <legend className="sr-only">{entryName}</legend>
        <span>{isFlow ? "Flow" : "Set"}</span>
        <label htmlFor={weightInputId}>{weightLabel}</label>
        <label htmlFor={repsInputId}>{measurementLabel}</label>
        <label htmlFor={rpeInputId}>RPE</label>
        <span id={statusId} role="status" aria-live="polite" className={error || draft?.status === "error" ? "text-critical" : ""}>
          {pending ? "Saving" : queued ? "Queued" : error || draft?.status === "error" ? "Failed" :
            draft?.status === "pending" ? "Review" : draft ? "Draft" : isSaved ? "Saved" : prefill ? "Suggested" : "Open"}
          <span className="sr-only">{statusText}</span>
        </span>
        <strong>{setNumber}</strong>
        <Input
            id={weightInputId}
            enterKeyHint="next"
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                repsRef.current?.focus({ preventScroll: true });
              }
            }}
            aria-label={`${entryName} weight`}
            aria-describedby={statusId}
            type="number"
            inputMode="decimal"
            min="0"
            max="1500"
            step="any"
            value={fields.weight}
            placeholder="—"
            onChange={(event) => updateFields({ ...fields, weight: event.target.value })}
            className="min-w-0 text-center font-medium tabular-nums"
          />
        <Input
            id={repsInputId}
            ref={repsRef}
            enterKeyHint="next"
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                rpeRef.current?.focus({ preventScroll: true });
              }
            }}
            aria-label={`${entryName} ${measurement}`}
            type={isFinisher ? "text" : "number"}
            inputMode={isFinisher ? "text" : "numeric"}
            min={timed ? 1 : 0}
            max={timed ? 7200 : 1000}
            maxLength={isFinisher ? 240 : undefined}
            step="1"
            value={fields[measurement] ?? ""}
            placeholder={isFinisher ? "Optional" : "—"}
            onChange={(event) => updateFields({ ...fields, [measurement]: event.target.value })}
            className="min-w-0 text-center font-medium tabular-nums"
          />
        <Input
            id={rpeInputId}
            ref={rpeRef}
            enterKeyHint="done"
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void handleSave();
              }
            }}
            aria-label={`${entryName} RPE`}
            type="number"
            inputMode="numeric"
            min="1"
            max="10"
            step="1"
            value={fields.rpe}
            placeholder="—"
            onChange={(event) => updateFields({ ...fields, rpe: event.target.value })}
            className="min-w-0 text-center font-medium tabular-nums"
          />
        <Button type="submit" variant="primary" disabled={!hasValue || pending || disabled || unchanged}
          className="save-entry" aria-label={pending ? "Saving…" : isSaved && !onCancelEdit ? "Saved"
            : error || draft?.status === "pending" ? "Retry save" : logged ? "Save changes"
            : isFlow ? "Save flow" : `Save set ${setNumber}`}>
          {pending ? <Loader2 className="size-4 animate-spin" /> :
            error || draft?.status === "pending" ? <RotateCcw className="size-4" /> : <Check className="size-4" />}
          {pending ? "Saving…" : isSaved && !onCancelEdit ? "Saved" : error || draft?.status === "pending" ? "Retry" : "Save"}
        </Button>
      </fieldset>

      {!isFinisher ? (
        <div className="entry-tools mt-1.5">
          <div
            role="group"
            aria-label={`${entryName} weight steppers`}
            className="overflow-hidden rounded-control border border-rule bg-sunken"
          >
            {[-weightStep, weightStep].map(step => (
              <button key={step} type="button" disabled={pending || disabled || queued}
                aria-label={`${step < 0 ? "Decrease" : "Increase"} ${entryName} weight`}
                className="num transition-colors"
                onClick={() => updateFields({ ...fields, weight: stepNumericFieldValue(fields.weight, step, {
                  min: 0, max: 1500, fallbackBase: prefill?.weightUsed ?? previous?.weightUsed ?? 0,
                }) })}>
                {step < 0 ? "−" : "+"}{weightStep} kg
              </button>
            ))}
          </div>
          <div
            role="group"
            aria-label={`${entryName} ${measurement} steppers`}
            className="overflow-hidden rounded-control border border-rule bg-sunken"
          >
            {[-repStep, repStep].map(step => (
              <button key={step} type="button" disabled={pending || disabled || queued}
                aria-label={`${step < 0 ? "Decrease" : "Increase"} ${entryName} ${measurement}`}
                className="num transition-colors"
                onClick={() => updateFields({ ...fields, [measurement]: stepNumericFieldValue(fields[measurement] ?? "", step, {
                  min: timed ? 5 : 0, max: timed ? 7200 : 1000, integer: true,
                  fallbackBase: timed ? (prefill?.duration ?? previous?.duration ?? 60) : (prefill?.repsCompleted ?? previous?.repsCompleted ?? 0),
                }) })}>
                {step < 0 ? "−" : "+"}{repStep}{timed ? "s" : ""}
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={pending || disabled}
            aria-expanded={showNotes}
            className="rounded-control border border-rule transition-colors"
            onClick={() => setShowNotes(!showNotes)}
          >
            {showNotes ? "Hide note" : note ? "Note •" : "Add note"}
          </button>
        </div>
      ) : null}
      {!isFinisher && showNotes ? (
        <label className="entry-note">
          Notes
          <Input
            aria-label={`${entryName} notes`}
            value={note}
            disabled={pending || disabled || queued}
            maxLength={variation ? 239 - variation.length : 240}
            onChange={(event) => updateNotes(variation, event.target.value)}
            className="min-h-12"
            placeholder="Optional"
          />
        </label>
      ) : null}

      {error || draft?.error || (!pending && draft?.status === "pending") ? (
        <p role="alert" className="text-caption text-critical">{statusText}</p>
      ) : null}
      {storageUnavailable ? (
        <p role="alert" className="text-caption text-critical">Browser storage is unavailable. Keep this page open until the set is saved.</p>
      ) : null}
      {conflict ? (
        <div className="grid gap-2 border border-rule bg-sunken p-3 text-caption">
          <p>
            Saved elsewhere:{" "}
            {conflict.savedSet
              ? `${formatPerformance(conflict.savedSet, timed)}, RPE ${conflict.savedSet.actualRPE ?? "—"}`
              : "No saved set"}
            . Your draft is preserved.
          </p>
          {hasVariationPicker && conflict.savedSet?.notes ? <p>{conflict.savedSet.notes}</p> : null}
          <Button type="button" variant="secondary" disabled={pending || disabled} onClick={() => void handleSave(conflict.savedSet)}>
            Replace saved set with my draft
          </Button>
          <Button
            type="button"
            variant="link"
            disabled={pending || disabled}
            onClick={() => {
              if (!draft || parseWorkoutDraft(readWorkoutStorage(key))?.revision !== draft.revision) {
                setError("This draft changed. Review the latest values before continuing.");
                return;
              }
              writeWorkoutStorage(key, null);
              if (conflict.savedSet) onSaved(`${exerciseName}:${setNumber}`, conflict.savedSet, false);
              else onMissing?.();
              onCancelEdit?.();
              setConflict(null);
              setError(null);
            }}
          >
            Use saved set
          </Button>
        </div>
      ) : null}

      <div className="entry-options">
        {suggestion && setNumber === 1 && !logged && !draft ? (
          <details>
            <summary>{suggestion.headline}</summary>
            {suggestion.canApply ? (
              <Button type="button" disabled={pending || disabled} onClick={() => applySuggestion(suggestion)}>Apply suggestion</Button>
            ) : null}
          </details>
        ) : null}
        {queued ? (
          <Button type="button" variant="secondary" disabled={disabled} onClick={() => updateFields(fields)}>Edit queued set</Button>
        ) : null}
          {onCancelEdit ? (
            <Button
              type="button"
              disabled={pending || disabled}
              onClick={() => {
                if (draft && !unchanged && !keepDraft && !discardWorkoutEdit(key, draft.revision)) {
                  setError("The draft changed or storage is unavailable. Review this set before closing.");
                  return;
                }
                onCancelEdit();
              }}
            >
              {keepDraft ? "Keep draft" : "Cancel"}
            </Button>
          ) : null}
      {draft && !pending && (!onCancelEdit || keepDraft) ? (
        <Button
          type="button"
          variant="link"
          disabled={disabled}
          className="min-h-12 justify-self-start px-0 text-caption text-secondary"
          onClick={() => {
            confirmCtrl.requestConfirm({
              title: queued ? "Discard queued set?" : "Discard draft?",
              description: draft.previousQueued
                ? "Restore the original set on this device and resume its upload?"
                : "Discard this draft and return to the saved set?",
              confirmLabel: queued ? "Discard queued set" : "Discard draft",
              variant: "critical",
              onConfirm: () => {
                if (queued) {
                  const current = parseWorkoutDraft(readWorkoutStorage(key));
                  if (current?.status !== "queued" || current.revision !== draft.revision) return;
                  writeWorkoutStorage(key, null);
                } else if (!discardWorkoutEdit(key, draft.revision)) {
                  setError("Could not confirm the discard. Review this set before continuing.");
                  return;
                }
                setError(null);
                setConflict(null);
                onCancelEdit?.();
              },
            });
          }}
        >
          {queued ? "Discard queued set" : "Discard draft"}
        </Button>
      ) : null}

      </div>
      {isMainLift && !timed && !isFinisher && !onCancelEdit ? (
        <div>
          <button
            type="button"
            onClick={() => setShowWarmup((curr) => !curr)}
            aria-expanded={showWarmup}
            className="inline-flex min-h-touch items-center gap-1.5 rounded-control px-1.5 text-caption font-medium text-secondary hover:bg-sunken hover:text-primary focus-visible:outline-2 focus-visible:outline-accent"
          >
            <Calculator className="size-3.5 text-tertiary" aria-hidden />
            Warm-up &amp; plates
          </button>
          {showWarmup ? (
            <div className="mt-2 space-y-2.5 rounded-control border border-rule bg-sunken/60 p-3 text-caption">
              {warmupData ? (
                <>
                  <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-rule pb-2">
                    <span className="font-semibold text-primary">
                      Working load: <span className="num">{workingWeightNum} kg</span>
                    </span>
                    <span className="font-mono tabular-nums text-secondary">
                      {warmupData.workingPlates20kgBar.length
                        ? `20 kg bar: [${warmupData.workingPlates20kgBar.join(" + ")}] / side`
                        : null}
                      {warmupData.workingPlates20kgBar.length && warmupData.workingPlatesSled.length ? " · " : null}
                      {warmupData.workingPlatesSled.length
                        ? `Machine pegs: [${warmupData.workingPlatesSled.join(" + ")}] / side`
                        : null}
                    </span>
                  </div>
                  <div className="grid gap-1.5">
                    {warmupData.ramp.map((step) => (
                      <div key={step.step} className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="text-secondary">
                          Ramp {step.step} ({step.percent}%):{" "}
                          <strong className="num font-semibold text-primary">{step.weightKg} kg</strong> × {step.reps} · RPE {step.rpe}
                        </span>
                        <span className="font-mono tabular-nums text-tertiary">
                          {step.platesPerSideSled.length ? `Pegs: ${step.platesPerSideSled.join("+")} / side` : "Unloaded"}
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className="text-secondary">Enter a working load (10 kg+) above to calculate warm-up ramp sets and per-side plate breakdown.</p>
              )}
            </div>
          ) : null}
        </div>
      ) : null}

      {confirmCtrl.request ? (
        <ConfirmDialog
          open
          title={confirmCtrl.request.title}
          description={confirmCtrl.request.description}
          confirmLabel={confirmCtrl.request.confirmLabel}
          cancelLabel={confirmCtrl.request.cancelLabel}
          variant={confirmCtrl.request.variant}
          pending={confirmCtrl.pending}
          onConfirm={confirmCtrl.acceptConfirm}
          onCancel={confirmCtrl.cancelConfirm}
        />
      ) : null}
    </form>
  );
}

function savedValues(entry: SavedEntry, timed: boolean): SavedEntry {
  return {
    weightUsed: entry.weightUsed,
    repsCompleted: entry.repsCompleted,
    actualRPE: entry.actualRPE,
    notes: entry.notes,
    ...(timed ? { duration: entry.duration ?? null } : {}),
  };
}

function formatPerformance(entry: PrevSet, timed: boolean) {
  return `${entry.weightUsed == null ? "—" : Number(entry.weightUsed.toFixed(2))} kg × ${timed ? `${entry.duration ?? "—"}s` : (entry.repsCompleted ?? "—")}`;
}
