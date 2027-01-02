import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createRequire } from "node:module";
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const ts = require("typescript");

function createLoader() {
  const cache = new Map();

  function load(filePath) {
    const absPath = resolve(filePath);
    if (cache.has(absPath)) {
      return cache.get(absPath).exports;
    }

    const source = readFileSync(absPath, "utf8");
    const transpiled = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
      fileName: absPath,
    }).outputText;

    const mod = { exports: {} };
    cache.set(absPath, mod);

    const localRequire = (specifier) => {
      if (specifier.startsWith("@/")) {
        return load(resolve("src", `${specifier.slice(2)}.ts`));
      }
      if (specifier.startsWith(".")) {
        return load(resolve(dirname(absPath), `${specifier}.ts`));
      }
      return require(specifier);
    };

    const wrapper = `(function (exports, require, module, __filename, __dirname) {\n${transpiled}\n})`;
    const compiled = vm.runInThisContext(wrapper, { filename: absPath });
    compiled(mod.exports, localRequire, mod, absPath, dirname(absPath));

    return mod.exports;
  }

  return load;
}

const load = createLoader();
const weight = load("src/lib/weight.ts");
const oneOff = load("src/lib/one-off-workout-plans.ts");
const planPreview = load("src/lib/plan-preview.ts");
const workoutPlan = load("src/lib/default-workout-plan.ts");
const dates = load("src/lib/dates.ts");
const mobility = load("src/lib/mobility.ts");
const { classifyMuscleGroup } = load("src/lib/training-analytics.ts");

function makeWeightEntry(overrides) {
  return {
    id: overrides.id ?? `w-${overrides.date}`,
    userId: "user-1",
    date: overrides.date,
    weight: overrides.weight,
    bodyFatPercent: overrides.bodyFatPercent ?? null,
    status: overrides.status ?? "NORMAL",
    timeOfDay: overrides.timeOfDay ?? null,
    notes: overrides.notes ?? null,
    createdAt: overrides.createdAt ?? `${overrides.date}T12:00:00.000Z`,
  };
}

// ---------------------------------------------------------------------------
// Part 1: Pure Weight Helpers (src/lib/weight.ts)
// ---------------------------------------------------------------------------

test("groupWeightEntriesByMonth groups descending by month with accurate labels, counts, and 1-decimal averages", () => {
  assert.deepEqual(weight.groupWeightEntriesByMonth([]), []);

  const entries = [
    makeWeightEntry({ id: "nov-1", date: "2026-11-15", weight: 262.4 }),
    makeWeightEntry({ id: "jan-1", date: "2027-01-01", weight: 251.2 }),
    makeWeightEntry({ id: "dec-1", date: "2026-12-03", weight: 258.0 }),
    makeWeightEntry({ id: "dec-2", date: "2026-12-28", weight: 253.7 }),
    makeWeightEntry({ id: "jan-2", date: "2027-01-02", weight: 250.5 }),
    makeWeightEntry({ id: "dec-3", date: "2026-12-14", weight: 256.4 }),
  ];

  const groups = weight.groupWeightEntriesByMonth(entries);
  assert.equal(groups.length, 3);
  assert.deepEqual(
    groups.map((g) => g.monthKey),
    ["2027-01", "2026-12", "2026-11"]
  );

  assert.equal(groups[0].monthLabel, "January 2027");
  assert.equal(groups[0].count, 2);
  assert.equal(groups[0].averageWeight, 250.9); // (251.2 + 250.5) / 2 = 250.85 -> 250.9
  assert.deepEqual(
    groups[0].entries.map((e) => e.id),
    ["jan-2", "jan-1"]
  );

  assert.equal(groups[1].monthLabel, "December 2026");
  assert.equal(groups[1].count, 3);
  assert.equal(groups[1].averageWeight, 256); // (258.0 + 256.4 + 253.7) / 3 = 256.033 -> 256.0
  assert.deepEqual(
    groups[1].entries.map((e) => e.id),
    ["dec-2", "dec-3", "dec-1"]
  );

  assert.equal(groups[2].monthLabel, "November 2026");
  assert.equal(groups[2].count, 1);
  assert.equal(groups[2].averageWeight, 262.4);
});

