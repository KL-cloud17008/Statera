export type SkipReasonCode = "equipment_busy" | "short_on_time" | "pain_gate" | "fatigue";

export type SessionExerciseSwap = {
  originalExerciseName: string;
  swappedExerciseName: string;
  swappedAt: string;
};

export type SessionSkippedExercise = {
  exerciseName: string;
  reason: SkipReasonCode;
  skippedAt: string;
};

export const SKIP_REASON_LABELS: Record<SkipReasonCode, string> = {
  equipment_busy: "Equipment busy",
  short_on_time: "Short on time",
  pain_gate: "Pain 3/10+",
  fatigue: "Recovery / fatigue",
};

const EQUIPMENT_SWAP_GROUPS: ReadonlyArray<ReadonlyArray<string>> = [
  [
    "Abdominal Crunch Machine / Plate-Weighted Decline Bench Crunch",
    "Abdominal Crunch Machine",
    "Plate-Weighted Decline Bench Crunch",
  ],
  [
    "A1 Machine Chest Press",
    "A1 Incline Machine Chest Press",
    "High-to-Low Cable Chest Press",
  ],
  [
    "Chest-Supported T-Bar Row",
    "A2 Seated Chest-Supported Machine Row",
    "Seated Cable Row",
  ],
  [
    "Wide-Grip Lat Pulldown",
    "Neutral-Grip Lat Pulldown",
    "B2 Close-Grip Lat Pulldown",
  ],
  [
    "A2 Reverse Pec Deck / Seated Machine Reverse Fly",
    "D2 Reverse Pec Deck / Seated Machine Reverse Fly",
    "Reverse Cable Crossover",
  ],
  [
    "Seated Calf Raise",
    "Seated Straight-Leg Calf Machine",
    "Leg Press Calf Press",
  ],
  [
    "E1 Seated Leg Curl — Working Sets",
    "C2 Seated Leg Curl",
    "Lying Leg Curl",
  ],
  [
    "Machine Glute Kickback",
    "Hip Thrust Machine",
    "Cable Glute Kickback",
    "Machine Hip Thrust",
  ],
  [
    "C1 Overhead Cable Triceps Extension",
    "Triceps Pressdown",
    "Triceps Pressdown, bar",
  ],
  [
    "C3 Face-Away Bayesian Cable Curl",
    "E1 Seated Machine Preacher Curl",
    "Cable Curl",
  ],
  [
    "Reverse EZ-Bar Curl",
    "Hammer Curl (Rope or Dumbbell)",
    "Hammer Curl",
  ],
  [
    "Captain's Chair / Hanging Leg Raise",
    "Hanging Knee Raise",
  ],
  [
    "Rotary Torso Machine",
    "Abdominal Crunch Machine",
  ],
  [
    "C1 Pendulum Squat / Goblet Squat",
    "B3 Pendulum Squat / Goblet Squat",
    "Pendulum Squat",
    "Goblet Squat",
    "Hack Squat",
    "Leg Press",
    "Heels-Elevated Dumbbell Squat",
  ],
];

export function getEquipmentSubstitutions(exerciseName: string): string[] {
  const trimmed = exerciseName.trim();
  const normalized = trimmed.replace(/^[A-Z]\d+\s+/, "").toLowerCase();
  const candidates = new Set<string>();

  for (const group of EQUIPMENT_SWAP_GROUPS) {
    const matchesGroup = group.some(
      (item) => item === trimmed || item.replace(/^[A-Z]\d+\s+/, "").toLowerCase() === normalized
    );
    if (matchesGroup) {
      for (const option of group) {
        if (option !== trimmed) candidates.add(option);
      }
    }
  }

  return [...candidates];
}

export function sessionFlexibilityStorageKey(sessionId: string) {
  return `athanor:session-flex:v1:${encodeURIComponent(sessionId)}`;
}

export type LocalSessionFlexibilityState = {
  swaps: SessionExerciseSwap[];
  skipped: SessionSkippedExercise[];
  extraSets: Record<string, number>;
};

export function parseLocalSessionFlexibility(raw: string | null): LocalSessionFlexibilityState {
  if (!raw) return { swaps: [], skipped: [], extraSets: {} };
  try {
    const parsed = JSON.parse(raw) as Partial<LocalSessionFlexibilityState>;
    return {
      swaps: Array.isArray(parsed.swaps) ? parsed.swaps.filter((s) => s && typeof s.originalExerciseName === "string" && typeof s.swappedExerciseName === "string") : [],
      skipped: Array.isArray(parsed.skipped) ? parsed.skipped.filter((s) => s && typeof s.exerciseName === "string" && s.reason in SKIP_REASON_LABELS) : [],
      extraSets: parsed.extraSets && typeof parsed.extraSets === "object" ? parsed.extraSets : {},
    };
  } catch {
    return { swaps: [], skipped: [], extraSets: {} };
  }
}

export function applySessionFlexibilityToExercises<
  T extends {
    id: string;
    exerciseName: string;
    sets: number;
    reps: string;
    tempo: string | null;
    restSeconds: number | null;
    targetRPE: string | null;
    cues: string | null;
    supersetGroup: string | null;
    exerciseType: string;
  },
>(
  exercises: T[],
  flexibility: LocalSessionFlexibilityState,
  savedSets: Array<{ exerciseName: string; setNumber: number }>
): Array<T & { swappedFrom?: string; skippedReason?: SkipReasonCode }> {
  const swapByOriginal = new Map(flexibility.swaps.map((s) => [s.originalExerciseName, s.swappedExerciseName]));
  const skipByExercise = new Map(flexibility.skipped.map((s) => [s.exerciseName, s.reason]));

  return exercises.map((exercise) => {
    const swappedName = swapByOriginal.get(exercise.exerciseName);
    const originalHasSavedSets = savedSets.some((s) => s.exerciseName === exercise.exerciseName);
    // Only rename the planned slot in-place when no sets were saved under the original name;
    // if sets were already saved under the original name, keep original sets intact and add swapped name cleanly.
    const activeName = swappedName && !originalHasSavedSets ? swappedName : exercise.exerciseName;
    const extra = flexibility.extraSets[activeName] ?? flexibility.extraSets[exercise.exerciseName] ?? 0;
    const skippedReason = skipByExercise.get(activeName) ?? skipByExercise.get(exercise.exerciseName);

    return {
      ...exercise,
      exerciseName: activeName,
      sets: Math.max(1, Math.min(50, exercise.sets + extra)),
      ...(swappedName && !originalHasSavedSets ? { swappedFrom: exercise.exerciseName } : {}),
      ...(skippedReason ? { skippedReason } : {}),
    };
  });
}
