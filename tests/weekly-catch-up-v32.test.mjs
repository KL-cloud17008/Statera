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

function buildPlanDaySets(planDay, omitCounts = {}) {
  const sets = [];
  for (const ex of planDay.exercises) {
    const omit = omitCounts[ex.exerciseName] ?? 0;
    const logged = Math.max(0, ex.sets - omit);
    for (let setNumber = 1; setNumber <= logged; setNumber++) {
      sets.push({
        exerciseName: ex.exerciseName,
        setNumber,
        weightUsed: 40,
        repsCompleted: 10,
        actualRPE: 7,
      });
    }
  }
  return sets;
}

function buildRealisticGymWeekSessions(DEFAULT_WORKOUT_PLAN) {
  const byDow = new Map(DEFAULT_WORKOUT_PLAN.map((d) => [d.dayOfWeek, d]));
  const mon = byDow.get(1);
  const tue = byDow.get(2);
  const wed = byDow.get(3);
  const thu = byDow.get(4);
  const fri = byDow.get(5);

  return [
    {
      // Mon 2026-12-28: 20/20 complete
      id: "sess-mon-2026-12-28",
      trainingDate: "2026-12-28",
      completed: true,
      notes: JSON.stringify({ label: mon.sessionName, source: "plan", loadUnit: "kg", dayOfWeek: 1 }),
      workoutPlan: { dayOfWeek: 1, sessionName: mon.sessionName },
      sets: buildPlanDaySets(mon),
    },
    {
      // Tue 2026-12-29: 23/23 complete
      id: "sess-tue-2026-12-29",
      trainingDate: "2026-12-29",
      completed: true,
      notes: JSON.stringify({ label: tue.sessionName, source: "plan", loadUnit: "kg", dayOfWeek: 2 }),
      workoutPlan: { dayOfWeek: 2, sessionName: tue.sessionName },
      sets: buildPlanDaySets(tue),
    },
    {
      // Wed 2026-12-30: 15/21 logged (6 missed: 3 Machine Glute Kickback + 2 Preacher Curl + 1 Seated Leg Extension)
      id: "sess-wed-2026-12-30",
      trainingDate: "2026-12-30",
      completed: true,
      notes: JSON.stringify({ label: wed.sessionName, source: "plan", loadUnit: "kg", dayOfWeek: 3 }),
      workoutPlan: { dayOfWeek: 3, sessionName: wed.sessionName },
      sets: buildPlanDaySets(wed, {
        "Machine Glute Kickback": 3,
        "E1 Seated Machine Preacher Curl": 2,
        "C1 Seated Leg Extension": 1,
      }),
    },
    {
      // Thu 2026-12-31: 20/24 logged (4 missed: 2 Rotary Torso Machine + 2 Back Extension Machine)
      id: "sess-thu-2026-12-31",
      trainingDate: "2026-12-31",
      completed: true,
      notes: JSON.stringify({ label: thu.sessionName, source: "plan", loadUnit: "kg", dayOfWeek: 4 }),
      workoutPlan: { dayOfWeek: 4, sessionName: thu.sessionName },
      sets: buildPlanDaySets(thu, {
        "Rotary Torso Machine": 2,
        "Back Extension Machine": 2,
      }),
    },
    {
      // Fri 2027-01-01: 18/18 complete
      id: "sess-fri-2027-01-01",
      trainingDate: "2027-01-01",
      completed: true,
      notes: JSON.stringify({ label: fri.sessionName, source: "plan", loadUnit: "kg", dayOfWeek: 5 }),
      workoutPlan: { dayOfWeek: 5, sessionName: fri.sessionName },
      sets: buildPlanDaySets(fri),
    },
  ];
}

function withMockBrowserWindow(fn) {
  const previousWindow = globalThis.window;
  const storage = new Map();
  const mockWindow = new EventTarget();
  mockWindow.localStorage = {
    get length() {
      return storage.size;
    },
    key: (index) => [...storage.keys()][index] ?? null,
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => {
      storage.set(key, String(value));
    },
    removeItem: (key) => {
      storage.delete(key);
    },
    clear: () => {
      storage.clear();
    },
  };
  globalThis.window = mockWindow;
  try {
    return fn({ window: mockWindow, storage });
  } finally {
    if (previousWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = previousWindow;
    }
  }
}

// ---------------------------------------------------------------------------
// Area 1: Mon-Sat week boundaries & Sunday Rest/Sauna rollover
// ---------------------------------------------------------------------------