test("computeEntryDeltas computes day-over-day deltas including same-day createdAt tie-breaking and null for earliest", () => {
  const entries = [
    makeWeightEntry({ id: "d3", date: "2027-01-03", weight: 250.0, createdAt: "2027-01-03T12:00:00.000Z" }),
    makeWeightEntry({ id: "d2-pm", date: "2027-01-02", weight: 251.4, createdAt: "2027-01-02T20:00:00.000Z" }),
    makeWeightEntry({ id: "d1", date: "2027-01-01", weight: 252.0, createdAt: "2027-01-01T08:00:00.000Z" }),
    makeWeightEntry({ id: "d2-am", date: "2027-01-02", weight: 250.8, createdAt: "2027-01-02T07:30:00.000Z" }),
    makeWeightEntry({ id: "d4", date: "2027-01-04", weight: 250.0, createdAt: "2027-01-04T08:00:00.000Z" }),
  ];

  const deltas = weight.computeEntryDeltas(entries);
  assert.equal(deltas.get("d1"), null);
  assert.equal(deltas.get("d2-am"), -1.2); // 250.8 - 252.0
  assert.equal(deltas.get("d2-pm"), 0.6);  // 251.4 - 250.8 (same-day tie-breaker by createdAt)
  assert.equal(deltas.get("d3"), -1.4);    // 250.0 - 251.4
  assert.equal(deltas.get("d4"), 0);       // 250.0 - 250.0
  assert.equal(Object.is(deltas.get("d4"), -0), false);
});

test("compute30DayRange anchors low30/high30 to referenceDate while capturing earlier allTimeLow", () => {
  assert.deepEqual(weight.compute30DayRange([]), {
    low30: null,
    high30: null,
    allTimeLow: null,
    allTimeLowDate: null,
  });

  const entries = [
    // >30 days before 2027-01-02: holds the all-time low
    makeWeightEntry({ id: "old-low", date: "2026-10-15", weight: 244.6 }),
    // Exactly 30 days before 2027-01-02 -> outside 30-day window (daysAgo === 30)
    makeWeightEntry({ id: "day-30", date: "2026-12-03", weight: 265.0 }),
    // Exactly 29 days before 2027-01-02 -> inside 30-day window (daysAgo === 29)
    makeWeightEntry({ id: "day-29", date: "2026-12-04", weight: 259.2 }),
    makeWeightEntry({ id: "mid", date: "2026-12-20", weight: 252.4 }),
    makeWeightEntry({ id: "latest", date: "2027-01-02", weight: 249.8 }),
    // Future relative to referenceDate -> excluded from 30-day window
    makeWeightEntry({ id: "future", date: "2027-01-05", weight: 248.0 }),
  ];

  const summary = weight.compute30DayRange(entries, "2027-01-02");
  assert.deepEqual(summary, {
    low30: 249.8,
    high30: 259.2,
    allTimeLow: 244.6,
    allTimeLowDate: "2026-10-15",
  });
});

test("computeWeeklyConsistency counts distinct calendar days within last 7 days and excludes older or duplicate days", () => {
  assert.deepEqual(weight.computeWeeklyConsistency([], "2027-01-02"), {
    loggedDays: 0,
    windowDays: 7,
  });

  const entries = [
    // 7 days before 2027-01-02 -> excluded (window is daysAgo 0..6)
    makeWeightEntry({ id: "old", date: "2026-12-26", weight: 255.0 }),
    // 6 days before -> included (1)
    makeWeightEntry({ id: "d1", date: "2026-12-27", weight: 254.2 }),
    // Multiple weigh-ins on same day -> count as 1 distinct day (2)
    makeWeightEntry({ id: "d2-a", date: "2026-12-30", weight: 253.1, createdAt: "2026-12-30T07:00:00.000Z" }),
    makeWeightEntry({ id: "d2-b", date: "2026-12-30", weight: 254.0, createdAt: "2026-12-30T21:00:00.000Z" }),
    // Today -> included (3)
    makeWeightEntry({ id: "d3", date: "2027-01-02", weight: 251.8 }),
    // Future relative to todayDate -> excluded
    makeWeightEntry({ id: "future", date: "2027-01-03", weight: 251.0 }),
  ];

  assert.deepEqual(weight.computeWeeklyConsistency(entries, "2027-01-02"), {
    loggedDays: 3,
    windowDays: 7,
  });
});

