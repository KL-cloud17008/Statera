import { isContinuousTrainingExercise, KETTLEBELL_FLOWS } from "@/lib/training-session";

export type DefaultPlanExercise = {
  exerciseName: string;
  sets: number;
  reps: string;
  tempo: string;
  restSeconds: number;
  targetRPE: string;
  cues: string;
  supersetGroup: string | null;
  exerciseType: string;
  optional?: boolean;
};

export type DefaultWorkoutDay = {
  dayOfWeek: number;
  sessionName: string;
  exercises: DefaultPlanExercise[];
};

export type RestDayGuidanceInfo = {
  dayOfWeek: number;
  eyebrow: string;
  title: string;
  shortLabel: string;
  description: string;
  details: readonly string[];
};

export const NEXT_WEEK_TAPER_TITLE = "Revised Training Programme";
export const DEFAULT_WORKOUT_PLAN_VERSION = "six-day-sun-fri-v30";
export const ADJUSTED_WEEK_HEADER_COPY =
  "Sunday through Friday morning training before 2:00 PM shifts (45–55 min Mon–Fri, ~35–40 min Sunday Weak-Point Pump). Saturday is Rest & Recovery — Sauna Only (zero lifting; optional 15–20 min sauna if time permits).";
export const LOWER_A_TAPER_TITLE = "Lower A — Walking lunges, pendulum/goblet squat and triceps";
export const UPPER_A_TITLE = "Upper A — Chest press, pulldowns, row, delts and abs";
export const LOWER_B_TAPER_TITLE = "Lower B — Bulgarian split squat, squat, glutes and biceps";
export const UPPER_B_TITLE = "Upper B — Incline chest press, T-bar row, arms, side delts and abs";
export const UPPER_ACCESSORY_TITLE = "Upper C — Chest, rear delts, glutes, carries and warrior flow";
export const SUNDAY_ACCESSORY_TITLE = "Sunday — Weak-point pump: glutes, abs and forearms";
export const REST_SAUNA_TITLE = "Rest & Recovery — Sauna Only";

export const FRIDAY_TRICEPS_EXERCISE = "Triceps Pressdown";
export const LEGACY_FRIDAY_TRICEPS_EXERCISE = "Triceps Pressdown or Overhead Extension";
export const FRIDAY_TRICEPS_VARIATIONS = [
  "Straight-bar cable pressdown",
  "Rope cable pressdown",
] as const;
export const LEGACY_FRIDAY_TRICEPS_VARIATIONS = [
  ...FRIDAY_TRICEPS_VARIATIONS,
  "Straight-bar overhead cable extension",
] as const;

export const SQUAT_COMPOUND_VARIATIONS = [
  "Pendulum Squat",
  "Goblet Squat",
  "Hack Squat",
  "Leg Press",
  "Heels-Elevated Dumbbell Squat",
] as const;

export const SQUAT_COMPOUND_VARIATION_LABELS: Readonly<Record<(typeof SQUAT_COMPOUND_VARIATIONS)[number], string>> = {
  "Pendulum Squat": "Pendulum Squat (default — full time · 4–6 reps)",
  "Goblet Squat": "Goblet Squat (short on time · 8–12 reps)",
  "Hack Squat": "Hack Squat",
  "Leg Press": "Leg Press",
  "Heels-Elevated Dumbbell Squat": "Heels-Elevated Dumbbell Squat",
};

export const GLUTE_KICKBACK_VARIATIONS = [
  "Machine Glute Kickback",
  "Hip Thrust Machine",
] as const;

export const LOWER_B_BACK_PAIN_READINESS_NOTE =
  "If lower-back pain is 3/10 or higher, skip overhead presses, loaded crunches, loaded torso rotations, hanging/captain's chair leg raises, kettlebell flows and machine back extensions. Stop any movement that makes symptoms worse.";
export const BACK_PAIN_STOP_RULE =
  "Stop for symptoms travelling down a leg, new weakness, numbness or tingling. Seek medical evaluation for new bowel or bladder changes, fever or trauma-related pain.";

