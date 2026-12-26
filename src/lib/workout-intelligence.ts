import { isContinuousTrainingExercise, isTimedTrainingExercise } from "@/lib/training-session";

export type ParsedRepRange = {
  min: number;
  max: number;
  timed: boolean;
  unitLabel: string;
};

export type SetDeltaBadge = {
  label: string;
  tone: "positive" | "neutral" | "lower";
};

export type HistoricalSessionSets = {
  date: string;
  sets: Array<{
    setNumber: number;
    weightUsed: number | null;
    repsCompleted: number | null;
    duration?: number | null;
    actualRPE?: number | null;
    notes?: string | null;
  }>;
};

export type ProgressionSuggestion = {
  kind: "increase_load" | "add_reps" | "steady_timed" | "hold_pain" | "limit_load";
  headline: string;
  rationale: string;
  targetWeightKg: number | null;
  targetReps: number | null;
  targetDurationSeconds: number | null;
  canApply: boolean;
};

export type WarmupRampStep = {
  step: number;
  percent: number;
  weightKg: number;
  reps: string;
  rpe: string;
  platesPerSide20kgBar: number[];
  platesPerSideSled: number[];
};

const STANDARD_KG_PLATES = [25, 20, 15, 10, 5, 2.5, 1.25] as const;

export function parseRepRange(reps: string | null | undefined): ParsedRepRange | null {
  const normalized = reps?.trim() ?? "";
  if (!normalized) return null;
  const secMatch = /^(\d+)(?:\s*[–-]\s*(\d+))?\s*sec$/i.exec(normalized);
  if (secMatch) {
    const min = Number(secMatch[1]);
    const max = secMatch[2] ? Number(secMatch[2]) : min;
    return { min, max, timed: true, unitLabel: "s" };
  }
  const rangeMatch = /^(\d+)(?:\s*[–-]\s*(\d+))?(?:\s+(.+))?$/.exec(normalized);
  if (!rangeMatch) return null;
  const min = Number(rangeMatch[1]);
  const max = rangeMatch[2] ? Number(rangeMatch[2]) : min;
  if (!Number.isFinite(min) || !Number.isFinite(max) || min <= 0 || max < min) return null;
  return {
    min,
    max,
    timed: false,
    unitLabel: rangeMatch[3]?.trim() || "reps",
  };
}

export function parseTargetRpeCeiling(targetRPE: string | null | undefined): number {
  if (!targetRPE) return 8;
  const matches = Array.from(targetRPE.matchAll(/\d+(?:\.\d+)?/g), (m) => Number(m[0]));
  if (matches.length === 0) return 8;
  return Math.max(...matches);
}

/**
 * Epley 1RM estimate for strength/hypertrophy sets (1–15 reps, positive load).
 * Returns null for bodyweight/zero-load, timed sets, or high-rep endurance sets.
 */
export function estimateOneRepMax(weightKg: number | null | undefined, reps: number | null | undefined): number | null {
  if (weightKg == null || reps == null || weightKg <= 0 || reps < 1 || reps > 15) {
    return null;
  }
  if (reps === 1) return Math.round(weightKg * 10) / 10;
  return Math.round(weightKg * (1 + reps / 30) * 10) / 10;
}

export function isMainStrengthLift(exercise: { exerciseName: string; reps?: string | null }): boolean {
  const parsed = parseRepRange(exercise.reps);
  if (parsed && !parsed.timed && parsed.max <= 6) return true;
  return /chest press|pendulum squat|t-bar row|wide-grip lat pulldown/i.test(exercise.exerciseName);
}