test("Area 1: Mon-Sat boundaries and Sun Rest -> Mon fresh week rollover across 2027-01-01..2027-01-04", () => {
  const load = createLoader();
  const { DEFAULT_WORKOUT_PLAN } = load("src/lib/default-workout-plan.ts");
  const { getCurrentWeekMissedSets, computeWeeklyCatchUpReport } = load("src/lib/weekly-catch-up.ts");

  const weekSessions = buildRealisticGymWeekSessions(DEFAULT_WORKOUT_PLAN);
  const satPlan = DEFAULT_WORKOUT_PLAN.find((d) => d.dayOfWeek === 6);
  const satCompleteSession = {
    id: "sess-sat-2027-01-02",
    trainingDate: "2027-01-02",
    completed: true,
    notes: JSON.stringify({ label: satPlan.sessionName, source: "plan", loadUnit: "kg", dayOfWeek: 6 }),
    workoutPlan: { dayOfWeek: 6, sessionName: satPlan.sessionName },
    sets: buildPlanDaySets(satPlan),
  };

  // Friday 2027-01-01
  const friReport = getCurrentWeekMissedSets(DEFAULT_WORKOUT_PLAN, weekSessions, "2027-01-01");
  assert.equal(friReport.weekStart, "2026-12-28");
  assert.equal(friReport.trainingWeekEnd, "2027-01-02");
  assert.equal(friReport.weekEnd, "2027-01-03");
  assert.equal(friReport.isSaturday, false);
  assert.equal(friReport.isSunday, false);
  assert.equal(friReport.isRestDay, false);
  assert.equal(friReport.totalMissedSets, 10);
  assert.equal(friReport.monToSatDays.length, 6);
  assert.equal(friReport.sundayRestDay.date, "2027-01-03");
  assert.equal(friReport.sundayRestDay.status, "rest");
  assert.equal(friReport.sundayRestDay.plannedSets, 0);
  assert.equal(friReport.sundayRestDay.missedSets, 0);

  // Saturday 2027-01-02 (before Saturday session is logged -> Saturday is upcoming, still 10 missed from Wed/Thu)
  const satPreReport = getCurrentWeekMissedSets(DEFAULT_WORKOUT_PLAN, weekSessions, "2027-01-02");
  assert.equal(satPreReport.weekStart, "2026-12-28");
  assert.equal(satPreReport.trainingWeekEnd, "2027-01-02");
  assert.equal(satPreReport.weekEnd, "2027-01-03");
  assert.equal(satPreReport.isSaturday, true);
  assert.equal(satPreReport.isSunday, false);
  assert.equal(satPreReport.isRestDay, false);
  assert.equal(satPreReport.totalMissedSets, 10);
  assert.equal(satPreReport.monToSatDays.find((d) => d.dayOfWeek === 6).status, "upcoming");

  // Sunday 2027-01-03 (Rest & Sauna day; even with Sat completed, Sunday adds 0 planned/missed sets)
  const sunReport = getCurrentWeekMissedSets(
    DEFAULT_WORKOUT_PLAN,
    [...weekSessions, satCompleteSession],
    "2027-01-03"
  );
  assert.equal(sunReport.weekStart, "2026-12-28");
  assert.equal(sunReport.trainingWeekEnd, "2027-01-02");
  assert.equal(sunReport.weekEnd, "2027-01-03");
  assert.equal(sunReport.isSaturday, false);
  assert.equal(sunReport.isSunday, true);
  assert.equal(sunReport.isRestDay, true);
  assert.equal(sunReport.sundayRestDay.status, "rest");
  assert.equal(sunReport.sundayRestDay.plannedSets, 0);
  assert.equal(sunReport.sundayRestDay.missedSets, 0);
  assert.equal(sunReport.totalMissedSets, 10);

  // Monday 2027-01-04 (fresh week — all Dec 28..Jan 2 deficits roll over cleanly to 0)
  const monReport = getCurrentWeekMissedSets(
    DEFAULT_WORKOUT_PLAN,
    [...weekSessions, satCompleteSession],
    "2027-01-04"
  );
  const monCatchUp = computeWeeklyCatchUpReport({
    todayDate: "2027-01-04",
    completedSessions: [...weekSessions, satCompleteSession],
  });

  assert.equal(monReport.weekStart, "2027-01-04");
  assert.equal(monReport.trainingWeekEnd, "2027-01-09");
  assert.equal(monReport.weekEnd, "2027-01-10");
  assert.equal(monReport.isSaturday, false);
  assert.equal(monReport.isSunday, false);
  assert.equal(monReport.isRestDay, false);
  assert.equal(monReport.totalMissedSets, 0);
  assert.equal(monReport.missedExercises.length, 0);
  assert.equal(monReport.missedDaySummaries.length, 0);
  assert.equal(monReport.monToSatDays[0].status, "upcoming");
  assert.equal(monCatchUp.totalDeficitSets, 0);
  assert.equal(monCatchUp.deficitExercises.length, 0);

  // DatedPlanEntry[] overload + includeTodayUncompleted flag on Saturday 2027-01-02
  const datedEntries = [
    { date: "2026-12-28", dayOfWeek: 1, planDay: DEFAULT_WORKOUT_PLAN.find((d) => d.dayOfWeek === 1) },
    { date: "2026-12-29", dayOfWeek: 2, planDay: DEFAULT_WORKOUT_PLAN.find((d) => d.dayOfWeek === 2) },
    { date: "2026-12-30", dayOfWeek: 3, planDay: DEFAULT_WORKOUT_PLAN.find((d) => d.dayOfWeek === 3) },
    { date: "2026-12-31", dayOfWeek: 4, planDay: DEFAULT_WORKOUT_PLAN.find((d) => d.dayOfWeek === 4) },
    { date: "2027-01-01", dayOfWeek: 5, planDay: DEFAULT_WORKOUT_PLAN.find((d) => d.dayOfWeek === 5) },
    { date: "2027-01-02", dayOfWeek: 6, planDay: satPlan },
    { date: "2027-01-03", dayOfWeek: 0, planDay: null },
  ];
  const satIncluded = getCurrentWeekMissedSets(datedEntries, weekSessions, "2027-01-02", {
    includeTodayUncompleted: true,
  });
  assert.equal(satIncluded.totalMissedSets, 28); // 10 (Wed+Thu) + 18 (unlogged Sat)
  assert.equal(satIncluded.monToSatDays.find((d) => d.dayOfWeek === 6).status, "missed");
});

test("Area 1: timezone-safe local calendar day math across late-night UTC boundary", () => {
  const load = createLoader();
  const { getTrainingDate, getTrainingDayOfWeek, getTrainingDayNumber } = load("src/lib/dates.ts");

  // 2027-01-04T02:30:00Z in America/Toronto (EST, UTC-5) is Sunday 2027-01-03 21:30 local
  const lateSundayUtc = new Date("2027-01-04T02:30:00Z");
  assert.equal(getTrainingDate(lateSundayUtc, "America/Toronto").toISOString().slice(0, 10), "2027-01-03");
  assert.equal(getTrainingDayOfWeek(lateSundayUtc, "America/Toronto"), 0);
  assert.equal(getTrainingDayNumber(lateSundayUtc, "America/Toronto"), null);

  // 2027-01-04T05:30:00Z in America/Toronto (EST, UTC-5) is Monday 2027-01-04 00:30 local
  const earlyMondayUtc = new Date("2027-01-04T05:30:00Z");
  assert.equal(getTrainingDate(earlyMondayUtc, "America/Toronto").toISOString().slice(0, 10), "2027-01-04");
  assert.equal(getTrainingDayOfWeek(earlyMondayUtc, "America/Toronto"), 1);
  assert.equal(getTrainingDayNumber(earlyMondayUtc, "America/Toronto"), 1);

  // Positive offset timezone check: 2027-01-03T16:00:00Z in Asia/Tokyo (UTC+9) is already Monday 2027-01-04
  const tokyoMondayUtc = new Date("2027-01-03T16:00:00Z");
  assert.equal(getTrainingDate(tokyoMondayUtc, "Asia/Tokyo").toISOString().slice(0, 10), "2027-01-04");
  assert.equal(getTrainingDayOfWeek(tokyoMondayUtc, "Asia/Tokyo"), 1);
});

// ---------------------------------------------------------------------------
// Area 2: Exact partial-set calculation matching real gym data
// ---------------------------------------------------------------------------

