"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CloudUpload,
  FastForward,
  History,
  Keyboard,
  Loader2,
  Pencil,
  Pin,
  Plus,
  SkipForward,
  Sun,
  Timer,
  Trash2,
  WifiOff,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  completeSession,
  discardWorkoutSession,
  logSet,
  undoOpenWorkoutSet,
  updateOpenSessionFlexibility,
} from "@/actions/workout";
import { dispatchOpenExerciseInsight } from "@/components/layout/command-events";
import { ExerciseCard, formatLoggedSet, type PlanExercise } from "./ExerciseCard";
import { COPY_PREVIOUS_SHORTCUT_EVENT, SetInput } from "./SetInput";
import { REST_AUTOSTART_SETTING, RestTimer } from "./RestTimer";
import { ExerciseFormGuide } from "./ExerciseFormGuide";
import { SessionPrepStrip } from "./SessionPrepStrip";
import { SessionCompleteModal } from "./SessionCompleteModal";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Notice, Section } from "@/components/ui/ledger";
import { Progress } from "@/components/ui/progress";
import { useConfirmAction } from "@/lib/confirm-action";
import {
  LOWER_BODY_WARMUP,
  LOWER_B_BACK_PAIN_READINESS_NOTE,
  isBackPainGatedExercise,
  isFootPainGatedExercise,
  isOptionalPlanExercise,
} from "@/lib/default-workout-plan";
import { isContinuousTrainingExercise, isLoggableTrainingExercise, isTimedTrainingExercise } from "@/lib/training-session";
import {
  acknowledgeSubmittedDraft,
  draftTargets,
  parseRestState,
  parseWorkoutDraft,
  queuedWorkoutSets,
  queuedWorkoutSnapshot,
  readWorkoutStorage,
  restSecondsRemaining,
  restStorageKey,
  sessionDraftSnapshot,
  startSessionRest,
  subscribeNetwork,
  subscribeWorkoutStorage,
  upsertWorkoutSet,
  workoutDraftKey,
  workoutSetForm,
  writeWorkoutStorage,
  type SavedEntry,
} from "@/lib/workout-entry-state";
import {
  SKIP_REASON_LABELS,
  applySessionFlexibilityToExercises,
  getEquipmentSubstitutions,
  parseLocalSessionFlexibility,
  sessionFlexibilityStorageKey,
  type LocalSessionFlexibilityState,
  type SkipReasonCode,
} from "@/lib/workout-flexibility";
import {
  computeDoubleProgressionSuggestion,
  hasProgressionHitAgainstPrevious,
  isMainStrengthLift,
} from "@/lib/workout-intelligence";
import {
  buildSessionCompletionSummary,
  deferExerciseName,
  deferredExercisesStorageKey,
  estimateRemainingSessionMinutes,
  formatSessionPacing,
  getExerciseSetupNoteFromRaw,
  MAX_SETUP_NOTE_LENGTH,
  parseDeferredExercises,
  readSetupNotesSnapshot,
  selectNextUnfinishedTarget,
  setExerciseSetupNote,
  undeferExerciseName,
  type SessionCompletionSummary,
} from "@/lib/workout-convenience";
import { forgetOfflineWorkout, rememberOfflineSets } from "@/lib/offline-workout";
import { mergeSavedSessionExercises } from "@/lib/workout-session-exercises";
import { getIntroductorySets, formatSetPrescription, previousPerformanceAliases, previousPerformanceIdentity } from "@/lib/workout-prescription";
import { cn } from "@/lib/utils";

type SessionSet = SavedEntry & { exerciseName: string; setNumber: number };
type PrevSet = Pick<SessionSet, "exerciseName" | "setNumber" | "weightUsed" | "repsCompleted" | "duration"> & {
  actualRPE?: number | null;
  notes?: string | null;
};
type Target = { exerciseName: string; setNumber: number };