export const LOWER_BODY_WARMUP =
  "Do one easy round of 4 bodyweight walking lunge steps, 4 supported Bulgarian split squats and 4 reverse lunges per leg before your opening lower-body compounds. Begin working sets once your gait and balance feel steady, and ramp up with one or two lighter feeler sets before your top working weight.";
export const PULLDOWN_GRIP_FALLBACK =
  "Use a comfortable overhand grip slightly wider than shoulder width and pull smoothly towards your upper chest. If the wide bar is unavailable, use a comfortable neutral-grip handle and note it.";

const REST_DAY_GUIDANCE: Record<number, RestDayGuidanceInfo> = {
  6: {
    dayOfWeek: 6,
    eyebrow: "Rest & Recovery",
    title: REST_SAUNA_TITLE,
    shortLabel: "Sauna only",
    description:
      "Full lifting rest day during your 7–10 hour Saturday work shift. Optional 15–20 min sauna only if time permits; zero lifting.",
    details: [
      "Zero lifting scheduled — recover cleanly after Friday Upper C, Farmer Walks and Warrior Flow.",
      "Sauna (15–20 min) is strictly optional and only if time permits around your Saturday shift. Rehydrate with electrolytes afterwards.",
      "Use gentle mobility only if it improves foot, ankle, hip, or lower-back comfort. Never flagged as a missed workout.",
    ],
  },
};

export function getRestDayInfo(dayOfWeek: number): RestDayGuidanceInfo {
  return (
    REST_DAY_GUIDANCE[dayOfWeek] ?? {
      dayOfWeek,
      eyebrow: "Rest & Recovery",
      title: REST_SAUNA_TITLE,
      shortLabel: "Rest",
      description: "No lifting scheduled today. Optional sauna or gentle recovery mobility only if time permits.",
      details: [
        "No lifting scheduled today.",
        "Optional sauna or gentle mobility only if it improves comfort.",
      ],
    }
  );
}

function isOverheadPressExercise(exerciseName: string) {
  return /overhead press|shoulder press/i.test(exerciseName);
}

export function isBackPainGatedExercise(exerciseName: string) {
  return (
    isContinuousTrainingExercise(exerciseName) ||
    isOverheadPressExercise(exerciseName) ||
    /abdominal crunch machine|decline bench crunch|rotary torso machine|back extension machine|captain'?s chair|hanging leg raise/i.test(exerciseName)
  );
}

export function isFootPainGatedExercise(exerciseName: string) {
  return /^(kettlebell farmer walk|seated calf raise|seated straight-leg calf machine(?: or leg press calf press)?)$/i.test(
    exerciseName.trim().replace(/^[A-Z]\d+\s+/i, "")
  );
}

/**
 * Determines whether an exercise is optional without requiring a database schema migration.
 * Works on both DefaultPlanExercise definitions and Prisma PlanExercise rows.
 */
export function isOptionalPlanExercise(exercise: {
  exerciseName: string;
  cues?: string | null;
  optional?: boolean;
}): boolean {
  if (exercise.optional === true) return true;
  if (exercise.optional === false) return false;
  if (exercise.cues && /^optional\b/i.test(exercise.cues.trim())) return true;
  const normalized = exercise.exerciseName.trim().replace(/^[A-Z]\d+\s+/i, "").toLowerCase();
  return normalized === "goblet squat" || exercise.exerciseName === KETTLEBELL_FLOWS.fridayWarrior;
}

