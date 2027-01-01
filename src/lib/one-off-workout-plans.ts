import {
  FRIDAY_TRICEPS_EXERCISE,
  type DefaultPlanExercise,
  type DefaultWorkoutDay,
} from "@/lib/default-workout-plan";
import { KETTLEBELL_FLOWS } from "@/lib/training-session";

export const SATURDAY_DEC_5_2026_DATE = "2026-12-05";
export const SATURDAY_DEC_5_2026_PLAN_ID = "one-off-plan:2026-12-05";
export const SATURDAY_DEC_5_2026_SESSION_NAME =
  "Saturday catch-up — Missed week sets & carries (5 Dec)";

function catchUpExercise(
  exerciseName: string,
  sets: number,
  reps: string,
  restSeconds: number,
  targetRPE: string,
  cues: string,
  supersetGroup: string | null = null,
  exerciseType = "WORKING",
  optional?: boolean
): DefaultPlanExercise {
  return {
    exerciseName,
    sets,
    reps,
    tempo: "controlled",
    restSeconds,
    targetRPE,
    cues,
    supersetGroup,
    exerciseType,
    ...(optional ? { optional: true } : {}),
  };
}

/**
 * Date-scoped one-off catch-up session for Saturday, 5 December 2026 covering
 * every missed and reduced-volume exercise from Sun 29 Nov – Fri 4 Dec 2026:
 * - 26 mandatory priority compound, glute, and core sets
 * - 14 optional overflow isolation, carry, and lower-back sets (`optional: true`)
 * - 1 timed continuous kettlebell flow (`Kettlebell Warrior Flow`)
 * This snapshot remains available for the original session's history.
 */