test("filterWeightHistory and getNewLowEntryIds filter accurately across all, fasting, new_lows, and with_notes", () => {
  const entries = [
    makeWeightEntry({ id: "e1", date: "2026-12-01", weight: 260.0, status: "BASELINE", notes: "Initial weigh-in" }),
    makeWeightEntry({ id: "e2", date: "2026-12-05", weight: 258.5, status: "FASTING", notes: "   \t\n  " }),
    makeWeightEntry({ id: "e3", date: "2026-12-10", weight: 258.5, status: "NORMAL", notes: null }),
    makeWeightEntry({ id: "e4", date: "2026-12-15", weight: 259.2, status: "FASTING", notes: "Salty dinner" }),
    makeWeightEntry({ id: "e5", date: "2026-12-20", weight: 256.8, status: "NORMAL", notes: "" }),
  ];

  // e1 is baseline (never a "new low"); e2 breaks 260.0; e3 ties 258.5 (not strictly lower); e5 breaks 258.5
  const newLowIds = weight.getNewLowEntryIds(entries);
  assert.deepEqual([...newLowIds].sort(), ["e2", "e5"]);

  assert.deepEqual(
    weight.filterWeightHistory(entries, "all").map((e) => e.id),
    ["e1", "e2", "e3", "e4", "e5"]
  );
  assert.deepEqual(
    weight.filterWeightHistory(entries, "fasting").map((e) => e.id),
    ["e2", "e4"]
  );
  assert.deepEqual(
    weight.filterWeightHistory(entries, "new_lows").map((e) => e.id),
    ["e2", "e5"]
  );
  assert.deepEqual(
    weight.filterWeightHistory(entries, "with_notes").map((e) => e.id),
    ["e1", "e4"]
  );
});

test("getBmiCategory, computeWeeksRemaining, and buildEnrichedChartData handle thresholds and edge cases", () => {
  // getBmiCategory
  assert.equal(weight.getBmiCategory(null), null);
  assert.equal(weight.getBmiCategory(Number.NaN), null);
  assert.equal(weight.getBmiCategory(18.4), "Underweight");
  assert.equal(weight.getBmiCategory(18.5), "Healthy");
  assert.equal(weight.getBmiCategory(24.9), "Healthy");
  assert.equal(weight.getBmiCategory(25.0), "Overweight");
  assert.equal(weight.getBmiCategory(29.9), "Overweight");
  assert.equal(weight.getBmiCategory(30.0), "Obese");
  assert.equal(weight.getBmiCategory(37.2), "Obese");

  // computeWeeksRemaining
  assert.equal(weight.computeWeeksRemaining(250, 220, -1.5), 20);
  assert.equal(weight.computeWeeksRemaining(250, 220, -1.7), 17.6);
  assert.equal(weight.computeWeeksRemaining(160, 175, 0.5), 30);
  assert.equal(weight.computeWeeksRemaining(250, 220, 0.5), null);  // wrong direction
  assert.equal(weight.computeWeeksRemaining(250, 220, 0), null);    // zero rate
  assert.equal(weight.computeWeeksRemaining(250, 220, -0.05), null); // >260 weeks
  assert.equal(weight.computeWeeksRemaining(null, 220, -1.5), null);

  // buildEnrichedChartData
  assert.deepEqual(weight.buildEnrichedChartData([]), []);

  const enriched = weight.buildEnrichedChartData([
    makeWeightEntry({
      id: "c1-am",
      date: "2027-01-01",
      weight: 252.0,
      status: "FASTING",
      bodyFatPercent: 27.4,
      createdAt: "2027-01-01T07:00:00.000Z",
    }),
    makeWeightEntry({
      id: "c1-pm",
      date: "2027-01-01",
      weight: 254.0,
      status: "NORMAL",
      bodyFatPercent: null,
      createdAt: "2027-01-01T20:00:00.000Z",
    }),
    // Gap on 2027-01-02
    makeWeightEntry({
      id: "c3",
      date: "2027-01-03",
      weight: 250.0,
      status: "FASTING",
      bodyFatPercent: 27.1,
      createdAt: "2027-01-03T07:30:00.000Z",
    }),
  ]);

  assert.equal(enriched.length, 3);
  assert.equal(enriched[0].date, "2027-01-01");
  assert.equal(enriched[0].weight, 253); // daily average of 252 and 254
  assert.equal(enriched[0].avg7, 253);
  assert.equal(enriched[0].status, "NORMAL"); // latest createdAt on that day
  assert.equal(enriched[0].bodyFatPercent, 27.4); // falls back to earlier entry with non-null BF%
  assert.equal(enriched[0].deltaVsAvg7, 0);

  assert.equal(enriched[1].date, "2027-01-02");
  assert.equal(enriched[1].weight, null);
  assert.equal(enriched[1].avg7, 253);
  assert.equal(enriched[1].status, null);
  assert.equal(enriched[1].bodyFatPercent, null);
  assert.equal(enriched[1].deltaVsAvg7, null);

  assert.equal(enriched[2].date, "2027-01-03");
  assert.equal(enriched[2].weight, 250);
  assert.equal(enriched[2].avg7, 251.5); // average of daily values [253, 250]
  assert.equal(enriched[2].status, "FASTING");
  assert.equal(enriched[2].bodyFatPercent, 27.1);
  assert.equal(enriched[2].deltaVsAvg7, -1.5);
});