export function computeSetDelta(
  current: { weight: string; reps: string; duration?: string },
  previous: { weightUsed: number | null; repsCompleted: number | null; duration?: number | null } | null,
  timed = false
): SetDeltaBadge | null {
  if (!previous) return null;
  const parseNum = (raw: string | undefined) => {
    const trimmed = raw?.trim() ?? "";
    if (!trimmed || !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(trimmed)) return null;
    const val = Number(trimmed);
    return Number.isFinite(val) ? val : null;
  };

  const currWeight = parseNum(current.weight);
  const currCount = timed ? parseNum(current.duration) : parseNum(current.reps);
  const prevWeight = previous.weightUsed;
  const prevCount = timed ? (previous.duration ?? null) : previous.repsCompleted;

  if (currWeight === null && currCount === null) return null;

  const weightDiff = currWeight !== null && prevWeight !== null ? Math.round((currWeight - prevWeight) * 100) / 100 : null;
  const countDiff = currCount !== null && prevCount !== null ? Math.round(currCount - prevCount) : null;

  if ((weightDiff === null || weightDiff === 0) && (countDiff === null || countDiff === 0)) {
    if ((currWeight !== null && prevWeight !== null) || (currCount !== null && prevCount !== null)) {
      return { label: "Matches previous", tone: "neutral" };
    }
    return null;
  }

  const parts: string[] = [];
  if (weightDiff !== null && weightDiff !== 0) {
    parts.push(`${weightDiff > 0 ? "+" : ""}${weightDiff} kg`);
  }
  if (countDiff !== null && countDiff !== 0) {
    const unit = timed ? "s" : Math.abs(countDiff) === 1 ? " rep" : " reps";
    parts.push(`${countDiff > 0 ? "+" : ""}${countDiff}${unit}`);
  }
  if (!parts.length) return null;

  const isPositive =
    (weightDiff !== null && weightDiff > 0 && (countDiff === null || countDiff >= -2)) ||
    ((weightDiff === null || weightDiff === 0) && countDiff !== null && countDiff > 0);
  const isLower =
    (weightDiff !== null && weightDiff < 0) ||
    ((weightDiff === null || weightDiff === 0) && countDiff !== null && countDiff < 0);

  return {
    label: parts.join(" · "),
    tone: isPositive ? "positive" : isLower ? "lower" : "neutral",
  };
}

function chooseLoadIncrementKg(exerciseName: string, currentWeightKg: number): number {
  if (/lateral raise|curl|pressdown|triceps|fly|pec deck|kickback/i.test(exerciseName) || currentWeightKg < 25) {
    return 1.25;
  }
  return 2.5;
}