test("Area 2: exact Mon-Fri realistic gym week produces 10 missed sets (Wed 6, Thu 4) and clean checklist", () => {
  const load = createLoader();
  const { DEFAULT_WORKOUT_PLAN } = load("src/lib/default-workout-plan.ts");
  const {
    getCurrentWeekMissedSets,
    computeWeeklyCatchUpReport,
    formatMissedSetsChecklist,
  } = load("src/lib/weekly-catch-up.ts");

  const sessions = buildRealisticGymWeekSessions(DEFAULT_WORKOUT_PLAN);

  const missedReport = getCurrentWeekMissedSets(DEFAULT_WORKOUT_PLAN, sessions, "2027-01-01");
  const catchUpReport = computeWeeklyCatchUpReport({
    todayDate: "2027-01-01",
    completedSessions: sessions,
  });

  // Totals match across both entry points
  assert.equal(missedReport.totalMissedSets, 10);
  assert.equal(catchUpReport.totalDeficitSets, 10);
  assert.equal(missedReport.totalPlannedSoFar, 106); // 20 + 23 + 21 + 24 + 18
  assert.equal(missedReport.totalLoggedWorkingSets, 96); // 20 + 23 + 15 + 20 + 18
  assert.equal(catchUpReport.totalPlannedSoFar, 106);
  assert.equal(catchUpReport.totalLoggedWorkingSets, 96);

  // Missed day summaries identify Wed (6 missed, 15/21) and Thu (4 missed, 20/24)
  assert.deepEqual(
    missedReport.missedDaySummaries.map((d) => ({
      shortName: d.shortName,
      loggedSets: d.loggedSets,
      plannedSets: d.plannedSets,
      missedSets: d.missedSets,
    })),
    [
      { shortName: "Wed", loggedSets: 15, plannedSets: 21, missedSets: 6 },
      { shortName: "Thu", loggedSets: 20, plannedSets: 24, missedSets: 4 },
    ]
  );
  assert.deepEqual(catchUpReport.missedDaySummaries, missedReport.missedDaySummaries);

  // Day-by-day status breakdown
  const dayByShort = new Map(missedReport.dayBreakdown.map((d) => [d.shortName, d]));
  assert.deepEqual(
    {
      status: dayByShort.get("Mon").status,
      logged: dayByShort.get("Mon").loggedSets,
      planned: dayByShort.get("Mon").plannedSets,
      missed: dayByShort.get("Mon").missedSets,
    },
    { status: "complete", logged: 20, planned: 20, missed: 0 }
  );
  assert.deepEqual(
    {
      status: dayByShort.get("Tue").status,
      logged: dayByShort.get("Tue").loggedSets,
      planned: dayByShort.get("Tue").plannedSets,
      missed: dayByShort.get("Tue").missedSets,
    },
    { status: "complete", logged: 23, planned: 23, missed: 0 }
  );
  assert.deepEqual(
    {
      status: dayByShort.get("Wed").status,
      logged: dayByShort.get("Wed").loggedSets,
      planned: dayByShort.get("Wed").plannedSets,
      missed: dayByShort.get("Wed").missedSets,
    },
    { status: "partial", logged: 15, planned: 21, missed: 6 }
  );
  assert.deepEqual(
    {
      status: dayByShort.get("Thu").status,
      logged: dayByShort.get("Thu").loggedSets,
      planned: dayByShort.get("Thu").plannedSets,
      missed: dayByShort.get("Thu").missedSets,
    },
    { status: "partial", logged: 20, planned: 24, missed: 4 }
  );
  assert.deepEqual(
    {
      status: dayByShort.get("Fri").status,
      logged: dayByShort.get("Fri").loggedSets,
      planned: dayByShort.get("Fri").plannedSets,
      missed: dayByShort.get("Fri").missedSets,
    },
    { status: "complete", logged: 18, planned: 18, missed: 0 }
  );
  assert.deepEqual(
    {
      status: dayByShort.get("Sat").status,
      logged: dayByShort.get("Sat").loggedSets,
      planned: dayByShort.get("Sat").plannedSets,
      missed: dayByShort.get("Sat").missedSets,
    },
    { status: "upcoming", logged: 0, planned: 18, missed: 0 }
  );
  assert.deepEqual(
    {
      status: dayByShort.get("Sun").status,
      logged: dayByShort.get("Sun").loggedSets,
      planned: dayByShort.get("Sun").plannedSets,
      missed: dayByShort.get("Sun").missedSets,
    },
    { status: "rest", logged: 0, planned: 0, missed: 0 }
  );

  // Verify exact deficit exercises and sourceDays
  const byCanonical = new Map(missedReport.missedExercises.map((ex) => [ex.canonicalName, ex]));
  assert.equal(byCanonical.get("Machine Glute Kickback").remainingSets, 3);
  assert.deepEqual(byCanonical.get("Machine Glute Kickback").sourceDays, ["Wed"]);
  assert.equal(byCanonical.get("Seated Machine Preacher Curl").remainingSets, 2);
  assert.deepEqual(byCanonical.get("Seated Machine Preacher Curl").sourceDays, ["Wed"]);
  assert.equal(byCanonical.get("Seated Leg Extension").remainingSets, 1);
  assert.deepEqual(byCanonical.get("Seated Leg Extension").sourceDays, ["Wed"]);
  assert.equal(byCanonical.get("Rotary Torso Machine").remainingSets, 2);
  assert.deepEqual(byCanonical.get("Rotary Torso Machine").sourceDays, ["Thu"]);
  assert.equal(byCanonical.get("Back Extension Machine").remainingSets, 2);
  assert.deepEqual(byCanonical.get("Back Extension Machine").sourceDays, ["Thu"]);

  // Checklist formatting with deficits
  const checklist = formatMissedSetsChecklist(missedReport);
  assert.match(checklist, /10 sets/);
  assert.match(checklist, /Wed 6/);
  assert.match(checklist, /Thu 4/);
  assert.match(checklist, /^- .*Machine Glute Kickback/m);
  assert.match(checklist, /^- .*Seated Machine Preacher Curl/m);
  assert.match(checklist, /^- .*Seated Leg Extension/m);
  assert.match(checklist, /^- .*Rotary Torso Machine/m);
  assert.match(checklist, /^- .*Back Extension Machine/m);

  // Checklist formatting when 0 missed
  const allCompleteReport = getCurrentWeekMissedSets(DEFAULT_WORKOUT_PLAN, [], "2027-01-04");
  assert.equal(formatMissedSetsChecklist(allCompleteReport), "All planned sets complete for this week.");

  // Reconciling missedDaySummaries when Thu's 4 missed sets are caught up on Friday
  const thuCatchUpSession = {
    id: "sess-fri-catchup",
    trainingDate: "2027-01-01",
    completed: true,
    notes: JSON.stringify({ label: "Weekly Catch-Up — Missed Sets", source: "free", loadUnit: "kg" }),
    workoutPlan: null,
    sets: [
      { exerciseName: "Rotary Torso Machine", setNumber: 1, weightUsed: 35, repsCompleted: 12, actualRPE: 7 },
      { exerciseName: "Rotary Torso Machine", setNumber: 2, weightUsed: 35, repsCompleted: 12, actualRPE: 7 },
      { exerciseName: "Back Extension Machine", setNumber: 1, weightUsed: 45, repsCompleted: 10, actualRPE: 7 },
      { exerciseName: "Back Extension Machine", setNumber: 2, weightUsed: 45, repsCompleted: 10, actualRPE: 7 },
    ],
  };
  const afterPartialCatchUp = getCurrentWeekMissedSets(
    DEFAULT_WORKOUT_PLAN,
    [...sessions, thuCatchUpSession],
    "2027-01-01"
  );
  assert.equal(afterPartialCatchUp.totalMissedSets, 6);
  assert.deepEqual(
    afterPartialCatchUp.missedDaySummaries.map((d) => ({ shortName: d.shortName, missedSets: d.missedSets })),
    [{ shortName: "Wed", missedSets: 6 }]
  );

  // When all remaining 6 Wed sets are also caught up, missedDaySummaries becomes empty
  const wedCatchUpSession = {
    id: "sess-sat-catchup",
    trainingDate: "2027-01-02",
    completed: true,
    notes: JSON.stringify({ label: "Weekly Catch-Up — Missed Sets", source: "free", loadUnit: "kg" }),
    workoutPlan: null,
    sets: [
      { exerciseName: "Machine Glute Kickback", setNumber: 1, weightUsed: 50, repsCompleted: 10, actualRPE: 7 },
      { exerciseName: "Machine Glute Kickback", setNumber: 2, weightUsed: 50, repsCompleted: 10, actualRPE: 7 },
      { exerciseName: "Machine Glute Kickback", setNumber: 3, weightUsed: 50, repsCompleted: 10, actualRPE: 7 },
      { exerciseName: "E1 Seated Machine Preacher Curl", setNumber: 1, weightUsed: 25, repsCompleted: 10, actualRPE: 7 },
      { exerciseName: "E1 Seated Machine Preacher Curl", setNumber: 2, weightUsed: 25, repsCompleted: 10, actualRPE: 7 },
      { exerciseName: "C1 Seated Leg Extension", setNumber: 1, weightUsed: 55, repsCompleted: 12, actualRPE: 7 },
    ],
  };
  const afterFullCatchUp = getCurrentWeekMissedSets(
    DEFAULT_WORKOUT_PLAN,
    [...sessions, thuCatchUpSession, wedCatchUpSession],
    "2027-01-02"
  );
  assert.equal(afterFullCatchUp.totalMissedSets, 0);
  assert.deepEqual(afterFullCatchUp.missedDaySummaries, []);
});