// ---------------------------------------------------------------------------
// Part 2: Saturday 2027-01-02 One-Off Catch-Up vs. 2027-01-09 Standard Saturday
// ---------------------------------------------------------------------------

test("Saturday 2027-01-02 returns the 13-exercise 37-set merged catch-up with compounds first and clean merges", () => {
  const jan2OneOff = oneOff.getOneOffWorkoutDayForDate("2027-01-02");
  const jan2Plan = planPreview.getPlanDayForDate("2027-01-02", 6);

  assert.equal(jan2OneOff, oneOff.SATURDAY_JAN_2_2027_CATCH_UP_PLAN);
  assert.equal(jan2Plan, oneOff.SATURDAY_JAN_2_2027_CATCH_UP_PLAN);
  assert.equal(jan2Plan.dayOfWeek, 6);
  assert.equal(jan2Plan.sessionName, "Saturday — Catch-up & weak-point pump (2 Jan)");

  // 13 deduplicated exercises, 37 total mandatory sets (19 missed Mon-Fri + 18 Sat)
  assert.equal(jan2Plan.exercises.length, 13);
  assert.equal(new Set(jan2Plan.exercises.map((e) => e.exerciseName)).size, 13);
  const mandatorySets = jan2Plan.exercises
    .filter((e) => !workoutPlan.isOptionalPlanExercise(e))
    .reduce((sum, e) => sum + e.sets, 0);
  const optionalSets = jan2Plan.exercises
    .filter((e) => workoutPlan.isOptionalPlanExercise(e))
    .reduce((sum, e) => sum + e.sets, 0);
  assert.equal(mandatorySets, 37);
  assert.equal(optionalSets, 0);

  // Heavier missed compounds appear FIRST while fresh
  assert.equal(jan2Plan.exercises[0].exerciseName, "B3 Pendulum Squat / Goblet Squat");
  assert.equal(jan2Plan.exercises[0].sets, 2);
  assert.equal(jan2Plan.exercises[1].exerciseName, "A1 Incline Machine Chest Press");
  assert.equal(jan2Plan.exercises[1].sets, 1);

  // Overlapping exercises merged cleanly
  const setsByName = new Map(jan2Plan.exercises.map((e) => [e.exerciseName, e.sets]));
  assert.equal(setsByName.get("Machine Glute Kickback"), 4);
  assert.equal(setsByName.get("Hip Abduction Machine"), 4);
  assert.equal(
    setsByName.get("Abdominal Crunch Machine / Plate-Weighted Decline Bench Crunch"),
    4
  );
  assert.equal(setsByName.get("Rotary Torso Machine"), 5);

  // Full ordered set breakdown
  assert.deepEqual(
    jan2Plan.exercises.map((e) => [e.exerciseName, e.sets]),
    [
      ["B3 Pendulum Squat / Goblet Squat", 2],
      ["A1 Incline Machine Chest Press", 1],
      ["A1 Seated Machine Chest Fly", 3],
      ["A2 Reverse Pec Deck / Seated Machine Reverse Fly", 3],
      ["C2 Seated Leg Curl", 1],
      ["Hip Adduction Machine", 1],
      ["Machine Glute Kickback", 4],
      ["Hip Abduction Machine", 4],
      ["Abdominal Crunch Machine / Plate-Weighted Decline Bench Crunch", 4],
      ["Rotary Torso Machine", 5],
      ["Reverse EZ-Bar Curl", 3],
      ["Hammer Curl (Rope or Dumbbell)", 3],
      ["Kettlebell Farmer Walk", 3],
    ]
  );

  // Preview and ID helpers
  assert.equal(oneOff.getOneOffPlanIdForDate("2027-01-02"), "one-off-plan:2027-01-02");
  assert.equal(oneOff.parseOneOffPlanDateFromId("one-off-plan:2027-01-02"), "2027-01-02");

  const preview = oneOff.buildOneOffPlanPreview("2027-01-02");
  assert.ok(preview);
  assert.equal(preview.id, "one-off-plan:2027-01-02");
  assert.equal(preview.dayOfWeek, 6);
  assert.equal(preview.isActive, false);
  assert.equal(preview.sessionName, oneOff.SATURDAY_JAN_2_2027_SESSION_NAME);
  assert.equal(preview.exercises.length, 13);
  assert.deepEqual(
    preview.exercises.map((e) => e.sortOrder),
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
  );
});