export const SATURDAY_DEC_5_2026_CATCH_UP_PLAN: DefaultWorkoutDay = {
  dayOfWeek: 6,
  sessionName: SATURDAY_DEC_5_2026_SESSION_NAME,
  exercises: [
    // 1. Priority compounds & glutes (mandatory)
    catchUpExercise(
      "C1 Pendulum Squat",
      3,
      "4-6",
      120,
      "6-7",
      "Missed Monday main quad compound (3 sets). Ramp up with lighter sets first, set the safeties, and keep both feet flat. Swap to Goblet Squat or Leg Press in Adjust slot if busy.",
      null,
      "WORKING"
    ),
    catchUpExercise(
      "High-to-Low Cable Chest Press",
      2,
      "8-12",
      0,
      "7",
      "Missed Friday chest press (2 sets). Start with pulleys above shoulder height, press forwards and down with a steady stance, then move straight to seated leg curls.",
      "Press & hamstrings",
      "WORKING"
    ),
    catchUpExercise(
      "C2 Seated Leg Curl",
      2,
      "8-12",
      90,
      "7",
      "Missed Wednesday hamstring curls (2 sets). Align your knees with the pivot, keep your thighs down, lower under control, and rest 90 seconds after each pair.",
      "Press & hamstrings",
      "WORKING"
    ),
    catchUpExercise(
      "Machine Glute Kickback",
      2,
      "8-12 per leg",
      60,
      "6-7",
      "Missed Friday glute work (2 sets). Follow the machine's setup placard, keep your hips square, and train both legs before resting 60 seconds.",
      null,
      "ACCESSORY"
    ),

    // 2. Overflow carries & isolation accessories (optional: true so mandatory volume stays 26 sets)
    catchUpExercise(
      "Kettlebell Farmer Walk",
      2,
      "60 sec",
      60,
      "6-7",
      "Optional overflow carry rounds from Sunday (3 of 5 completed; tomorrow's Sunday plan also has 4 rounds). Log load per hand in kg. Skip if sole or ankle pain reaches 3/10, gait changes, or symptoms increase.",
      null,
      "TIMED",
      true
    ),
    catchUpExercise(
      "C1 Seated Leg Extension",
      1,
      "8-12",
      0,
      "6-7",
      "Optional overflow quad isolation missed Wednesday (1 set). Keep your hips on the pad, lift smoothly, and move straight into the seated calf set.",
      "Quad & calf",
      "ACCESSORY",
      true
    ),
    catchUpExercise(
      "Seated Straight-Leg Calf Machine",
      1,
      "8-12",
      75,
      "5-6",
      "Optional overflow calf set from Wednesday (1 of 2 completed). Use a seated straight-leg or bent-knee calf machine with smooth reps. Skip if sole or ankle pain is 3/10 or higher, increasing, or worse afterwards.",
      "Quad & calf",
      "ACCESSORY",
      true
    ),
    catchUpExercise(
      "Hip Adduction Machine",
      1,
      "8-12",
      0,
      "5-6",
      "Optional overflow light Friday hip set (1 set). Use a lighter load than on leg day and move smoothly into abduction.",
      "Light hips",
      "ACCESSORY",
      true
    ),
    catchUpExercise(
      "Hip Abduction Machine",
      1,
      "8-12",
      45,
      "5-6",
      "Optional overflow light Friday hip set (1 set). Keep your pelvis still, leave at least four reps in reserve, and rest 45 seconds.",
      "Light hips",
      "ACCESSORY",
      true
    ),
    catchUpExercise(
      "Cable Lateral Raise",
      2,
      "10-12 per arm",
      60,
      "7",
      "Optional overflow side-delt sets missed Tuesday (2 sets). Raise out and slightly forward with a steady torso; train both arms before resting 60 seconds.",
      null,
      "ACCESSORY",
      true
    ),
    catchUpExercise(
      "E1 Seated Machine Preacher Curl",
      2,
      "8-12",
      0,
      "7",
      "Optional overflow biceps sets missed Wednesday (2 sets). Support your upper arms on the pad, curl smoothly, and alternate with triceps pressdowns.",
      "Arms",
      "ACCESSORY",
      true
    ),
    catchUpExercise(
      FRIDAY_TRICEPS_EXERCISE,
      2,
      "8-12",
      60,
      "7",
      "Optional overflow triceps sets missed Friday (2 sets). Choose a straight bar or rope in the variation picker, keep elbows steady, and rest 60 seconds after each Arms pair.",
      "Arms",
      "ACCESSORY",
      true
    ),

    // 3. Core (mandatory) & lower-back / continuous flow finishers last (back-pain gated)
    catchUpExercise(
      "Abdominal Crunch Machine / Plate-Weighted Decline Bench Crunch",
      8,
      "8-12",
      0,
      "8",
      "Catch-up for 8 missed crunch sets across Sunday (3), Tuesday (2) and Thursday (3). Use either the abdominal crunch machine or a plate-weighted decline bench crunch (20–25 kg plate if controlled; log plate weight in kg, or 0 kg for bodyweight) and alternate with rotary torso. Skip if lower-back pain is 3/10 or higher or symptoms increase.",
      "Core",
      "ACCESSORY"
    ),
    catchUpExercise(
      "Rotary Torso Machine",
      9,
      "10-12 per side",
      60,
      "7",
      "Catch-up for 9 missed rotary torso sets across Sunday (3), Tuesday (3) and Thursday (3). Rotate under control with a steady pelvis and train both sides before resting 60 seconds after each Core pair. Skip if lower-back pain is 3/10 or higher or symptoms increase.",
      "Core",
      "ACCESSORY"
    ),
    catchUpExercise(
      "Back Extension Machine",
      2,
      "8-12",
      75,
      "6-7",
      "Optional overflow back extension sets from Sunday (1) and Thursday (1) — tomorrow's Sunday session also includes 2 sets. Use a controlled load leaving 3–4 clean reps in reserve. Skip if lower-back pain is 3/10 or higher or symptoms increase.",
      null,
      "ACCESSORY",
      true
    ),
    catchUpExercise(
      KETTLEBELL_FLOWS.fridayWarrior,
      1,
      "Up to 5 min · self-paced",
      0,
      "5-6",
      "Optional continuous finisher missed Friday: flow from two-hand swings to goblet squats to two-hand floor presses with one light bell (use kettlebell deadlifts if learning the swing). Pause as needed and log bell weight and total time once. Skip if lower-back pain is 3/10 or higher.",
      null,
      "TIMED",
      true
    ),
  ],
};

