import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const ts = require("typescript");

function createEnv(sharedStorage = new Map()) {
  const modules = new Map();
  const window = new EventTarget();
  Object.assign(window, {
    localStorage: {
      get length() {
        return sharedStorage.size;
      },
      key: (i) => [...sharedStorage.keys()][i] ?? null,
      getItem: (k) => sharedStorage.get(k) ?? null,
      setItem: (k, v) => sharedStorage.set(k, v),
      removeItem: (k) => sharedStorage.delete(k),
    },
    setInterval: (fn) => fn,
    clearInterval: () => {},
    setTimeout: (fn) => {
      fn();
      return fn;
    },
    clearTimeout: () => {},
    confirm: () => true,
  });
  const document = new EventTarget();
  document.visibilityState = "visible";

  function load(path) {
    let filename = resolve(path);
    if (!existsSync(filename)) filename += existsSync(filename + ".tsx") ? ".tsx" : ".ts";
    if (modules.has(filename)) return modules.get(filename).exports;
    const compiled = { exports: {} };
    modules.set(filename, compiled);
    const output = ts.transpileModule(readFileSync(filename, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
      },
      fileName: filename,
    }).outputText;
    vm.runInNewContext(
      output,
      {
        module: compiled,
        exports: compiled.exports,
        window,
        document,
        Date,
        Map,
        Set,
        JSON,
        Error,
        Number,
        FormData,
        Event,
        navigator: { onLine: true },
        crypto: { randomUUID },
        require: (id) => {
          if (id === "@/lib/utils") return { cn: (...p) => p.filter(Boolean).join(" ") };
          if (id.startsWith("@/")) return load(id.replace("@/", "src/"));
          if (id.startsWith(".")) return load(resolve(dirname(filename), id));
          return require(id);
        },
      },
      { filename }
    );
    return compiled.exports;
  }

  return {
    storage: sharedStorage,
    window,
    catchUp: load("src/lib/weekly-catch-up.ts"),
    oneOff: load("src/lib/one-off-workout-plans.ts"),
    convenience: load("src/lib/workout-convenience.ts"),
    analytics: load("src/lib/training-analytics.ts"),
    plan: load("src/lib/default-workout-plan.ts"),
    session: load("src/lib/training-session.ts"),
    meta: load("src/lib/workout-session-meta.ts"),
  };
}