export function computeDoubleProgressionSuggestion({
  exercise,
  lastSession,
  loadCeilingKg,
  painFlagActive = false,
}: {
  exercise: {
    exerciseName: string;
    sets: number;
    reps?: string | null;
    targetRPE?: string | null;
    exerciseType?: string | null;
  };
  lastSession: HistoricalSessionSets | null;
  loadCeilingKg?: number;
  painFlagActive?: boolean;
}): ProgressionSuggestion | null {
  if (painFlagActive) {
    return {
      kind: "hold_pain",
      headline: "Pain threshold active — prioritize comfort",
      rationale: "Pain check-in is 3/10 or higher. Skip this movement if gated or keep load and range conservative.",
      targetWeightKg: null,
      targetReps: null,
      targetDurationSeconds: null,
      canApply: false,
    };
  }

  if (!lastSession || lastSession.sets.length === 0) {
    return null;
  }

  if (isContinuousTrainingExercise(exercise.exerciseName)) {
    const prev = lastSession.sets[0];
    return {
      kind: "steady_timed",
      headline: `Steady flow · ${prev.weightUsed ?? 8} kg bell`,
      rationale: "Move at a controlled, unhurried pace and finish while your posture and breathing stay steady.",
      targetWeightKg: prev.weightUsed ?? null,
      targetReps: null,
      targetDurationSeconds: prev.duration ?? null,
      canApply: prev.weightUsed != null || prev.duration != null,
    };
  }

  const timed = isTimedTrainingExercise(exercise);
  const repRange = parseRepRange(exercise.reps);
  const rpeCeiling = parseTargetRpeCeiling(exercise.targetRPE);

  if (timed) {
    const validSets = lastSession.sets.filter((s) => (s.duration ?? 0) > 0);
    if (!validSets.length) return null;
    const refWeight = validSets[0].weightUsed ?? 0;
    const targetSec = repRange?.max ?? 60;
    const completedAllRounds =
      validSets.length >= exercise.sets &&
      validSets.every((s) => (s.duration ?? 0) >= targetSec && (s.actualRPE == null || s.actualRPE <= rpeCeiling));

    if (completedAllRounds && refWeight > 0) {
      const nextWeight = Math.round((refWeight + 2) * 100) / 100;
      return {
        kind: "increase_load",
        headline: `Try ${nextWeight} kg × ${targetSec}s`,
        rationale: `Completed all ${exercise.sets} rounds of ${targetSec}s within RPE ${rpeCeiling} last session (${lastSession.date}).`,
        targetWeightKg: nextWeight,
        targetReps: null,
        targetDurationSeconds: targetSec,
        canApply: true,
      };
    }
    return {
      kind: "steady_timed",
      headline: `Hold ${refWeight} kg × ${targetSec}s`,
      rationale: `Build toward ${exercise.sets} steady ${targetSec}s rounds with normal gait before adding load.`,
      targetWeightKg: refWeight,
      targetReps: null,
      targetDurationSeconds: targetSec,
      canApply: true,
    };
  }

  const workingSets = lastSession.sets.filter((s) => s.repsCompleted != null);
  if (!workingSets.length || !repRange) return null;

  const topWeight = Math.max(...workingSets.map((s) => s.weightUsed ?? 0));
  const setsAtTopWeight = workingSets.filter((s) => (s.weightUsed ?? 0) === topWeight);
  const minReps = Math.min(...setsAtTopWeight.map((s) => s.repsCompleted ?? 0));
  const allSetsCompleted = workingSets.length >= exercise.sets;
  const allHitTopOfRange =
    allSetsCompleted &&
    workingSets.every(
      (s) =>
        (s.weightUsed ?? 0) >= topWeight &&
        (s.repsCompleted ?? 0) >= repRange.max &&
        (s.actualRPE == null || s.actualRPE <= rpeCeiling)
    );

  const increase = allHitTopOfRange && topWeight > 0;
  const increment = increase ? chooseLoadIncrementKg(exercise.exerciseName, topWeight) : 0;
  const nextWeight = Math.round((topWeight + increment) * 100) / 100;
  if (loadCeilingKg != null && nextWeight > loadCeilingKg) {
    const targetWeightKg = Math.min(topWeight, loadCeilingKg);
    return {
      kind: "limit_load",
      headline: `Up to ${targetWeightKg} kg · start at ${repRange.min} reps`,
      rationale: `Keep this session at RPE ${rpeCeiling} or lower. Use less weight if needed for recovery.`,
      targetWeightKg,
      targetReps: repRange.min,
      targetDurationSeconds: null,
      canApply: true,
    };
  }
  if (increase) {
    return {
      kind: "increase_load",
      headline: `Add +${increment} kg → ${nextWeight} kg × ${repRange.min}`,
      rationale: `All ${exercise.sets} sets reached ${repRange.max} reps within RPE ${rpeCeiling} on ${lastSession.date}. Step up load and build from ${repRange.min} clean reps.`,
      targetWeightKg: nextWeight,
      targetReps: repRange.min,
      targetDurationSeconds: null,
      canApply: true,
    };
  }

  const nextRepTarget = Math.min(repRange.max, Math.max(repRange.min, minReps + 1));
  return {
    kind: "add_reps",
    headline: `Hold ${topWeight} kg · aim for ${nextRepTarget} reps`,
    rationale: `Add clean reps before load (logged ${setsAtTopWeight.map((s) => s.repsCompleted).join("/")} at ${topWeight} kg on ${lastSession.date}; top of range is ${repRange.max}).`,
    targetWeightKg: topWeight,
    targetReps: nextRepTarget,
    targetDurationSeconds: null,
    canApply: true,
  };
}

export function calculatePlatesPerSide(totalWeightKg: number, tareKg = 20): number[] {
  const loadable = totalWeightKg - tareKg;
  if (!Number.isFinite(loadable) || loadable <= 0) return [];
  let perSide = Math.round((loadable / 2) * 100) / 100;
  const plates: number[] = [];
  for (const plate of STANDARD_KG_PLATES) {
    while (perSide >= plate - 0.001) {
      plates.push(plate);
      perSide = Math.round((perSide - plate) * 100) / 100;
    }
  }
  return plates;
}

function roundToIncrement(weightKg: number, step = 2.5): number {
  if (weightKg <= 0) return 0;
  return Math.max(step, Math.round(weightKg / step) * step);
}