// A date-specific session stays independent of the recurring plan and its
// content hash. Optional cues retain their meaning after a database round trip.
export const SUNDAY_DEC_20_2026_DATE = "2026-12-20";
export const SUNDAY_DEC_20_2026_CATCH_UP_PLAN: DefaultWorkoutDay = {
  dayOfWeek: 0,
  sessionName: "Sunday — Catch-up & weak points",
  exercises: [
    catchUpExercise(
      "High-to-Low Cable Chest Press", 2, "8-12", 75, "7",
      "Set both pulleys above shoulder height. Press forward and down and control the return."
    ),
    catchUpExercise(
      "Cable Lateral Raise", 3, "10-12 per arm", 60, "7",
      "Train both arms before resting.", null, "ACCESSORY"
    ),
    catchUpExercise(
      FRIDAY_TRICEPS_EXERCISE, 2, "8-12", 60, "7",
      "Choose a straight bar or rope and keep your elbows steady.", null, "ACCESSORY"
    ),
    catchUpExercise(
      "Hammer Curl (Rope or Dumbbell)", 3, "10-12", 60, "7",
      "Use a neutral grip and keep your elbows close to your sides.", null, "ACCESSORY"
    ),
    catchUpExercise(
      "Hip Abduction Machine", 1, "10-12", 60, "6-7",
      "One set only. Keep your pelvis steady and control the return.", null, "ACCESSORY"
    ),
    catchUpExercise(
      "Cable External Rotation", 2, "12-15 per arm", 45, "5-6",
      "Optional shoulder work. Use a light cable at elbow height. Keep the elbow by your side and rotate your forearm outward within a comfortable range.",
      null, "ACCESSORY", true
    ),
    catchUpExercise(
      "Pallof Press", 2, "8-10 per side", 45, "5-6",
      "Optional anti-rotation work. Stand side-on to a light cable at chest height. Press forward without turning, pause, then return. Work both sides.",
      null, "ACCESSORY", true
    ),
  ],
};

export const SUNDAY_DEC_27_2026_DATE = "2026-12-27";
export const SUNDAY_DEC_27_2026_NAME = "Upper & Weak Points";

export function isOneOffRestDate(date: string) {
  return date === "2026-12-25" || date === "2026-12-26";
}

// A rest day's next session can be previewed, but its ID can only start on Sunday.
export function getSchedulePreview(today: string) {
  return buildOneOffPlanPreview(isOneOffRestDate(today) ? SUNDAY_DEC_27_2026_DATE : today);
}