test("Saturday catch-up credits weekday swaps and variations and does not suggest retired finishers", () => {
  const env = createEnv();
  const { computeWeeklyCatchUpReport, buildCatchUpWorkoutExercises } = env.catchUp;
  const { DEFAULT_WORKOUT_PLAN } = env.plan;
  const { serializeWorkoutSessionMeta } = env.meta;
  const { KETTLEBELL_FLOWS } = env.session;

  // Saturday before the workout evaluates only Monday through Friday.
  const mondayNotes = serializeWorkoutSessionMeta({
    label: "Lower A",
    source: "plan",
    loadUnit: "kg",
    dayOfWeek: 1,
    swaps: [
      {
        originalExerciseName: "B1 Walking Lunges",
        swappedExerciseName: "Dumbbell Lunges",
        swappedAt: "2026-12-07T10:00:00.000Z",
      },
    ],
  });
  // Monday: swapped Dumbbell Lunges (3), Pendulum Squat / Goblet Squat logged as Goblet Squat (3), 2 of 3 calves, full rest of Lower A = 19 logged of 20
  const mondaySets = [
    { exerciseName: "Lying Leg Curl", setNumber: 1, weightUsed: 35, repsCompleted: 12 },
    { exerciseName: "F2 Hip Adduction Machine", setNumber: 1, weightUsed: 45, repsCompleted: 12 },
    { exerciseName: "F2 Hip Adduction Machine", setNumber: 2, weightUsed: 45, repsCompleted: 12 },
    { exerciseName: "F1 Hip Abduction Machine", setNumber: 1, weightUsed: 45, repsCompleted: 12 },
    { exerciseName: "F1 Hip Abduction Machine", setNumber: 2, weightUsed: 45, repsCompleted: 12 },
    { exerciseName: "Dumbbell Lunges", setNumber: 1, weightUsed: 15, repsCompleted: 8 },
    { exerciseName: "Dumbbell Lunges", setNumber: 2, weightUsed: 15, repsCompleted: 8 },
    { exerciseName: "Dumbbell Lunges", setNumber: 3, weightUsed: 15, repsCompleted: 8 },
    { exerciseName: "Goblet Squat", setNumber: 1, weightUsed: 24, repsCompleted: 10 },
    { exerciseName: "Goblet Squat", setNumber: 2, weightUsed: 24, repsCompleted: 10 },
    { exerciseName: "Goblet Squat", setNumber: 3, weightUsed: 24, repsCompleted: 10 },
    { exerciseName: "Seated Calf Raise", setNumber: 1, weightUsed: 30, repsCompleted: 12 },
    { exerciseName: "Seated Calf Raise", setNumber: 2, weightUsed: 30, repsCompleted: 12 },
    { exerciseName: "E1 Seated Leg Curl — Working Sets", setNumber: 1, weightUsed: 40, repsCompleted: 10 },
    { exerciseName: "E1 Seated Leg Curl — Working Sets", setNumber: 2, weightUsed: 40, repsCompleted: 10 },
    { exerciseName: "E1 Seated Leg Curl — Working Sets", setNumber: 3, weightUsed: 40, repsCompleted: 10 },
    { exerciseName: "D1 Seated Leg Extension", setNumber: 1, weightUsed: 45, repsCompleted: 12 },
    { exerciseName: "Triceps Pressdown, bar", setNumber: 1, weightUsed: 25, repsCompleted: 12 },
    { exerciseName: "Triceps Pressdown, bar", setNumber: 2, weightUsed: 25, repsCompleted: 12 },
  ];

  // Friday: full 18 mandatory sets (without optional Kettlebell Warrior Flow)
  const fridayDay = DEFAULT_WORKOUT_PLAN.find((d) => d.dayOfWeek === 5);
  const fridaySets = fridayDay.exercises
    .filter((ex) => ex.exerciseName !== KETTLEBELL_FLOWS.fridayWarrior)
    .flatMap((ex) =>
      Array.from({ length: ex.sets }, (_, i) => ({
        exerciseName: ex.exerciseName,
        setNumber: i + 1,
        weightUsed: 30,
        repsCompleted: ex.exerciseType === "TIMED" ? null : 10,
        duration: ex.exerciseType === "TIMED" ? 60 : null,
      }))
    );

  const report = computeWeeklyCatchUpReport({
    todayDate: "2026-12-12",
    completedSessions: [
      { id: "mon", trainingDate: "2026-12-07", completed: true, notes: mondayNotes, workoutPlan: { dayOfWeek: 1, sessionName: "Lower A" }, sets: mondaySets },
      { id: "fri", trainingDate: "2026-12-11", completed: true, notes: null, workoutPlan: { dayOfWeek: 5, sessionName: "Upper C" }, sets: fridaySets },
    ],
    planDays: DEFAULT_WORKOUT_PLAN,
  });

  assert.equal(report.isSaturday, true);
  assert.equal(report.isRestDay, false);
  assert.equal(report.weekStart, "2026-12-07");
  assert.equal(report.weekEnd, "2026-12-13");
  assert.equal(report.evaluatedDaysCount, 5);
  assert.equal(report.dayBreakdown.find((d) => d.dayOfWeek === 6).status, "upcoming");
  assert.equal(report.dayBreakdown.find((d) => d.dayOfWeek === 6).plannedSets, 18);
  assert.equal(report.dayBreakdown.find((d) => d.dayOfWeek === 0).status, "rest");
  assert.equal(report.dayBreakdown.find((d) => d.dayOfWeek === 0).plannedSets, 0);
  assert.ok(report.deficitExercises.every((item) => !item.sourceDays.includes("Sat")));
  assert.equal(report.dayBreakdown.find((d) => d.dayOfWeek === 5).status, "completed");
  // Swapped B1 Walking Lunges was fully credited (3/3) so it must NOT appear as a deficit
  assert.equal(report.deficitExercises.some((e) => /Walking Lunges/i.test(e.exerciseName)), false);
  // Seated Calf Raise had 2 of 3 logged -> 1 set remaining
  const calf = report.deficitExercises.find((e) => e.exerciseName === "Seated Calf Raise");
  assert.ok(calf);
  assert.equal(calf.remainingSets, 1);
  assert.deepEqual(Array.from(calf.sourceDays), ["Mon"]);
  assert.equal(report.deficitExercises.some((e) => e.exerciseName === KETTLEBELL_FLOWS.fridayWarrior), false);
  assert.equal(report.missedFlows.length, 0);

  // Total mandatory planned across Mon–Fri is 106 (20+23+21+24+18); logged = 19 (Mon) + 18 (Fri) = 37 -> 69 deficit sets
  assert.equal(report.totalPlannedSoFar, 106);
  assert.equal(report.totalLoggedWorkingSets, 37);
  assert.equal(report.totalDeficitSets, 69);

  // Sunday is rest. The full week includes the 18 Saturday sets exactly once.
  const fullWeekReport = computeWeeklyCatchUpReport({
    todayDate: "2026-12-13",
    includeTodayUncompleted: true,
    completedSessions: [
      { id: "mon", trainingDate: "2026-12-07", completed: true, notes: mondayNotes, workoutPlan: { dayOfWeek: 1, sessionName: "Lower A" }, sets: mondaySets },
      { id: "fri", trainingDate: "2026-12-11", completed: true, notes: null, workoutPlan: { dayOfWeek: 5, sessionName: "Upper C" }, sets: fridaySets },
    ],
    planDays: DEFAULT_WORKOUT_PLAN,
  });
  assert.equal(fullWeekReport.evaluatedDaysCount, 6);
  assert.equal(fullWeekReport.isRestDay, true);
  assert.equal(fullWeekReport.totalPlannedSoFar, 124);
  assert.equal(fullWeekReport.totalDeficitSets, 87);
  assert.ok(fullWeekReport.deficitExercises.some((item) => item.sourceDays.includes("Sat")));
  assert.ok(fullWeekReport.deficitExercises.every((item) => !/captain|hanging leg raise/i.test(item.exerciseName)));

  // Trimming and building one-off catch-up exercises works cleanly
  const trimmed = buildCatchUpWorkoutExercises(
    [{ ...calf, sets: 1 }],
    report.missedFlows
  );
  assert.equal(trimmed.length, 1);
  assert.equal(trimmed[0].name, "Seated Calf Raise");
  assert.equal(trimmed[0].sets, 1);
});