test("Area 2: swaps/variations credit original exercises, optional exercises are ignored, and timed flows stay separate", () => {
  const load = createLoader();
  const { DEFAULT_WORKOUT_PLAN } = load("src/lib/default-workout-plan.ts");
  const { KETTLEBELL_FLOWS } = load("src/lib/training-session.ts");
  const { getCurrentWeekMissedSets, formatMissedSetsChecklist } = load("src/lib/weekly-catch-up.ts");

  const monPlan = DEFAULT_WORKOUT_PLAN.find((d) => d.dayOfWeek === 1);
  const wedPlan = DEFAULT_WORKOUT_PLAN.find((d) => d.dayOfWeek === 3);

  // Extend Monday plan with an optional working exercise and a continuous timed flow
  const customPlan = DEFAULT_WORKOUT_PLAN.map((day) => {
    if (day.dayOfWeek !== 1) return day;
    return {
      ...day,
      exercises: [
        ...day.exercises,
        {
          exerciseName: "Optional Cable Woodchop",
          sets: 3,
          reps: "12 per side",
          tempo: "controlled",
          restSeconds: 60,
          targetRPE: "6",
          cues: "Optional finisher.",
          supersetGroup: null,
          exerciseType: "ACCESSORY",
          optional: true,
        },
        {
          exerciseName: KETTLEBELL_FLOWS.fridayWarrior,
          sets: 1,
          reps: "Up to 4 min continuous",
          tempo: "controlled",
          restSeconds: 0,
          targetRPE: "6",
          cues: "Optional continuous kettlebell flow.",
          supersetGroup: null,
          exerciseType: "TIMED",
          optional: true,
        },
      ],
    };
  });

  // Monday: log Goblet Squat in place of C1 Pendulum Squat / Goblet Squat (alias credit, no explicit swap needed)
  // Leave optional Cable Woodchop and continuous Warrior Flow unlogged
  const monSets = buildPlanDaySets(monPlan).map((s) =>
    s.exerciseName === "C1 Pendulum Squat / Goblet Squat" ? { ...s, exerciseName: "Goblet Squat" } : s
  );

  // Wednesday: swap Machine Glute Kickback -> Hip Thrust Machine (meta.swaps credit) and Pendulum -> Goblet
  const wedSets = buildPlanDaySets(wedPlan).map((s) => {
    if (s.exerciseName === "Machine Glute Kickback") return { ...s, exerciseName: "Hip Thrust Machine" };
    if (s.exerciseName === "B3 Pendulum Squat / Goblet Squat") return { ...s, exerciseName: "Goblet Squat" };
    return s;
  });

  const tuePlan = DEFAULT_WORKOUT_PLAN.find((d) => d.dayOfWeek === 2);

  const sessions = [
    {
      id: "mon-swap",
      trainingDate: "2026-12-28",
      completed: true,
      notes: JSON.stringify({ label: monPlan.sessionName, source: "plan", loadUnit: "kg", dayOfWeek: 1 }),
      workoutPlan: { dayOfWeek: 1, sessionName: monPlan.sessionName },
      sets: monSets,
    },
    {
      id: "tue-full",
      trainingDate: "2026-12-29",
      completed: true,
      notes: JSON.stringify({ label: tuePlan.sessionName, source: "plan", loadUnit: "kg", dayOfWeek: 2 }),
      workoutPlan: { dayOfWeek: 2, sessionName: tuePlan.sessionName },
      sets: buildPlanDaySets(tuePlan),
    },
    {
      id: "wed-swap",
      trainingDate: "2026-12-30",
      completed: true,
      notes: JSON.stringify({
        label: wedPlan.sessionName,
        source: "plan",
        loadUnit: "kg",
        dayOfWeek: 3,
        swaps: [
          {
            originalExerciseName: "Machine Glute Kickback",
            swappedExerciseName: "Hip Thrust Machine",
            swappedAt: "2026-12-30T10:00:00Z",
          },
          {
            originalExerciseName: "B3 Pendulum Squat / Goblet Squat",
            swappedExerciseName: "Goblet Squat",
            swappedAt: "2026-12-30T10:05:00Z",
          },
        ],
      }),
      workoutPlan: { dayOfWeek: 3, sessionName: wedPlan.sessionName },
      sets: wedSets,
    },
  ];

  const report = getCurrentWeekMissedSets(customPlan, sessions, "2026-12-30");

  // All mandatory sets across Mon(20) + Tue(23) + Wed(21) = 64 are credited via aliases & swaps
  assert.equal(report.totalMissedSets, 0);
  assert.equal(report.missedExercises.length, 0);
  assert.equal(report.totalPlannedSoFar, 64);
  assert.equal(report.totalLoggedWorkingSets, 64);

  // Unlogged optional working exercise is NOT in missedExercises
  assert.ok(!report.missedExercises.some((ex) => ex.exerciseName === "Optional Cable Woodchop"));

  // Unlogged timed continuous flow is tracked separately in missedFlows without inflating working-set deficits
  assert.equal(report.missedFlows.length, 1);
  assert.equal(report.missedFlows[0].exerciseName, KETTLEBELL_FLOWS.fridayWarrior);
  assert.deepEqual(report.missedFlows[0].sourceDays, ["Mon"]);

  const flowChecklist = formatMissedSetsChecklist(report);
  assert.match(flowChecklist, /1 timed flow/);
  assert.match(flowChecklist, /Kettlebell Warrior Flow/);

  // Once the timed flow is logged, missedFlows becomes empty and working-set total stays 64
  const withFlowLogged = sessions.map((s) =>
    s.id === "mon-swap"
      ? {
          ...s,
          sets: [
            ...s.sets,
            { exerciseName: KETTLEBELL_FLOWS.fridayWarrior, setNumber: 1, weightUsed: 12, repsCompleted: null, duration: 240 },
          ],
        }
      : s
  );
  const resolved = getCurrentWeekMissedSets(customPlan, withFlowLogged, "2026-12-30");
  assert.equal(resolved.totalMissedSets, 0);
  assert.equal(resolved.missedFlows.length, 0);
  assert.equal(resolved.totalLoggedWorkingSets, 64);
});