test("Saturday 2027-01-09 automatically returns to the standard 18-set Saturday Weak-Point Pump with zero shoulders", () => {
  assert.equal(oneOff.getOneOffWorkoutDayForDate("2027-01-09"), null);
  assert.equal(oneOff.getOneOffPlanIdForDate("2027-01-09"), null);
  assert.equal(oneOff.buildOneOffPlanPreview("2027-01-09"), null);

  const jan9Plan = planPreview.getPlanDayForDate("2027-01-09", 6);
  assert.equal(jan9Plan, planPreview.getPlanDay(6));
  assert.equal(jan9Plan.sessionName, "Saturday — Weak-point pump: glutes, abs and forearms");
  assert.equal(jan9Plan.exercises.length, 6);
  assert.equal(
    jan9Plan.exercises.reduce((sum, e) => sum + e.sets, 0),
    18
  );

  for (const ex of jan9Plan.exercises) {
    assert.notEqual(
      classifyMuscleGroup(ex.exerciseName),
      "Shoulders & Rear Delts",
      `Standard Saturday exercise "${ex.exerciseName}" must not include direct shoulder work`
    );
  }
});

// ---------------------------------------------------------------------------
// Part 3: Sunday (dayOfWeek: 0) Complete Rest Day (No Lifting, No Sauna)
// ---------------------------------------------------------------------------