test("Dec 20 makes up only the outstanding sets after a legacy Sunday pump logged Saturday", () => {
  const { catchUp, oneOff, plan } = createEnv();
  const missed = new Map([
    [4, { "Cable Lateral Raise": 3 }],
    [5, { "High-to-Low Cable Chest Press": 2, "Triceps Pressdown": 2, "Hip Abduction Machine": 1 }],
    [6, { "Hammer Curl (Rope or Dumbbell)": 3 }],
  ]);
  const loggedSets = (day, skipped = {}) => day.exercises
    .filter((exercise) => !plan.isOptionalPlanExercise(exercise))
    .flatMap(({ exerciseName, sets, exerciseType }) => Array.from({
      length: sets - (skipped[exerciseName] ?? 0),
    }, (_, index) => ({
      exerciseName, setNumber: index + 1, weightUsed: 20,
      repsCompleted: exerciseType === "TIMED" ? null : 10,
      duration: exerciseType === "TIMED" ? 60 : null,
    })));
  const completedSessions = plan.DEFAULT_WORKOUT_PLAN.map((day) => ({
    id: "session-" + day.dayOfWeek, completed: true, notes: null,
    trainingDate: "2026-12-" + (13 + day.dayOfWeek),
    workoutPlan: day.dayOfWeek === 6 ? { dayOfWeek: 0, sessionName: "Sunday pump" } : day,
    sets: loggedSets(day, missed.get(day.dayOfWeek)),
  }));
  const todayDate = "2026-12-20";
  const before = catchUp.computeWeeklyCatchUpReport({ todayDate, completedSessions });
  assert.equal(before.totalDeficitSets, 11);
  assert.equal(before.dayBreakdown.find((day) => day.dayOfWeek === 6).loggedSets, 15);
  assert.equal(oneOff.getOneOffWorkoutDayForDate("2026-12-19"), null);
  const sunday = oneOff.getOneOffWorkoutDayForDate(todayDate);
  completedSessions.push({
    id: "catch-up", trainingDate: todayDate, completed: true, workoutPlan: sunday,
    notes: JSON.stringify({ label: sunday.sessionName, source: "plan", oneOffDate: todayDate }),
    sets: loggedSets(sunday),
  });
  const after = catchUp.computeWeeklyCatchUpReport({ todayDate, completedSessions });
  assert.equal(after.totalPlannedSoFar, 124);
  assert.equal(after.totalLoggedWorkingSets, 124);
  assert.equal(after.totalDeficitSets, 0);
  assert.equal(after.missedFlows.length, 0);
});