// ---------------------------------------------------------------------------
// Area 3: Pulling missed sets into an open session + persistence/offline integrity
// ---------------------------------------------------------------------------

test("Area 3: buildCatchUpExercisesForActiveSession combines overlapping sets, appends distinct exercises, and never mutates inputs", () => {
  const load = createLoader();
  const { buildCatchUpExercisesForActiveSession } = load("src/lib/weekly-catch-up.ts");

  const fridayActiveExercises = [
    {
      id: "fri-fly",
      exerciseName: "A1 Seated Machine Chest Fly",
      sets: 3,
      reps: "8-12",
      tempo: "controlled",
      restSeconds: 0,
      targetRPE: "6-7",
      cues: "Chest fly.",
      supersetGroup: "Pec deck",
      exerciseType: "WORKING",
    },
    {
      id: "fri-kickback",
      exerciseName: "Machine Glute Kickback",
      sets: 3,
      reps: "8-12 per leg",
      tempo: "controlled",
      restSeconds: 0,
      targetRPE: "7",
      cues: "Priority glute focus.",
      supersetGroup: "Glutes",
      exerciseType: "ACCESSORY",
    },
  ];

  const deficitExercises = [
    {
      id: "machine-glute-kickback",
      canonicalName: "Machine Glute Kickback",
      exerciseName: "Machine Glute Kickback",
      muscleGroup: "Glutes & Hips",
      plannedSets: 6,
      loggedSets: 5,
      remainingSets: 1,
      reps: "8-12 per leg",
      restSeconds: 60,
      targetRPE: "7",
      cues: "Keep hips square.",
      exerciseType: "ACCESSORY",
      sourceDays: ["Wed"],
    },
    {
      id: "rotary-torso-machine",
      canonicalName: "Rotary Torso Machine",
      exerciseName: "Rotary Torso Machine",
      muscleGroup: "Core",
      plannedSets: 5,
      loggedSets: 3,
      remainingSets: 2,
      reps: "10-12 per side",
      restSeconds: 60,
      targetRPE: "7",
      cues: "Steady pelvis.",
      exerciseType: "ACCESSORY",
      sourceDays: ["Thu"],
    },
    {
      id: "back-extension-machine",
      canonicalName: "Back Extension Machine",
      exerciseName: "Back Extension Machine",
      muscleGroup: "Lower Back",
      plannedSets: 5,
      loggedSets: 3,
      remainingSets: 2,
      reps: "8-12",
      restSeconds: 75,
      targetRPE: "6-7",
      cues: "Controlled hinge.",
      exerciseType: "ACCESSORY",
      sourceDays: ["Thu"],
    },
  ];

  const activeSnapshot = structuredClone(fridayActiveExercises);
  const deficitSnapshot = structuredClone(deficitExercises);

  const result = buildCatchUpExercisesForActiveSession(fridayActiveExercises, deficitExercises);

  // Inputs untouched
  assert.deepEqual(fridayActiveExercises, activeSnapshot);
  assert.deepEqual(deficitExercises, deficitSnapshot);

  // Overlapping exercise combined (3 + 1 = 4)
  const combinedKickback = result.mergedExercises.find((ex) => ex.exerciseName === "Machine Glute Kickback");
  assert.equal(combinedKickback.sets, 4);
  assert.equal(result.extraSetsByExercise["Machine Glute Kickback"], 1);
  assert.equal(result.combinedCount, 1);

  // Distinct missed exercises appended
  assert.equal(result.appendedCount, 2);
  assert.equal(result.addedSetCount, 5); // 1 + 2 + 2
  assert.equal(result.appendedExercises.length, 2);
  assert.deepEqual(
    result.appendedExercises.map((e) => ({ name: e.name, sets: e.sets, muscleGroup: e.muscleGroup })),
    [
      { name: "Rotary Torso Machine", sets: 2, muscleGroup: "Core" },
      { name: "Back Extension Machine", sets: 2, muscleGroup: "Back" },
    ]
  );
  assert.equal(result.mergedExercises.length, 4);
  assert.equal(result.mergedExercises[2].exerciseName, "Rotary Torso Machine");
  assert.equal(result.mergedExercises[2].sets, 2);
  assert.equal(result.mergedExercises[3].exerciseName, "Back Extension Machine");
  assert.equal(result.mergedExercises[3].sets, 2);

  // Also verify missedFlows are appended cleanly as 1-set TIMED entries without mutating flow input
  const flowsInput = [
    {
      id: "kettlebell-warrior-flow",
      exerciseName: "Kettlebell Warrior Flow",
      reps: "Up to 4 min continuous",
      cues: "Optional finisher.",
      optional: true,
      sourceDays: ["Fri"],
    },
  ];
  const flowsSnapshot = structuredClone(flowsInput);
  const withFlow = buildCatchUpExercisesForActiveSession(fridayActiveExercises, deficitExercises, flowsInput);
  assert.deepEqual(flowsInput, flowsSnapshot);
  assert.equal(withFlow.appendedCount, 3);
  assert.equal(withFlow.addedSetCount, 6);
  const appendedFlow = withFlow.mergedExercises.find((e) => e.exerciseName === "Kettlebell Warrior Flow");
  assert.ok(appendedFlow);
  assert.equal(appendedFlow.sets, 1);
  assert.equal(appendedFlow.exerciseType, "TIMED");
});