export function SessionLogger({
  sessionId,
  sessionName,
  exercises,
  existingSets,
  previousSets,
  initialFlexibility = null,
  startTime,
  trainingDate,
  isStale,
  backPainGateActive = false,
  footPainGateActive = false,
  offlineLogging = false,
  offlineMode = false,
  showCompletionSummary,
}: {
  sessionId: string;
  sessionName: string;
  exercises: PlanExercise[];
  existingSets: SessionSet[];
  previousSets: PrevSet[];
  initialFlexibility?: LocalSessionFlexibilityState | null;
  startTime: string;
  trainingDate: string;
  isStale: boolean;
  backPainGateActive?: boolean;
  footPainGateActive?: boolean;
  offlineLogging?: boolean;
  offlineMode?: boolean;
  showCompletionSummary?: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<"complete" | "discard" | null>(null);
  const operationInFlight = useRef(false);
  const saveInFlight = useRef(false);
  const syncInFlight = useRef(false);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [confirmedSets, setLoggedSets] = useState(existingSets);
  const [previousExistingSets, setPreviousExistingSets] = useState(existingSets);
  if (previousExistingSets !== existingSets) {
    setPreviousExistingSets(existingSets);
    setLoggedSets(existingSets);
  }
  const [selected, setSelected] = useState<Target | null>(null);
  const [editing, setEditing] = useState<SessionSet | null>(null);
  const editOpener = useRef<HTMLElement | null>(null);
  const [advanceFocus, setAdvanceFocus] = useState(false);
  const [elapsedMinutes, setElapsedMinutes] = useState(0);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showFlexTools, setShowFlexTools] = useState(false);
  const [editingSetupFor, setEditingSetupFor] = useState<string | null>(null);
  const [setupNoteDraft, setSetupNoteDraft] = useState("");
  const [wakeLockWanted, setWakeLockWanted] = useState(true);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [wakeLockSupported, setWakeLockSupported] = useState(false);
  const wakeLockSentinelRef = useRef<{ release: () => Promise<void> } | null>(null);
  const [completionSummary, setCompletionSummary] = useState<SessionCompletionSummary | null>(null);
  const confirmCtrl = useConfirmAction();
  const editorRef = useRef<HTMLElement>(null);

  const draftsRaw = useSyncExternalStore(subscribeWorkoutStorage, () => sessionDraftSnapshot(sessionId), () => "[]");
  const queueRaw = useSyncExternalStore(
    subscribeWorkoutStorage,
    () => (offlineLogging ? queuedWorkoutSnapshot(sessionId) : "[]"),
    () => "[]"
  );
  const flexKey = sessionFlexibilityStorageKey(sessionId);
  const flexRaw = useSyncExternalStore(subscribeWorkoutStorage, () => readWorkoutStorage(flexKey), () => null);
  const deferredKey = deferredExercisesStorageKey(sessionId);
  const deferredRaw = useSyncExternalStore(subscribeWorkoutStorage, () => readWorkoutStorage(deferredKey), () => null);
  const setupNotesRaw = useSyncExternalStore(subscribeWorkoutStorage, readSetupNotesSnapshot, () => "{}");
  const restKey = restStorageKey(sessionId);
  const restRaw = useSyncExternalStore(subscribeWorkoutStorage, () => readWorkoutStorage(restKey), () => null);
  const [restNow, setRestNow] = useState(() => Date.now());
  const online = useSyncExternalStore(subscribeNetwork, () => navigator.onLine !== false, () => true);
  const deferredExercises = useMemo(() => parseDeferredExercises(deferredRaw), [deferredRaw]);

  const activeRestState = parseRestState(restRaw);
  const mobileRestRemaining =
    activeRestState && activeRestState.deadline !== null ? restSecondsRemaining(activeRestState, restNow) : 0;

  useEffect(() => {
    if (!activeRestState?.deadline || typeof document === "undefined" || !document.body) return;
    const tick = () => setRestNow(Date.now());
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [activeRestState?.deadline]);

  const draftKeys: string[] = JSON.parse(draftsRaw);
  const localSets = useMemo(() => JSON.parse(queueRaw) as ReturnType<typeof queuedWorkoutSets>, [queueRaw]);
  const queued = localSets.filter(({ draft }) => draft.status === "queued");
  const queuedKeys = queued.map((item) => item.key);
  const unsavedKeys = draftKeys.filter((key) => !queuedKeys.includes(key));

  const loggedSets = useMemo(
    () =>
      localSets.reduce<SessionSet[]>(
        (sets, { exerciseName, setNumber, values }) => upsertWorkoutSet(sets, { exerciseName, setNumber, ...values }),
        confirmedSets
      ),
    [confirmedSets, localSets]
  );

  const flexibility = useMemo<LocalSessionFlexibilityState>(() => {
    const local = parseLocalSessionFlexibility(flexRaw);
    if (!initialFlexibility) return local;
    return {
      swaps: local.swaps.length ? local.swaps : initialFlexibility.swaps,
      skipped: local.skipped.length ? local.skipped : initialFlexibility.skipped,
      extraSets: Object.keys(local.extraSets).length ? local.extraSets : initialFlexibility.extraSets,
    };
  }, [flexRaw, initialFlexibility]);

  const volumeKey = `athanor:curl-target:${sessionId}`;
  const targetConfirmed = useSyncExternalStore(
    subscribeWorkoutStorage,
    () => readWorkoutStorage(volumeKey) === "confirmed",
    () => false
  );

  const loggableExercises = useMemo(() => {
    const gated = ({ exerciseName }: PlanExercise) =>
      (backPainGateActive && isBackPainGatedExercise(exerciseName)) ||
      (footPainGateActive && isFootPainGatedExercise(exerciseName));
    const planned = exercises
      .filter(isLoggableTrainingExercise)
      .filter((exercise) => !gated(exercise))
      .map((exercise) => ({
        ...exercise,
        sets: targetConfirmed ? exercise.sets : getIntroductorySets(exercise),
        restSeconds:
          footPainGateActive && (exercise.supersetGroup === "Squat & calves" || exercise.supersetGroup === "Squat and calves")
            ? 120
            : footPainGateActive && exercise.supersetGroup === "Goblet & calves"
              ? 90
              : exercise.restSeconds,
      }));
    const withFlex = applySessionFlexibilityToExercises(planned, flexibility, loggedSets);
    return mergeSavedSessionExercises(withFlex, [...loggedSets, ...draftTargets(sessionId, JSON.parse(draftsRaw))]).map(
      (exercise) =>
        gated(exercise)
          ? {
              ...exercise,
              cues: "Skip further sets at today’s logged pain level. Existing entries are available for review.",
            }
          : exercise
    ) as PlanExercise[];
  }, [exercises, targetConfirmed, loggedSets, sessionId, draftsRaw, backPainGateActive, footPainGateActive, flexibility]);

  const hasIntro = exercises.some((exercise) => getIntroductorySets(exercise) < exercise.sets);
  const activeLoggableExercises = useMemo(
    () => loggableExercises.filter((ex) => !ex.skippedReason || loggedSets.some((s) => s.exerciseName === ex.exerciseName)),
    [loggableExercises, loggedSets]
  );
  const allTargets = buildSessionTargets(activeLoggableExercises);
  const allPossibleTargets = buildSessionTargets(loggableExercises);

  const isSaved = (target: Target) =>
    loggedSets.some((set) => set.exerciseName === target.exerciseName && set.setNumber === target.setNumber);
  const firstUnsaved = allTargets.find((target) => !isSaved(target));
  const draftTarget = allPossibleTargets.find((target) =>
    unsavedKeys.includes(workoutDraftKey(sessionId, target.exerciseName, target.setNumber))
  );
  const target =
    (selected &&
      allPossibleTargets.find(
        (candidate) => candidate.exerciseName === selected.exerciseName && candidate.setNumber === selected.setNumber
      )) ||
    draftTarget ||
    firstUnsaved ||
    allTargets.at(-1) ||
    allPossibleTargets.at(-1) ||
    null;

  const currentExercise = loggableExercises.find((exercise) => exercise.exerciseName === target?.exerciseName);
  const currentIsFlow = currentExercise ? isContinuousTrainingExercise(currentExercise.exerciseName) : false;
  const currentIsOptional = currentExercise ? isOptionalPlanExercise(currentExercise) : false;
  const currentIndex = currentExercise ? loggableExercises.indexOf(currentExercise) : -1;
  const currentBlock = currentExercise ? getPairedExercises(activeLoggableExercises, currentExercise) : [];
  const roundMembers = currentBlock.filter(
    (exercise) => target && target.setNumber <= (exercise.exerciseType === "FINISHER" ? 1 : exercise.sets)
  );
  const remainingAfterSave = allTargets.filter(
    (candidate) => !isSaved(candidate) && !(candidate.exerciseName === target?.exerciseName && candidate.setNumber === target?.setNumber)
  );
  const nextTarget =
    (currentBlock.length
      ? remainingAfterSave.find((candidate) => currentBlock.some((exercise) => exercise.exerciseName === candidate.exerciseName))
      : remainingAfterSave.find((candidate) => candidate.exerciseName === target?.exerciseName)) ?? remainingAfterSave[0];

  const mandatoryTargets = useMemo(
    () =>
      allTargets.filter((t) => {
        const ex = loggableExercises.find((e) => e.exerciseName === t.exerciseName);
        return ex ? !isOptionalPlanExercise(ex) : true;
      }),
    [allTargets, loggableExercises]
  );
  const effectiveTargets = mandatoryTargets.length > 0 ? mandatoryTargets : allTargets;
  const entryLabel = effectiveTargets.some((t) => isContinuousTrainingExercise(t.exerciseName))
    ? "entries"
    : "sets";

  const savedCount = allTargets.filter(isSaved).length;
  const effectiveSavedCount = effectiveTargets.filter(isSaved).length;
  const optionalSavedCount = Math.max(0, savedCount - effectiveSavedCount);
  const effectiveConfirmedCount = effectiveTargets.filter((t) =>
    confirmedSets.some((set) => set.exerciseName === t.exerciseName && set.setNumber === t.setNumber)
  ).length;
  const complete = effectiveTargets.length > 0 && effectiveSavedCount === effectiveTargets.length;
  const progressPercent = effectiveTargets.length
    ? Math.min(100, Math.round((effectiveSavedCount / effectiveTargets.length) * 100))
    : 0;
  const remainingMandatoryTargets = useMemo(
    () => effectiveTargets.filter((t) => !isSaved(t)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [effectiveTargets, loggedSets]
  );
  const pacingEstimate = useMemo(
    () =>
      estimateRemainingSessionMinutes({
        exercises: activeLoggableExercises,
        remainingTargets: remainingMandatoryTargets,
      }),
    [activeLoggableExercises, remainingMandatoryTargets]
  );
  const pacingLabel = formatSessionPacing(elapsedMinutes, pacingEstimate.remainingMinutes, complete);
  const currentExerciseSetupNote = currentExercise
    ? getExerciseSetupNoteFromRaw(setupNotesRaw, currentExercise.exerciseName)
    : "";
  const isEditingCurrentSetup = Boolean(currentExercise && editingSetupFor === currentExercise.exerciseName);
  const nextUnfinishedShortcut = useMemo(
    () =>
      selectNextUnfinishedTarget({
        targets: effectiveTargets,
        isSaved,
        currentExerciseName: currentExercise?.exerciseName ?? null,
        deferredExercises,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [effectiveTargets, loggedSets, currentExercise?.exerciseName, deferredExercises]
  );
  const canDeferCurrent = Boolean(
    currentExercise &&
      !currentExercise.skippedReason &&
      remainingMandatoryTargets.some((t) => t.exerciseName === currentExercise.exerciseName) &&
      remainingMandatoryTargets.some((t) => t.exerciseName !== currentExercise.exerciseName)
  );
  const currentLogged =
    loggedSets.find((set) => set.exerciseName === target?.exerciseName && set.setNumber === target?.setNumber) ?? null;
  const lastLogged = loggedSets.at(-1);
  const editedExercise = editing && loggableExercises.find((ex) => ex.exerciseName === editing.exerciseName);
  const controlsBusy = saving || syncing || pending !== null;
  const showNextUnfinishedShortcut = Boolean(
    nextUnfinishedShortcut &&
      (Boolean(currentLogged) ||
        (currentExercise && deferredExercises.includes(currentExercise.exerciseName)) ||
        (target &&
          (nextUnfinishedShortcut.exerciseName !== target.exerciseName ||
            nextUnfinishedShortcut.setNumber !== target.setNumber)))
  );
  const previousSet = target
    ? (() => {
        for (const alias of previousPerformanceAliases(target.exerciseName)) {
          const match = previousSets.find(
            (set) => previousPerformanceIdentity(set.exerciseName) === alias && set.setNumber === target.setNumber
          );
          if (match) return match;
        }
        return null;
      })()
    : null;
  const prefill =
    target && !currentLogged
      ? (loggedSets.find((set) => set.exerciseName === target.exerciseName && set.setNumber === target.setNumber - 1) ?? null)
      : null;

  const currentSuggestion = useMemo(() => {
    if (!currentExercise) return null;
    const aliases = previousPerformanceAliases(currentExercise.exerciseName);
    let matchingPrevSets: PrevSet[] = [];
    for (const alias of aliases) {
      const found = previousSets.filter((s) => previousPerformanceIdentity(s.exerciseName) === alias);
      if (found.length > 0) {
        matchingPrevSets = found;
        break;
      }
    }
    const painGated =
      (backPainGateActive && isBackPainGatedExercise(currentExercise.exerciseName)) ||
      (footPainGateActive && isFootPainGatedExercise(currentExercise.exerciseName));
    return computeDoubleProgressionSuggestion({
      exercise: currentExercise,
      lastSession: matchingPrevSets.length
        ? {
            date: "last session",
            sets: matchingPrevSets,
          }
        : null,
      painFlagActive: painGated,
    });
  }, [currentExercise, previousSets, backPainGateActive, footPainGateActive]);

  const swapOptions = useMemo(() => {
    if (!currentExercise) return [];
    const baseName = currentExercise.swappedFrom ?? currentExercise.exerciseName;
    const subs = getEquipmentSubstitutions(baseName);
    return currentExercise.swappedFrom ? [baseName, ...subs.filter((s) => s !== currentExercise.exerciseName)] : subs;
  }, [currentExercise]);

  useEffect(() => {
    const updateElapsed = () => setElapsedMinutes(Math.max(0, Math.floor((Date.now() - new Date(startTime).getTime()) / 60000)));
    const timer = window.setInterval(updateElapsed, 30000);
    const initialTick = window.setTimeout(updateElapsed, 0);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(initialTick);
    };
  }, [startTime]);

  // Mobile PWA Screen Wake Lock: keep screen awake while session is active, gracefully degrading if unsupported
  useEffect(() => {
    if (typeof navigator === "undefined" || typeof document === "undefined" || !document.body) return;
    const wakeLockApi = (navigator as Navigator & { wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void>; addEventListener?: (e: string, cb: () => void) => void }> } }).wakeLock;
    if (!wakeLockApi) {
      setWakeLockSupported(false);
      return;
    }
    setWakeLockSupported(true);

    let disposed = false;
    async function acquire() {
      if (!wakeLockWanted || disposed || document.visibilityState !== "visible") return;
      try {
        const sentinel = await wakeLockApi!.request("screen");
        if (disposed) {
          void sentinel.release().catch(() => {});
          return;
        }
        wakeLockSentinelRef.current = sentinel;
        setWakeLockActive(true);
        sentinel.addEventListener?.("release", () => {
          if (!disposed) setWakeLockActive(false);
        });
      } catch {
        if (!disposed) setWakeLockActive(false);
      }
    }

    if (wakeLockWanted) {
      void acquire();
    } else if (wakeLockSentinelRef.current) {
      void wakeLockSentinelRef.current.release().catch(() => {});
      wakeLockSentinelRef.current = null;
      setWakeLockActive(false);
    }

    const onVisibility = () => {
      if (document.visibilityState === "visible" && wakeLockWanted) void acquire();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", onVisibility);
      if (wakeLockSentinelRef.current) {
        void wakeLockSentinelRef.current.release().catch(() => {});
        wakeLockSentinelRef.current = null;
      }
    };
  }, [wakeLockWanted]);

  useEffect(() => {
    if (draftKeys.length === queued.length) return;
    const protectDraft = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", protectDraft);
    return () => window.removeEventListener("beforeunload", protectDraft);
  }, [draftKeys.length, queued.length]);

  useEffect(() => {
    if (!offlineLogging || offlineMode || !online || !queued.length || editing) return;
    const retryWhenVisible = () => {
      if (document.visibilityState === "visible") void syncQueuedSets();
    };
    const firstAttempt = window.setTimeout(retryWhenVisible, 1000);
    const retry = window.setInterval(retryWhenVisible, 25_000);
    return () => {
      window.clearTimeout(firstAttempt);
      window.clearInterval(retry);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offlineLogging, offlineMode, online, sessionId, queued.length, editing]);

  useEffect(() => {
    if (offlineLogging && !offlineMode) rememberOfflineSets(sessionId, confirmedSets);
  }, [confirmedSets, sessionId, offlineLogging, offlineMode]);

  // Desktop ergonomic keyboard shortcuts inside an active session
  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.defaultPrevented || editing || document.querySelector?.('[role="dialog"]')) return;
      const activeEl = document.activeElement as HTMLElement | null;
      const tag = activeEl?.tagName?.toLowerCase() ?? "";
      const inEditable = tag === "input" || tag === "textarea" || tag === "select" || Boolean(activeEl?.isContentEditable);

      if (event.altKey && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
        event.preventDefault();
        const nextIdx = event.key === "ArrowDown" ? currentIndex + 1 : currentIndex - 1;
        if (nextIdx >= 0 && nextIdx < loggableExercises.length) {
          selectExercise(loggableExercises[nextIdx]);
        }
        return;
      }

      if (inEditable) return;

      if (event.key.toLowerCase() === "e" && lastLogged && !event.altKey && !event.repeat) {
        event.preventDefault();
        openCorrection(lastLogged);
      } else if (event.key === "?") {
        event.preventDefault();
        setShowShortcuts((curr) => !curr);
      } else if (event.key === "[" && currentIndex > 0) {
        event.preventDefault();
        selectExercise(loggableExercises[currentIndex - 1]);
      } else if (event.key === "]" && currentIndex >= 0 && currentIndex < loggableExercises.length - 1) {
        event.preventDefault();
        selectExercise(loggableExercises[currentIndex + 1]);
      } else if (event.key.toLowerCase() === "p") {
        event.preventDefault();
        window.dispatchEvent(new Event(COPY_PREVIOUS_SHORTCUT_EVENT));
      } else if (event.key.toLowerCase() === "r" && currentExercise && !currentIsFlow) {
        event.preventDefault();
        startSessionRest(sessionId, getProgrammedRestSeconds(loggableExercises, currentExercise));
      } else if (event.key.toLowerCase() === "h" && currentExercise) {
        event.preventDefault();
        dispatchOpenExerciseInsight({
          exerciseName: currentExercise.exerciseName,
          cues: currentExercise.cues,
          suggestion: currentSuggestion,
        });
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentIndex, loggableExercises, currentExercise, currentIsFlow, sessionId, currentSuggestion, editing, lastLogged, target]);

  function persistLocalFlexibility(next: LocalSessionFlexibilityState) {
    writeWorkoutStorage(flexKey, JSON.stringify(next));
  }

  async function handleSwapExercise(nextExerciseName: string) {
    if (!currentExercise) return;
    const originalName = currentExercise.swappedFrom ?? currentExercise.exerciseName;
    const nextSwaps = flexibility.swaps.filter((s) => s.originalExerciseName !== originalName);
    if (nextExerciseName !== originalName) {
      nextSwaps.push({
        originalExerciseName: originalName,
        swappedExerciseName: nextExerciseName,
        swappedAt: new Date().toISOString(),
      });
    }
    persistLocalFlexibility({ ...flexibility, swaps: nextSwaps });
    setSelected({ exerciseName: nextExerciseName, setNumber: 1 });

    if (!offlineMode && online) {
      const form = new FormData();
      form.set("sessionId", sessionId);
      form.set("action", "swap");
      form.set("exerciseName", originalName);
      form.set("swappedExerciseName", nextExerciseName);
      void updateOpenSessionFlexibility(form).catch(() => {});
    }
  }

  function handleAddExtraSet() {
    if (!currentExercise) return;
    const currentExtra = flexibility.extraSets[currentExercise.exerciseName] ?? 0;
    const nextExtra = Math.min(10, currentExtra + 1);
    const nextCount = currentExercise.sets + 1;
    persistLocalFlexibility({
      ...flexibility,
      extraSets: { ...flexibility.extraSets, [currentExercise.exerciseName]: nextExtra },
    });
    setSelected({ exerciseName: currentExercise.exerciseName, setNumber: nextCount });

    if (!offlineMode && online) {
      const form = new FormData();
      form.set("sessionId", sessionId);
      form.set("action", "extra_sets");
      form.set("exerciseName", currentExercise.exerciseName);
      form.set("extraSets", String(nextExtra));
      void updateOpenSessionFlexibility(form).catch(() => {});
    }
  }

  function handleToggleSkip(reason?: SkipReasonCode) {
    if (!currentExercise) return;
    if (currentExercise.skippedReason || !reason) {
      persistLocalFlexibility({
        ...flexibility,
        skipped: flexibility.skipped.filter((s) => s.exerciseName !== currentExercise.exerciseName),
      });
      if (!offlineMode && online) {
        const form = new FormData();
        form.set("sessionId", sessionId);
        form.set("action", "unskip");
        form.set("exerciseName", currentExercise.exerciseName);
        void updateOpenSessionFlexibility(form).catch(() => {});
      }
      return;
    }

    const others = flexibility.skipped.filter((s) => s.exerciseName !== currentExercise.exerciseName);
    persistLocalFlexibility({
      ...flexibility,
      skipped: [...others, { exerciseName: currentExercise.exerciseName, reason, skippedAt: new Date().toISOString() }],
    });
    const nextAvailable = loggableExercises.find(
      (ex, idx) => idx > currentIndex && !ex.skippedReason
    ) ?? loggableExercises.find((ex) => ex.exerciseName !== currentExercise.exerciseName && !ex.skippedReason);
    if (nextAvailable) setSelected({ exerciseName: nextAvailable.exerciseName, setNumber: 1 });

    if (!offlineMode && online) {
      const form = new FormData();
      form.set("sessionId", sessionId);
      form.set("action", "skip");
      form.set("exerciseName", currentExercise.exerciseName);
      form.set("reason", reason);
      void updateOpenSessionFlexibility(form).catch(() => {});
    }
  }

  async function syncQueuedSets() {
    if (editing || syncInFlight.current || saveInFlight.current || operationInFlight.current || navigator.onLine === false || offlineMode) return;
    const batch = queuedWorkoutSets(sessionId);
    if (!batch.length) return;
    syncInFlight.current = true;
    setSyncing(true);
    setSessionError(null);
    try {
      for (const { key, draft, values, exerciseName, setNumber } of batch) {
        const current = parseWorkoutDraft(readWorkoutStorage(key));
        if (current?.revision !== draft.revision || current.status !== "queued") continue;
        const result = await logSet(workoutSetForm(sessionId, exerciseName, setNumber, draft, values));
        if (result.error) {
          if (/sign in|not authenticated/i.test(result.error)) {
            setSessionError("Sign in to sync the sets on this device.");
            return;
          }
          const latest = parseWorkoutDraft(readWorkoutStorage(key));
          if (latest?.revision === draft.revision) {
            writeWorkoutStorage(
              key,
              JSON.stringify({
                ...draft,
                status: "error",
                error: result.error,
                conflict: result.conflict ? { savedSet: result.savedSet ?? null } : undefined,
              })
            );
          }
          setSessionError("A set needs review. Your entry is still on this device.");
          continue;
        }
        const saved = result.savedSet ?? values;
        acknowledgeSubmittedDraft(key, draft.revision, saved);
        setLoggedSets((currentSets) => upsertWorkoutSet(currentSets, { exerciseName, setNumber, ...saved }));
      }
    } catch {
      setSessionError("Sync could not be confirmed. Queued sets are still on this device.");
    } finally {
      syncInFlight.current = false;
      setSyncing(false);
    }
  }

  function openCorrection(set: SessionSet) {
    if (editing || saveInFlight.current || operationInFlight.current || syncInFlight.current) return;
    // Pin the current editor even if the correction becomes the first local draft.
    setSelected(target);
    editOpener.current = document.activeElement as HTMLElement | null;
    setEditing(set);
  }

  function removeLocalSet({ exerciseName, setNumber }: Target) {
    setLoggedSets((sets) => sets.filter((s) => s.exerciseName !== exerciseName || s.setNumber !== setNumber));
  }

  function selectExercise(exercise: PlanExercise, setNumber?: number) {
    if (saveInFlight.current || operationInFlight.current || syncInFlight.current) return;
    const targetSet =
      setNumber ??
      allPossibleTargets.find((candidate) => candidate.exerciseName === exercise.exerciseName && !isSaved(candidate))?.setNumber ??
      1;
    setSelected({ exerciseName: exercise.exerciseName, setNumber: targetSet });
    setAdvanceFocus(false);
    if (typeof window !== "undefined" && window.innerWidth < 1280) {
      editorRef.current?.scrollIntoView({ block: "start", behavior: "instant" });
    }
  }

  function handleDeferCurrentExercise() {
    if (!currentExercise) return;
    const nextDeferred = deferExerciseName(deferredExercises, currentExercise.exerciseName);
    writeWorkoutStorage(deferredKey, JSON.stringify(nextDeferred));
    const jumpTarget = selectNextUnfinishedTarget({
      targets: effectiveTargets,
      isSaved,
      currentExerciseName: currentExercise.exerciseName,
      deferredExercises: nextDeferred,
      skipCurrentExercise: true,
    });
    if (jumpTarget) {
      setSelected(jumpTarget);
      setAdvanceFocus(false);
      toast.success(`Deferred ${currentExercise.exerciseName} — jumped to ${jumpTarget.exerciseName}`);
    }
  }

  function handleJumpToNextUnfinished() {
    if (!nextUnfinishedShortcut) return;
    setSelected(nextUnfinishedShortcut);
    setAdvanceFocus(false);
    if (typeof window !== "undefined" && window.innerWidth < 1280) {
      editorRef.current?.scrollIntoView({ block: "start", behavior: "instant" });
    }
  }

  async function handleUndoSavedSet({
    exerciseName,
    setNumber,
    previousLogged,
    expectedSet,
    queuedRevision,
  }: {
    exerciseName: string;
    setNumber: number;
    previousLogged: SavedEntry | null;
    expectedSet: SavedEntry;
    queuedRevision?: string;
  }) {
    const draftKey = workoutDraftKey(sessionId, exerciseName, setNumber);
    const currentDraft = parseWorkoutDraft(readWorkoutStorage(draftKey));
    if (saveInFlight.current || syncInFlight.current || operationInFlight.current ||
        (queuedRevision ? currentDraft?.status !== "queued" || currentDraft.revision !== queuedRevision : currentDraft)) {
      toast.error("This set is busy or has changed. Review it before undoing.");
      return;
    }
    if (queuedRevision) {
      writeWorkoutStorage(draftKey, null);
      setSelected({ exerciseName, setNumber });
      toast.success(`Reverted queued Set ${setNumber}`);
      return;
    }
    saveInFlight.current = true;
    setSaving(true);
    try {
      const form = new FormData();
      form.set("sessionId", sessionId);
      form.set("exerciseName", exerciseName);
      form.set("setNumber", String(setNumber));
      form.set("restoreSet", previousLogged ? JSON.stringify(previousLogged) : "null");
      form.set("expectedSet", JSON.stringify(expectedSet));
      const res = await undoOpenWorkoutSet(form);
      if (res.error) {
        toast.error(res.error);
        return;
      }
      if (previousLogged) {
        setLoggedSets((current) => upsertWorkoutSet(current, { exerciseName, setNumber, ...previousLogged }));
      } else removeLocalSet({ exerciseName, setNumber });
      setSelected({ exerciseName, setNumber });
      toast.success(`Set ${setNumber} undone`);
    } catch {
      toast.error("Could not undo set. Edit it directly instead.");
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
  }

  function onSaved(
    _key: string,
    values: SavedEntry,
    advance = true,
    queuedLocally = false,
    previousLogged: SavedEntry | null = null
  ) {
    if (!target || !currentExercise) return;
    const savedTarget = { ...target };
    const wasLogged = Boolean(currentLogged);
    if (!wasLogged && deferredExercises.includes(target.exerciseName)) {
      const nextDeferred = undeferExerciseName(deferredExercises, target.exerciseName);
      writeWorkoutStorage(deferredKey, nextDeferred.length ? JSON.stringify(nextDeferred) : null);
    }
    const nextSets = upsertWorkoutSet(loggedSets, { ...target, ...values });
    if (!queuedLocally)
      setLoggedSets((current) => upsertWorkoutSet(current, { ...target, ...values }));
    if (!advance) return;
    const remaining = allTargets.filter(
      (candidate) => !nextSets.some((set) => set.exerciseName === candidate.exerciseName && set.setNumber === candidate.setNumber)
    );
    const pairedExercises = getPairedExercises(activeLoggableExercises, currentExercise);
    const deferredSet = new Set(undeferExerciseName(deferredExercises, target.exerciseName));
    const next =
      (pairedExercises.length
        ? remaining.find((candidate) => pairedExercises.some((exercise) => exercise.exerciseName === candidate.exerciseName))
        : remaining.find((candidate) => candidate.exerciseName === target.exerciseName)) ??
      remaining.find((candidate) => !deferredSet.has(candidate.exerciseName)) ??
      remaining[0];
    if (!wasLogged && advance) {
      if (next) {
        setSelected(next);
        setAdvanceFocus(true);
      }
      const partnerIsNext =
        currentExercise.restSeconds === 0 &&
        next?.setNumber === target.setNumber &&
        pairedExercises.some((exercise) => exercise.exerciseName === next.exerciseName);
      const restSeconds = getProgrammedRestSeconds(loggableExercises, currentExercise);
      const autoStartEnabled = readWorkoutStorage(REST_AUTOSTART_SETTING) !== "off";
      if (!partnerIsNext && restSeconds > 0 && autoStartEnabled) {
        startSessionRest(sessionId, restSeconds);
      }
    }
    if (typeof document !== "undefined" && document.body) {
      const perfSummary =
        values.duration != null
          ? `${values.weightUsed ?? 0} kg × ${values.duration}s`
          : values.repsCompleted != null
            ? `${values.weightUsed ?? 0} kg × ${values.repsCompleted}`
            : values.weightUsed != null
              ? `${values.weightUsed} kg`
              : "logged";
      const label = `${currentIsFlow ? "Flow" : `Set ${savedTarget.setNumber}`} ${wasLogged ? "updated" : "logged"} · ${perfSummary}`;
      const queuedRevision = queuedLocally
        ? parseWorkoutDraft(readWorkoutStorage(workoutDraftKey(sessionId, savedTarget.exerciseName, savedTarget.setNumber)))?.revision
        : undefined;
      toast.success(label, {
        id: `set-${sessionId}`,
        duration: 5000,
        action: queuedLocally && (wasLogged || !queuedRevision) ? undefined : {
          label: "Undo",
          onClick: () =>
            void handleUndoSavedSet({
              exerciseName: savedTarget.exerciseName,
              setNumber: savedTarget.setNumber,
              previousLogged,
              expectedSet: values,
              queuedRevision,
            }),
        },
      });
    }
    setSessionError(null);
  }

  async function executeComplete() {
    operationInFlight.current = true;
    setPending("complete");
    setSessionError(null);
    try {
      const result = await completeSession(sessionId);
      if (result.error) throw new Error(result.error);
      writeWorkoutStorage(restStorageKey(sessionId), null);
      writeWorkoutStorage(`${restStorageKey(sessionId)}:alerted`, null);
      writeWorkoutStorage(flexKey, null);
      writeWorkoutStorage(deferredKey, null);
      forgetOfflineWorkout(sessionId);
      const shouldShowModal =
        showCompletionSummary ?? (typeof document !== "undefined" && Boolean(document.body));
      if (shouldShowModal) {
        setCompletionSummary(
          buildSessionCompletionSummary({
            sessionName,
            startTime,
            exercises: loggableExercises,
            loggedSets,
            previousSets,
          })
        );
      } else {
        toast.success("Session complete");
        router.push(offlineLogging ? `/workout/history/${sessionId}#check-in` : "/workout/history");
        router.refresh();
      }
    } catch (cause) {
      setSessionError(cause instanceof Error ? cause.message : "Could not finish the session. Your saved sets are safe; try again.");
    } finally {
      operationInFlight.current = false;
      setPending(null);
    }
  }

  function handleComplete() {
    if (operationInFlight.current || saveInFlight.current || syncInFlight.current || offlineMode || !online) return;
    if (JSON.parse(sessionDraftSnapshot(sessionId)).length) {
      setSessionError("Save or resolve your draft sets before finishing this session.");
      return;
    }
    if (!complete) {
      confirmCtrl.requestConfirm({
        title: "Finish incomplete session?",
        description: `Finish with ${effectiveSavedCount} of ${effectiveTargets.length} ${entryLabel} saved? Unlogged ${entryLabel} will remain empty.`,
        confirmLabel: "Finish session",
        onConfirm: executeComplete,
      });
      return;
    }
    void executeComplete();
  }

  async function executeDiscard() {
    operationInFlight.current = true;
    setPending("discard");
    try {
      const result = await discardWorkoutSession(sessionId);
      if (result.error) throw new Error(result.error);
      draftKeys.forEach((key) => writeWorkoutStorage(key, null));
      writeWorkoutStorage(restStorageKey(sessionId), null);
      writeWorkoutStorage(`${restStorageKey(sessionId)}:alerted`, null);
      writeWorkoutStorage(flexKey, null);
      writeWorkoutStorage(deferredKey, null);
      forgetOfflineWorkout(sessionId);
      router.refresh();
    } catch (cause) {
      setSessionError(cause instanceof Error ? cause.message : "Could not discard the session. Try again.");
    } finally {
      operationInFlight.current = false;
      setPending(null);
    }
  }

  function handleDiscard() {
    if (operationInFlight.current || saveInFlight.current || syncInFlight.current || offlineMode || !online) return;
    confirmCtrl.requestConfirm({
      title: "Discard incomplete session?",
      description: "Discard this incomplete session, its saved sets, and drafts?",
      confirmLabel: "Discard session",
      variant: "critical",
      onConfirm: executeDiscard,
    });
  }

  return (
    <div className="live-session mt-3 pb-40 xl:pb-0">
      {offlineMode || !online || queued.length ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-panel border border-ember-line bg-ember-surface px-3.5 py-3 text-caption text-ember">
          <span role="status" className="flex items-center gap-2 font-medium">
            {!online || offlineMode ? (
              <WifiOff className="size-4 shrink-0" aria-hidden />
            ) : (
              <CloudUpload className="size-4 shrink-0" aria-hidden />
            )}
            <span className="tabular-nums">
              {queued.length
                ? `${queued.length} ${queued.length === 1 ? "set" : "sets"} on this device awaiting sync.`
                : "Offline. Save workout sets on this device."}
            </span>
          </span>
          {queued.length > 0 && !offlineMode ? (
            <Button
              type="button"
              variant={online ? "primary" : "secondary"}
              size="sm"
              className="min-h-10 shrink-0"
              disabled={!online || syncing || saving || pending !== null}
              onClick={() => void syncQueuedSets()}
            >
              {syncing ? <Loader2 className="size-3.5 animate-spin" /> : <CloudUpload className="size-3.5" />}
              {syncing ? "Syncing…" : "Sync now"}
            </Button>
          ) : null}
        </div>
      ) : null}

      {hasIntro ? (
        <Notice className="mb-4">
          Working hamstring curls:{" "}
          {exercises
            .filter((exercise) => getIntroductorySets(exercise) < exercise.sets)
            .map(formatSetPrescription)
            .join(", ")}{" "}
          sets. Introductory volume stays active until you confirm tolerable recovery, normal gait and stable performance. No automatic increase.
          {!targetConfirmed ? (
            <Button
              type="button"
              variant="secondary"
              className="mt-3 min-h-12"
              disabled={saving || pending !== null}
              onClick={() => {
                confirmCtrl.requestConfirm({
                  title: "Enable optional target set?",
                  description:
                    "Have you confirmed tolerable recovery, normal gait and stable performance? Enable the optional final working hamstring curl set for this session?",
                  confirmLabel: "Enable target set",
                  onConfirm: () => {
                    writeWorkoutStorage(volumeKey, "confirmed");
                  },
                });
              }}
            >
              Confirm recovery &amp; enable target set
            </Button>
          ) : (
            <p>Target set enabled for this session.</p>
          )}
        </Notice>
      ) : null}

      {/Lower [AB]/.test(sessionName) ? <Notice className="mb-4">{LOWER_BODY_WARMUP}</Notice> : null}
      {offlineMode && footPainGateActive ? (
        <Notice className="mb-4">Foot pain 3/10 or higher was logged. Skip loaded carries and seated calf raises.</Notice>
      ) : null}
      {loggableExercises.some((exercise) => exercise.id.startsWith("retained-")) ? (
        <Notice className="mb-4">
          The plan was updated. Earlier saved sets and drafts remain under their original exercise names; they have not been reassigned. Unlogged sets can be left empty when finishing.
        </Notice>
      ) : null}
      {isStale ? (
        <Notice className="mb-4 flex items-start gap-2">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>Open session from {formatSessionDate(trainingDate)}. Continue it or discard it to start today’s training.</span>
        </Notice>
      ) : null}

      <div
        className={cn(
          "live-progress sticky z-20 -mx-4 mb-3 space-y-2 border-b border-rule bg-raised px-4 py-2 sm:static sm:mx-0 sm:border-b-0 sm:bg-transparent sm:p-0",
          offlineMode ? "top-0" : "top-[calc(3.5rem+env(safe-area-inset-top))]"
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-caption text-secondary">
          <span className="live-totals flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              <span className="font-medium text-primary tabular-nums">
                {effectiveConfirmedCount}/{effectiveTargets.length}
              </span>{" "}
              {entryLabel} synced{optionalSavedCount > 0 ? ` · +${optionalSavedCount} optional` : ""}
              {queued.length ? ` · ${queued.length} queued` : ""}
              {unsavedKeys.length ? ` · ${unsavedKeys.length} draft${unsavedKeys.length === 1 ? "" : "s"}` : ""}
            </span>
            <span className="text-secondary tabular-nums">{pacingLabel}</span>
            {queued.length > 0 && online && !offlineMode ? (
              <button
                type="button"
                disabled={syncing || saving || pending !== null}
                onClick={() => void syncQueuedSets()}
                className="inline-flex min-h-touch items-center gap-1 rounded-control border border-ember-line bg-ember-surface px-2 py-0.5 text-[11px] font-semibold text-ember hover:bg-raised disabled:opacity-60"
              >
                <CloudUpload className="size-3" aria-hidden />
                {syncing ? "Syncing…" : "Sync now"}
              </button>
            ) : null}
          </span>
          <div className="flex items-center gap-2">
            {wakeLockSupported ? (
              <button
                type="button"
                aria-pressed={wakeLockWanted}
                aria-label={wakeLockWanted ? "Screen wake lock active (tap to allow sleep)" : "Keep screen awake during workout"}
                title={wakeLockActive ? "Screen stays awake" : "Keep screen awake"}
                onClick={() => setWakeLockWanted((curr) => !curr)}
                className={cn(
                  "inline-flex min-h-touch min-w-touch items-center justify-center gap-1 rounded-control border px-2 py-0.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent",
                  wakeLockWanted
                    ? "border-accent/40 bg-accent-subtle text-accent"
                    : "border-rule bg-raised text-tertiary hover:bg-sunken hover:text-primary"
                )}
              >
                <Sun className="size-4" aria-hidden />
                <span className="hidden sm:inline">{wakeLockWanted ? "Awake" : "Sleep"}</span>
              </button>
            ) : null}
            {showNextUnfinishedShortcut ? (
              <button
                type="button"
                onClick={handleJumpToNextUnfinished}
                className="inline-flex min-h-touch items-center justify-center gap-1 rounded-control border border-rule bg-raised px-2 py-0.5 text-xs font-semibold text-accent hover:bg-accent-subtle/80 focus-visible:outline-2 focus-visible:outline-accent"
              >
                <FastForward className="size-3" aria-hidden />
                Next unfinished
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setShowShortcuts((curr) => !curr)}
              aria-expanded={showShortcuts}
              title="Toggle keyboard shortcuts (?)"
              className="hidden items-center gap-1 rounded-control border border-rule bg-raised px-2 py-0.5 text-[11px] font-medium text-secondary hover:bg-sunken hover:text-primary md:inline-flex"
            >
              <Keyboard className="size-3" aria-hidden />
              <span>Shortcuts</span>
              <kbd className="font-mono text-[10px] text-tertiary">?</kbd>
            </button>
          </div>
        </div>
        <Progress value={progressPercent} aria-label="Session progress" />
        {showShortcuts ? (
          <div className="hidden flex-wrap gap-x-5 gap-y-1.5 rounded-control border border-rule bg-sunken/70 px-3 py-2 text-caption text-secondary md:flex">
            <span><kbd className="rounded border border-rule bg-raised px-1 font-mono text-[11px]">Enter</kbd> Advance / save set</span>
            <span><kbd className="rounded border border-rule bg-raised px-1 font-mono text-[11px]">[</kbd> / <kbd className="rounded border border-rule bg-raised px-1 font-mono text-[11px]">]</kbd> Prev / next exercise</span>
            <span><kbd className="rounded border border-rule bg-raised px-1 font-mono text-[11px]">P</kbd> Copy previous</span>
            <span><kbd className="rounded border border-rule bg-raised px-1 font-mono text-[11px]">E</kbd> Edit last set</span>
            <span><kbd className="rounded border border-rule bg-raised px-1 font-mono text-[11px]">R</kbd> Start / reset rest</span>
            <span><kbd className="rounded border border-rule bg-raised px-1 font-mono text-[11px]">H</kbd> Exercise history</span>
          </div>
        ) : null}
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.38fr)_minmax(21rem,1fr)] 2xl:grid-cols-[minmax(0,1.42fr)_minmax(24rem,1fr)]">
        <section
          ref={editorRef}
          id="current-set"
          className="min-w-0 scroll-mt-32 rounded-panel border border-rule bg-raised p-4 sm:scroll-mt-24 sm:p-6 xl:sticky xl:top-6"
        >
          {target && currentExercise ? (
            <FocusedSetPanel>
              <div className="-mt-1 mb-1 flex items-center justify-between gap-2">
                <a className="inline-flex min-h-touch items-center gap-1.5 rounded-control text-caption font-medium text-accent hover:underline" href="#session-exercises">
                  Exercise {currentIndex + 1} of {loggableExercises.length}
                  <ChevronRight size={14} aria-hidden />
                </a>
                {!isEditingCurrentSetup && !currentExerciseSetupNote ? (
                  <button
                    type="button"
                    title="Pin setup note"
                    aria-label="Pin setup note"
                    className="ml-auto inline-flex min-h-touch min-w-touch items-center justify-center gap-1 rounded-control text-caption text-secondary hover:bg-sunken"
                    onClick={() => {
                      setSetupNoteDraft("");
                      setEditingSetupFor(currentExercise.exerciseName);
                    }}
                  >
                    <Pin className="size-4" aria-hidden />
                    <span className="hidden sm:inline">Pin setup note</span>
                  </button>
                ) : null}
                <span className="text-caption font-medium tabular-nums text-primary">
                  {currentIsFlow
                    ? "Continuous flow"
                    : `Set ${target.setNumber} / ${currentExercise.exerciseType === "FINISHER" ? 1 : currentExercise.sets}`}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl leading-tight font-semibold tracking-tight text-primary sm:text-[1.375rem]">{currentExercise.exerciseName}</h2>
                {currentIsOptional ? (
                  <span className="rounded-control border border-rule bg-sunken px-2 py-0.5 text-caption font-medium text-secondary">
                    Optional
                  </span>
                ) : null}
              </div>
              {currentExercise.swappedFrom ? (
                <p className="mt-1 text-caption text-tertiary">Substituted from {currentExercise.swappedFrom}</p>
              ) : null}
              <div className="mt-2 empty:hidden">
                {isEditingCurrentSetup ? (
                  <div className="flex flex-wrap items-center gap-1.5 rounded-control border border-accent/40 bg-sunken/70 p-2">
                    <Pin className="size-3.5 shrink-0 text-accent" aria-hidden />
                    <Input
                      aria-label="Pinned equipment setup note"
                      value={setupNoteDraft}
                      maxLength={MAX_SETUP_NOTE_LENGTH}
                      placeholder="e.g. Seat pin 4 · back pad 2 · 20 kg plate"
                      onChange={(event) => setSetupNoteDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          setExerciseSetupNote(currentExercise.exerciseName, setupNoteDraft);
                          setEditingSetupFor(null);
                        } else if (event.key === "Escape") {
                          setEditingSetupFor(null);
                        }
                      }}
                      className="h-9 min-w-[12rem] flex-1 bg-raised text-caption"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      className="h-9 px-2.5 text-caption"
                      onClick={() => {
                        setExerciseSetupNote(currentExercise.exerciseName, setupNoteDraft);
                        setEditingSetupFor(null);
                      }}
                    >
                      <Check className="size-3.5" />
                      Save
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label="Cancel setup note edit"
                      className="h-9 px-2 text-caption"
                      onClick={() => setEditingSetupFor(null)}
                    >
                      <X className="size-3.5" />
                    </Button>
                  </div>
                ) : currentExerciseSetupNote ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSetupNoteDraft(currentExerciseSetupNote);
                      setEditingSetupFor(currentExercise.exerciseName);
                    }}
                    className="inline-flex min-h-touch max-w-full items-center gap-2 rounded-control bg-accent-subtle px-3 py-1 text-left text-caption text-primary hover:bg-sunken"
                  >
                    <Pin className="size-4 shrink-0 text-accent" aria-hidden />
                    <span className="min-w-0 break-words">{currentExerciseSetupNote}</span>
                  </button>
                ) : null}
              </div>
              <p className="mt-2 text-caption text-secondary">
                {currentExercise.reps}
                {currentExercise.targetRPE ? ` · RPE ${currentExercise.targetRPE}` : ""}
                {currentExercise.tempo ? ` · Tempo ${currentExercise.tempo}` : ""}
              </p>
              {roundMembers.length > 1 ? (
                <p className="mt-1 w-fit max-w-full rounded-sm bg-accent-subtle px-2 py-1 text-caption font-medium text-primary">
                  {roundMembers.length === 2 ? "Superset" : "Triset"} · Round {target.setNumber} · Movement{" "}
                  {roundMembers.indexOf(currentExercise) + 1} of {roundMembers.length}
                </p>
              ) : null}

              {lastLogged ? (
                <button
                  type="button"
                  aria-haspopup="dialog"
                  data-same-exercise={lastLogged.exerciseName === currentExercise.exerciseName}
                  onClick={() => openCorrection(lastLogged)}
                  disabled={controlsBusy}
                  className="mt-2 flex min-h-12 w-full items-center justify-between gap-2 rounded-control border border-transparent bg-sunken/60 px-2 py-2 text-left text-caption hover:border-control-border hover:bg-row-hover focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60"
                >
                  <span className="min-w-0">
                    {lastLogged.exerciseName !== currentExercise.exerciseName ? (
                      <span className="block break-words font-medium text-primary">{lastLogged.exerciseName}</span>
                    ) : null}
                    <span className="block text-secondary tabular-nums">
                      {formatLoggedSet(lastLogged)}
                    </span>
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1.5 font-medium text-primary">
                    <Pencil aria-hidden className="size-4 text-accent" /> <span className="max-sm:sr-only">Edit last set</span>
                  </span>
                </button>
              ) : null}

              <SetInput
                key={`${sessionId}:${currentExercise.id}:${currentExercise.exerciseName}:${target.setNumber}`}
                sessionId={sessionId}
                planExerciseId={currentExercise.swappedFrom ? null : (currentExercise.id || null)}
                exerciseName={currentExercise.exerciseName}
                setNumber={target.setNumber}
                isFinisher={currentExercise.exerciseType === "FINISHER"}
                timed={isTimedTrainingExercise(currentExercise)}
                isMainLift={isMainStrengthLift(currentExercise)}
                logged={currentLogged}
                previous={previousSet}
                suggestion={currentSuggestion}
                prefill={prefill}
                shouldAdvance={advanceFocus}
                disabled={controlsBusy || !!editing}
                offlineLogging={offlineLogging}
                offlineMode={offlineMode}
                onPendingChange={(nextSaving) => {
                  saveInFlight.current = nextSaving;
                  setSaving(nextSaving);
                }}
                onSaved={onSaved}
                onMissing={() => removeLocalSet(target)}
                className="mt-4"
              />
              {nextTarget && !currentLogged ? (
                <p className="mt-3 text-caption text-secondary">
                  Up next · <span className="font-medium text-primary">{nextTarget.exerciseName}</span>
                  {isContinuousTrainingExercise(nextTarget.exerciseName) ? " · Flow" : ` · Set ${nextTarget.setNumber}`}
                </p>
              ) : null}
              <div className="mt-4">
                <RestTimer
                  sessionId={sessionId}
                  defaultSeconds={currentIsFlow ? undefined : getProgrammedRestSeconds(loggableExercises, currentExercise)}
                />
              </div>

              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <ExerciseFormGuide key={currentExercise.id} name={currentExercise.exerciseName} cues={currentExercise.cues} />
                <div className="flex flex-wrap items-center gap-2">
                  {currentIsOptional &&
                  !currentExercise.skippedReason &&
                  loggedSets.every((set) => set.exerciseName !== currentExercise.exerciseName) ? (
                    <button
                      type="button"
                      disabled={saving || syncing || pending !== null}
                      onClick={() => handleToggleSkip("short_on_time")}
                      className="inline-flex min-h-touch items-center gap-1.5 rounded-control border border-rule bg-raised px-2.5 py-1 text-caption font-medium text-secondary hover:bg-sunken hover:text-primary focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60"
                    >
                      <SkipForward className="size-3.5 text-tertiary" aria-hidden />
                      Skip optional
                    </button>
                  ) : null}
                  {canDeferCurrent ? (
                    <button
                      type="button"
                      disabled={saving || syncing || pending !== null}
                      onClick={handleDeferCurrentExercise}
                      title="Machine busy? Jump to the next unfinished exercise and come back later"
                      className="inline-flex min-h-touch items-center gap-1.5 rounded-control border border-rule bg-raised px-2.5 py-1 text-caption font-medium text-secondary hover:bg-sunken hover:text-primary focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60"
                    >
                      <Clock className="size-3.5 text-ember" aria-hidden />
                      Do later
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() =>
                      dispatchOpenExerciseInsight({
                        exerciseName: currentExercise.exerciseName,
                        cues: currentExercise.cues,
                        suggestion: currentSuggestion,
                      })
                    }
                    className="inline-flex min-h-touch items-center gap-1.5 rounded-control border border-rule bg-sunken/60 px-2.5 py-1 text-caption font-medium text-primary hover:bg-sunken focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    <History className="size-3.5 text-accent" aria-hidden />
                    History &amp; trend
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowFlexTools((curr) => !curr)}
                    aria-expanded={showFlexTools}
                    className="inline-flex min-h-touch items-center gap-1.5 rounded-control border border-rule bg-raised px-2.5 py-1 text-caption font-medium text-secondary hover:bg-sunken hover:text-primary focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    <ArrowLeftRight className="size-3.5 text-tertiary" aria-hidden />
                    Adjust slot
                  </button>
                </div>
              </div>

              {showFlexTools ? (
                <div className="mt-3 grid gap-3 rounded-control border border-rule bg-sunken/60 p-3 text-caption">
                  {swapOptions.length > 0 ? (
                    <label className="grid gap-1.5 text-secondary">
                      <span className="font-medium text-primary">Equipment swap (this session only)</span>
                      <select
                        value=""
                        disabled={saving || syncing || pending !== null}
                        onChange={(event) => {
                          if (event.target.value) void handleSwapExercise(event.target.value);
                        }}
                        className="h-10 rounded-control border border-control-border bg-raised px-2.5 text-caption text-primary"
                      >
                        <option value="">Keep {currentExercise.exerciseName}</option>
                        {swapOptions.map((option) => (
                          <option key={option} value={option}>
                            Swap to: {option}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {!currentIsFlow ? (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={saving || syncing || pending !== null || currentExercise.sets >= 50}
                        onClick={handleAddExtraSet}
                      >
                        <Plus className="size-3.5" />
                        Add extra set
                      </Button>
                    ) : null}

                    {currentExercise.skippedReason ? (
                      <Button type="button" variant="secondary" size="sm" onClick={() => handleToggleSkip()}>
                        Unskip movement
                      </Button>
                    ) : (
                      <label className="inline-flex items-center gap-1.5 text-secondary">
                        <SkipForward className="size-3.5 text-tertiary" aria-hidden />
                        <select
                          aria-label="Skip exercise with reason"
                          value=""
                          disabled={saving || syncing || pending !== null}
                          onChange={(event) => {
                            if (event.target.value) handleToggleSkip(event.target.value as SkipReasonCode);
                          }}
                          className="h-9 rounded-control border border-control-border bg-raised px-2 text-caption text-primary"
                        >
                          <option value="">Skip movement…</option>
                          {(Object.entries(SKIP_REASON_LABELS) as Array<[SkipReasonCode, string]>).map(([code, label]) => (
                            <option key={code} value={code}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                </div>
              ) : null}

              <div className="mt-4 flex items-center gap-2 border-t border-rule pt-3">
                <Button
                  type="button"
                  variant="ghost"
                  aria-label="Previous exercise"
                  className="min-h-12 min-w-12 px-2"
                  disabled={currentIndex <= 0 || saving || syncing || pending !== null}
                  onClick={() => selectExercise(loggableExercises[currentIndex - 1])}
                >
                  <ChevronLeft className="size-4" />
                </Button>
                <label className="min-w-0 flex-1" htmlFor="session-exercise-jump">
                  <span className="sr-only">Jump to exercise</span>
                  <select
                    id="session-exercise-jump"
                    className="h-12 w-full min-w-0 truncate rounded-control border border-control-border bg-raised px-3 text-row text-primary"
                    value={currentExercise.exerciseName}
                    disabled={saving || syncing || pending !== null}
                    onChange={(event) => {
                      const exercise = loggableExercises.find((item) => item.exerciseName === event.target.value);
                      if (exercise) selectExercise(exercise);
                    }}
                  >
                    {loggableExercises.map((exercise, index) => (
                      <option key={exercise.id || exercise.exerciseName} value={exercise.exerciseName}>
                        {index + 1}. {exercise.exerciseName} ·{" "}
                        {exercise.skippedReason
                          ? "Skipped"
                          : `${loggedSets.filter((set) => set.exerciseName === exercise.exerciseName).length}/${exercise.sets} logged`}
                      </option>
                    ))}
                  </select>
                </label>
                <Button
                  type="button"
                  variant="ghost"
                  aria-label="Next exercise"
                  className="min-h-12 min-w-12 px-2"
                  disabled={currentIndex >= loggableExercises.length - 1 || saving || syncing || pending !== null}
                  onClick={() => selectExercise(loggableExercises[currentIndex + 1])}
                >
                  <ChevronRight className="size-4" />
                </Button>
              </div>
            </FocusedSetPanel>
          ) : (
            <p className="text-body text-secondary">There are no working sets in this session.</p>
          )}
        </section>

        <section aria-label="Session exercises" id="session-exercises" className="min-w-0 scroll-mt-44 sm:scroll-mt-8">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold tracking-tight text-primary">Session exercises</h2>
            <a className="inline-flex min-h-11 items-center text-row font-medium text-accent hover:underline xl:hidden" href="#current-set">Back to set ↑</a>
          </div>
          {loggedSets.length > 0 ? (
            <p className="mb-2 text-caption text-secondary">Tap a logged set to edit it without leaving your current set.</p>
          ) : null}
          {loggableExercises.map((exercise, index) => {
            const exLogged = loggedSets.filter((set) => set.exerciseName === exercise.exerciseName);
            const exIdentity = previousPerformanceIdentity(exercise.exerciseName);
            const exPrev = previousSets.filter((s) => previousPerformanceIdentity(s.exerciseName) === exIdentity);
            return (
              <ExerciseCard
                key={exercise.id || exercise.exerciseName}
                exercise={exercise}
                index={index}
                loggedSets={exLogged}
                selectedSet={target?.exerciseName === exercise.exerciseName ? target.setNumber : null}
                draftSetNumbers={allPossibleTargets
                  .filter(
                    (candidate) =>
                      candidate.exerciseName === exercise.exerciseName &&
                      unsavedKeys.includes(workoutDraftKey(sessionId, candidate.exerciseName, candidate.setNumber))
                  )
                  .map((candidate) => candidate.setNumber)}
                queuedSetNumbers={queued.filter((set) => set.exerciseName === exercise.exerciseName).map((set) => set.setNumber)}
                progressionHit={hasProgressionHitAgainstPrevious(exLogged, exPrev)}
                deferred={deferredExercises.includes(exercise.exerciseName)}
                setupNote={getExerciseSetupNoteFromRaw(setupNotesRaw, exercise.exerciseName)}
                disabled={saving || syncing || pending !== null}
                onSelect={(setNumber) => {
                  const saved = exLogged.find((set) => set.setNumber === setNumber);
                  if (saved) openCorrection(saved);
                  else selectExercise(exercise, setNumber);
                }}
              />
            );
          })}
        </section>
      </div>

      <Section>
        {complete && !unsavedKeys.length ? (
          <p className="mb-4 flex items-center gap-2 text-body font-medium text-accent">
            <CheckCircle2 className="size-5" />
            {localSets.length ? `All planned ${entryLabel} recorded on this device` : `All planned ${entryLabel} saved`}
          </p>
        ) : null}
        {sessionError ? (
          <div role="alert">
            <Notice className="mb-4">{sessionError}</Notice>
          </div>
        ) : null}
        <div className="flex flex-wrap gap-3">
          <Button
            type="button"
            className="min-h-12 w-full sm:w-auto"
            onClick={handleComplete}
            disabled={pending !== null || saving || syncing || draftKeys.length > 0 || offlineMode || !online}
          >
            {pending === "complete" ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
            Finish session
          </Button>
          {!offlineMode ? (
            <Button
              type="button"
              variant="secondary"
              className="min-h-12"
              onClick={handleDiscard}
              disabled={pending !== null || saving || syncing || !online}
            >
              {pending === "discard" ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
              {isStale ? "Discard old session" : "Discard session"}
            </Button>
          ) : null}
        </div>
        {queued.length || offlineMode || !online ? (
          <p className="mt-3 text-caption text-secondary">Reconnect to sync your sets and finish this workout.</p>
        ) : draftKeys.length ? (
          <p className="mt-3 text-caption text-secondary">Save your draft sets before finishing. They remain available when you return.</p>
        ) : null}
      </Section>

      <Section>
        <details>
          <summary className="flex min-h-12 cursor-pointer items-center text-body font-medium focus-visible:outline-2 focus-visible:outline-accent">
            Session preparation
          </summary>
          {exercises.some((exercise) => isBackPainGatedExercise(exercise.exerciseName)) ? (
            <Notice tone="accent" className="my-4">
              {LOWER_B_BACK_PAIN_READINESS_NOTE}
            </Notice>
          ) : null}
          <SessionPrepStrip note="Use controlled ramp-up sets before your working sets." />
        </details>
      </Section>

      <aside
        aria-label="Mobile session action bar"
        data-rest={mobileRestRemaining > 0 && activeRestState ? "running" : undefined}
        className={cn("fixed inset-x-0 bottom-0 z-30 border-t border-rule bg-raised px-3 pt-2 xl:hidden", !offlineMode && "md:left-rail")}
        style={{ paddingBottom: "max(0.5rem, env(safe-area-inset-bottom))" }}
      >
        {mobileRestRemaining > 0 && activeRestState ? (
          <div className="mb-1.5 flex items-center justify-between gap-2 border-b border-rule pb-1.5 text-caption">
            <span className="inline-flex items-center gap-1.5 font-medium text-primary">
              <Timer className="size-3.5 text-accent" aria-hidden />
              <span>Rest</span>
              <span className="num font-semibold text-accent">
                {Math.floor(mobileRestRemaining / 60)}:{String(mobileRestRemaining % 60).padStart(2, "0")}
              </span>
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="min-h-11 px-2.5 text-caption"
                onClick={() => {
                  const nextDeadline = (activeRestState.deadline ?? Date.now()) + 15_000;
                  writeWorkoutStorage(restKey, JSON.stringify({ duration: activeRestState.duration, deadline: nextDeadline }));
                  setRestNow(Date.now());
                }}
              >
                +15s
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-11 px-2.5 text-caption"
                onClick={() => {
                  writeWorkoutStorage(restKey, JSON.stringify({ duration: activeRestState.duration, deadline: null }));
                  setRestNow(Date.now());
                }}
              >
                Skip rest
              </Button>
            </div>
          </div>
        ) : null}

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="secondary"
              size="icon-sm"
              aria-label="Previous exercise in session bar"
              className="size-12"
              disabled={currentIndex <= 0 || saving || syncing || pending !== null}
              onClick={() => selectExercise(loggableExercises[currentIndex - 1])}
            >
              <ChevronLeft className="size-4" />
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="icon-sm"
              aria-label="Next exercise in session bar"
              className="size-12"
              disabled={currentIndex >= loggableExercises.length - 1 || saving || syncing || pending !== null}
              onClick={() => selectExercise(loggableExercises[currentIndex + 1])}
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>

          <div className="min-w-0 flex-1 text-center text-caption">
            {lastLogged ? (
              <button type="button" aria-haspopup="dialog" disabled={controlsBusy}
                onClick={() => openCorrection(lastLogged)}
                className="flex min-h-12 w-full flex-col items-center justify-center rounded-control text-primary hover:bg-sunken focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60">
                <span className="inline-flex items-center gap-1 font-semibold">
                  <Pencil className="size-3.5 text-accent" aria-hidden /> Edit last
                </span>
                <span className="tabular-nums text-secondary">
                  {effectiveSavedCount}/{effectiveTargets.length} {entryLabel}{optionalSavedCount ? ` (+${optionalSavedCount})` : ""}
                </span>
              </button>
            ) : (
              <span className="tabular-nums text-secondary">
                {effectiveSavedCount}/{effectiveTargets.length} {entryLabel}
              </span>
            )}
          </div>

          <Button
            type="button"
            variant={complete ? "primary" : "secondary"}
            className="min-h-12 px-3.5 text-caption"
            disabled={pending !== null || saving || syncing || draftKeys.length > 0 || offlineMode || !online}
            onClick={handleComplete}
          >
            {pending === "complete" ? <Loader2 className="size-3.5 animate-spin" /> : <CheckCircle2 className="size-3.5" />}
            Finish
          </Button>
        </div>
      </aside>

      {editing && editedExercise ? (
        <Dialog open onOpenChange={(open) => { if (!open && !saveInFlight.current) setEditing(null); }}>
          <DialogContent
            showCloseButton={!saving}
            className="gap-3 p-4 sm:p-6"
            onOpenAutoFocus={(event) => {
              // Keep the phone keyboard closed until a field is chosen.
              event.preventDefault();
              (event.currentTarget as HTMLElement)?.focus();
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              editOpener.current?.focus?.({ preventScroll: true });
            }}
          >
            <div className="min-w-0 pr-10">
              <div className="mb-1 flex flex-wrap items-center gap-x-3 text-caption font-medium text-accent">
                <span>{isContinuousTrainingExercise(editing.exerciseName) ? "Edit flow" : `Edit set ${editing.setNumber}`}</span>
                {mobileRestRemaining > 0 ? (
                  <span role="timer" className="inline-flex items-center gap-1 tabular-nums text-secondary">
                    <Timer className="size-3.5" aria-hidden /> Rest {Math.floor(mobileRestRemaining / 60)}:{String(mobileRestRemaining % 60).padStart(2, "0")}
                  </span>
                ) : null}
              </div>
              <DialogTitle className="text-xl font-semibold">{editing.exerciseName}</DialogTitle>
              <DialogDescription className="mt-1 text-caption">
                {formatLoggedSet(editing)} · {localSets.some((item) => item.exerciseName === editing.exerciseName && item.setNumber === editing.setNumber) ? "On this device" : "Saved"}
              </DialogDescription>
            </div>
            <SetInput
              sessionId={sessionId}
              planExerciseId={editedExercise.swappedFrom ? null : editedExercise.id || null}
              exerciseName={editing.exerciseName}
              setNumber={editing.setNumber}
              isFinisher={editedExercise.exerciseType === "FINISHER"}
              timed={editing.duration != null || isTimedTrainingExercise(editedExercise)}
              isMainLift={isMainStrengthLift(editedExercise)}
              logged={editing}
              previous={null}
              showPrevious={false}
              offlineLogging={offlineLogging}
              offlineMode={offlineMode}
              onCancelEdit={() => setEditing(null)}
              onPendingChange={(busy) => {
                saveInFlight.current = busy;
                setSaving(busy);
              }}
              onMissing={() => removeLocalSet(editing)}
              onSaved={(_, values, cleared = true, queuedLocally = false) => {
                const { exerciseName, setNumber } = editing;
                if (!queuedLocally) {
                  setLoggedSets((sets) => upsertWorkoutSet(sets, { exerciseName, setNumber, ...values }));
                }
                if (!cleared) {
                  setEditing({ exerciseName, setNumber, ...values });
                  return;
                }
                setEditing(null);
                setSessionError(null);
                const name = isContinuousTrainingExercise(exerciseName) ? "Flow" : `Set ${setNumber}`;
                toast.success(`${name} updated${queuedLocally ? " on this device" : ""}`, { id: `set-${sessionId}` });
              }}
            />
          </DialogContent>
        </Dialog>
      ) : null}

      {completionSummary ? (
        <SessionCompleteModal
          open
          sessionId={sessionId}
          summary={completionSummary}
          onReturnDashboard={() => {
            setCompletionSummary(null);
            router.push("/");
            router.refresh();
          }}
          onViewHistory={() => {
            setCompletionSummary(null);
            router.push(offlineLogging ? `/workout/history/${sessionId}#check-in` : "/workout/history");
            router.refresh();
          }}
        />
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
    </div>
  );
}

function FocusedSetPanel({ children }: { children: React.ReactNode }) {
  return <div className="min-w-0">{children}</div>;
}

function getPairedExercises(exercises: PlanExercise[], exercise: PlanExercise) {
  if (!exercise.supersetGroup) return [];
  const group = exercises.filter((candidate) => candidate.supersetGroup === exercise.supersetGroup);
  return group.length > 1 ? group : [];
}

function buildSessionTargets(exercises: PlanExercise[]): Target[] {
  const targets: Target[] = [];
  const visited = new Set<string>();
  for (const exercise of exercises) {
    if (visited.has(exercise.exerciseName)) continue;
    const paired = getPairedExercises(exercises, exercise);
    const block = paired.length ? paired : [exercise];
    const setCount = (candidate: PlanExercise) => (candidate.exerciseType === "FINISHER" ? 1 : candidate.sets);
    for (let setNumber = 1; setNumber <= Math.max(...block.map(setCount)); setNumber++) {
      for (const candidate of block) {
        if (setNumber <= setCount(candidate)) targets.push({ exerciseName: candidate.exerciseName, setNumber });
      }
    }
    block.forEach((candidate) => visited.add(candidate.exerciseName));
  }
  return targets;
}

function getProgrammedRestSeconds(exercises: PlanExercise[], exercise: PlanExercise) {
  if (!exercise.supersetGroup) return exercise.restSeconds ?? 90;
  return exercises.filter((candidate) => candidate.supersetGroup === exercise.supersetGroup).at(-1)?.restSeconds ?? exercise.restSeconds ?? 90;
}

function formatSessionDate(dateString: string) {
  return new Date(`${dateString}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}