test("Christmas replaces two dates and credits Sunday once against the original 124 sets", () => {
  const { plan, oneOff, catchUp, analytics } = createEnv();
  const todayDate = "2026-12-27";
  const sunday = oneOff.getOneOffWorkoutDayForDate(todayDate);
  const session = (day, date, counts) => ({
    id: date, trainingDate: date, completed: true, workoutPlan: day,
    notes: JSON.stringify({ source: "plan", label: day.sessionName, dayOfWeek: day.dayOfWeek, loadUnit: "kg" }),
    sets: day.exercises.flatMap((ex, i) => Array.from({ length: counts?.[i] ?? ex.sets }, (_, n) => ({
      exerciseName: ex.exerciseName, setNumber: n + 1, weightUsed: 10, repsCompleted: 10,
    }))),
  });
  const days = plan.DEFAULT_WORKOUT_PLAN;
  const previous = [
    session(days[0], "2026-12-21"),
    session(days[1], "2026-12-22", [3,3,2,3,0,2,2,2,0]),
    session(days[2], "2026-12-23", [1,1,1,3,1,1,0,3,0,2]),
    session(days[3], "2026-12-24", [3,3,3,3,0,3,0,3]),
  ];
  const workout = session(sunday, todayDate);
  for (const count of [0, 18, 20]) {
    const sessions = [...previous, { ...workout, completed: count > 0, sets: workout.sets.slice(0, count || 1) }];
    const report = catchUp.computeWeeklyCatchUpReport({ todayDate, completedSessions: sessions });
    assert.equal(report.isRestDay, false);
    assert.deepEqual(Array.from(report.dayBreakdown.slice(-3), d => [d.status, d.plannedSets, d.loggedSets]),
      [["rest", 0, 0], ["rest", 0, 0], [count ? "completed" : "upcoming", 18, count]]);
    assert.equal(report.totalPlannedSoFar, 124);
    assert.equal(report.totalLoggedWorkingSets, 68 + count);
    assert.equal(report.totalDeficitSets, 56 - count);
    const totals = analytics.buildTrainingAnalytics({ todayDate, sessions, weekCount: 1 });
    assert.equal(totals.weeks[0].plannedWorkingSets, 124);
    assert.equal(totals.weeks[0].completedSessions, count ? 5 : 4);
    assert.equal(totals.totals.workingSetsCompleted, 68 + count);
    assert.equal(totals.totals.tonnageKg, (68 + count) * 100);
    assert.equal(totals.muscleGroups.find(g => g.muscleGroup === "Chest").completedWorkingSets, count ? 11 : 6);
    assert.equal(totals.muscleGroups.find(g => g.muscleGroup === "Back & Lats").completedWorkingSets, 11);
    assert.equal(totals.muscleGroups.reduce((sum, group) => sum + group.completedWorkingSets, 0), 68 + count);
    if (count) assert.ok(!report.deficitExercises.some(ex => /Chest Fly|Chest Press|Reverse EZ|Pressdown/.test(ex.exerciseName)));
  }
});