test("Area 3: WorkoutSessionMeta round-trip + mergeSavedSessionExercises + drafts & offline queue remain 100% intact", () => {
  const load = createLoader();
  const { buildCatchUpExercisesForActiveSession } = load("src/lib/weekly-catch-up.ts");
  const { serializeWorkoutSessionMeta, parseWorkoutSessionMeta } = load("src/lib/workout-session-meta.ts");
  const { mergeSavedSessionExercises } = load("src/lib/workout-session-exercises.ts");

  const sessionId = "session-fri-2027-01-01";
  const accountId = "acct-main";

  const activeExercises = [
    {
      id: "fri-kickback",
      exerciseName: "Machine Glute Kickback",
      sets: 3,
      reps: "8-12 per leg",
      tempo: "controlled",
      restSeconds: 60,
      targetRPE: "7",
      cues: "Priority glute focus.",
      supersetGroup: "Glutes",
      exerciseType: "ACCESSORY",
    },
    {
      id: "fri-triceps",
      exerciseName: "Triceps Pressdown",
      sets: 2,
      reps: "8-12",
      tempo: "controlled",
      restSeconds: 60,
      targetRPE: "7",
      cues: "Elbows steady.",
      supersetGroup: null,
      exerciseType: "ACCESSORY",
    },
  ];

  const merge = buildCatchUpExercisesForActiveSession(activeExercises, [
    {
      id: "machine-glute-kickback",
      canonicalName: "Machine Glute Kickback",
      exerciseName: "Machine Glute Kickback",
      muscleGroup: "Glutes & Hips",
      plannedSets: 6,
      loggedSets: 5,
      remainingSets: 1,
      reps: "8-12 per leg",
      restSeconds: 60,
      targetRPE: "7",
      cues: "Keep hips square.",
      exerciseType: "ACCESSORY",
      sourceDays: ["Wed"],
    },
    {
      id: "rotary-torso-machine",
      canonicalName: "Rotary Torso Machine",
      exerciseName: "Rotary Torso Machine",
      muscleGroup: "Core",
      plannedSets: 5,
      loggedSets: 3,
      remainingSets: 2,
      reps: "10-12 per side",
      restSeconds: 60,
      targetRPE: "7",
      cues: "Steady pelvis.",
      exerciseType: "ACCESSORY",
      sourceDays: ["Thu"],
    },
  ]);

  // 1. Verify WorkoutSessionMeta serialization/deserialization preserves catch-up + flexibility metadata
  const meta = {
    label: "Upper C — Chest, rear delts, glutes and carries",
    source: "plan",
    loadUnit: "kg",
    dayOfWeek: 5,
    addedExercises: merge.appendedExercises,
    extraSetsByExercise: merge.extraSetsByExercise,
    swaps: [
      {
        originalExerciseName: "Triceps Pressdown",
        swappedExerciseName: "Rope cable pressdown",
        swappedAt: "2027-01-01T15:00:00Z",
      },
    ],
    skippedExercises: [
      {
        exerciseName: "Kettlebell Farmer Walk",
        reason: "foot_pain",
        skippedAt: "2027-01-01T15:05:00Z",
      },
    ],
  };

  const parsedMeta = parseWorkoutSessionMeta(serializeWorkoutSessionMeta(meta));
  assert.ok(parsedMeta);
  assert.deepEqual(parsedMeta.addedExercises, merge.appendedExercises);
  assert.deepEqual(parsedMeta.extraSetsByExercise, { "Machine Glute Kickback": 1 });
  assert.deepEqual(parsedMeta.swaps, meta.swaps);
  assert.deepEqual(parsedMeta.skippedExercises, meta.skippedExercises);

  // 2. Verify mergeSavedSessionExercises preserves already-saved sets (including retained exercises)
  const existingSavedSets = [
    { exerciseName: "Machine Glute Kickback", setNumber: 1, weightUsed: 55, repsCompleted: 10, actualRPE: 7, notes: "Strong" },
    { exerciseName: "Machine Glute Kickback", setNumber: 2, weightUsed: 55, repsCompleted: 10, actualRPE: 7, notes: null },
    { exerciseName: "Legacy Warmup Cable Row", setNumber: 1, weightUsed: 30, repsCompleted: 12, actualRPE: 6, notes: "Pre-plan" },
  ];

  const finalExercises = mergeSavedSessionExercises(merge.mergedExercises, existingSavedSets);
  assert.equal(finalExercises.find((e) => e.exerciseName === "Machine Glute Kickback").sets, 4);
  assert.equal(finalExercises.find((e) => e.exerciseName === "Rotary Torso Machine").sets, 2);
  const retained = finalExercises.find((e) => e.exerciseName === "Legacy Warmup Cable Row");
  assert.ok(retained, "Saved set from an exercise outside the merged list must be retained");
  assert.equal(retained.sets, 1);

  // 3. Verify local drafts and offline queued sets remain 100% intact across catch-up session update
  withMockBrowserWindow(() => {
    const entryState = load("src/lib/workout-entry-state.ts");
    const offlineWorkout = load("src/lib/offline-workout.ts");

    offlineWorkout.bindOfflineWorkoutAccount(accountId);
    offlineWorkout.rememberOfflineWorkout({
      accountId,
      backPainGateActive: false,
      footPainGateActive: false,
      session: {
        id: sessionId,
        sessionName: meta.label,
        startTime: "2027-01-01T14:50:00Z",
        trainingDate: "2027-01-01",
        isStale: false,
        exercises: activeExercises,
        sets: existingSavedSets,
        previousSets: [],
      },
    });

    // Store an active in-progress draft (set 3 of Machine Glute Kickback)
    const draftKey = entryState.workoutDraftKey(sessionId, "Machine Glute Kickback", 3);
    const activeDraft = entryState.editWorkoutDraft(null, {
      version: 1,
      fields: { weight: "57.5", reps: "10", rpe: "7", notes: "Typing set 3" },
      baseline: null,
      revision: "rev-draft-3",
      status: "draft",
    });
    assert.equal(entryState.writeWorkoutStorage(draftKey, JSON.stringify(activeDraft)), true);

    // Store an offline queued set (set 1 of Triceps Pressdown)
    const queuedKey = entryState.workoutDraftKey(sessionId, "Triceps Pressdown", 1);
    const queuedUpload = { weightUsed: 25, repsCompleted: 12, actualRPE: 7, notes: "Offline gym basement" };
    const queuedDraft = entryState.editWorkoutDraft(null, {
      version: 1,
      fields: entryState.entryFields(queuedUpload),
      baseline: null,
      revision: "rev-queued-1",
      status: "queued",
      upload: queuedUpload,
    });
    assert.equal(entryState.writeWorkoutStorage(queuedKey, JSON.stringify(queuedDraft)), true);

    // Simulate pulling missed catch-up sets into the open session & updating the offline snapshot
    const beforeSnapshot = offlineWorkout.parseOfflineWorkout(offlineWorkout.readOfflineWorkoutSnapshot());
    assert.ok(beforeSnapshot);
    offlineWorkout.rememberOfflineWorkout({
      ...beforeSnapshot,
      session: {
        ...beforeSnapshot.session,
        exercises: finalExercises,
        sets: beforeSnapshot.session.sets,
      },
    });

    // Re-read offline snapshot, local draft, and queued offline batch — everything intact!
    const afterSnapshot = offlineWorkout.parseOfflineWorkout(offlineWorkout.readOfflineWorkoutSnapshot());
    assert.ok(afterSnapshot);
    assert.deepEqual(afterSnapshot.session.sets, existingSavedSets);
    assert.equal(afterSnapshot.session.exercises.find((e) => e.exerciseName === "Machine Glute Kickback").sets, 4);
    assert.equal(afterSnapshot.session.exercises.find((e) => e.exerciseName === "Rotary Torso Machine").sets, 2);

    const preservedDraft = entryState.parseWorkoutDraft(entryState.readWorkoutStorage(draftKey));
    assert.ok(preservedDraft);
    assert.equal(preservedDraft.status, "draft");
    assert.equal(preservedDraft.revision, "rev-draft-3");
    assert.deepEqual(preservedDraft.fields, { weight: "57.5", reps: "10", rpe: "7", notes: "Typing set 3" });

    const queuedBatch = entryState.queuedWorkoutSets(sessionId);
    assert.equal(queuedBatch.length, 1);
    assert.equal(queuedBatch[0].exerciseName, "Triceps Pressdown");
    assert.equal(queuedBatch[0].setNumber, 1);
    assert.deepEqual(queuedBatch[0].values, queuedUpload);

    const queuedVisible = JSON.parse(entryState.queuedWorkoutSnapshot(sessionId));
    assert.equal(queuedVisible.length, 1);
    assert.deepEqual(queuedVisible[0].values, queuedUpload);
  });
});

// ---------------------------------------------------------------------------
// Area 4: Analytics "this-week" vs "multi-week" skipped filtering & History completion badges
// ---------------------------------------------------------------------------