// Keep the original lift names so previous sets, form guides, swaps and pain
// gates work on the inactive snapshot created by Start Workout.
const christmasExercises = [
  {
    exercise: catchUpExercise(
      "High-to-Low Cable Chest Press", 2, "8-12", 90, "7",
      "Allow 7 minutes to warm up, including light ramp sets. Start at 20 kg on the same cables. Press forward and down with a steady torso. Keep three reps in reserve."
    ),
    loadCeilingKg: 20,
  },
  {
    exercise: catchUpExercise(
      "A1 Seated Machine Chest Fly", 3, "10-15", 0, "6-7",
      "Try 45–50 kg. Keep your back on the pad and elbows softly bent. Move straight to reverse curls.",
      "A"
    ),
    loadCeilingKg: 50,
  },
  {
    exercise: catchUpExercise(
      "Reverse EZ-Bar Curl", 3, "10-15", 75, "7",
      "Start at 15 kg. Keep wrists straight and elbows still. Rest 75 seconds after each pair.",
      "A", "ACCESSORY"
    ),
    loadCeilingKg: 15,
  },
  {
    exercise: catchUpExercise(
      FRIDAY_TRICEPS_EXERCISE, 2, "10-15", 0, "6",
      "Try 18 kg only on the same pulley. Adjust to leave four reps in reserve for Monday. Keep elbows close and move straight to hammer curls.",
      "B", "ACCESSORY"
    ),
    loadCeilingKg: 18,
  },
  {
    exercise: catchUpExercise(
      "Hammer Curl (Rope or Dumbbell)", 2, "10-12", 60, "7",
      "Test 6–8 kg per dumbbell. Keep a neutral grip and avoid shoulder swing. Rest 60 seconds after each pair.",
      "B", "ACCESSORY"
    ),
    loadCeilingKg: 8,
  },
  {
    exercise: catchUpExercise(
      "Machine Glute Kickback", 1, "12-15 per leg", 60, "6",
      "Try 50 kg or lighter. Keep hips square without arching your back. One easy round for both legs, then rest.",
      null, "ACCESSORY"
    ),
    loadCeilingKg: 50,
  },
  {
    exercise: catchUpExercise(
      "Hip Abduction Machine", 2, "12-15", 60, "5-6",
      "Use 27–32 kg or lighter. Keep your pelvis still. Leave at least four reps in reserve for Lower A.",
      null, "ACCESSORY"
    ),
    loadCeilingKg: 32,
  },
  {
    exercise: catchUpExercise(
      "Abdominal Crunch Machine / Plate-Weighted Decline Bench Crunch", 3, "10-15", 60, "6-7",
      "Use 14–18 kg on a familiar setup, lighter if needed. Log only the plate on the bench. Skip at lower-back pain of 3/10 or higher or if symptoms increase.",
      null, "ACCESSORY"
    ),
    loadCeilingKg: 18,
  },
  {
    exercise: catchUpExercise(
      "Rotary Torso Machine", 2, "10-12 per side", 60, "5-6",
      "Optional finisher only if comfortable and time permits. Try 27–32 kg or lighter. Keep the range easy and rest after both sides. Skip at lower-back pain of 3/10 or higher or if symptoms increase. Finish within 70 minutes.",
      null, "ACCESSORY", true
    ),
    loadCeilingKg: 32,
  },
];

export function getOneOffLoadCeiling(date: string, sessionName: string, exerciseName: string) {
  if (date !== SUNDAY_DEC_27_2026_DATE || sessionName !== SUNDAY_DEC_27_2026_NAME) return undefined;
  return christmasExercises.find(({ exercise }) => exercise.exerciseName === exerciseName)?.loadCeilingKg;
}

export const SATURDAY_JAN_2_2027_DATE = "2027-01-02";
export const SATURDAY_JAN_2_2027_PLAN_ID = "one-off-plan:2027-01-02";
export const SATURDAY_JAN_2_2027_SESSION_NAME =
  "Saturday — Catch-up & weak-point pump (2 Jan)";

/**
 * Date-scoped one-off merged session for Saturday, 2 January 2027 combining:
 * - 19 remaining missed sets from Mon 28 Dec 2026 – Fri 1 Jan 2027
 *   (Wed: Pendulum/Goblet Squat 2, Seated Leg Curl 1, Glute Kickback 1, Hip Adduction 1, Hip Abduction 1;
 *    Thu: Incline Machine Chest Press 1, Abdominal Crunch 1, Rotary Torso 2;
 *    Fri: Seated Machine Chest Fly 3, Reverse Pec Deck 3, Kettlebell Farmer Walk 3)
 * - 18 standard Saturday Weak-Point Pump sets
 * Deduplicated into 13 exercises (37 total mandatory sets), ordered with heavier
 * missed lifts first while fresh. Strictly scoped to 2027-01-02; next Saturday
 * (2027-01-09) returns to the standard 18-set Saturday Weak-Point Pump.
 */