test("mid-week catch-up only evaluates past training days and never counts Sunday rest as missed", () => {
  const env = createEnv();
  const { computeWeeklyCatchUpReport } = env.catchUp;

  // Wednesday 2026-12-09 with Monday missed (20 sets), Tuesday completed (23 sets), Wednesday not started yet
  const tuesdayDay = env.plan.DEFAULT_WORKOUT_PLAN.find((d) => d.dayOfWeek === 2);
  const makeFullSets = (day) =>
    day.exercises.flatMap((ex) =>
      Array.from({ length: ex.sets }, (_, idx) => ({
        exerciseName: ex.exerciseName,
        setNumber: idx + 1,
        weightUsed: 30,
        repsCompleted: 10,
      }))
    );

  const report = computeWeeklyCatchUpReport({
    todayDate: "2026-12-09",
    completedSessions: [
      { id: "s2", trainingDate: "2026-12-08", completed: true, notes: null, workoutPlan: { dayOfWeek: 2, sessionName: "Tue" }, sets: makeFullSets(tuesdayDay) },
    ],
  });

  assert.equal(report.isSaturday, false);
  assert.equal(report.isRestDay, false);
  // Only Monday and Tuesday have elapsed.
  assert.equal(report.evaluatedDaysCount, 2);
  assert.equal(report.totalDeficitSets, 20); // Monday's 20 mandatory sets
  assert.equal(report.dayBreakdown.find((d) => d.dayOfWeek === 3).status, "upcoming");
  assert.equal(report.dayBreakdown.find((d) => d.dayOfWeek === 1).status, "missed");
  assert.equal(report.dayBreakdown.find((d) => d.dayOfWeek === 2).status, "completed");
  assert.equal(report.dayBreakdown.find((d) => d.dayOfWeek === 5).status, "upcoming");
  assert.equal(report.dayBreakdown.find((d) => d.dayOfWeek === 6).status, "upcoming");
  assert.equal(report.dayBreakdown.find((d) => d.dayOfWeek === 0).status, "rest");

  const sundayReport = computeWeeklyCatchUpReport({
    todayDate: "2026-12-13",
    completedSessions: [],
  });
  assert.equal(sundayReport.isSaturday, false);
  assert.equal(sundayReport.isRestDay, true);
  assert.equal(sundayReport.dayBreakdown.find((d) => d.dayOfWeek === 6).status, "missed");
  assert.equal(sundayReport.dayBreakdown.find((d) => d.dayOfWeek === 0).status, "rest");
  assert.equal(sundayReport.totalDeficitSets, 124);
});