test("Sunday is a Complete Rest Day with zero lifting sets and zero optional sauna prompts", () => {
  assert.equal(planPreview.getPlanDay(0), null);
  assert.equal(planPreview.getPlanDayForDate("2027-01-03", 0), null);
  assert.equal(planPreview.isStepGoalSuspendedByPlan("2027-01-03"), true);
  assert.equal(planPreview.isStepGoalSuspendedByPlan("2027-01-02"), false);

  const restInfo = workoutPlan.getRestDayInfo(0);
  assert.equal(restInfo.title, "Complete Rest Day — Sleep & Stay Home");
  assert.match(restInfo.description, /no lifting/i);
  assert.match(restInfo.description, /no sauna/i);
  assert.match(restInfo.description, /sleep.*stay home/i);
  assert.doesNotMatch(
    [restInfo.eyebrow, restInfo.title, restInfo.shortLabel, restInfo.description, ...restInfo.details].join(" "),
    /sauna is optional|optional sauna|15[–-]20 min(?:ute)? sauna|sauna only/i
  );

  // Sunday training day label
  const sundayUtc = new Date("2027-01-03T15:00:00Z"); // Sunday 10:00 AM America/New_York
  assert.equal(dates.getTrainingDayNumber(sundayUtc, "America/New_York"), null);
  assert.equal(dates.getTrainingDayLabel(sundayUtc, "America/New_York"), "Complete Rest");

  // Sunday mobility program
  const sundayMobility = mobility.getMobilityProgram(0);
  assert.equal(sundayMobility.sessionTitle, "Complete Rest Day — Sleep & Stay Home");
  assert.equal(sundayMobility.trainingRole, "Complete Rest Day — Sleep & Stay Home");
  const mobilityCopy = [
    sundayMobility.sessionTitle,
    sundayMobility.trainingRole,
    sundayMobility.todayPurpose,
    sundayMobility.adaptationNote,
    sundayMobility.completionSummary,
    ...sundayMobility.focus.flatMap((item) => [item.label, item.value, item.note]),
    ...sundayMobility.blocks.map((block) => block.title),
  ].join(" ");
  assert.doesNotMatch(
    mobilityCopy,
    /sauna is optional|optional sauna|15[–-]20 min(?:ute)? sauna|sauna only/i
  );
});

test("tracking start prefers the earliest baseline, then the first entry, without sorting the input", () => {
  const entries = [
    makeWeightEntry({ date: "2026-12-01", status: "BASELINE", weight: 210 }),
    makeWeightEntry({ date: "2026-11-15", weight: 211 }),
    makeWeightEntry({ date: "2026-11-20", status: "BASELINE", weight: 209 }),
  ];
  assert.equal(weight.startTrackingDate(entries), "2026-11-20");
  assert.equal(weight.firstTrackingEntry(entries).weight, 209);
  assert.equal(weight.startTrackingDate(entries.map(e => ({ ...e, status: "NORMAL" }))), "2026-11-15");
  assert.equal(weight.startTrackingDate([]), null);
  assert.equal(entries[0].weight, 210);
});

const { parseDrillDuration } = load("src/lib/drill-timer.ts");
const { filterPrWall, filterHistory, formatWeeklySummary } = load("src/lib/training-review.ts");

test("drill timers parse hold duration independently of sets, ranges, and sided instructions", () => {
  assert.deepEqual(parseDrillDuration("2 rounds x 10–30 seconds per side"), { seconds: 10, bilateral: true });
  assert.deepEqual(parseDrillDuration("45 sec/foot"), { seconds: 45, bilateral: true });
  assert.deepEqual(parseDrillDuration("1.5 minutes"), { seconds: 90, bilateral: false });
  assert.deepEqual(parseDrillDuration("2 sets of 6 reps"), { seconds: 30, bilateral: false });
  assert.deepEqual(parseDrillDuration("15s each stance"), { seconds: 15, bilateral: true });
});

const records = [
  { exerciseName: "Squat", muscleGroup: "Quads", topWeightKg: 90, bestE1rmKg: 100, lastLoggedDate: "2026-12-03" },
  { exerciseName: "Biceps Curl", muscleGroup: "Arms & Forearms", topWeightKg: 30, bestE1rmKg: 40, lastLoggedDate: "2027-01-02" },
  { exerciseName: "Chest Press", muscleGroup: "Chest", topWeightKg: 80, bestE1rmKg: 110, lastLoggedDate: "2026-12-04" },
  { exerciseName: "Pallof Press", muscleGroup: "Core", topWeightKg: 0, bestE1rmKg: null, lastLoggedDate: null },
];
const wall = (filter, sort = "Most recent") => filterPrWall(records, filter, sort, "2027-01-02").map(r => r.exerciseName);