test("Area 4: analytics separates this-week skipped/truncated exercises from multi-week history", () => {
  const load = createLoader();
  const { DEFAULT_WORKOUT_PLAN } = load("src/lib/default-workout-plan.ts");
  const { computeSkippedExerciseInsights, buildTrainingAnalytics } = load("src/lib/training-analytics.ts");

  const monPlan = DEFAULT_WORKOUT_PLAN.find((d) => d.dayOfWeek === 1);
  const tuePlan = DEFAULT_WORKOUT_PLAN.find((d) => d.dayOfWeek === 2);

  // Older weeks (2-4 weeks ago): Seated Calf Raise skipped 4 times across prior weeks,
  // plus Reverse Pec Deck skipped once in an older week
  const priorWeekSessions = [
    {
      id: "old-mon-1",
      trainingDate: "2026-11-30",
      completed: true,
      notes: JSON.stringify({ label: monPlan.sessionName, source: "plan", loadUnit: "kg", dayOfWeek: 1 }),
      workoutPlan: null,
      sets: buildPlanDaySets(monPlan, { "Seated Calf Raise": 3 }),
    },
    {
      id: "old-mon-2",
      trainingDate: "2026-12-07",
      completed: true,
      notes: JSON.stringify({ label: monPlan.sessionName, source: "plan", loadUnit: "kg", dayOfWeek: 1 }),
      workoutPlan: null,
      sets: buildPlanDaySets(monPlan, { "Seated Calf Raise": 3 }),
    },
    {
      id: "old-mon-3",
      trainingDate: "2026-12-14",
      completed: true,
      notes: JSON.stringify({ label: monPlan.sessionName, source: "plan", loadUnit: "kg", dayOfWeek: 1 }),
      workoutPlan: null,
      sets: buildPlanDaySets(monPlan, { "Seated Calf Raise": 3 }),
    },
    {
      id: "old-mon-4",
      trainingDate: "2026-12-21",
      completed: true,
      notes: JSON.stringify({ label: monPlan.sessionName, source: "plan", loadUnit: "kg", dayOfWeek: 1 }),
      workoutPlan: null,
      sets: buildPlanDaySets(monPlan, { "Seated Calf Raise": 3 }),
    },
    {
      id: "old-tue-1",
      trainingDate: "2026-12-15",
      completed: true,
      notes: JSON.stringify({ label: tuePlan.sessionName, source: "plan", loadUnit: "kg", dayOfWeek: 2 }),
      workoutPlan: null,
      sets: buildPlanDaySets(tuePlan, { "D2 Reverse Pec Deck / Seated Machine Reverse Fly": 2 }),
    },
  ];

  // Current week (Mon 2026-12-28 - Fri 2027-01-01): Wed & Thu partial only, Mon/Tue/Fri complete
  const currentWeekSessions = buildRealisticGymWeekSessions(DEFAULT_WORKOUT_PLAN).map((s) => ({
    ...s,
    workoutPlan: null,
  }));

  const allSessions = [...priorWeekSessions, ...currentWeekSessions];

  const thisWeekOnly = computeSkippedExerciseInsights({
    sessions: allSessions,
    todayDate: "2027-01-01",
    scope: "this-week",
    weekCount: 6,
  });

  const multiWeekAll = computeSkippedExerciseInsights({
    sessions: allSessions,
    todayDate: "2027-01-01",
    scope: "multi-week",
    weekCount: 6,
  });

  const report = buildTrainingAnalytics({
    sessions: allSessions,
    todayDate: "2027-01-01",
    weekCount: 6,
  });

  assert.deepEqual(report.thisWeekSkippedExercises, thisWeekOnly);
  assert.deepEqual(report.skippedExercises, multiWeekAll);

  // "this-week" MUST NOT contain older-week skips like Seated Calf Raise or Reverse Pec Deck
  assert.ok(!thisWeekOnly.some((s) => s.exerciseName === "Seated Calf Raise"));
  assert.ok(!thisWeekOnly.some((s) => s.exerciseName === "D2 Reverse Pec Deck / Seated Machine Reverse Fly"));

  // "this-week" contains exact Wed & Thu missed/truncated exercises with accurate counts and sourceDays
  const thisWeekRotary = thisWeekOnly.find((s) => s.exerciseName === "Rotary Torso Machine");
  assert.ok(thisWeekRotary);
  assert.equal(thisWeekRotary.skippedCount, 0);
  assert.equal(thisWeekRotary.truncatedCount, 1);
  assert.equal(thisWeekRotary.missedSetsCount, 2);
  assert.equal(thisWeekRotary.plannedSetsCount, 5); // 2 Tue + 3 Thu
  assert.equal(thisWeekRotary.loggedSetsCount, 3); // 2 Tue + 1 Thu
  assert.deepEqual(thisWeekRotary.sourceDays, ["Thu"]);

  const thisWeekBackExt = thisWeekOnly.find((s) => s.exerciseName === "Back Extension Machine");
  assert.ok(thisWeekBackExt);
  assert.equal(thisWeekBackExt.truncatedCount, 1);
  assert.equal(thisWeekBackExt.missedSetsCount, 2);
  assert.equal(thisWeekBackExt.plannedSetsCount, 5);
  assert.equal(thisWeekBackExt.loggedSetsCount, 3);
  assert.deepEqual(thisWeekBackExt.sourceDays, ["Thu"]);

  const thisWeekKickback = thisWeekOnly.find((s) => s.exerciseName === "Machine Glute Kickback");
  assert.ok(thisWeekKickback);
  assert.equal(thisWeekKickback.skippedCount, 1); // 0/3 on Wed
  assert.equal(thisWeekKickback.missedSetsCount, 3);
  assert.equal(thisWeekKickback.plannedSetsCount, 6); // 3 Wed + 3 Fri
  assert.equal(thisWeekKickback.loggedSetsCount, 3); // 0 Wed + 3 Fri
  assert.deepEqual(thisWeekKickback.sourceDays, ["Wed"]);

  // "multi-week" contains full history including Seated Calf Raise skipped 4 times across prior weeks
  const multiCalf = multiWeekAll.find((s) => s.exerciseName === "Seated Calf Raise");
  assert.ok(multiCalf);
  assert.equal(multiCalf.skippedCount, 4);
  assert.equal(multiCalf.missedSetsCount, 12);
  assert.equal(multiCalf.plannedSetsCount, 15); // 4 prior Mon + 1 current Mon
  assert.equal(multiCalf.loggedSetsCount, 3); // current Mon logged all 3
  assert.deepEqual(multiCalf.sourceDays, ["Mon"]);

  const multiReverseFly = multiWeekAll.find(
    (s) => s.exerciseName === "D2 Reverse Pec Deck / Seated Machine Reverse Fly"
  );
  assert.ok(multiReverseFly);
  assert.equal(multiReverseFly.skippedCount, 1);
  assert.equal(multiReverseFly.missedSetsCount, 2);
});