test("pinned setup notes and last-used exercise variations persist cleanly across prefixed names", () => {
  const env = createEnv();
  const {
    getExerciseSetupNote,
    setExerciseSetupNote,
    getExerciseVariationConfig,
    getLastExerciseVariation,
    rememberLastExerciseVariation,
    splitVariationAndNote,
  } = env.convenience;

  assert.equal(getExerciseSetupNote("A1 Machine Chest Press"), "");
  setExerciseSetupNote("A1 Machine Chest Press", "  Seat pin 4 ·   back pad 2 · 20 kg plate  ");
  assert.equal(getExerciseSetupNote("A1 Machine Chest Press"), "Seat pin 4 · back pad 2 · 20 kg plate");
  assert.equal(getExerciseSetupNote("Machine Chest Press"), "Seat pin 4 · back pad 2 · 20 kg plate");

  // Clearing removes the note cleanly
  setExerciseSetupNote("Machine Chest Press", "   ");
  assert.equal(getExerciseSetupNote("A1 Machine Chest Press"), "");

  // Variation config & persistence
  const crunchCfg = getExerciseVariationConfig("Abdominal Crunch Machine / Plate-Weighted Decline Bench Crunch");
  assert.ok(crunchCfg);
  assert.deepEqual(Array.from(crunchCfg.options), [
    "Abdominal Crunch Machine",
    "Plate-Weighted Decline Bench Crunch",
  ]);
  assert.equal(getLastExerciseVariation("Abdominal Crunch Machine / Plate-Weighted Decline Bench Crunch", crunchCfg.options), "");
  rememberLastExerciseVariation(
    "Abdominal Crunch Machine / Plate-Weighted Decline Bench Crunch",
    "Plate-Weighted Decline Bench Crunch"
  );
  assert.equal(
    getLastExerciseVariation("Abdominal Crunch Machine / Plate-Weighted Decline Bench Crunch", crunchCfg.options),
    "Plate-Weighted Decline Bench Crunch"
  );
  // Rejects unknown variation option
  assert.equal(
    getLastExerciseVariation("Abdominal Crunch Machine / Plate-Weighted Decline Bench Crunch", ["Only Other Option"]),
    ""
  );

  // Split variation and user note cleanly
  const split = splitVariationAndNote("Plate-Weighted Decline Bench Crunch\n20 kg plate", crunchCfg.options);
  assert.deepEqual({ ...split }, {
    variation: "Plate-Weighted Decline Bench Crunch",
    note: "20 kg plate",
  });

  // Squat variation picker shares last-used choice across Mon C1 and Wed B3
  const squatCfg = getExerciseVariationConfig("C1 Pendulum Squat / Goblet Squat");
  assert.ok(squatCfg);
  assert.equal(squatCfg.defaultOption, "Pendulum Squat");
  assert.deepEqual(Array.from(squatCfg.options), [
    "Pendulum Squat",
    "Goblet Squat",
    "Hack Squat",
    "Leg Press",
    "Heels-Elevated Dumbbell Squat",
  ]);
  rememberLastExerciseVariation("C1 Pendulum Squat / Goblet Squat", "Goblet Squat");
  assert.equal(
    getLastExerciseVariation("B3 Pendulum Squat / Goblet Squat", squatCfg.options),
    "Goblet Squat"
  );

  // Machine Glute Kickback allows variation swap to Hip Thrust Machine
  const gluteCfg = getExerciseVariationConfig("Machine Glute Kickback");
  assert.ok(gluteCfg);
  assert.deepEqual(Array.from(gluteCfg.options), ["Machine Glute Kickback", "Hip Thrust Machine"]);
});

test("remaining-time estimator accounts for sets, prescribed rest, superset transitions, and continuous flows", () => {
  const env = createEnv();
  const { estimateRemainingSessionMinutes, formatSessionPacing } = env.convenience;

  const exercises = [
    { exerciseName: "A1 Chest Press", sets: 3, restSeconds: 120, supersetGroup: null, exerciseType: "WORKING" },
    { exerciseName: "Crunch", sets: 2, restSeconds: 0, supersetGroup: "Core", exerciseType: "ACCESSORY" },
    { exerciseName: "Rotary Torso", sets: 2, restSeconds: 60, supersetGroup: "Core", exerciseType: "ACCESSORY" },
    { exerciseName: env.session.KETTLEBELL_FLOWS.fridayWarrior, sets: 1, restSeconds: 0, supersetGroup: null, exerciseType: "TIMED" },
  ];

  // Remaining: 2 sets of Chest Press (45+120, 45+120) + Core pair (45+10, 45+60) + Flow (300) = 790s -> ~13m
  const est = estimateRemainingSessionMinutes({
    exercises,
    remainingTargets: [
      { exerciseName: "A1 Chest Press", setNumber: 2 },
      { exerciseName: "A1 Chest Press", setNumber: 3 },
      { exerciseName: "Crunch", setNumber: 1 },
      { exerciseName: "Rotary Torso", setNumber: 1 },
      { exerciseName: env.session.KETTLEBELL_FLOWS.fridayWarrior, setNumber: 1 },
    ],
  });
  assert.equal(est.remainingSets, 5);
  assert.equal(est.totalSeconds, 45 + 120 + 45 + 120 + 45 + 10 + 45 + 60 + 300);
  assert.equal(est.remainingMinutes, 13);
  assert.equal(formatSessionPacing(18, est.remainingMinutes, false), "18m elapsed · ~13m left");

  const done = estimateRemainingSessionMinutes({ exercises, remainingTargets: [] });
  assert.equal(done.remainingMinutes, 0);
  assert.equal(formatSessionPacing(34, done.remainingMinutes, true), "34m elapsed · Complete");
});