test("PR Wall filters handle unlogged lifts, upper/lower groups, compounds and the 30-day boundary", () => {
  assert.deepEqual(wall("Recent 30d"), ["Biceps Curl", "Chest Press"]);
  assert.deepEqual(wall("Upper"), ["Biceps Curl", "Chest Press"]);
  assert.deepEqual(wall("Lower"), ["Squat"]);
  assert.deepEqual(wall("Compounds"), ["Chest Press", "Squat"]);
});

test("PR Wall sorts by actual load or best estimated max and leaves the directory unchanged", () => {
  assert.deepEqual(wall("All", "Heaviest"), ["Squat", "Chest Press", "Biceps Curl", "Pallof Press"]);
  assert.deepEqual(wall("All", "Est. 1RM"), ["Chest Press", "Squat", "Biceps Curl", "Pallof Press"]);
  assert.equal(records[0].exerciseName, "Squat");
});

test("history searches session and movement names, intersects filters and keeps custom sessions distinct", () => {
  const sessions = [
    { label: "Push", exercises: ["Chest Press"], completionStatus: "complete", prCount: 1 },
    { label: "Tuesday", exercises: ["Cable row"], completionStatus: "partial", missedSets: 1 },
    { label: "Custom", exercises: ["Cable row"], completionStatus: "custom", prCount: 0 },
  ];
  assert.deepEqual(filterHistory(sessions, " PUSH ", "complete"), [sessions[0]]);
  assert.deepEqual(filterHistory(sessions, "row", "partial"), [sessions[1]]);
  assert.deepEqual(filterHistory(sessions, "cable", "prs"), []);
  assert.deepEqual(filterHistory(sessions, "press", "prs"), [sessions[0]]);
  assert.deepEqual(filterHistory(sessions, "", "all"), sessions);
});

test("weekly recap includes compliance, sets, and load records and handles empty targets", () => {
  const week = { weekStart: "2026-12-28", completedSessions: 1, completedWorkingSets: 15, plannedWorkingSets: 20 };
  assert.equal(formatWeeklySummary(week, ["Row · 45 kg"]),
    "Training · Week of 2026-12-28\n1 completed session · 15/20 working sets · 75% of plan\nLoad PRs (1)\n- Row · 45 kg");
  assert.match(formatWeeklySummary({ ...week, plannedWorkingSets: 0 }, []), /No set target\nNo new load PRs$/);
});

test("weekly records include a midweek PR and muscle drill-down uses the most trained movement", () => {
  const { buildTrainingAnalytics } = load("src/lib/training-analytics.ts");
  const sessions = [30, 45, 40].map((weightUsed, index) => ({
    id: String(index), trainingDate: ["2026-12-23", "2026-12-29", "2027-01-01"][index],
    completed: true, notes: JSON.stringify({ label: "Pull", source: "plan", loadUnit: "kg" }),
    sets: [{ setNumber: 1, exerciseName: "Cable Row", weightUsed, repsCompleted: 8 }],
  }));
  const report = buildTrainingAnalytics({ sessions, todayDate: "2027-01-02" });
  assert.deepEqual(report.weeklyRecords, ["Cable Row · 45 kg"]);
  assert.equal(report.muscleGroups[0].leadingExercise, "Cable Row");
});

test("the weigh-in chart retains separate same-day readings, chronological changes and calendar gaps", () => {
  const series = weight.buildWeighInSeries([
    makeWeightEntry({ id: "pm", date: "2027-01-01", createdAt: "2027-01-01T19:00:00Z", weight: 181 }),
    makeWeightEntry({ id: "am", date: "2027-01-01", createdAt: "2027-01-01T07:00:00Z", weight: 180, status: "FASTING" }),
    makeWeightEntry({ date: "2027-01-04", weight: 179.8, bodyFatPercent: 22 }),
  ]);
  assert.deepEqual(series.map(p => [p.weight, p.delta]), [[180, null], [181, 1], [179.8, -1.2]]);
  assert.equal(series[0].status, "FASTING");
  assert.equal(series[2].bodyFatPercent, 22);
  assert.ok(series[1].time > series[0].time && series[1].time < Date.parse("2027-01-02"));
  assert.equal(series[2].time - series[0].time, 3 * 86400000);
});