export function computeWarmupRampAndPlates(workingWeightKg: number): {
  workingPlates20kgBar: number[];
  workingPlatesSled: number[];
  ramp: WarmupRampStep[];
} | null {
  if (!Number.isFinite(workingWeightKg) || workingWeightKg < 10) return null;
  const specs = [
    { step: 1, percent: 50, reps: "8", rpe: "3–4" },
    { step: 2, percent: 70, reps: "5", rpe: "4–5" },
    { step: 3, percent: 85, reps: "2–3", rpe: "5" },
  ];
  return {
    workingPlates20kgBar: calculatePlatesPerSide(workingWeightKg, 20),
    workingPlatesSled: calculatePlatesPerSide(workingWeightKg, 0),
    ramp: specs.map(({ step, percent, reps, rpe }) => {
      const weightKg = roundToIncrement((workingWeightKg * percent) / 100, 2.5);
      return {
        step,
        percent,
        weightKg,
        reps,
        rpe,
        platesPerSide20kgBar: calculatePlatesPerSide(weightKg, 20),
        platesPerSideSled: calculatePlatesPerSide(weightKg, 0),
      };
    }),
  };
}

/**
 * Chooses a practical one-tap stepper increment:
 * - 1 kg for cables, isolation/accessory movements, kettlebells, or lighter loads (< 30 kg on non-main lifts)
 * - 2.5 kg for main compound lifts and heavier machine stacks/plates
 */
export function getWeightStepperIncrement(
  exerciseName: string,
  isMainLift = false,
  currentWeightKg?: number | null
): number {
  const lower = exerciseName.toLowerCase();
  if (
    /lateral raise|curl|triceps|pressdown|extension|fly|rear delt|face pull|calf|rotary|crunch|leg raise|captain|kettlebell|goblet|walk|carry|halo/i.test(
      lower
    ) &&
    !/back extension|pendulum squat/i.test(lower)
  ) {
    return 1;
  }
  if (!isMainLift && currentWeightKg != null && currentWeightKg > 0 && currentWeightKg < 30) {
    return 1;
  }
  return 2.5;
}

export function stepNumericFieldValue(
  raw: string,
  delta: number,
  options: { min?: number; max?: number; integer?: boolean; fallbackBase?: number | null } = {}
): string {
  const { min = 0, max = 1500, integer = false, fallbackBase = null } = options;
  const trimmed = raw.trim();
  const parsed = trimmed === "" ? NaN : Number(trimmed);
  const base = Number.isFinite(parsed)
    ? parsed
    : fallbackBase != null && Number.isFinite(fallbackBase)
      ? fallbackBase
      : 0;
  let next = base + delta;
  if (integer) {
    next = Math.round(next);
  } else {
    next = Math.round(next * 100) / 100;
  }
  const clamped = Math.min(max, Math.max(min, next));
  return String(clamped);
}

/**
 * Returns true if any logged set for an exercise in the active session beats
 * the previous session's best weight, reps at top weight, duration, or estimated 1RM.
 */
export function hasProgressionHitAgainstPrevious(
  loggedSets: Array<{ setNumber: number; weightUsed: number | null; repsCompleted: number | null; duration?: number | null }>,
  previousSets: Array<{ setNumber: number; weightUsed: number | null; repsCompleted: number | null; duration?: number | null }>
): boolean {
  if (!loggedSets.length || !previousSets.length) return false;

  for (const set of loggedSets) {
    const matchedPrev = previousSets.find((p) => p.setNumber === set.setNumber) ?? previousSets[0];
    if (!matchedPrev) continue;

    if (set.duration != null || matchedPrev.duration != null) {
      const w = set.weightUsed ?? 0;
      const pw = matchedPrev.weightUsed ?? 0;
      const d = set.duration ?? 0;
      const pd = matchedPrev.duration ?? 0;
      if (d > 0 && (w > pw || (w === pw && d > pd))) return true;
      continue;
    }

    const w = set.weightUsed ?? 0;
    const pw = matchedPrev.weightUsed ?? 0;
    const r = set.repsCompleted ?? 0;
    const pr = matchedPrev.repsCompleted ?? 0;
    if (r <= 0) continue;

    if (w > pw && r >= Math.max(1, pr - 2)) return true;
    if (w === pw && r > pr && w > 0) return true;

    const e1rm = estimateOneRepMax(set.weightUsed, set.repsCompleted);
    const prevE1rm = estimateOneRepMax(matchedPrev.weightUsed, matchedPrev.repsCompleted);
    if (e1rm != null && prevE1rm != null && e1rm > prevE1rm) return true;
  }

  return false;
}