test("Do later deferral jumps past busy equipment and Next unfinished cycles back once other lifts finish", () => {
  const env = createEnv();
  const { deferExerciseName, undeferExerciseName, selectNextUnfinishedTarget } = env.convenience;

  const targets = [
    { exerciseName: "Chest Press", setNumber: 1 },
    { exerciseName: "Chest Press", setNumber: 2 },
    { exerciseName: "Lat Pulldown", setNumber: 1 },
    { exerciseName: "Seated Row", setNumber: 1 },
  ];
  const saved = new Set();
  const isSaved = (t) => saved.has(`${t.exerciseName}:${t.setNumber}`);

  // Defer Chest Press -> should jump to Lat Pulldown Set 1
  let deferred = deferExerciseName([], "Chest Press");
  const afterDefer = selectNextUnfinishedTarget({
    targets,
    isSaved,
    currentExerciseName: "Chest Press",
    deferredExercises: deferred,
    skipCurrentExercise: true,
  });
  assert.deepEqual({ ...afterDefer }, { exerciseName: "Lat Pulldown", setNumber: 1 });

  // Finish Lat Pulldown -> next unfinished should be Seated Row (still skipping deferred Chest Press)
  saved.add("Lat Pulldown:1");
  const afterLat = selectNextUnfinishedTarget({
    targets,
    isSaved,
    currentExerciseName: "Lat Pulldown",
    deferredExercises: deferred,
  });
  assert.deepEqual({ ...afterLat }, { exerciseName: "Seated Row", setNumber: 1 });

  // Finish Seated Row -> only deferred Chest Press remains, so Next unfinished returns to Chest Press Set 1
  saved.add("Seated Row:1");
  const backToDeferred = selectNextUnfinishedTarget({
    targets,
    isSaved,
    currentExerciseName: "Seated Row",
    deferredExercises: deferred,
  });
  assert.deepEqual({ ...backToDeferred }, { exerciseName: "Chest Press", setNumber: 1 });

  // Logging Chest Press clears its deferred tag cleanly
  deferred = undeferExerciseName(deferred, "Chest Press");
  assert.deepEqual(Array.from(deferred), []);
});

test("session completion summary computes volume delta vs previous matching day and PR highlights", () => {
  const env = createEnv();
  const { buildSessionCompletionSummary } = env.convenience;

  const summary = buildSessionCompletionSummary({
    sessionName: "Upper A — Chest press, pulldowns, row and abs",
    startTime: "2026-12-08T09:00:00.000Z",
    endTimeMs: new Date("2026-12-08T09:38:00.000Z").getTime(),
    exercises: [
      { exerciseName: "A1 Machine Chest Press", sets: 2, restSeconds: 120, supersetGroup: null, exerciseType: "WORKING" },
      { exerciseName: "Goblet Squat", sets: 2, restSeconds: 0, supersetGroup: null, exerciseType: "ACCESSORY", optional: true },
    ],
    loggedSets: [
      { exerciseName: "A1 Machine Chest Press", setNumber: 1, weightUsed: 82.5, repsCompleted: 6, actualRPE: 7, notes: null },
      { exerciseName: "A1 Machine Chest Press", setNumber: 2, weightUsed: 82.5, repsCompleted: 6, actualRPE: 7, notes: null },
      { exerciseName: "Goblet Squat", setNumber: 1, weightUsed: 20, repsCompleted: 10, actualRPE: 6, notes: null },
    ],
    previousSets: [
      { exerciseName: "A1 Machine Chest Press", setNumber: 1, weightUsed: 80, repsCompleted: 6 },
      { exerciseName: "A1 Machine Chest Press", setNumber: 2, weightUsed: 80, repsCompleted: 6 },
    ],
  });

  assert.equal(summary.durationMinutes, 38);
  assert.equal(summary.mandatoryCompleted, 2);
  assert.equal(summary.mandatoryPlanned, 2);
  assert.equal(summary.optionalCompleted, 1);
  // 82.5*6*2 + 20*10 = 990 + 200 = 1190 vs previous 80*6*2 = 960 -> +230 kg (+24%)
  assert.equal(summary.totalVolumeKg, 1190);
  assert.equal(summary.previousVolumeKg, 960);
  assert.equal(summary.volumeDeltaKg, 230);
  assert.equal(summary.volumeDeltaPercent, 24);
  assert.equal(summary.prHighlights.length, 1);
  assert.equal(summary.prHighlights[0].exerciseName, "A1 Machine Chest Press");
  assert.equal(summary.prHighlights[0].bestSetLabel, "82.5 kg × 6");
});