export const SATURDAY_JAN_2_2027_CATCH_UP_PLAN: DefaultWorkoutDay = {
  dayOfWeek: 6,
  sessionName: SATURDAY_JAN_2_2027_SESSION_NAME,
  exercises: [
    catchUpExercise(
      "B3 Pendulum Squat / Goblet Squat",
      2,
      "4-6",
      120,
      "6-7",
      "Missed Wednesday main quad compound — 2 remaining sets while fresh. Default Pendulum Squat (4–6 reps) or Goblet Squat (8–12 reps), Hack Squat, Leg Press, or Heels-Elevated Dumbbell Squat in the variation picker.",
      null,
      "WORKING"
    ),
    catchUpExercise(
      "A1 Incline Machine Chest Press",
      1,
      "4-6",
      120,
      "7",
      "Missed Thursday opening press — 1 remaining working set while fresh. Ramp up briefly on the incline machine and keep your back on the pad.",
      null,
      "WORKING"
    ),
    catchUpExercise(
      "A1 Seated Machine Chest Fly",
      3,
      "8-12",
      0,
      "6-7",
      "Missed Friday pec-deck superset (3 sets). Set a comfortable stretch, keep elbows softly bent, and move straight to reverse pec deck.",
      "Pec deck",
      "WORKING"
    ),
    catchUpExercise(
      "A2 Reverse Pec Deck / Seated Machine Reverse Fly",
      3,
      "8-12",
      75,
      "7",
      "Missed Friday rear-delt superset (3 sets). Face the pad, keep elbows soft, sweep out without shrugging, and rest 75 seconds after each round.",
      "Pec deck",
      "WORKING"
    ),
    catchUpExercise(
      "C2 Seated Leg Curl",
      1,
      "8-12",
      90,
      "7",
      "Missed Wednesday hamstring curl — 1 remaining set. Align your knees with the pivot, keep thighs down, and lower under control.",
      null,
      "WORKING"
    ),
    catchUpExercise(
      "Hip Adduction Machine",
      1,
      "8-12",
      45,
      "5-6",
      "Missed Wednesday hip adduction — 1 remaining set. Use a comfortable width and move smoothly.",
      null,
      "ACCESSORY"
    ),
    catchUpExercise(
      "Machine Glute Kickback",
      4,
      "12-15 per leg",
      0,
      "7",
      "Merged: 3 Saturday Weak-Point Pump sets + 1 missed Wednesday set. Keep hips square, train both legs, and move straight to hip abduction. Swap to Hip Thrust Machine if preferred.",
      "Glute pump",
      "ACCESSORY"
    ),
    catchUpExercise(
      "Hip Abduction Machine",
      4,
      "12-15",
      60,
      "7",
      "Merged: 3 Saturday Weak-Point Pump sets + 1 missed Wednesday set. Lean slightly forward, pause at peak contraction, and rest 60 seconds after each pair.",
      "Glute pump",
      "ACCESSORY"
    ),
    catchUpExercise(
      "Abdominal Crunch Machine / Plate-Weighted Decline Bench Crunch",
      4,
      "10-15",
      0,
      "8",
      "Merged: 3 Saturday Weak-Point Pump sets + 1 missed Thursday set. Use either the abdominal crunch machine or a plate-weighted decline bench crunch (log plate weight in kg, or 0 kg for bodyweight) and pair with rotary torso. Skip if lower-back pain is 3/10 or higher or symptoms increase.",
      "Core",
      "ACCESSORY"
    ),
    catchUpExercise(
      "Rotary Torso Machine",
      5,
      "10-12 per side",
      60,
      "7",
      "Merged: 3 Saturday Weak-Point Pump sets + 2 missed Thursday sets. Rotate under control with a steady pelvis and train both sides before resting 60 seconds after each pair. Skip if lower-back pain is 3/10 or higher or symptoms increase.",
      "Core",
      "ACCESSORY"
    ),
    catchUpExercise(
      "Reverse EZ-Bar Curl",
      3,
      "10-12",
      0,
      "7-8",
      "Standard Saturday forearms superset. Keep strict wrists and elbows for brachioradialis and forearm thickness with zero shoulder momentum, then move straight to hammer curls.",
      "Forearms & brachialis",
      "ACCESSORY"
    ),
    catchUpExercise(
      "Hammer Curl (Rope or Dumbbell)",
      3,
      "10-12",
      60,
      "7-8",
      "Standard Saturday forearms superset. Use a neutral grip with elbows pinned to your sides and rest 60 seconds after each pair.",
      "Forearms & brachialis",
      "ACCESSORY"
    ),
    catchUpExercise(
      "Kettlebell Farmer Walk",
      3,
      "60 sec",
      60,
      "6-7",
      "Missed Friday carry finisher — 3 rounds of 60 seconds walking and 60 seconds resting. Log load per hand in kg. Skip if sole or ankle pain reaches 3/10, gait changes, or symptoms increase.",
      null,
      "TIMED"
    ),
  ],
};