export const PROGRESSIVE_OVERLOAD_RULES = [
  "Opening compounds stay at 3 full working sets with 120 seconds rest across a comfortable 45–55 minute morning window before 2:00 PM shifts. Use the smallest load increase once all sets reach the top of the range with at least two clean reps in reserve.",
  "RPE 7 is approximately three clean repetitions in reserve. Leave room in the tank so sessions stay crisp and recoverable across Sunday–Friday.",
  "On Monday and Wednesday, C1 / B3 Pendulum Squat / Goblet Squat is a mandatory 3-set compound paired with 3 sets of seated calves (120s rest after calves). Use Pendulum Squat (4–6 reps) when you have full time, Goblet Squat (8–12 reps) when short on time, or pick Hack Squat, Leg Press, or Heels-Elevated Dumbbell Squat.",
  "For crunches and rotary torso on Tuesday, Thursday and Sunday, alternate them in the Core superset and rest 60 seconds after each pair (20 total weekly core sets including 3 Sunday lower-ab Captain's Chair / Hanging Leg Raise sets). On the decline bench, log only the plate weight in kg (0 kg for bodyweight).",
  "Back Extension Machine runs Tuesday (2 sets) and Thursday (3 sets) for 5 weekly lower-back sets, while Kettlebell Farmer Walk (3 × 60s rounds) sits on Friday right before Saturday Rest & Recovery so grip and CNS recover cleanly.",
  "On Friday, Kettlebell Warrior Flow is an optional self-paced finisher (up to 5 minutes with one light bell). Skip cleanly if short on time.",
  "On Sunday, keep the 35–40 minute Weak-Point Pump controlled and low-fatigue (glutes, upper/oblique/lower abs, forearms/brachialis — zero direct shoulders and zero heavy quad/hamstring/spinal clash with Monday Lower A).",
] as const;

export const FOOT_LOAD_RULES = [
  "Pain 0–2/10: acceptable only if stable.",
  "Pain 3/10: continue only if stable, gait and form stay normal, and symptoms settle, subject to the stricter calf and carry rule.",
  "Skip loaded carries and calves with sole or ankle pain at 3/10 or higher, increasing pain, altered gait, or symptoms worse afterwards or the following morning.",
  "Keep calf work seated (6 sets/wk total: 3 Mon + 3 Wed). Use controlled reps without bouncing or forcing the bottom stretch.",
  "Stop for sharp pain, limping, swelling, warmth, numbness, tingling, weakness, or new persistent worsening or rest pain.",
] as const;

export const BACK_PAIN_RULES = [
  "Keep discomfort mild and stable. If it increases, reduce load or range, or skip that movement.",
  LOWER_B_BACK_PAIN_READINESS_NOTE,
  "Avoid forcing loaded trunk flexion or rotation. Bird dogs or knee-supported side planks are optional alternatives if comfortable.",
  BACK_PAIN_STOP_RULE,
] as const;

export const WEEKLY_SET_SUMMARY = [
  "Quads: 14 mandatory sets across walking lunges (3 Mon), supported Bulgarian split squats (3 Wed), Pendulum / Goblet Squat (3 Mon + 3 Wed) and seated leg extensions (1 Mon + 1 Wed).",
  "Glutes & hips: 17 direct glute sets (9 machine glute kickback across Wed/Fri/Sun + 8 hip abduction across Mon/Wed/Fri/Sun) plus 6 compound lunge/split-squat sets (23 total) and 3 hip adduction sets.",
  "Hamstrings & calves: 8 hamstring curl sets (2 lying leg curl + 6 seated leg curl across Mon/Wed) and 6 seated calf sets (3 Mon + 3 Wed).",
  "Chest & back: 11 chest sets (3 flat press, 3 incline press, 3 chest fly, 2 high-to-low cable chest press) and 11 back sets (3 wide-grip pulldown, 2 close-grip pulldown, 3 chest-supported machine row, 3 T-bar row).",
  "Shoulders: 6 direct side-delt cable lateral raise sets (3 Tue + 3 Thu) and 5 rear-delt reverse pec deck sets (2 Tue + 3 Fri) — zero direct shoulder work on Sunday.",
  "Arms & grip: 11 biceps/forearm sets (2 preacher curl, 3 Bayesian curl, 3 Sunday reverse EZ-bar curl, 3 Sunday hammer curl), 7 direct triceps sets (2 Mon bar pressdown, 3 Thu overhead extension, 2 Fri pressdown), and 3 Friday farmer walk rounds.",
  "Core: 20 sets across Tuesday (5), Thursday (6) and Sunday (9) — 9 abdominal crunch sets, 8 rotary torso sets and 3 Sunday Captain's Chair / Hanging Leg Raise sets.",
  "Lower back & finisher: 5 back extension machine sets (2 Tue + 3 Thu) plus 1 optional Friday Kettlebell Warrior Flow (up to 5 min).",
] as const;