test("training analytics exposes full searchable exerciseDirectory with all-time best e1RM and muscle groups", () => {
  const env = createEnv();
  const kgNotes = env.meta.serializeWorkoutSessionMeta({ label: "Upper A", source: "plan", loadUnit: "kg" });
  const report = env.analytics.buildTrainingAnalytics({
    todayDate: "2026-12-08",
    sessions: [
      {
        id: "s1",
        trainingDate: "2026-12-01",
        completed: true,
        notes: kgNotes,
        sets: [
          { exerciseName: "A1 Machine Chest Press", setNumber: 1, weightUsed: 80, repsCompleted: 6 },
        ],
      },
      {
        id: "s2",
        trainingDate: "2026-12-08",
        completed: true,
        notes: kgNotes,
        sets: [
          { exerciseName: "A1 Machine Chest Press", setNumber: 1, weightUsed: 85, repsCompleted: 6 },
        ],
      },
    ],
  });

  const chest = report.exerciseDirectory.find((e) => e.exerciseName === "A1 Machine Chest Press");
  assert.ok(chest);
  assert.equal(chest.muscleGroup, "Chest");
  assert.equal(chest.bestSetLabel, "85 kg × 6");
  assert.equal(chest.bestE1rmKg, 102);
  assert.equal(chest.isRecentPR, true);
  assert.equal(chest.lastLoggedDate, "2026-12-08");
  // Unlogged programme exercises also appear in directory for lookup & setup-note pinning
  assert.ok(report.exerciseDirectory.length > 10);
  assert.ok(!report.exerciseDirectory.some((e) => /captain|hanging leg raise/i.test(e.exerciseName)));
  const hammer = report.exerciseDirectory.find((e) => e.exerciseName === "Hammer Curl (Rope or Dumbbell)");
  assert.ok(hammer);
  assert.equal(hammer.muscleGroup, "Arms & Forearms");
});

test("removed Sunday leg raises remain searchable when previously logged", () => {
  const env = createEnv();
  const exerciseName = "Captain's Chair / Hanging Leg Raise";
  const report = env.analytics.buildTrainingAnalytics({
    todayDate: "2026-12-20",
    sessions: [{
      id: "old-sunday", trainingDate: "2026-12-13", completed: true,
      notes: env.meta.serializeWorkoutSessionMeta({ label: "Sunday pump", source: "plan", loadUnit: "kg", dayOfWeek: 0 }),
      sets: [{ exerciseName, setNumber: 1, weightUsed: null, repsCompleted: 12 }],
    }],
  });
  const entry = report.exerciseDirectory.find((item) => item.exerciseName === exerciseName);
  assert.equal(entry?.muscleGroup, "Core");
  assert.equal(entry.inCurrentPlan, false);
  assert.equal(entry.lastLoggedDate, "2026-12-13");
});
