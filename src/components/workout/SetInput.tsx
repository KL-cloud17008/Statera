"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Calculator, Check, Copy, Loader2, RotateCcw, Sparkles } from "lucide-react";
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
  shouldAdvance = false,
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
  shouldAdvance?: boolean;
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
  const [showNotes, setShowNotes] = useState(Boolean(note || onCancelEdit));
  const [showWarmup, setShowWarmup] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const confirmCtrl = useConfirmAction();
  const weightRef = useRef<HTMLInputElement>(null);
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
  const [hadDraft] = useState(() => Boolean(draft && draft.status !== "queued"));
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
        : "Weight · kg";
  const measurement = isFinisher ? "notes" : timed ? "duration" : "reps";
  const measurementLabel = isFinisher ? "Notes" : isFlow ? "Total seconds" : timed ? "Seconds" : "Reps";

  const deltaBadge = computeSetDelta(fields, previous, timed);
  const workingWeightNum = Number(fields.weight) || suggestion?.targetWeightKg || previous?.weightUsed || 0;
  const warmupData = isMainLift && !timed && !isFinisher ? computeWarmupRampAndPlates(workingWeightNum) : null;
  const weightStep = getWeightStepperIncrement(
    exerciseName,
    isMainLift,
    Number(fields.weight) || prefill?.weightUsed || previous?.weightUsed || null
  );
  const repStep = timed ? 5 : 1;

  useEffect(() => {
    if (shouldAdvance) weightRef.current?.focus({ preventScroll: true });
  }, [shouldAdvance]);

  useEffect(() => {
    if (saveMode !== "live" || onCancelEdit) return;
    const onShortcutCopy = () => {
      if (!previous || pending || disabled || queued) return;
      updateFields({
        ...fields,
        weight: previous.weightUsed?.toString() ?? "",
        ...(timed
          ? { duration: previous.duration?.toString() ?? fields.duration ?? "" }
          : { reps: previous.repsCompleted?.toString() ?? "" }),
      });
    };
    window.addEventListener(COPY_PREVIOUS_SHORTCUT_EVENT, onShortcutCopy);
    return () => window.removeEventListener(COPY_PREVIOUS_SHORTCUT_EVENT, onShortcutCopy);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saveMode, onCancelEdit, previous, pending, disabled, queued, fields.weight, fields.reps, fields.duration, fields.rpe, fields.notes]);

  function store(next: WorkoutDraft) {
    const durable = writeWorkoutStorage(key, JSON.stringify(editWorkoutDraft(draft, next)));
    setStorageUnavailable(!durable);
    return durable;
  }

  function updateFields(next: EntryFields) {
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
    if (pending || disabled || queued || !target.canApply) return;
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
      if (typeof document !== "undefined" && document.body) {
        setJustSaved(true);
        window.setTimeout(() => setJustSaved(false), 900);
      }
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
      className={cn("set-entry grid min-w-0 gap-4", className)}
      onSubmit={(event) => {
        event.preventDefault();
        void handleSave();
      }}
      aria-busy={pending}
    >
      {showPrevious && (previous || prefill) ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-3">
          <div className="flex flex-wrap items-center gap-2 text-caption text-secondary">
            {previous ? (
              <>
                <span>
                  Previous:{" "}
                  <span className="num font-medium text-primary">
                    {formatPerformance(previous, timed)}
                    {previous.actualRPE != null ? ` · RPE ${previous.actualRPE}` : ""}
                  </span>
                </span>
                {deltaBadge ? (
                  <span
                    className={cn(
                      "num rounded-control border px-1.5 py-0.5 text-[11px] font-medium",
                      deltaBadge.tone === "positive"
                        ? "border-accent/40 bg-accent-subtle text-accent"
                        : deltaBadge.tone === "lower"
                          ? "border-ember-line bg-ember-surface text-ember"
                          : "border-rule bg-sunken text-secondary"
                    )}
                  >
                    {deltaBadge.label}
                  </span>
                ) : null}
              </>
            ) : (
              <span>{prefill ? `Set ${setNumber - 1} · ${formatPerformance(prefill, timed)}` : null}</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {prefill && !isSaved ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="min-h-12 px-3 text-caption"
                disabled={pending || disabled || queued}
                title={`Copy Set ${setNumber - 1} (${formatPerformance(prefill, timed)})`}
                onClick={() =>
                  updateFields({
                    ...fields,
                    weight: prefill.weightUsed?.toString() ?? "",
                    ...(timed
                      ? { duration: prefill.duration?.toString() ?? fields.duration ?? "" }
                      : { reps: prefill.repsCompleted?.toString() ?? "" }),
                    rpe: prefill.actualRPE?.toString() ?? fields.rpe,
                  })
                }
              >
                <Copy className="size-3.5" aria-hidden />
                Repeat last set
              </Button>
            ) : null}
            {previous ? (
              <Button
                type="button"
                variant="link"
                className="min-h-12 px-0 text-caption"
                disabled={pending || disabled || queued}
                onClick={() =>
                  updateFields({
                    ...fields,
                    weight: previous.weightUsed?.toString() ?? "",
                    ...(timed
                      ? { duration: previous.duration?.toString() ?? fields.duration ?? "" }
                      : { reps: previous.repsCompleted?.toString() ?? "" }),
                  })
                }
              >
                {timed ? "Use previous weight" : "Use previous"}
              </Button>
            ) : null}
          </div>
        </div>
      ) : prefill && !isSaved ? (
        <div className="flex items-center justify-between gap-2 border-b border-rule pb-3">
          <span className="text-caption text-secondary">
            Set {setNumber - 1}: <span className="num font-medium text-primary">{formatPerformance(prefill, timed)}</span>
          </span>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="min-h-12 px-3 text-caption"
            disabled={pending || disabled || queued}
            onClick={() =>
              updateFields({
                ...fields,
                weight: prefill.weightUsed?.toString() ?? "",
                ...(timed
                  ? { duration: prefill.duration?.toString() ?? fields.duration ?? "" }
                  : { reps: prefill.repsCompleted?.toString() ?? "" }),
                rpe: prefill.actualRPE?.toString() ?? fields.rpe,
              })
            }
          >
            <Copy className="size-3.5" aria-hidden />
            Repeat last set
          </Button>
        </div>
      ) : null}

      {suggestion && setNumber === 1 && !logged ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-accent/30 bg-accent-subtle/50 px-3 py-2 text-caption">
          <span className="min-w-0 flex-1 text-secondary">
            <Sparkles className="mr-1 inline size-3.5 text-accent" aria-hidden />
            <strong className="font-semibold text-primary">{suggestion.headline}</strong>
          </span>
          {suggestion.canApply ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="h-8 text-caption"
              disabled={pending || disabled || queued}
              onClick={() => applySuggestion(suggestion)}
            >
              Apply suggestion
            </Button>
          ) : null}
        </div>
      ) : null}

      {hasVariationPicker && variationConfig ? (
        <label className="grid gap-2 text-caption text-secondary">
          {variationConfig.label}
          <select
            value={variation}
            onChange={(event) => updateNotes(event.target.value, note)}
            disabled={pending || disabled || queued}
            className="h-12 min-w-0 rounded-control border border-control-border bg-raised px-3 text-row text-primary"
          >
            <option value="">Choose an attachment or movement</option>
            {variations.map((option) => (
              <option key={option} value={option}>
                {variationConfig.optionLabels?.[option] ?? option}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      <fieldset disabled={pending || disabled || queued} className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="grid content-start gap-2 text-caption text-secondary">
          <label htmlFor={weightInputId}>{weightLabel}</label>
          <Input
            id={weightInputId}
            ref={weightRef}
            enterKeyHint="next"
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                repsRef.current?.focus();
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
            placeholder="0"
            onChange={(event) => updateFields({ ...fields, weight: event.target.value })}
            className="h-14 min-w-0 px-3 text-xl font-medium tabular-nums"
          />
          {!isFinisher ? (
            <div className="grid grid-cols-2 gap-1" role="group" aria-label={`${entryName} weight steppers`}>
              <button
                type="button"
                disabled={pending || disabled || queued}
                aria-label={`Decrease ${entryName} weight`}
                onClick={() =>
                  updateFields({
                    ...fields,
                    weight: stepNumericFieldValue(fields.weight, -weightStep, {
                      min: 0,
                      max: 1500,
                      fallbackBase: prefill?.weightUsed ?? previous?.weightUsed ?? 0,
                    }),
                  })
                }
                className="num min-h-12 rounded-control border border-rule bg-sunken/75 px-2 text-caption font-medium text-secondary transition-colors hover:border-control-border hover:bg-raised hover:text-primary focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50 motion-reduce:transition-none"
              >
                −{weightStep}
              </button>
              <button
                type="button"
                disabled={pending || disabled || queued}
                aria-label={`Increase ${entryName} weight`}
                onClick={() =>
                  updateFields({
                    ...fields,
                    weight: stepNumericFieldValue(fields.weight, weightStep, {
                      min: 0,
                      max: 1500,
                      fallbackBase: prefill?.weightUsed ?? previous?.weightUsed ?? 0,
                    }),
                  })
                }
                className="num min-h-12 rounded-control border border-rule bg-sunken/75 px-2 text-caption font-medium text-secondary transition-colors hover:border-control-border hover:bg-raised hover:text-primary focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50 motion-reduce:transition-none"
              >
                +{weightStep}
              </button>
            </div>
          ) : null}
        </div>
        <div className="grid content-start gap-2 text-caption text-secondary">
          <label htmlFor={repsInputId}>{measurementLabel}</label>
          <Input
            id={repsInputId}
            ref={repsRef}
            enterKeyHint="next"
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                rpeRef.current?.focus();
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
            placeholder={isFinisher ? "Optional" : isFlow ? undefined : timed ? "60" : "0"}
            onChange={(event) => updateFields({ ...fields, [measurement]: event.target.value })}
            className="h-14 min-w-0 px-3 text-xl font-medium tabular-nums"
          />
          {!isFinisher ? (
            <div className="grid grid-cols-2 gap-1" role="group" aria-label={`${entryName} ${measurement} steppers`}>
              <button
                type="button"
                disabled={pending || disabled || queued}
                aria-label={`Decrease ${entryName} ${measurement}`}
                onClick={() =>
                  updateFields({
                    ...fields,
                    [measurement]: stepNumericFieldValue(fields[measurement] ?? "", -repStep, {
                      min: timed ? 5 : 0,
                      max: timed ? 7200 : 1000,
                      integer: true,
                      fallbackBase: timed
                        ? (prefill?.duration ?? previous?.duration ?? 60)
                        : (prefill?.repsCompleted ?? previous?.repsCompleted ?? 0),
                    }),
                  })
                }
                className="num min-h-12 rounded-control border border-rule bg-sunken/75 px-2 text-caption font-medium text-secondary transition-colors hover:border-control-border hover:bg-raised hover:text-primary focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50 motion-reduce:transition-none"
              >
                −{repStep}{timed ? "s" : ""}
              </button>
              <button
                type="button"
                disabled={pending || disabled || queued}
                aria-label={`Increase ${entryName} ${measurement}`}
                onClick={() =>
                  updateFields({
                    ...fields,
                    [measurement]: stepNumericFieldValue(fields[measurement] ?? "", repStep, {
                      min: timed ? 5 : 0,
                      max: timed ? 7200 : 1000,
                      integer: true,
                      fallbackBase: timed
                        ? (prefill?.duration ?? previous?.duration ?? 60)
                        : (prefill?.repsCompleted ?? previous?.repsCompleted ?? 0),
                    }),
                  })
                }
                className="num min-h-12 rounded-control border border-rule bg-sunken/75 px-2 text-caption font-medium text-secondary transition-colors hover:border-control-border hover:bg-raised hover:text-primary focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50 motion-reduce:transition-none"
              >
                +{repStep}{timed ? "s" : ""}
              </button>
            </div>
          ) : null}
        </div>
        <label htmlFor={rpeInputId} className="grid content-start gap-2 text-caption text-secondary">
          RPE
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
            placeholder="1–10"
            onChange={(event) => updateFields({ ...fields, rpe: event.target.value })}
            className="h-14 min-w-0 px-3 text-xl font-medium tabular-nums"
          />
        </label>
      </fieldset>

      {isMainLift && !timed && !isFinisher && !onCancelEdit ? (
        <div>
          <button
            type="button"
            onClick={() => setShowWarmup((curr) => !curr)}
            aria-expanded={showWarmup}
            className="inline-flex min-h-touch items-center gap-1.5 rounded-control px-1.5 text-caption font-medium text-secondary hover:bg-sunken hover:text-primary focus-visible:outline-2 focus-visible:outline-accent"
          >
            <Calculator className="size-3.5 text-tertiary" aria-hidden />
            Warm-up ramp &amp; plate math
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

      {!isFinisher && (showNotes || note) ? (
        <label className="grid gap-2 text-caption text-secondary">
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

      <div
        id={statusId}
        role="status"
        aria-live="polite"
        className={cn(
          "rounded-control text-caption transition-colors duration-(--duration-base) ease-(--ease-out) motion-reduce:transition-none",
          statusText === "Ready to log" && !storageUnavailable && "sr-only",
          error || draft?.status === "error"
            ? "text-ember"
            : justSaved
              ? "border border-accent/40 bg-accent-subtle/60 px-2.5 py-1 font-medium text-accent"
              : "text-secondary"
        )}
      >
        {isSaved ? <Check className="mr-1 inline size-4 text-accent" /> : null}
        {statusText}
        {storageUnavailable ? (
          <p className="mt-1 text-ember">Browser storage is unavailable. Keep this page open until the set is saved.</p>
        ) : null}
      </div>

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

      {queued ? (
        <Button type="button" variant="secondary" disabled={disabled} onClick={() => updateFields(fields)}>
          Edit queued set
        </Button>
      ) : (
        <div className="set-actions flex items-center gap-3">
          {!isFinisher && !showNotes && !note ? (
            <Button type="button" variant="link" className="min-h-12 text-caption" disabled={pending || disabled} onClick={() => setShowNotes(true)}>
              Add note
            </Button>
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
          <Button type="submit" variant="primary" disabled={!hasValue || pending || disabled || unchanged} className="min-h-12 flex-1 text-body">
            {pending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : error || draft?.status === "pending" ? (
              <RotateCcw className="size-4" />
            ) : (
              <Check className="size-4" />
            )}
            {pending
              ? "Saving…"
              : isSaved && !onCancelEdit
                ? "Saved"
                : error || draft?.status === "pending"
                  ? "Retry save"
                  : logged
                    ? "Save changes"
                    : isFlow
                      ? "Save flow"
                      : `Save set ${setNumber}`}
          </Button>
        </div>
      )}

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
  return `${entry.weightUsed ?? "—"} kg × ${timed ? `${entry.duration ?? "—"}s` : (entry.repsCompleted ?? "—")}`;
}