test("Area 4: classifySessionCompletion accurately labels complete, partial, custom, and optional/flow sessions", () => {
  const load = createLoader();
  const { DEFAULT_WORKOUT_PLAN } = load("src/lib/default-workout-plan.ts");
  const { KETTLEBELL_FLOWS } = load("src/lib/training-session.ts");
  const { classifySessionCompletion } = load("src/lib/workout-stats.ts");

  const tuePlan = DEFAULT_WORKOUT_PLAN.find((d) => d.dayOfWeek === 2);
  const thuPlan = DEFAULT_WORKOUT_PLAN.find((d) => d.dayOfWeek === 4);

  // Complete day (23/23)
  const completeBadge = classifySessionCompletion({
    trainingDate: "2026-12-29",
    notes: JSON.stringify({ label: tuePlan.sessionName, source: "plan", loadUnit: "kg", dayOfWeek: 2 }),
    workoutPlan: { dayOfWeek: 2, sessionName: tuePlan.sessionName },
    sets: buildPlanDaySets(tuePlan),
  });
  assert.deepEqual(completeBadge, {
    loggedSets: 23,
    plannedSets: 23,
    missedSets: 0,
    status: "complete",
    label: "23/23 · Complete",
  });

  // Partial day (20/24)
  const partialBadge = classifySessionCompletion({
    trainingDate: "2026-12-31",
    notes: JSON.stringify({ label: thuPlan.sessionName, source: "plan", loadUnit: "kg", dayOfWeek: 4 }),
    workoutPlan: { dayOfWeek: 4, sessionName: thuPlan.sessionName },
    sets: buildPlanDaySets(thuPlan, { "Rotary Torso Machine": 2, "Back Extension Machine": 2 }),
  });
  assert.deepEqual(partialBadge, {
    loggedSets: 20,
    plannedSets: 24,
    missedSets: 4,
    status: "partial",
    label: "20/24 · 4 missed",
  });

  // Custom free session without plan
  const customBadge = classifySessionCompletion({
    trainingDate: "2027-01-01",
    notes: JSON.stringify({ label: "Free Session", source: "free", loadUnit: "kg" }),
    workoutPlan: null,
    sets: Array.from({ length: 5 }, (_, i) => ({ exerciseName: "Dumbbell Curl", setNumber: i + 1 })),
  });
  assert.deepEqual(customBadge, {
    loggedSets: 5,
    plannedSets: null,
    missedSets: 0,
    status: "custom",
    label: "5 sets",
  });

  const singleSetCustom = classifySessionCompletion({
    trainingDate: "2027-01-01",
    notes: null,
    workoutPlan: null,
    sets: [{ exerciseName: "Dumbbell Curl", setNumber: 1 }],
  });
  assert.equal(singleSetCustom.status, "custom");
  assert.equal(singleSetCustom.label, "1 set");

  // Optional exercises, continuous flows, and at-home mobility primers excluded from mandatory denominator/numerator
  const filteredBadge = classifySessionCompletion({
    trainingDate: "2027-01-01",
    notes: JSON.stringify({ label: "Upper C", source: "plan", loadUnit: "kg", dayOfWeek: 5 }),
    workoutPlan: {
      dayOfWeek: 5,
      sessionName: "Upper C",
      exercises: [
        { exerciseName: "A1 Seated Machine Chest Fly", sets: 3 },
        { exerciseName: "Optional Cable Finisher", sets: 3, optional: true, cues: "Optional extra work." },
        { exerciseName: KETTLEBELL_FLOWS.fridayWarrior, sets: 1, optional: true, cues: "Optional flow." },
      ],
    },
    sets: [
      { exerciseName: "A1 Seated Machine Chest Fly", setNumber: 1 },
      { exerciseName: "A1 Seated Machine Chest Fly", setNumber: 2 },
      { exerciseName: "A1 Seated Machine Chest Fly", setNumber: 3 },
      { exerciseName: KETTLEBELL_FLOWS.fridayWarrior, setNumber: 1 },
      { exerciseName: "At-Home Mobility Primer", setNumber: 1 },
    ],
  });
  assert.deepEqual(filteredBadge, {
    loggedSets: 3,
    plannedSets: 3,
    missedSets: 0,
    status: "complete",
    label: "3/3 · Complete",
  });
});

// ---------------------------------------------------------------------------
// Area 5: Confirming six-day-mon-sat-v32 plan invariants remain 100% green
// ---------------------------------------------------------------------------

test("Area 5: six-day-mon-sat-v32 plan invariants (version, Mon-Sat schedule, Sun rest, exact set counts, Sat zero shoulders)", () => {
  const load = createLoader();
  const {
    DEFAULT_WORKOUT_PLAN,
    DEFAULT_WORKOUT_PLAN_VERSION,
    getRestDayInfo,
    isOptionalPlanExercise,
  } = load("src/lib/default-workout-plan.ts");
  const { DEFAULT_TRAINING_DAYS, DEFAULT_REST_DAYS } = load("src/lib/constants.ts");
  const { getPlanDay, isStepGoalSuspendedByPlan } = load("src/lib/plan-preview.ts");
  const { classifyMuscleGroup } = load("src/lib/training-analytics.ts");
  const { isContinuousTrainingExercise, isLoggableTrainingExercise } = load("src/lib/training-session.ts");

  // Plan version
  assert.equal(DEFAULT_WORKOUT_PLAN_VERSION, "six-day-mon-sat-v32");

  // Strictly Mon-Sat training days, Sunday rest
  assert.deepEqual(
    DEFAULT_WORKOUT_PLAN.map((d) => d.dayOfWeek),
    [1, 2, 3, 4, 5, 6]
  );
  assert.deepEqual(DEFAULT_TRAINING_DAYS, [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(DEFAULT_REST_DAYS, [0]);

  assert.equal(getPlanDay(0), null);
  assert.equal(getRestDayInfo(0).title, "Complete Rest Day — Sleep & Stay Home");
  assert.equal(isStepGoalSuspendedByPlan("2027-01-03"), true); // Sunday
  assert.equal(isStepGoalSuspendedByPlan("2027-01-02"), false); // Saturday

  // Exact mandatory set counts per day: Mon=20, Tue=23, Wed=21, Thu=24, Fri=18, Sat=18, Total=124
  const expectedCounts = new Map([
    [1, 20],
    [2, 23],
    [3, 21],
    [4, 24],
    [5, 18],
    [6, 18],
  ]);

  let totalMandatorySets = 0;
  for (const day of DEFAULT_WORKOUT_PLAN) {
    const mandatory = day.exercises
      .filter(
        (ex) =>
          isLoggableTrainingExercise(ex) &&
          !isContinuousTrainingExercise(ex.exerciseName) &&
          !isOptionalPlanExercise(ex)
      )
      .reduce((sum, ex) => sum + ex.sets, 0);
    assert.equal(mandatory, expectedCounts.get(day.dayOfWeek), `Day ${day.dayOfWeek} mandatory set count`);
    totalMandatorySets += mandatory;
  }
  assert.equal(totalMandatorySets, 124);

  // Saturday has 18 sets and ZERO direct shoulder exercises
  const saturday = getPlanDay(6);
  assert.ok(saturday);
  const satSets = saturday.exercises.reduce((sum, ex) => sum + ex.sets, 0);
  assert.equal(satSets, 18);
  for (const ex of saturday.exercises) {
    assert.notEqual(
      classifyMuscleGroup(ex.exerciseName),
      "Shoulders & Rear Delts",
      `Saturday exercise "${ex.exerciseName}" must not be a direct shoulder movement`
    );
  }
});