const ONE_OFF_PLANS_BY_DATE: Record<string, { planId: string; day: DefaultWorkoutDay }> = {
  [SATURDAY_JAN_2_2027_DATE]: {
    planId: SATURDAY_JAN_2_2027_PLAN_ID,
    day: SATURDAY_JAN_2_2027_CATCH_UP_PLAN,
  },
  [SUNDAY_DEC_27_2026_DATE]: {
    planId: `one-off-plan:${SUNDAY_DEC_27_2026_DATE}`,
    day: {
      dayOfWeek: 0,
      sessionName: SUNDAY_DEC_27_2026_NAME,
      exercises: christmasExercises.map(({ exercise }) => exercise),
    },
  },
  [SUNDAY_DEC_20_2026_DATE]: {
    planId: `one-off-plan:${SUNDAY_DEC_20_2026_DATE}`,
    day: SUNDAY_DEC_20_2026_CATCH_UP_PLAN,
  },
  [SATURDAY_DEC_5_2026_DATE]: {
    planId: SATURDAY_DEC_5_2026_PLAN_ID,
    day: SATURDAY_DEC_5_2026_CATCH_UP_PLAN,
  },
};

export function getOneOffWorkoutDayForDate(dateStr: string): DefaultWorkoutDay | null {
  return ONE_OFF_PLANS_BY_DATE[dateStr]?.day ?? null;
}

export function getOneOffPlanIdForDate(dateStr: string): string | null {
  return ONE_OFF_PLANS_BY_DATE[dateStr]?.planId ?? null;
}

export function parseOneOffPlanDateFromId(planId: string): string | null {
  for (const [dateStr, entry] of Object.entries(ONE_OFF_PLANS_BY_DATE)) {
    if (entry.planId === planId) return dateStr;
  }
  return null;
}

export function buildOneOffPlanPreview(dateStr: string) {
  const entry = ONE_OFF_PLANS_BY_DATE[dateStr];
  if (!entry) return null;
  return {
    id: entry.planId,
    dayOfWeek: entry.day.dayOfWeek,
    sessionName: entry.day.sessionName,
    weekNumber: 1,
    isActive: false,
    exercises: entry.day.exercises.map((exercise, index) => ({
      id: `${entry.planId}:${index}`,
      workoutPlanId: entry.planId,
      exerciseName: exercise.exerciseName,
      sets: exercise.sets,
      reps: exercise.reps,
      tempo: exercise.tempo,
      restSeconds: exercise.restSeconds,
      targetRPE: exercise.targetRPE,
      cues: exercise.cues,
      supersetGroup: exercise.supersetGroup,
      exerciseType: exercise.exerciseType,
      optional: exercise.optional,
      sortOrder: index,
    })),
  };
}
