import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { createRequire } from "node:module";
import vm from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const ts = require("typescript");

function createLoader(overrides = {}) {
  const cache = new Map();
  function load(file) {
    let filename = resolve(file);
    if (!existsSync(filename)) filename += existsSync(`${filename}.ts`) ? ".ts" : ".tsx";
    if (cache.has(filename)) return cache.get(filename).exports;
    const mod = { exports: {} };
    cache.set(filename, mod);
    const output = ts.transpileModule(readFileSync(filename, "utf8"), {
      fileName: filename,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText;
    const fn = vm.runInThisContext(
      `(function(require, module, exports) { ${output}\n })`,
      { filename }
    );
    fn(
      (specifier) => {
        if (overrides.modules && specifier in overrides.modules) return overrides.modules[specifier];
        if (specifier.startsWith("@/")) return load(resolve("src", specifier.slice(2)));
        if (specifier.startsWith(".")) return load(resolve(dirname(filename), specifier));
        return require(specifier);
      },
      mod,
      mod.exports
    );
    return mod.exports;
  }
  return load;
}

test("double-progression intelligence suggests load increases only after hitting top of range within target RPE", () => {
  const load = createLoader();
  const intel = load("src/lib/workout-intelligence.ts");

  // Main lift (3 x 4-6, RPE 7): all 3 sets hit 6 reps at RPE 7 -> +2.5 kg to 82.5 kg x 4
  const stepUpMain = intel.computeDoubleProgressionSuggestion({
    exercise: { exerciseName: "A1 Incline Machine Chest Press", sets: 3, reps: "4-6", targetRPE: "7" },
    lastSession: {
      date: "2026-11-20",
      sets: [
        { setNumber: 1, weightUsed: 80, repsCompleted: 6, actualRPE: 7 },
        { setNumber: 2, weightUsed: 80, repsCompleted: 6, actualRPE: 7 },
        { setNumber: 3, weightUsed: 80, repsCompleted: 6, actualRPE: 7 },
      ],
    },
  });
  assert.equal(stepUpMain.kind, "increase_load");
  assert.equal(stepUpMain.targetWeightKg, 82.5);
  assert.equal(stepUpMain.targetReps, 4);
  assert.equal(stepUpMain.canApply, true);

  // Accessory isolation < 25 kg hitting top of 8-12 -> +1.25 kg
  const stepUpIsolation = intel.computeDoubleProgressionSuggestion({
    exercise: { exerciseName: "Cable Lateral Raise", sets: 3, reps: "10-12 per arm", targetRPE: "7" },
    lastSession: {
      date: "2026-11-20",
      sets: [
        { setNumber: 1, weightUsed: 10, repsCompleted: 12, actualRPE: 7 },
        { setNumber: 2, weightUsed: 10, repsCompleted: 12, actualRPE: 7 },
        { setNumber: 3, weightUsed: 10, repsCompleted: 12, actualRPE: 7 },
      ],
    },
  });
  assert.equal(stepUpIsolation.kind, "increase_load");
  assert.equal(stepUpIsolation.targetWeightKg, 11.25);
  assert.equal(stepUpIsolation.targetReps, 10);

  // Top of range reached, but RPE exceeded target (RPE 9 vs target 7) -> hold weight & consolidate reps
  const highRpeHold = intel.computeDoubleProgressionSuggestion({
    exercise: { exerciseName: "A1 Incline Machine Chest Press", sets: 3, reps: "4-6", targetRPE: "7" },
    lastSession: {
      date: "2026-11-20",
      sets: [
        { setNumber: 1, weightUsed: 80, repsCompleted: 6, actualRPE: 7 },
        { setNumber: 2, weightUsed: 80, repsCompleted: 6, actualRPE: 8 },
        { setNumber: 3, weightUsed: 80, repsCompleted: 6, actualRPE: 9 },
      ],
    },
  });
  assert.equal(highRpeHold.kind, "add_reps");
  assert.equal(highRpeHold.targetWeightKg, 80);

  // Partial rep progression (10, 9, 9 on 8-12) -> hold weight, aim for 10 across sets
  const buildReps = intel.computeDoubleProgressionSuggestion({
    exercise: { exerciseName: "Rotary Torso Machine", sets: 3, reps: "10-12 per side", targetRPE: "7" },
    lastSession: {
      date: "2026-11-20",
      sets: [
        { setNumber: 1, weightUsed: 35, repsCompleted: 11, actualRPE: 7 },
        { setNumber: 2, weightUsed: 35, repsCompleted: 10, actualRPE: 7 },
        { setNumber: 3, weightUsed: 35, repsCompleted: 10, actualRPE: 7 },
      ],
    },
  });
  assert.equal(buildReps.kind, "add_reps");
  assert.equal(buildReps.targetWeightKg, 35);
  assert.equal(buildReps.targetReps, 11);

  // Pain gate active -> suppresses load suggestion
  const painHold = intel.computeDoubleProgressionSuggestion({
    exercise: { exerciseName: "Rotary Torso Machine", sets: 3, reps: "10-12 per side", targetRPE: "7" },
    lastSession: { date: "2026-11-20", sets: [{ setNumber: 1, weightUsed: 35, repsCompleted: 12, actualRPE: 7 }] },
    painFlagActive: true,
  });
  assert.equal(painHold.kind, "hold_pain");
  assert.equal(painHold.canApply, false);
});

test("set delta badges, Epley 1RM, and warm-up plate math produce accurate kg figures", () => {
  const load = createLoader();
  const intel = load("src/lib/workout-intelligence.ts");

  assert.equal(intel.estimateOneRepMax(100, 5), 116.7);
  assert.equal(intel.estimateOneRepMax(0, 12), null);
  assert.equal(intel.estimateOneRepMax(20, 25), null);

  assert.deepEqual(
    intel.computeSetDelta({ weight: "42.5", reps: "10" }, { weightUsed: 40, repsCompleted: 10 }),
    { label: "+2.5 kg", tone: "positive" }
  );
  assert.deepEqual(
    intel.computeSetDelta({ weight: "40", reps: "11" }, { weightUsed: 40, repsCompleted: 10 }),
    { label: "+1 rep", tone: "positive" }
  );
  assert.deepEqual(
    intel.computeSetDelta({ weight: "40", reps: "10" }, { weightUsed: 40, repsCompleted: 10 }),
    { label: "Matches previous", tone: "neutral" }
  );

  const ramp = intel.computeWarmupRampAndPlates(100);
  assert.deepEqual(ramp.workingPlates20kgBar, [25, 15]);
  assert.deepEqual(ramp.workingPlatesSled, [25, 25]);
  assert.deepEqual(ramp.ramp.map((r) => r.weightKg), [50, 70, 85]);
});

test("training analytics counts timed continuous flows separately from working sets and correlates skipped movements with pain check-ins", () => {
  const load = createLoader();
  const { buildTrainingAnalytics } = load("src/lib/training-analytics.ts");
  const { KETTLEBELL_FLOWS } = load("src/lib/training-session.ts");

  const report = buildTrainingAnalytics({
    todayDate: "2026-11-28",
    weekCount: 4,
    painCheckIns: [
      { date: "2026-11-26", footPain: 1, lowerBackPain: 4 },
      { date: "2026-11-23", footPain: 4, lowerBackPain: 1 },
    ],
    sessions: [
      {
        // Thursday session on 2026-11-26 where back-gated exercises were skipped due to lower-back pain 4/10
        id: "thu-1",
        trainingDate: "2026-11-26",
        completed: true,
        notes: JSON.stringify({
          label: "Upper B",
          source: "plan",
          loadUnit: "kg",
          dayOfWeek: 4,
          skippedExercises: [{ exerciseName: "Rotary Torso Machine", reason: "pain_gate", skippedAt: "2026-11-26T10:00:00Z" }],
        }),
        workoutPlan: null,
        sets: [
          { exerciseName: "A1 Incline Machine Chest Press", setNumber: 1, weightUsed: 60, repsCompleted: 6, actualRPE: 7 },
          { exerciseName: "A1 Incline Machine Chest Press", setNumber: 2, weightUsed: 60, repsCompleted: 6, actualRPE: 7 },
          { exerciseName: "A1 Incline Machine Chest Press", setNumber: 3, weightUsed: 60, repsCompleted: 6, actualRPE: 7 },
        ],
      },
      {
        // Friday session on 2026-11-27 with working sets + optional Kettlebell Warrior Flow
        id: "fri-1",
        trainingDate: "2026-11-27",
        completed: true,
        notes: JSON.stringify({ label: "Upper C", source: "plan", loadUnit: "kg", dayOfWeek: 5 }),
        workoutPlan: null,
        sets: [
          { exerciseName: "A1 Seated Machine Chest Fly", setNumber: 1, weightUsed: 45, repsCompleted: 12, actualRPE: 7 },
          { exerciseName: KETTLEBELL_FLOWS.fridayWarrior, setNumber: 1, weightUsed: 12, repsCompleted: null, duration: 240, actualRPE: 6 },
        ],
      },
    ],
  });

  assert.equal(report.plannedWeeklyWorkingSets, 124);
  assert.equal(report.plannedWeeklyOptionalSets, 0);
  assert.equal(report.plannedWeeklyFlows, 0);
  assert.deepEqual(Array.from(report.byDay, (d) => d.dayOfWeek), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(Array.from(report.byDay, (d) => d.plannedWorkingSets), [20, 23, 21, 24, 18, 18]);

  const currentWeek = report.weeks.at(-1);
  assert.equal(currentWeek.completedWorkingSets, 4, "Warrior Flow must not inflate working-set count");
  assert.equal(currentWeek.completedFlows, 1, "Warrior Flow counted separately");
  assert.ok(!report.muscleGroups.some((g) => g.muscleGroup === "Continuous Flows"));

  const rotarySkip = report.skippedExercises.find((s) => s.exerciseName === "Rotary Torso Machine");
  assert.ok(rotarySkip);
  assert.equal(rotarySkip.skippedCount, 1, "Skipped on Thursday");
  assert.equal(rotarySkip.painCorrelatedCount, 1);
  assert.equal(rotarySkip.painType, "back");
  assert.ok(rotarySkip.reasons.includes("pain_gate"));

  const crunchSkip = report.skippedExercises.find(
    (s) => s.exerciseName === "Abdominal Crunch Machine / Plate-Weighted Decline Bench Crunch"
  );
  assert.ok(crunchSkip);
  assert.equal(crunchSkip.painCorrelatedCount, 1);

  assert.ok(
    !report.skippedExercises.some((s) => s.exerciseName === KETTLEBELL_FLOWS.fridayWarrior),
    "Optional Friday Warrior Flow is never flagged as a skipped mandatory exercise"
  );
});

test("chest-supported rows count towards back across current and historical exercise names", () => {
  const load = createLoader();
  const { buildTrainingAnalytics, classifyMuscleGroup } = load("src/lib/training-analytics.ts");
  const rows = [
    "A2 Seated Chest-Supported Machine Row", "Chest-Supported T-Bar Row",
    "A2 Chest-Supported Row or Seated Cable Row", "B1 T-Bar Chest-Supported Row or Chest-Supported Row",
  ];
  for (const name of [...rows, "Chest Supported Rows", "Chest‑Supported Row", "Chest-Supported Row"]) {
    assert.equal(classifyMuscleGroup(name), "Back & Lats", name);
  }
  assert.equal(classifyMuscleGroup("Chest-Supported Reverse Fly"), "Shoulders & Rear Delts");
  assert.equal(classifyMuscleGroup("4-Min AMRAP: Chest Press × 8 / Cable Row × 8"), "Chest");
  const session = (date, names) => ({
    id: date, trainingDate: date, completed: true,
    notes: JSON.stringify({ label: "Upper", source: "plan", loadUnit: "kg" }),
    sets: names.map((exerciseName, i) => ({ exerciseName, setNumber: 1, weightUsed: (i + 1) * 10, repsCompleted: 10 })),
  });
  const sessions = [
    session("2026-12-22", [rows[0], rows[1], "A1 Machine Chest Press"]),
    session("2026-11-18", [rows[2], rows[3], "A1 Seated Machine Chest Fly"]),
  ];
  for (const [weekCount, activeWeeks] of [[1, 1], [6, 2]]) {
    const report = buildTrainingAnalytics({ sessions, todayDate: "2026-12-26", weekCount });
    assert.equal(report.totals.workingSetsCompleted, 3 * activeWeeks);
    assert.equal(report.totals.tonnageKg, 600 * activeWeeks);
    for (const [muscle, sets] of [["Chest", 1], ["Back & Lats", 2]]) {
      const group = report.muscleGroups.find(g => g.muscleGroup === muscle);
      assert.equal(group.completedWorkingSets, sets * activeWeeks);
      assert.equal(group.weeklyAverageSets, sets);
      assert.equal(group.tonnageKg, 300 * activeWeeks);
    }
    for (const name of rows) {
      assert.equal(report.exerciseDirectory.find(e => e.exerciseName === name)?.muscleGroup, "Back & Lats", name);
    }
  }
});

test("analytics credits only the old Sunday pump actually done Saturday and counts the catch-up separately", () => {
  const load = createLoader();
  const { buildTrainingAnalytics, classifyMuscleGroup } = load("src/lib/training-analytics.ts");
  const { getOneOffWorkoutDayForDate } = load("src/lib/one-off-workout-plans.ts");
  const { isOptionalPlanExercise } = load("src/lib/default-workout-plan.ts");
  const oldTitle = "Sunday — Weak-point pump: glutes, abs and forearms";
  const oldSession = (id, trainingDate, label) => ({
    id, trainingDate, completed: true, workoutPlan: null,
    notes: JSON.stringify({ label, source: "plan", loadUnit: "kg", dayOfWeek: 0 }),
    sets: [{ exerciseName: "Machine Glute Kickback", setNumber: 1, weightUsed: 20, repsCompleted: 12 }],
  });
  const todayDate = "2026-12-20";
  const sunday = getOneOffWorkoutDayForDate(todayDate);
  const catchUp = {
    id: "catch-up", trainingDate: todayDate, completed: true,
    notes: JSON.stringify({ label: sunday.sessionName, source: "plan", loadUnit: "kg", dayOfWeek: 0, oneOffDate: todayDate }),
    // Persisted plan rows keep the cues, but have no optional column.
    workoutPlan: { ...sunday, exercises: sunday.exercises.map((ex) => ({ ...ex, optional: undefined })) },
    sets: sunday.exercises.filter((ex) => !isOptionalPlanExercise(ex)).flatMap((ex) =>
      Array.from({ length: ex.sets }, (_, index) => ({
        exerciseName: ex.exerciseName, setNumber: index + 1, weightUsed: 10, repsCompleted: 10,
      }))
    ),
  };
  const report = buildTrainingAnalytics({
    todayDate, weekCount: 2,
    sessions: [
      oldSession("sunday", "2026-12-13", oldTitle),
      oldSession("unrelated", "2026-12-12", "Sunday circuit"),
      oldSession("saturday", "2026-12-19", oldTitle),
      catchUp,
    ],
  });
  const saturday = report.byDay.find((day) => day.dayOfWeek === 6);
  assert.equal(saturday.sessionsLogged, 1);
  assert.equal(saturday.averageLoggedSets, 1);
  assert.equal(report.weeks.at(-1).completedWorkingSets, 12);
  assert.equal(report.weeks.at(-1).plannedWorkingSets, 124);
  assert.deepEqual(report.skippedExercises, []);
  assert.equal(classifyMuscleGroup("Cable External Rotation"), "Shoulders & Rear Delts");
  assert.equal(classifyMuscleGroup("Pallof Press"), "Core");
});

test("optional Goblet Squat never triggers skipped-exercise alerts when unlogged, and counts toward Quads volume when logged", () => {
  const load = createLoader();
  const { buildTrainingAnalytics } = load("src/lib/training-analytics.ts");

  const report = buildTrainingAnalytics({
    todayDate: "2026-11-28",
    weekCount: 2,
    sessions: [
      {
        // Monday Lower A where optional Goblet Squat was skipped / left unlogged
        id: "mon-1",
        trainingDate: "2026-11-23",
        completed: true,
        notes: JSON.stringify({
          label: "Lower A",
          source: "plan",
          loadUnit: "kg",
          dayOfWeek: 1,
          skippedExercises: [{ exerciseName: "Goblet Squat", reason: "short_on_time", skippedAt: "2026-11-23T11:00:00Z" }],
        }),
        workoutPlan: null,
        sets: [
          { exerciseName: "B1 Walking Lunges", setNumber: 1, weightUsed: 16, repsCompleted: 8, actualRPE: 7 },
          { exerciseName: "B1 Walking Lunges", setNumber: 2, weightUsed: 16, repsCompleted: 8, actualRPE: 7 },
          { exerciseName: "B1 Walking Lunges", setNumber: 3, weightUsed: 16, repsCompleted: 8, actualRPE: 7 },
          { exerciseName: "Seated Calf Raise", setNumber: 1, weightUsed: 35, repsCompleted: 10, actualRPE: 6 },
          { exerciseName: "Seated Calf Raise", setNumber: 2, weightUsed: 35, repsCompleted: 10, actualRPE: 6 },
        ],
      },
      {
        // Wednesday Lower B where optional Goblet Squat WAS logged for 2 sets
        id: "wed-1",
        trainingDate: "2026-11-25",
        completed: true,
        notes: JSON.stringify({
          label: "Lower B",
          source: "plan",
          loadUnit: "kg",
          dayOfWeek: 3,
        }),
        workoutPlan: null,
        sets: [
          { exerciseName: "B1 Supported Stationary Bulgarian Split Squat", setNumber: 1, weightUsed: 12, repsCompleted: 10, actualRPE: 7 },
          { exerciseName: "Goblet Squat", setNumber: 1, weightUsed: 24, repsCompleted: 10, actualRPE: 7 },
          { exerciseName: "Goblet Squat", setNumber: 2, weightUsed: 24, repsCompleted: 10, actualRPE: 7 },
        ],
      },
    ],
  });

  assert.ok(
    !report.skippedExercises.some((s) => s.exerciseName === "Goblet Squat"),
    "Unlogged or skipped optional Goblet Squat must not appear in skipped mandatory exercise alerts"
  );
  const quads = report.muscleGroups.find((g) => g.muscleGroup === "Quads");
  assert.ok(quads);
  assert.equal(quads.completedWorkingSets, 6, "3 lunges + 1 split squat + 2 logged optional goblet squat sets");
  assert.equal(report.weeks.at(-1).completedWorkingSets, 8);
});

test("in-session swaps, extra sets, and skip states preserve saved sets and never mutate underlying templates", () => {
  const load = createLoader();
  const flex = load("src/lib/workout-flexibility.ts");

  const crunchOptions = flex.getEquipmentSubstitutions("Abdominal Crunch Machine / Plate-Weighted Decline Bench Crunch");
  assert.deepEqual(crunchOptions, ["Abdominal Crunch Machine", "Plate-Weighted Decline Bench Crunch"]);

  const originalExercises = [
    {
      id: "ex-1",
      exerciseName: "Abdominal Crunch Machine / Plate-Weighted Decline Bench Crunch",
      sets: 3,
      reps: "8-12",
      tempo: "controlled",
      restSeconds: 75,
      targetRPE: "8",
      cues: null,
      supersetGroup: null,
      exerciseType: "ACCESSORY",
    },
    {
      id: "ex-2",
      exerciseName: "Rotary Torso Machine",
      sets: 3,
      reps: "10-12 per side",
      tempo: "controlled",
      restSeconds: 75,
      targetRPE: "7",
      cues: null,
      supersetGroup: null,
      exerciseType: "ACCESSORY",
    },
  ];
  const snapshotBefore = structuredClone(originalExercises);

  // Swap slot 1 when no sets saved yet + add 1 extra set + skip slot 2
  const adjusted = flex.applySessionFlexibilityToExercises(
    originalExercises,
    {
      swaps: [
        {
          originalExerciseName: "Abdominal Crunch Machine / Plate-Weighted Decline Bench Crunch",
          swappedExerciseName: "Abdominal Crunch Machine",
          swappedAt: "2026-11-28T10:00:00Z",
        },
      ],
      skipped: [{ exerciseName: "Rotary Torso Machine", reason: "equipment_busy", skippedAt: "2026-11-28T10:01:00Z" }],
      extraSets: { "Abdominal Crunch Machine": 1 },
    },
    []
  );

  assert.equal(adjusted[0].exerciseName, "Abdominal Crunch Machine");
  assert.equal(adjusted[0].swappedFrom, "Abdominal Crunch Machine / Plate-Weighted Decline Bench Crunch");
  assert.equal(adjusted[0].sets, 4);
  assert.equal(adjusted[1].skippedReason, "equipment_busy");
  assert.deepEqual(originalExercises, snapshotBefore, "Underlying plan array is never mutated");

  // If a set was ALREADY logged under the original name, it is never relabeled
  const preservedWhenLogged = flex.applySessionFlexibilityToExercises(
    originalExercises,
    {
      swaps: [
        {
          originalExerciseName: "Abdominal Crunch Machine / Plate-Weighted Decline Bench Crunch",
          swappedExerciseName: "Abdominal Crunch Machine",
          swappedAt: "2026-11-28T10:00:00Z",
        },
      ],
      skipped: [],
      extraSets: {},
    },
    [{ exerciseName: "Abdominal Crunch Machine / Plate-Weighted Decline Bench Crunch", setNumber: 1 }]
  );
  assert.equal(
    preservedWhenLogged[0].exerciseName,
    "Abdominal Crunch Machine / Plate-Weighted Decline Bench Crunch"
  );
});

test("portable CSV formatters produce valid RFC-4180 output with human-readable labels, timed flows, skipped markers, and unit conversions", () => {
  const load = createLoader();
  const { formatWorkoutsPortableCsv, formatStepsPortableCsv, formatWeightPortableCsv } = load("src/lib/portable-export.ts");
  const { parseCSV } = load("src/lib/csv.ts");

  const workoutsCsv = formatWorkoutsPortableCsv([
    {
      id: "s1",
      trainingDate: "2026-11-27",
      startTime: "2026-11-27T14:00:00Z",
      endTime: "2026-11-27T14:35:00Z",
      completed: true,
      notes: JSON.stringify({
        label: "Upper C — Chest, rear delts, triceps and hips",
        source: "plan",
        loadUnit: "kg",
        skippedExercises: [{ exerciseName: "Hip Abduction Machine", reason: "equipment_busy", skippedAt: "2026-11-27T14:30:00Z" }],
      }),
      sets: [
        { exerciseName: "Triceps Pressdown", setNumber: 1, weightUsed: 22.5, repsCompleted: 12, duration: null, actualRPE: 7, notes: 'Rope, "smooth" tempo' },
        { exerciseName: "Kettlebell Warrior Flow", setNumber: 1, weightUsed: 12, repsCompleted: null, duration: 240, actualRPE: 6, notes: null },
      ],
    },
  ]);

  const parsedWorkoutRows = parseCSV(workoutsCsv);
  assert.equal(parsedWorkoutRows.length, 4); // header + 2 sets + 1 skipped
  assert.equal(parsedWorkoutRows[1][1], "Upper C — Chest, rear delts, triceps and hips");
  assert.equal(parsedWorkoutRows[1][4], "35");
  assert.equal(parsedWorkoutRows[1][6], "WORKING_SET");
  assert.equal(parsedWorkoutRows[1][14], 'Rope, "smooth" tempo');
  assert.equal(parsedWorkoutRows[2][6], "CONTINUOUS_FLOW");
  assert.equal(parsedWorkoutRows[2][10], "240");
  assert.equal(parsedWorkoutRows[3][6], "SKIPPED");
  assert.equal(parsedWorkoutRows[3][14], "equipment_busy");

  const stepsCsv = formatStepsPortableCsv([
    { date: "2026-11-27", steps: 9420, sleepHours: 7.5, moodRating: 8, notes: "Easy walk, steady gait" },
  ]);
  const parsedSteps = parseCSV(stepsCsv);
  assert.equal(parsedSteps[1][1], "9420");
  assert.equal(parsedSteps[1][4], "Easy walk, steady gait");

  const weightCsv = formatWeightPortableCsv([
    { date: "2026-11-27", weight: 220, bodyFatPercent: null, status: "NORMAL", timeOfDay: "MORNING", notes: null },
  ]);
  const parsedWeight = parseCSV(weightCsv);
  assert.equal(parsedWeight[1][1], "220");
  assert.equal(parsedWeight[1][2], "99.8");
});