export const DEFAULT_WORKOUT_PLAN_NOTES = [
  ADJUSTED_WEEK_HEADER_COPY,
  "Training loads in kg; bodyweight remains canonical in lb.",
  "Sunday–Friday morning sessions fit comfortably before 2:00 PM shifts (45–55 min Mon–Fri; ~35–40 min Sun Weak-Point Pump).",
  "Saturday is Rest & Recovery — Sauna Only during the 7–10 hour Saturday work shift (zero lifting; optional 15–20 min sauna if time permits).",
] as const;

export const DEFAULT_WEEKLY_RHYTHM = [
  `Sunday: ${SUNDAY_ACCESSORY_TITLE}`,
  `Monday: ${LOWER_A_TAPER_TITLE}`,
  `Tuesday: ${UPPER_A_TITLE}`,
  `Wednesday: ${LOWER_B_TAPER_TITLE}`,
  `Thursday: ${UPPER_B_TITLE}`,
  `Friday: ${UPPER_ACCESSORY_TITLE}`,
  `Saturday: ${REST_SAUNA_TITLE}`,
] as const;

function exercise(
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

const lyingLegCurlPrimer = exercise(
  "Lying Leg Curl",
  1,
  "8-12",
  60,
  "6-7",
  "Smooth opening hamstring set to warm the knees and posterior chain before hip work and lower-body compounds."
);

const hipAdduction = exercise(
  "Hip Adduction Machine",
  2,
  "8-12",
  0,
  "5-6",
  "Start with a comfortable width. Move smoothly into abduction and keep both movements controlled to open the session.",
  "Hips"
);

const hipAbduction = exercise(
  "Hip Abduction Machine",
  2,
  "8-12",
  45,
  "5-6",
  "Keep your pelvis still and press smoothly through the outer hips. Rest 45 seconds after each pair.",
  "Hips"
);

const pendulumOrGobletSquatCues =
  "Choose Pendulum Squat (default when you have full time, 4–6 reps) or Goblet Squat (short on time, 8–12 reps) in the variation picker — Hack Squat, Leg Press, and Heels-Elevated Dumbbell Squat are also available. Keep both feet flat and move smoothly into seated calves.";

const seatedCurlThree = exercise(
  "Seated Leg Curl",
  3,
  "8-12",
  90,
  "7",
  "Align your knees with the pivot, keep your thighs down, and lower the weight under control."
);

const seatedLegExtension = exercise(
  "Seated Leg Extension",
  1,
  "8-12",
  75,
  "6-7",
  "Keep your hips on the pad, pause briefly at peak contraction, and lower smoothly."
);

const coreCrunchThree = exercise(
  "Abdominal Crunch Machine / Plate-Weighted Decline Bench Crunch",
  3,
  "8-12",
  0,
  "8",
  "Use either the abdominal crunch machine or a plate-weighted decline bench crunch (20–25 kg plate if controlled). Leave about two clean reps in reserve and move straight to rotary torso. On the decline bench, log only the plate weight in kg (0 kg for bodyweight). Skip if lower-back pain is 3/10 or higher or symptoms increase.",
  "Core",
  "ACCESSORY"
);

const coreRotaryTwo = exercise(
  "Rotary Torso Machine",
  2,
  "10-12 per side",
  60,
  "7",
  "Set the seat and range stops comfortably. Rotate under control with a steady pelvis and train both sides before resting 60 seconds after the Core pair. Skip if lower-back pain is 3/10 or higher or symptoms increase.",
  "Core",
  "ACCESSORY"
);

const cableLateralRaiseThree = exercise(
  "Cable Lateral Raise",
  3,
  "10-12 per arm",
  60,
  "7",
  "Raise out and slightly forward with a steady torso. Train both arms before resting.",
  null,
  "ACCESSORY"
);

const backExtensionTwo = exercise(
  "Back Extension Machine",
  2,
  "8-12",
  75,
  "6-7",
  "Start at the lightest machine setting or no added plates, leave 3–4 clean reps in reserve, and log load in kg. Skip if lower-back pain is 3/10 or higher or symptoms increase.",
  null,
  "ACCESSORY"
);

export const DEFAULT_WORKOUT_PLAN: DefaultWorkoutDay[] = [
  {
    dayOfWeek: 1,
    sessionName: LOWER_A_TAPER_TITLE,
    exercises: [
      lyingLegCurlPrimer,
      { ...hipAdduction, exerciseName: "F2 Hip Adduction Machine" },
      { ...hipAbduction, exerciseName: "F1 Hip Abduction Machine" },
      exercise(
        "B1 Walking Lunges",
        3,
        "6-10 steps per leg",
        120,
        "6-7",
        "Do the bodyweight lunge warm-up first. Use light dumbbells if your gait is normal and your foot and ankle feel steady. Stay at bodyweight or use support if needed."
      ),
      exercise(
        "C1 Pendulum Squat / Goblet Squat",
        3,
        "4-6",
        0,
        "6-7",
        pendulumOrGobletSquatCues,
        "Squat & calves",
        "WORKING"
      ),
      exercise(
        "Seated Calf Raise",
        3,
        "8-12",
        120,
        "6",
        "Use the seated bent-knee calf raise machine. Skip if sole or ankle pain is 3/10 or higher, increasing, or worse afterwards or the following morning. Keep reps smooth, then rest 120 seconds after each pair.",
        "Squat & calves",
        "WORKING"
      ),
      { ...seatedCurlThree, exerciseName: "E1 Seated Leg Curl — Working Sets" },
      { ...seatedLegExtension, exerciseName: "D1 Seated Leg Extension" },
      exercise(
        "Triceps Pressdown, bar",
        2,
        "8-12",
        60,
        "7",
        "Keep your elbows pinned to your sides, press smoothly to lockout, and control the return.",
        null,
        "ACCESSORY"
      ),
    ],
  },
  {
    dayOfWeek: 2,
    sessionName: UPPER_A_TITLE,
    exercises: [
      exercise(
        "A1 Machine Chest Press",
        3,
        "4-6",
        120,
        "7",
        "Ramp up with lighter sets. Use the flat machine for a consistent baseline. A supported incline machine can fill this slot if needed; note the angle and track its load separately."
      ),
      exercise(
        "Wide-Grip Lat Pulldown",
        3,
        "4-6",
        120,
        "7",
        PULLDOWN_GRIP_FALLBACK
      ),
      exercise(
        "B2 Close-Grip Lat Pulldown",
        2,
        "8-12",
        90,
        "7",
        "Use a close neutral handle, drive your elbows down toward your ribs, and control the full stretch."
      ),
      exercise(
        "A2 Seated Chest-Supported Machine Row",
        3,
        "8-12",
        90,
        "7",
        "Keep the chest on the pad. Pull towards your ribs and return under control. Use this session for controlled reps and save heavy T-bar rows for Thursday."
      ),
      {
        ...cableLateralRaiseThree,
        restSeconds: 0,
        supersetGroup: "Delts",
        cues: "Raise out and slightly forward with a steady torso. Train both arms, then move straight to reverse pec deck.",
      },
      exercise(
        "D2 Reverse Pec Deck / Seated Machine Reverse Fly",
        2,
        "8-12",
        60,
        "7",
        "Keep your chest supported and elbows soft. Sweep out to the sides without shrugging. Rest 60 seconds after each Delts pair.",
        "Delts",
        "ACCESSORY"
      ),
      coreCrunchThree,
      coreRotaryTwo,
      backExtensionTwo,
    ],
  },
  {
    dayOfWeek: 3,
    sessionName: LOWER_B_TAPER_TITLE,
    exercises: [
      lyingLegCurlPrimer,
      { ...hipAdduction, exerciseName: "D1 Hip Adduction Machine", sets: 1 },
      { ...hipAbduction, exerciseName: "D2 Hip Abduction Machine", sets: 1 },
      exercise(
        "B1 Supported Stationary Bulgarian Split Squat",
        3,
        "8-12 per leg",
        120,
        "6-7",
        "Keep the rear support low and use a handhold. Keep the whole front foot planted. Use bodyweight or light load within a steady range."
      ),
      exercise(
        "B3 Pendulum Squat / Goblet Squat",
        3,
        "4-6",
        0,
        "6-7",
        pendulumOrGobletSquatCues,
        "Squat & calves",
        "WORKING"
      ),
      exercise(
        "Seated Straight-Leg Calf Machine",
        3,
        "8-12",
        120,
        "6",
        "Use a seated straight-leg calf machine if available and comfortable (seated bent-knee machine also works; note which you used). Skip if sole or ankle pain is 3/10 or higher, increasing, or worse afterwards or the following morning. Rest 120 seconds after each pair.",
        "Squat & calves",
        "WORKING"
      ),
      exercise(
        "Machine Glute Kickback",
        3,
        "8-12 per leg",
        60,
        "7",
        "Priority glute focus. Follow the machine's setup placard, keep your hips square, and train both legs before resting 60 seconds. Swap to Hip Thrust Machine in the variation picker or slot adjuster if preferred.",
        null,
        "ACCESSORY"
      ),
      { ...seatedCurlThree, exerciseName: "C2 Seated Leg Curl" },
      { ...seatedLegExtension, exerciseName: "C1 Seated Leg Extension" },
      exercise(
        "E1 Seated Machine Preacher Curl",
        2,
        "8-12",
        60,
        "7",
        "Use the pad to support your upper arms. Curl and lower smoothly.",
        null,
        "ACCESSORY"
      ),
    ],
  },
  {
    dayOfWeek: 4,
    sessionName: UPPER_B_TITLE,
    exercises: [
      exercise(
        "A1 Incline Machine Chest Press",
        3,
        "4-6",
        120,
        "7",
        "Ramp up on the incline machine. Keep your back on the pad and use a smooth range. Track this load separately from Tuesday’s flat press."
      ),
      exercise(
        "Chest-Supported T-Bar Row",
        3,
        "4-6",
        120,
        "7",
        "Set the pad so you can reach with a steady torso. Pull towards your lower ribs. A chest-supported machine row can fill this slot if needed."
      ),
      exercise(
        "C1 Overhead Cable Triceps Extension",
        3,
        "8-12",
        0,
        "7",
        "Use the straight-bar attachment and keep elbows steady. Pair with Bayesian curls when nearby stations are free.",
        "Arms",
        "ACCESSORY"
      ),
      exercise(
        "C3 Face-Away Bayesian Cable Curl",
        3,
        "8-12 per arm",
        60,
        "7",
        "Use a light cable and stable stance. Keep the elbow slightly behind your torso without leaning back. Do both arms before resting 60 seconds.",
        "Arms",
        "ACCESSORY"
      ),
      cableLateralRaiseThree,
      coreCrunchThree,
      {
        ...coreRotaryTwo,
        sets: 3,
      },
      {
        ...backExtensionTwo,
        sets: 3,
      },
    ],
  },
  {
    dayOfWeek: 5,
    sessionName: UPPER_ACCESSORY_TITLE,
    exercises: [
      exercise(
        "A1 Seated Machine Chest Fly",
        3,
        "8-12",
        0,
        "6-7",
        "Set a comfortable stretch and keep the elbow angle steady. Switch directly to the reverse pec deck for the second half of the round.",
        "Pec deck",
        "WORKING"
      ),
      exercise(
        "A2 Reverse Pec Deck / Seated Machine Reverse Fly",
        3,
        "8-12",
        75,
        "7",
        "Face the pad, keep elbows soft, and sweep out without shrugging. If occupied, use a reverse cable crossover and log the substitution in notes. Rest 75 seconds after each round.",
        "Pec deck",
        "WORKING"
      ),
      exercise(
        "High-to-Low Cable Chest Press",
        2,
        "8-12",
        75,
        "7",
        "Set both pulleys above shoulder height, press forward and down with a steady torso, and control the return."
      ),
      exercise(
        "Machine Glute Kickback",
        3,
        "8-12 per leg",
        0,
        "7",
        "Priority glute focus. Keep your hips square and train both legs, then move straight to hip abduction. Swap to Hip Thrust Machine if preferred.",
        "Glutes",
        "ACCESSORY"
      ),
      exercise(
        "Hip Abduction Machine",
        2,
        "10-12",
        60,
        "6-7",
        "Keep your pelvis still and control the return. Rest 60 seconds after each Glutes pair.",
        "Glutes",
        "ACCESSORY"
      ),
      exercise(
        FRIDAY_TRICEPS_EXERCISE,
        2,
        "8-12",
        60,
        "7",
        "Choose a straight bar or rope in the variation picker and keep elbows steady. Rest 60 seconds between sets.",
        null,
        "ACCESSORY"
      ),
      exercise(
        "Kettlebell Farmer Walk",
        3,
        "60 sec",
        60,
        "6-7",
        "Placed Friday right before Saturday rest so grip and CNS recover cleanly. Use two matching kettlebells and log the load per hand. Walk for 60 seconds and rest 60 seconds across 3 rounds. Skip if sole or ankle pain reaches 3/10, gait changes, or symptoms increase.",
        null,
        "TIMED"
      ),
      exercise(
        KETTLEBELL_FLOWS.fridayWarrior,
        1,
        "Up to 5 min · self-paced",
        0,
        "5-6",
        "Optional continuous finisher when time allows: flow from two-hand swings to goblet squats to two-hand floor presses. Use one light bell and a few controlled reps of each before moving on. If you are learning the swing, use kettlebell deadlifts. Pause as needed and finish while your form is steady. Log the bell weight and total time once.",
        null,
        "TIMED",
        true
      ),
    ],
  },
  {
    dayOfWeek: 0,
    sessionName: SUNDAY_ACCESSORY_TITLE,
    exercises: [
      exercise(
        "Machine Glute Kickback",
        3,
        "12-15 per leg",
        0,
        "7",
        "Concentric-focused squeeze with a controlled tempo; low soreness so Monday legs stay fresh. Train both legs, then move straight to hip abduction. Swap to Hip Thrust Machine if preferred.",
        "Glute pump",
        "ACCESSORY"
      ),
      exercise(
        "Hip Abduction Machine",
        3,
        "12-15",
        60,
        "7",
        "Lean slightly forward and pause at peak contraction for upper glute and glute medius focus. Rest 60 seconds after each Glute pump pair.",
        "Glute pump",
        "ACCESSORY"
      ),
      {
        ...coreCrunchThree,
        reps: "10-15",
      },
      {
        ...coreRotaryTwo,
        sets: 3,
      },
      exercise(
        "Captain's Chair / Hanging Leg Raise",
        3,
        "10-15",
        60,
        "7-8",
        "Lower abs focus: curl pelvis upward under control without swinging; bend knees if needed. Skip if lower-back pain is 3/10 or higher or symptoms increase.",
        null,
        "ACCESSORY"
      ),
      exercise(
        "Reverse EZ-Bar Curl",
        3,
        "10-12",
        0,
        "7-8",
        "Keep strict wrists and elbows for brachioradialis and forearm thickness with zero shoulder momentum. Move straight into hammer curls.",
        "Forearms & brachialis",
        "ACCESSORY"
      ),
      exercise(
        "Hammer Curl (Rope or Dumbbell)",
        3,
        "10-12",
        60,
        "7-8",
        "Use a neutral grip with elbows pinned to your sides; zero shoulder work so Monday Lower A and Tuesday Upper A stay fresh. Rest 60 seconds after each Forearms & brachialis pair.",
        "Forearms & brachialis",
        "ACCESSORY"
      ),
    ],
  },
];
