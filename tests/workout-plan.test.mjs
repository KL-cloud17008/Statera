import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createRequire } from "node:module";
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";

const planSource = readFileSync("src/lib/default-workout-plan.ts", "utf8");
const workoutPlanPageSource = readFileSync("src/app/(app)/workout/plan/page.tsx", "utf8");
const workoutPageSource = readFileSync("src/app/(app)/workout/page.tsx", "utf8");
const workoutPageClientSource = readFileSync("src/components/workout/WorkoutPageClient.tsx", "utf8");
const workoutDayPreviewSource = readFileSync("src/components/workout/WorkoutDayPreview.tsx", "utf8");
const workoutSessionActionButtonSource = readFileSync("src/components/workout/WorkoutSessionActionButton.tsx", "utf8");
const workoutActionsSource = readFileSync("src/actions/workout.ts", "utf8");
const workoutPlanSeedSource = readFileSync("src/lib/workout-plan-seed.ts", "utf8");
const workoutSessionStateSource = readFileSync("src/lib/workout-session-state.ts", "utf8");
const dashboardSource = readFileSync("src/components/dashboard/DashboardPageClient.tsx", "utf8");
const mobilityPageSource = readFileSync("src/components/mobility/MobilityPageClient.tsx", "utf8");
const flexibilityBalancePageSource = readFileSync("src/app/(app)/flexibility-balance/page.tsx", "utf8");
const navItemsSource = readFileSync("src/components/layout/nav-items.ts", "utf8");
const appLayoutSource = readFileSync("src/app/(app)/layout.tsx", "utf8");
const desktopSidebarSource = readFileSync("src/components/layout/DesktopSidebar.tsx", "utf8");
const mobileHeaderSource = readFileSync("src/components/layout/MobileHeader.tsx", "utf8");
const trainingPlanSource = readFileSync("training_plan.md", "utf8");
const mobilitySource = readFileSync("src/lib/mobility.ts", "utf8");
const settingsSource = readFileSync("src/components/settings/SettingsPageClient.tsx", "utf8");
const stepsActionsSource = readFileSync("src/actions/steps.ts", "utf8");
const stepsPageClientSource = readFileSync("src/components/steps/StepsPageClient.tsx", "utf8");
const dashboardPageSource = readFileSync("src/app/(app)/page.tsx", "utf8");
const weightPageSource = readFileSync("src/app/(app)/weight/page.tsx", "utf8");
const weightChartSource = readFileSync("src/components/weight/WeightChart.tsx", "utf8");
const exerciseLibrarySource = readFileSync("src/lib/exercise-library.ts", "utf8");
const nutritionRouteSources = [
  "src/app/(app)/nutrition/page.tsx",
  "src/app/(app)/nutrition/foods/page.tsx",
  "src/app/(app)/nutrition/meals/page.tsx",
  "src/app/(app)/nutrition/summary/page.tsx",
  "src/app/(app)/nutrition/import/page.tsx",
].map((path) => readFileSync(path, "utf8"));

const require = createRequire(import.meta.url);
const ts = require("typescript");
const moduleCache = new Map();
const units = loadTypescriptModule("src/lib/units.ts");
const appSettings = loadTypescriptModule("src/lib/app-settings.ts");
const steps = loadTypescriptModule("src/lib/steps.ts");
const weight = loadTypescriptModule("src/lib/weight.ts");
const mobility = loadTypescriptModule("src/lib/mobility.ts");
const workoutPlan = loadTypescriptModule("src/lib/default-workout-plan.ts");
const workoutPlanVersion = loadTypescriptModule("src/lib/workout-plan-version.ts");
const { isContinuousTrainingExercise, isTimedTrainingExercise, KETTLEBELL_FLOWS } = loadTypescriptModule("src/lib/training-session.ts");

test("the reviewed six-day programme uses the approved order, sets, and rep ranges", () => {
  const days = workoutPlan.DEFAULT_WORKOUT_PLAN;
  const day = (number) => days.find((entry) => entry.dayOfWeek === number);
  const exerciseNames = (number) => Array.from(day(number).exercises, (exercise) => exercise.exerciseName);
  assert.equal(workoutPlan.DEFAULT_WORKOUT_PLAN_VERSION, "six-day-mon-sat-v32");
  assert.deepEqual(Array.from(days, (entry) => entry.dayOfWeek), [1, 2, 3, 4, 5, 6]);
  assert.equal(day(0), undefined, "Sunday is Complete Rest Day — Sleep & Stay Home");
  assert.equal(workoutPlan.getRestDayInfo(0).title, "Complete Rest Day — Sleep & Stay Home");
  assert.match(workoutPlan.getRestDayInfo(0).description, /No lifting and no sauna on Sunday.*Sleep in, stay home/);
  assert.match(workoutPlan.ADJUSTED_WEEK_HEADER_COPY, /Monday through Saturday.*30–35 minutes on Saturday.*Sunday is a complete rest day/);
  assert.doesNotMatch([planSource, trainingPlanSource].join("\n"), /\b\d{1,2}:\d{2}\s*[ap]m\b/i);
  assert.equal(day(6).sessionName, "Saturday — Weak-point pump: glutes, abs and forearms");

  const mandatoryTotals = Array.from(days, (entry) => entry.exercises
    .filter((exercise) => !isContinuousTrainingExercise(exercise.exerciseName) && !workoutPlan.isOptionalPlanExercise(exercise))
    .reduce((sets, exercise) => sets + exercise.sets, 0));
  const optionalTotals = Array.from(days, (entry) => entry.exercises
    .filter((exercise) => !isContinuousTrainingExercise(exercise.exerciseName) && workoutPlan.isOptionalPlanExercise(exercise))
    .reduce((sets, exercise) => sets + exercise.sets, 0));
  assert.deepEqual(mandatoryTotals, [20, 23, 21, 24, 18, 18]);
  assert.equal(mandatoryTotals.reduce((sum, sets) => sum + sets, 0), 124);
  assert.ok(trainingPlanSource.includes(workoutPlan.DEFAULT_WORKOUT_PLAN_VERSION));
  assert.match(trainingPlanSource, /124 mandatory working sets and carry rounds/);
  for (const [index, entry] of days.entries()) {
    assert.ok(trainingPlanSource.includes(`| ${entry.sessionName} | ${mandatoryTotals[index]} |`), entry.sessionName);
  }
  assert.match(trainingPlanSource, /\| Sunday \| Complete Rest Day .*\| 0 \|/);
  assert.deepEqual(optionalTotals, [0, 0, 0, 0, 0, 0]);
  assert.equal(optionalTotals.reduce((sum, sets) => sum + sets, 0), 0);

  const exercises = days.flatMap((entry) => entry.exercises);

  const mainLifts4to6 = new Set([
    "Machine Chest Press", "Incline Machine Chest Press", "Chest-Supported T-Bar Row",
    "Wide-Grip Lat Pulldown", "Pendulum Squat / Goblet Squat",
  ]);
  for (const dayEntry of days) {
    for (const movement of dayEntry.exercises) {
      if (isTimedTrainingExercise(movement) || movement.exerciseName.endsWith("Walking Lunges")) continue;
      const name = movement.exerciseName.replace(/^[A-Z]\d+ /, "");
      const expectedRange = mainLifts4to6.has(name)
        ? /^4-6$/
        : name === "Cable Lateral Raise"
          ? /^10-12 per arm$/
          : name === "Rotary Torso Machine"
            ? /^10-12 per side$/
            : dayEntry.dayOfWeek === 6
              ? /^(10-12|10-15|12-15)(?: per leg)?$/
              : /^(8-12|10-12)(?: per (?:leg|arm|side))?$/;
      assert.match(movement.reps, expectedRange, name);
    }
  }

  const quadSets = exercises
    .filter((exercise) => /Lunges|Bulgarian|Pendulum Squat|Leg Extension/i.test(exercise.exerciseName))
    .reduce((sets, exercise) => sets + exercise.sets, 0);
  assert.equal(quadSets, 14);

  assert.deepEqual(exerciseNames(1), [
    "Lying Leg Curl", "F2 Hip Adduction Machine", "F1 Hip Abduction Machine", "B1 Walking Lunges",
    "C1 Pendulum Squat / Goblet Squat", "Seated Calf Raise", "E1 Seated Leg Curl — Working Sets",
    "D1 Seated Leg Extension", "Triceps Pressdown, bar",
  ]);
  assert.deepEqual(exerciseNames(3), [
    "Lying Leg Curl", "D1 Hip Adduction Machine", "D2 Hip Abduction Machine",
    "B1 Supported Stationary Bulgarian Split Squat", "B3 Pendulum Squat / Goblet Squat",
    "Seated Straight-Leg Calf Machine", "Machine Glute Kickback", "C2 Seated Leg Curl",
    "C1 Seated Leg Extension", "E1 Seated Machine Preacher Curl",
  ]);
  const monday = day(1).exercises;
  const wednesday = day(3).exercises;
  assert.deepEqual(Array.from(monday, (exercise) => exercise.sets), [1, 2, 2, 3, 3, 3, 3, 1, 2]);
  assert.deepEqual(Array.from(wednesday, (exercise) => exercise.sets), [1, 1, 1, 3, 3, 3, 3, 3, 1, 2]);
  assert.equal(monday[3].reps, "6-10 steps per leg");
  assert.equal(monday[3].sets, 3);
  assert.equal(wednesday[3].sets, 3);
  for (const [squat, calf] of [[monday[4], monday[5]], [wednesday[4], wednesday[5]]]) {
    assert.match(squat.exerciseName, /Pendulum Squat \/ Goblet Squat$/);
    assert.equal(squat.sets, 3);
    assert.equal(squat.reps, "4-6");
    assert.equal(workoutPlan.isOptionalPlanExercise(squat), false);
    assert.equal(workoutPlan.isOptionalPlanExercise({ exerciseName: squat.exerciseName, cues: squat.cues }), false);
    assert.equal(squat.supersetGroup, "Squat & calves");
    assert.equal(calf.supersetGroup, "Squat & calves");
    assert.equal(squat.restSeconds, 0);
    assert.equal(squat.targetRPE, "6-7");
    assert.equal(calf.sets, 3);
    assert.equal(calf.restSeconds, 120);
    assert.equal(calf.targetRPE, "6");
  }
  assert.match(workoutPlan.LOWER_BODY_WARMUP, /bodyweight walking lunge.*Bulgarian split squats.*reverse lunges/);

  assert.deepEqual(exerciseNames(2), [
    "A1 Machine Chest Press", "Wide-Grip Lat Pulldown", "B2 Close-Grip Lat Pulldown",
    "A2 Seated Chest-Supported Machine Row", "Cable Lateral Raise",
    "D2 Reverse Pec Deck / Seated Machine Reverse Fly",
    "Abdominal Crunch Machine / Plate-Weighted Decline Bench Crunch", "Rotary Torso Machine",
    "Back Extension Machine",
  ]);
  const tuesday = day(2).exercises;
  assert.deepEqual(Array.from(tuesday, (exercise) => exercise.sets), [3, 3, 2, 3, 3, 2, 3, 2, 2]);
  assert.deepEqual(Array.from(tuesday.slice(0, 4), (exercise) => exercise.reps), ["4-6", "4-6", "8-12", "8-12"]);
  assert.equal(tuesday[1].supersetGroup, null);
  assert.equal(tuesday[2].supersetGroup, null);
  assert.equal(tuesday[4].supersetGroup, "Delts");
  assert.equal(tuesday[5].supersetGroup, "Delts");
  assert.equal(tuesday[4].restSeconds, 0);
  assert.equal(tuesday[5].restSeconds, 60);

  assert.deepEqual(exerciseNames(4), [
    "A1 Incline Machine Chest Press", "Chest-Supported T-Bar Row", "C1 Overhead Cable Triceps Extension",
    "C3 Face-Away Bayesian Cable Curl", "Cable Lateral Raise",
    "Abdominal Crunch Machine / Plate-Weighted Decline Bench Crunch", "Rotary Torso Machine",
    "Back Extension Machine",
  ]);
  assert.deepEqual(Array.from(day(4).exercises, (exercise) => exercise.sets), [3, 3, 3, 3, 3, 3, 3, 3]);
  assert.equal(day(4).exercises[0].reps, "4-6");
  assert.equal(day(4).exercises[0].sets, 3);
  assert.equal(day(4).exercises[1].sets, 3);
  assert.equal(day(4).exercises[3].reps, "8-12 per arm");
  assert.equal(day(4).exercises[2].supersetGroup, "Arms");
  assert.equal(day(4).exercises[3].supersetGroup, "Arms");
  assert.equal(day(4).exercises[2].restSeconds, 0);
  assert.equal(day(4).exercises[3].restSeconds, 60);
  assert.match(day(4).exercises[2].cues, /straight-bar attachment/);

  for (const [number, crunchIndex, crunchSets, rotarySets] of [[2, 6, 3, 2], [4, 5, 3, 3]]) {
    const [crunch, torso] = day(number).exercises.slice(crunchIndex, crunchIndex + 2);
    assert.deepEqual(
      [crunch.exerciseName, crunch.sets, crunch.reps, crunch.restSeconds, crunch.targetRPE, crunch.supersetGroup, crunch.exerciseType],
      ["Abdominal Crunch Machine / Plate-Weighted Decline Bench Crunch", crunchSets, "8-12", 0, "8", "Core", "ACCESSORY"],
    );
    assert.match(crunch.cues, /20[–-]25 kg plate/);
    assert.match(crunch.cues, /3\/10/);
    assert.deepEqual(
      [torso.exerciseName, torso.sets, torso.reps, torso.restSeconds, torso.targetRPE, torso.supersetGroup, torso.exerciseType],
      ["Rotary Torso Machine", rotarySets, "10-12 per side", 60, "7", "Core", "ACCESSORY"],
    );
    assert.match(torso.cues, /both sides before resting/i);
    assert.match(torso.cues, /3\/10/);
  }
  assert.deepEqual(
    Array.from(days.filter(entry => entry.exercises.some(exercise => exercise.exerciseName === "Back Extension Machine")), entry => entry.dayOfWeek),
    [2, 4]
  );
  assert.equal(day(2).exercises.find((e) => e.exerciseName === "Back Extension Machine").sets, 2);
  assert.equal(day(4).exercises.find((e) => e.exerciseName === "Back Extension Machine").sets, 3);

  const friday = day(5).exercises;
  assert.deepEqual(exerciseNames(5), [
    "A1 Seated Machine Chest Fly", "A2 Reverse Pec Deck / Seated Machine Reverse Fly",
    "High-to-Low Cable Chest Press", "Machine Glute Kickback", "Hip Abduction Machine",
    workoutPlan.FRIDAY_TRICEPS_EXERCISE, "Kettlebell Farmer Walk",
  ]);
  assert.deepEqual(Array.from(friday, (exercise) => exercise.sets), [3, 3, 2, 3, 2, 2, 3]);
  assert.equal(friday[0].supersetGroup, "Pec deck");
  assert.equal(friday[1].supersetGroup, "Pec deck");
  assert.deepEqual(Array.from(friday.slice(0, 2), (exercise) => [exercise.sets, exercise.restSeconds]), [[3, 0], [3, 75]]);
  assert.equal(friday[3].supersetGroup, "Glutes");
  assert.equal(friday[4].supersetGroup, "Glutes");
  assert.deepEqual([friday[6].sets, friday[6].reps, friday[6].restSeconds, friday[6].exerciseType], [3, "60 sec", 60, "TIMED"]);
  assert.equal(friday.at(-1).exerciseName, "Kettlebell Farmer Walk");
  assert.ok(exercises.every((exercise) => !isContinuousTrainingExercise(exercise.exerciseName)));
  assert.doesNotMatch(JSON.stringify(workoutPlan.DEFAULT_WORKOUT_PLAN), /warrior flow/i);
  const saturday = day(6).exercises;
  assert.deepEqual(exerciseNames(6), [
    "Machine Glute Kickback",
    "Hip Abduction Machine",
    "Abdominal Crunch Machine / Plate-Weighted Decline Bench Crunch",
    "Rotary Torso Machine",
    "Reverse EZ-Bar Curl",
    "Hammer Curl (Rope or Dumbbell)",
  ]);
  assert.deepEqual(Array.from(saturday, (exercise) => exercise.sets), [3, 3, 3, 3, 3, 3]);
  assert.equal(saturday.reduce((sum, exercise) => sum + exercise.sets, 0), 18);
  assert.deepEqual(
    Array.from(saturday, (exercise) => [
      exercise.reps,
      exercise.restSeconds,
      exercise.targetRPE,
      exercise.supersetGroup,
      exercise.exerciseType,
    ]),
    [
      ["12-15 per leg", 0, "7", "Glute pump", "ACCESSORY"],
      ["12-15", 60, "7", "Glute pump", "ACCESSORY"],
      ["10-15", 0, "8", "Core", "ACCESSORY"],
      ["10-12 per side", 60, "7", "Core", "ACCESSORY"],
      ["10-12", 0, "7-8", "Forearms & brachialis", "ACCESSORY"],
      ["10-12", 60, "7-8", "Forearms & brachialis", "ACCESSORY"],
    ]
  );
  const saturdayJoined = exerciseNames(6).join("\n");
  assert.doesNotMatch(
    saturdayJoined,
    /lateral raise|rear delt|reverse pec deck|reverse fly|shoulder press|overhead press|face pull|halo/i,
    "Saturday must contain zero direct shoulder exercises"
  );
  assert.doesNotMatch(
    saturdayJoined,
    /squat|lunge|leg curl|leg press|back extension|farmer walk|chest|triceps|pressdown/i,
    "Saturday must not clash with Monday Lower A or Tuesday Upper A"
  );
  const removedMovement = /captain['’]?s chair|hanging leg raise/i;
  assert.doesNotMatch(exercises.map(exercise => exercise.exerciseName).join("\n"), removedMovement);
  assert.doesNotMatch(trainingPlanSource, removedMovement);
  assert.doesNotMatch(workoutPlan.PROGRESSIVE_OVERLOAD_RULES.join(" "), removedMovement);
  assert.equal(exercises.filter(e => e.supersetGroup === "Core").reduce((sum, e) => sum + e.sets, 0), 17);

  assert.deepEqual(Array.from(workoutPlan.FRIDAY_TRICEPS_VARIATIONS), ["Straight-bar cable pressdown", "Rope cable pressdown"]);
  assert.deepEqual(Array.from(workoutPlan.SQUAT_COMPOUND_VARIATIONS), [
    "Pendulum Squat",
    "Goblet Squat",
    "Hack Squat",
    "Leg Press",
    "Heels-Elevated Dumbbell Squat",
  ]);
});

test("the recurring Saturday session and Sunday rest follow local calendar days across midnight", () => {
  const constants = loadTypescriptModule("src/lib/constants.ts");
  const dates = loadTypescriptModule("src/lib/dates.ts");
  const preview = loadTypescriptModule("src/lib/plan-preview.ts");
  assert.deepEqual(Array.from(constants.DEFAULT_TRAINING_DAYS), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(Array.from(constants.DEFAULT_REST_DAYS), [0]);
  assert.match(constants.TRAINING_DAY_LABELS[6], /Saturday.*Weak-point pump/i);
  assert.equal(constants.TRAINING_DAY_LABELS[0], undefined);
  assert.match(workoutPlan.DEFAULT_WEEKLY_RHYTHM[0], /Sunday.*Complete Rest Day/);
  assert.match(workoutPlan.DEFAULT_WEEKLY_RHYTHM[6], /Saturday.*Weak-point pump/);
  const timezone = "America/New_York";
  const saturday = new Date("2027-01-03T04:59:59Z");
  const sunday = new Date("2027-01-03T05:00:00Z");
  assert.equal(dates.getTrainingDayNumber(saturday, timezone), 6);
  assert.match(dates.getTrainingDayLabel(saturday, timezone), /Saturday Weak-Point Pump/);
  assert.equal(dates.getTrainingDayNumber(sunday, timezone), null);
  assert.equal(dates.getTrainingDayLabel(sunday, timezone), "Complete Rest");
  assert.equal(preview.isStepGoalSuspendedByPlan("2027-01-02"), false);
  assert.equal(preview.isStepGoalSuspendedByPlan("2027-01-03"), true);
  assert.equal(preview.findNextTrainingDay(5).dayOfWeek, 6);
  assert.equal(preview.findNextTrainingDay(6).dayOfWeek, 1);
  assert.equal(preview.findNextTrainingDay(6).isTomorrow, false);
  assert.equal(preview.findNextTrainingDay(0).isTomorrow, true);
});

test("Christmas changes just three local dates and leaves the recurring programme untouched", () => {
  const preview = loadTypescriptModule("src/lib/plan-preview.ts");
  const oneOff = loadTypescriptModule("src/lib/one-off-workout-plans.ts");
  const dates = loadTypescriptModule("src/lib/dates.ts");
  const lookup = instant => preview.getPlanDayForDate(
    dates.getTrainingDate(new Date(instant), "America/New_York").toISOString().slice(0, 10)
  );
  assert.equal(lookup("2026-12-25T04:59:59Z"), preview.getPlanDay(4));
  assert.equal(lookup("2026-12-25T05:00:00Z"), null);
  assert.equal(lookup("2026-12-27T04:59:59Z"), null);
  const sunday = lookup("2026-12-27T05:00:00Z");
  assert.equal(sunday.sessionName, "Upper & Weak Points");
  assert.equal(lookup("2026-12-28T04:59:59Z"), sunday);
  assert.equal(lookup("2026-12-28T05:00:00Z"), preview.getPlanDay(1));
  for (const [date, weekday] of [["2026-12-25", 5], ["2026-12-26", 6]]) {
    assert.equal(preview.isStepGoalSuspendedByPlan(date), true);
    assert.equal(oneOff.getSchedulePreview(date).sessionName, sunday.sessionName);
    assert.equal(preview.findNextTrainingDay(weekday, date).day, sunday);
  }
  assert.equal(preview.isStepGoalSuspendedByPlan("2026-12-27"), false);
  assert.equal(preview.getPlanDayForDate("2027-01-01"), preview.getPlanDay(5));
  assert.match(preview.getPlanDayForDate("2027-01-02")?.sessionName ?? "", /Catch-up & weak-point pump \(2 Jan\)/);
  assert.equal(preview.getPlanDayForDate("2027-01-09"), preview.getPlanDay(6));
  assert.equal(preview.getPlanDayForDate("2027-01-03"), null);
  assert.equal(preview.getPlanDay(0), null);
  const names = sunday.exercises.map(ex => ex.exerciseName);
  assert.equal(new Set(names).size, 9);
  assert.doesNotMatch(names.join(" "), /squat|lunge|leg curl|calf|farmer|back extension|lateral raise|reverse pec|shoulder/i);
  assert.deepEqual(Array.from(sunday.exercises.filter(workoutPlan.isOptionalPlanExercise), ex => ex.exerciseName), ["Rotary Torso Machine"]);
  assert.equal(sunday.exercises.filter(ex => /kickback|abduction/i.test(ex.exerciseName)).reduce((n, ex) => n + ex.sets, 0), 3);
  for (const ex of sunday.exercises) {
    assert.ok(Number(ex.targetRPE.split("-").at(-1)) <= 7);
    assert.equal(oneOff.getOneOffLoadCeiling("2026-12-28", sunday.sessionName, ex.exerciseName), undefined);
  }
});

test("the load rules and form guides cover the new accessories", () => {
  const days = workoutPlan.DEFAULT_WORKOUT_PLAN;
  const exercises = days.flatMap((day) => day.exercises);
  const names = exercises.map((exercise) => exercise.exerciseName).join("\n");
  const { getExerciseFormGuide } = loadTypescriptModule("src/lib/exercise-form-guides.ts");
  assert.doesNotMatch(names, /Cable Crunch|Standing Barbell Curl|Face Pull|Incline Dumbbell Press|Conventional Deadlift|Barbell Squat|Barbell Bench Press|Bench-Supported Cross-Body Kettlebell Row|Kettlebell Halo → Uppercut → Pullover|Kettlebell Uppercut → Pullover/);
  for (const exercise of exercises.filter((exercise) => /Calf|Farmer Walk/.test(exercise.exerciseName))) {
    assert.match(exercise.cues, /3\/10/);
    assert.ok(workoutPlan.isFootPainGatedExercise(exercise.exerciseName));
  }
  for (const name of ["Goblet Squat", "Pendulum Squat", "C1 Pendulum Squat", "C1 Pendulum Squat / Goblet Squat", "B3 Pendulum Squat / Goblet Squat", "Hack Squat", "Heels-Elevated Dumbbell Squat", "Hip Thrust Machine", "Kettlebell Farmer Walk", "Reverse EZ-Bar Curl", "Hammer Curl (Rope or Dumbbell)", "Captain's Chair / Hanging Leg Raise", "Wide-Grip Lat Pulldown", "Chest-Supported T-Bar Row", "Abdominal Crunch Machine", "Abdominal Crunch Machine / Plate-Weighted Decline Bench Crunch", "Rotary Torso Machine", "Machine Hip Thrust", "Cable Glute Kickback", "Incline Machine Chest Press", "High-to-Low Cable Chest Press"]) {
    assert.ok(getExerciseFormGuide(name), name);
  }
  for (const name of ["Seated Machine Shoulder Press", "Abdominal Crunch Machine", "Abdominal Crunch Machine / Plate-Weighted Decline Bench Crunch", "Plate-Weighted Decline Bench Crunch", "Rotary Torso Machine", "Pallof Press", "Captain's Chair / Hanging Leg Raise", "Back Extension Machine"]) {
    assert.ok(workoutPlan.isBackPainGatedExercise(name), name);
  }
  assert.ok(!workoutPlan.isBackPainGatedExercise("Overhead Cable Triceps Extension"));
  assert.match(workoutPlan.PROGRESSIVE_OVERLOAD_RULES.join(" "), /three clean repetitions in reserve/);
  assert.match(getExerciseFormGuide("Machine Glute Kickback").setup, /machine's placard/);
  assert.equal(getExerciseFormGuide("Kettlebell Halo").video.url, "https://www.youtube.com/watch?v=gKi_KT9kuMs&t=156s");
  const crossBodyGuide = getExerciseFormGuide("Bench-Supported Cross-Body Kettlebell Row");
  assert.match(crossBodyGuide.setup, /stable bench/);
  assert.equal(crossBodyGuide.video.url, "https://www.youtube.com/watch?v=gKi_KT9kuMs&t=260s");
  for (const [name, timestamp] of [[KETTLEBELL_FLOWS.sundayCore, 323], [KETTLEBELL_FLOWS.coreSuperset, 335], [KETTLEBELL_FLOWS.fridayWarrior, 83]]) {
    assert.ok(workoutPlan.isBackPainGatedExercise(name));
    assert.ok(isTimedTrainingExercise({ exerciseName: name }), "retained entries still accept duration");
    assert.equal(getExerciseFormGuide(name).video.url, `https://www.youtube.com/watch?v=kt9QyErXJZs&t=${timestamp}s`);
  }
  assert.match(getExerciseFormGuide("Back Extension Machine").setup, /machine placard/);
  assert.match(getExerciseFormGuide("Back Extension — Hyperextension Bench").setup, /hip crease/);
  const declineGuide = getExerciseFormGuide("Plate-Weighted Decline Bench Crunch");
  assert.match(declineGuide.setup, /plate flat against your chest/);
  assert.match(declineGuide.video.url, /^https:\/\/www\.youtube\.com\/watch\?v=/);
  assert.match(workoutPlan.WEEKLY_SET_SUMMARY.join(" "), /17 sets.*9 abdominal crunch sets.*8 rotary torso sets/);
});

test("session actions remain prominent and stateful", () => {
  for (const label of ["Start Session", "Resume Session", "View Session"]) {
    assert.match(workoutSessionActionButtonSource, new RegExp(escapeRegExp(label), "i"));
  }
  assert.match(workoutDayPreviewSource, /WorkoutSessionActionButton/);
  assert.match(workoutPlanPageSource, /WorkoutSessionActionButton/);
  assert.match(dashboardSource, /WorkoutSessionActionButton/);
  assert.match(workoutPageClientSource, /Full plan/);
  assert.match(workoutPageSource, /title: "Training \| Athanor"/);
});

test("workout changes invalidate the affected destinations", () => {
  for (const path of ["/", "/workout", "/workout/plan", "/workout/history", "/mobility", "/flexibility-balance", "/steps", "/weight", "/settings"]) {
    assert.ok(workoutActionsSource.includes('"' + path + '"'));
  }
});

test("plan hashes reject stale prescriptions and metadata",()=>{
 for(const day of workoutPlan.DEFAULT_WORKOUT_PLAN){
  assert.equal(workoutPlanVersion.isCurrentWorkoutPlanContent(day),true);
  assert.equal(workoutPlanVersion.isCurrentWorkoutPlanContent({...day,exercises:day.exercises.map((e,i)=>i?e:{...e,sets:e.sets+1})}),false);
 }
});

test("mobility later recovery and rest routines match the next-week block", () => {
  assert.equal(mobility.getMobilityProgram(2).logType, "PRE_WORKOUT");
  assert.equal(mobility.getMobilityProgram(2).sessionTitle, "Upper A primer");
  assert.equal(mobility.getMobilityProgram(3).logType, "PRE_WORKOUT");
  assert.equal(mobility.getMobilityProgram(3).sessionTitle, "Lower B primer");
  assert.equal(mobility.getMobilityProgram(4).sessionTitle, "Upper B primer");
  assert.equal(mobility.getMobilityProgram(5).sessionTitle, "Upper C & carries primer");
  assert.equal(mobility.getMobilityProgram(5).logType, "PRE_WORKOUT");
  assert.equal(mobility.getTrainingSessionKeyForPlanDay(5), "UPPER_ACCESSORY");
  assert.equal(mobility.getTrainingSessionKeyForPlanDay(0), "REST");
  assert.equal(
    mobility.getTrainingSessionKey("Upper C — Chest, rear delts, glutes, carries and warrior flow"),
    "UPPER_ACCESSORY"
  );
  assert.equal(mobility.getMobilityProgram(0).sessionTitle, "Complete Rest Day — Sleep & Stay Home");
  assert.equal(mobility.getMobilityProgram(0).logType, "POST_WORKOUT");
  assert.equal(mobility.getMobilityProgram(6).sessionTitle, "Weak-point pump primer");
  assert.equal(mobility.getMobilityProgram(6).totalDuration, "4-6 min");
  assert.equal(mobility.getMobilityProgram(6).logType, "PRE_WORKOUT");
  assert.equal(mobility.getTrainingSessionKeyForPlanDay(6), "SATURDAY_ACCESSORY");
  assert.equal(mobility.getTrainingSessionKey(workoutPlan.SATURDAY_ACCESSORY_TITLE), "SATURDAY_ACCESSORY");
  assert.equal(
    mobility.getTrainingSessionKey("Sunday — Weak-point pump: glutes, abs and forearms"),
    "SATURDAY_ACCESSORY",
    "legacy pump sessions retain the matching primer"
  );
  assert.equal(mobility.getMobilityProgramForSession("REST", 6).dayOfWeek, 0);
  assert.equal(mobility.getMobilityProgramForSession("REST", 0).dayOfWeek, 0);
  assert.ok(mobility.getMobilityProgram(5).blocks.length > 0);
  assert.deepEqual(
    [1, 2, 3, 4, 5, 6].map((day) => mobility.getRequiredLaterRecoveryTitle("standard", day)),
    [
      "Lower-Body Flush + Sole Care",
      "Upper-Body Downshift + Foot/Ankle Base",
      "Lower-Body Flush + Back Care",
      "Shoulder / Upper-Back Reset + Foot Base",
      "Weekly Downshift / Foot-Flare Recovery",
      "Light Hip & Trunk Downshift",
    ]
  );

  const sundayExercises = Array.from(
    mobility.getMobilityProgram(0).blocks[0].exercises,
    (exercise) => exercise.name
  );
  assert.deepEqual(sundayExercises, [
    "Supported Breathing Reset",
    "Seated Ankle Pumps",
    "Ankle Circles",
    "Wall Calf Stretch - Knee Straight",
    "Wall Calf Stretch - Knee Bent",
  ]);

  const footFlareBlocks = mobility.getRequiredLaterRecoveryBlocks("footFlare", 4);
  assert.equal(footFlareBlocks[0].title, "Foot comfort routine");
  assert.match(mobilityPageSource, /Foot comfort routine/);
  assert.match(mobilityPageSource, /RIGHT_SOLE_PACE_RULE/);
  assert.match(mobilitySource, /fastest pace that keeps gait normal/);
  assert.match(mobilitySource, /calfCapacityIsometric/);
  assert.match(mobilitySource, /getAnkleCapacityBlock/);
  assert.match(flexibilityBalancePageSource, /Weekday recovery blocks/);
});

test("nutrition remains removed from navigation and tracker routes", () => {
  const navLabels = Array.from(navItemsSource.matchAll(/label: "([^"]+)"/g), (match) => match[1]);
  assert.deepEqual(navLabels, [
    "Dashboard",
    "Training",
    "Weekly plan",
    "History",
    "Analytics",
    "Mobility",
    "Flexibility & Balance",
    "Steps",
    "Weight",
    "Settings",
  ]);
  assert.doesNotMatch(navItemsSource, /Nutrition|\/nutrition/);
  assert.match(desktopSidebarSource, /NAV_ITEMS\.map/);
  assert.match(mobileHeaderSource, /currentNavItem\(pathname\)/);
  assert.match(mobileHeaderSource, /NAV_ITEMS\.map/);
  assert.match(mobileHeaderSource, /SheetContent/);
  assert.doesNotMatch(appLayoutSource, /MobileNav/);
  for (const source of nutritionRouteSources) {
    assert.match(source, /redirect\("\/"\)/);
    assert.doesNotMatch(source, /NutritionPageClient|NutritionPlaceholder|prisma\.nutritionDay/);
  }
});

test("bodyweight formatting keeps pounds canonical and adds consistent kg and stone conversions", () => {
  assert.equal(units.WORKOUT_LOAD_UNIT, "kg");
  assert.equal(units.BODYWEIGHT_UNIT, "lb");
  assert.equal(units.formatWorkoutLoad(42.5), "42.5 kg");
  assert.equal(units.formatWorkoutVolume(1234.4), "1,234 kg");
  assert.equal(
    units.formatBodyweightConversion(271.5),
    "271.5 lb · 123.2 kg · 19 st 5.5 lb"
  );
  assert.equal(units.formatBodyweightSecondary(271.5), "123.2 kg · 19 st 5.5 lb");
  assert.equal(
    units.formatBodyweightDelta(-55.2),
    "-55.2 lb · -25.0 kg · -3 st 13.2 lb"
  );
  assert.equal(
    units.formatBodyweightDelta(14.5),
    "+14.5 lb · +6.6 kg · +1 st 0.5 lb"
  );
  assert.equal(units.formatBodyweightRate(-3.2), "-3.2 lb/wk · -1.45 kg/wk");
  assert.equal(
    units.formatBodyweightConversion(27.96),
    "28.0 lb · 12.7 kg · 2 st 0.0 lb"
  );
  assert.equal(units.formatBodyweightConversion("not-a-weight"), "");
  assert.match(settingsSource, /Training load unit/i);
  assert.match(weightPageSource, /formatBodyweightSecondary/);
  assert.match(weightChartSource, /formatBodyweightWithConversions/);
});

test("plan rotation does not rewrite completed historical sessions", () => {
  // Stale-session cleanup and template rotation are scoped to open sessions;
  // completed WorkoutSession and SessionSet rows remain historical records.
  assert.match(workoutPlanSeedSource, /where:\s*\{[\s\S]*completed:\s*false/);
  assert.doesNotMatch(workoutPlanSeedSource, /completed:\s*true/);
  assert.match(workoutActionsSource, /completed:\s*true/);
  assert.match(workoutSessionStateSource, /isCurrentPlanBackedWorkoutSession/);
  assert.match(workoutPlanSeedSource, /workoutPlan\.updateMany/);
  assert.doesNotMatch(workoutPlanSeedSource, /sessionSet\.(update|delete|deleteMany)/);
});

test("daily step goal still supports 8000 and step streak behavior is stable", () => {
  assert.equal(appSettings.DEFAULT_APP_SETTINGS.stepGoal, 8000);
  assert.equal(appSettings.parseAppSettings(JSON.stringify({ stepGoal: 8000 })).stepGoal, 8000);
  assert.match(stepsPageClientSource, /calculateStepStats\(entries, settings\.stepGoal/);
  assert.doesNotMatch(dashboardSource, /calculateStepStats|weightStats|Weigh in/);
  assert.doesNotMatch(dashboardPageSource, /getStepsEntries|getWeightEntries|computeWeightStats/);
  assert.doesNotMatch(dashboardSource, /At risk|streakUnloggedDays|streakBackfillDate/);
  assert.doesNotMatch(
    stepsPageClientSource,
    /streakAtRisk|streakUnloggedDays|streakBackfillDate|formatBackfillDate/
  );
  assert.match(stepsPageClientSource, /detail="Consecutive goal days"/);
  assert.match(stepsActionsSource, /revalidatePath\("\/steps"\)/);
  assert.match(stepsActionsSource, /revalidatePath\("\/"\)/);

  const stats = steps.calculateStepStats([
    stepEntry("2026-06-21", 10691),
    stepEntry("2026-06-22", 10611),
    stepEntry("2026-06-23", 11171),
    stepEntry("2026-06-24", 9751),
  ], 8000, "2026-06-25");
  assert.equal(stats.currentStreak, 4);
  assert.equal(stats.goalDaysTotal, 4);
  assert.equal(stats.streakUnloggedDays, 0);
  assert.equal(stats.streakBackfillDate, null);

  // An unlogged day is missing data, not failure. Short gaps (<=3 consecutive
  // unlogged days) are bridged and retained as metadata without a UI warning;
  // a LOGGED below-goal day still breaks the streak.
  const bridged = steps.calculateStepStats([
    stepEntry("2026-07-01", 9953),
    stepEntry("2026-07-02", 9971),
    // 2026-07-03 never logged
  ], 8000, "2026-07-04");
  assert.equal(bridged.currentStreak, 2);
  assert.equal(bridged.streakUnloggedDays, 1);
  assert.equal(bridged.streakBackfillDate, "2026-07-03");

  // An incomplete local calendar day is not treated as a failed goal day.
  const incompleteToday = steps.calculateStepStats([
    stepEntry("2026-07-01", 9953),
    stepEntry("2026-07-02", 9971),
    stepEntry("2026-07-03", 1200),
  ], 8000, { todayLocalDate: "2026-07-03" });
  assert.equal(incompleteToday.currentStreak, 2);
  assert.equal(incompleteToday.goalDaysTotal, 2);

  const brokenByLoggedMiss = steps.calculateStepStats([
    stepEntry("2026-07-01", 9953),
    stepEntry("2026-07-02", 3000),
    stepEntry("2026-07-03", 9000),
  ], 8000, "2026-07-04");
  assert.equal(brokenByLoggedMiss.currentStreak, 1);
  assert.equal(brokenByLoggedMiss.streakUnloggedDays, 0);

  const longGapEndsStreak = steps.calculateStepStats([
    stepEntry("2026-06-24", 9000),
    // 2026-06-25 .. 2026-06-28 unlogged (4-day run exceeds the bridge limit)
    stepEntry("2026-06-29", 9200),
  ], 8000, "2026-06-30");
  assert.equal(longGapEndsStreak.currentStreak, 1);
  assert.equal(longGapEndsStreak.streakUnloggedDays, 0);
});

test("weight goal helpers still support aggressive target copy without medical dosing", () => {
  const entries = [
    {
      id: "weight-1",
      userId: "user-1",
      date: "2026-06-22",
      weight: 315,
      bodyFatPercent: null,
      status: "NORMAL",
      timeOfDay: null,
      notes: null,
      createdAt: "2026-06-22T12:00:00.000Z",
    },
  ];
  const stats = weight.computeWeightStats(entries, {
    startWeight: 315,
    heightInches: null,
    goalWeight: 154,
  });
  assert.equal(stats.currentWeight, 315);
  assert.equal(stats.goalWeight, 154);
  assert.equal(weight.computeRequiredWeeklyLossPace(315, 154, "2026-06-22", "2027-10-22"), 2.3);
  assert.match(weightChartSource, /This is an aggressive target; use the trend as guidance, not medical advice\./);
  assert.doesNotMatch([planSource, workoutPlanPageSource, trainingPlanSource].join("\n"), /\b\d+\s*mg\b|prescription medication|take .* medication/i);
});

test("primary app routes remain mounted", () => {
  assert.match(dashboardPageSource, /export default async function DashboardPage/);
  assert.match(workoutPageSource, /export default async function WorkoutPage/);
  assert.match(workoutPlanPageSource, /export default async function WorkoutPlanPage/);
  assert.match(mobilityPageSource, /export function MobilityPageClient/);
  assert.match(flexibilityBalancePageSource, /export default function FlexibilityBalancePage/);
  for (const href of ["/workout", "/mobility", "/flexibility-balance", "/steps", "/weight", "/settings"]) {
    assert.match(navItemsSource, new RegExp(`href: "${escapeRegExp(href)}"`));
  }
});

test("custom exercise library stays available without changing active plan constraints", () => {
  const { DEFAULT_EXERCISE_LIBRARY: library } = loadTypescriptModule("src/lib/exercise-library.ts");
  const mainLifts = new Set([
    "machine-chest-press", "incline-machine-chest-press", "incline-dumbbell-press", "chest-supported-row", "chest-supported-t-bar-row",
    "machine-row", "lat-pulldown", "neutral-grip-lat-pulldown", "wide-grip-lat-pulldown",
    "seated-cable-row", "single-leg-leg-press", "leg-press", "pendulum-squat",
  ]);
  for (const movement of library) {
    if (movement.id === "walking-lunges" || / (sec|m)$/.test(movement.defaultReps)) continue;
    if (movement.id === "kettlebell-halo") {
      assert.equal(movement.defaultReps, "8-10 total");
      continue;
    }
    const expectedRange = mainLifts.has(movement.id) ? /^4-6(?: per side)?$/ : /^8-12(?: per (?:leg|arm|side))?$/;
    assert.match(movement.defaultReps, expectedRange, movement.name);
  }
  assert.match(exerciseLibrarySource, /Machine Chest Press/);
  assert.match(exerciseLibrarySource, /Single-Leg Leg Press/);
  assert.match(exerciseLibrarySource, /Back Extension Machine/);
  for (const canonicalMovement of [
    "Walking Lunges",
    "Pendulum Squat",
    "Lying Leg Curl",
    "Machine Row",
    "Neutral-Grip Lat Pulldown",
    "Close-Grip Lat Pulldown",
    "Reverse Cable Crossover",
    "Cable Lateral Raise",
    "High-to-Low Cable Fly",
    "Rope Triceps Pressdown",
    "Face Pull",
    "Cable Crunch",
  ]) {
    assert.match(exerciseLibrarySource, new RegExp(escapeRegExp(canonicalMovement)));
  }
  const activeNames = workoutPlan.DEFAULT_WORKOUT_PLAN
    .flatMap((day) => day.exercises)
    .map((exercise) => exercise.exerciseName)
    .join("\n");
  assert.equal(activeNames.match(/Seated (?:Calf Raise|Straight-Leg Calf Machine)/g).length, 2);
  assert.doesNotMatch(activeNames, /standing calf/i);
  assert.doesNotMatch(exerciseLibrarySource, /"Standing Calf Raise"/);
  for (const seated of [
    "Seated Straight-Leg Calf Machine",
    "Seated Bent-Leg Calf Raise",
    "Leg Press Calf Press",
    "Seated Dumbbell Calf Raise",
  ]) {
    assert.match(exerciseLibrarySource, new RegExp(escapeRegExp(seated)));
  }
});

test("the historical December 5 catch-up stays separate from the recurring Saturday pump and Sunday rest", () => {
  const oneOff = loadTypescriptModule("src/lib/one-off-workout-plans.ts");
  const preview = loadTypescriptModule("src/lib/plan-preview.ts");
  const { getExerciseFormGuide } = loadTypescriptModule("src/lib/exercise-form-guides.ts");

  assert.equal(workoutPlan.DEFAULT_WORKOUT_PLAN.find((d) => d.dayOfWeek === 0), undefined);
  assert.equal(workoutPlan.DEFAULT_WORKOUT_PLAN.find((d) => d.dayOfWeek === 5)?.dayOfWeek, 5);
  assert.equal(workoutPlan.DEFAULT_WORKOUT_PLAN.find((d) => d.dayOfWeek === 6)?.dayOfWeek, 6);
  assert.equal(preview.getPlanDay(0), null);
  assert.equal(preview.getPlanDay(5)?.dayOfWeek, 5);
  assert.equal(preview.getPlanDay(6)?.dayOfWeek, 6);
  assert.match(preview.getPlanDayForDate("2026-12-11")?.sessionName ?? "", /Upper C/i); // Friday Upper C
  assert.match(preview.getPlanDayForDate("2027-01-02")?.sessionName ?? "", /Weak-point pump/i);
  assert.equal(preview.getPlanDayForDate("2027-01-03"), null);
  assert.equal(oneOff.getOneOffWorkoutDayForDate("2026-12-26"), null);

  const dec5 = preview.getPlanDayForDate("2026-12-05");
  assert.ok(dec5);
  assert.equal(dec5.dayOfWeek, 6);
  assert.match(dec5.sessionName, /Saturday catch-up/i);

  assert.deepEqual(
    Array.from(dec5.exercises, (e) => [e.exerciseName, e.sets, Boolean(workoutPlan.isOptionalPlanExercise(e))]),
    [
      ["C1 Pendulum Squat", 3, false],
      ["High-to-Low Cable Chest Press", 2, false],
      ["C2 Seated Leg Curl", 2, false],
      ["Machine Glute Kickback", 2, false],
      ["Kettlebell Farmer Walk", 2, true],
      ["C1 Seated Leg Extension", 1, true],
      ["Seated Straight-Leg Calf Machine", 1, true],
      ["Hip Adduction Machine", 1, true],
      ["Hip Abduction Machine", 1, true],
      ["Cable Lateral Raise", 2, true],
      ["E1 Seated Machine Preacher Curl", 2, true],
      ["Triceps Pressdown", 2, true],
      ["Abdominal Crunch Machine / Plate-Weighted Decline Bench Crunch", 8, false],
      ["Rotary Torso Machine", 9, false],
      ["Back Extension Machine", 2, true],
      [KETTLEBELL_FLOWS.fridayWarrior, 1, true],
    ]
  );

  const nonFlow = dec5.exercises.filter((e) => !isContinuousTrainingExercise(e.exerciseName));
  const mandatorySets = nonFlow
    .filter((e) => !workoutPlan.isOptionalPlanExercise(e))
    .reduce((sum, e) => sum + e.sets, 0);
  const optionalSets = nonFlow
    .filter((e) => workoutPlan.isOptionalPlanExercise(e))
    .reduce((sum, e) => sum + e.sets, 0);
  assert.equal(mandatorySets, 26);
  assert.equal(optionalSets, 14);
  assert.equal(mandatorySets + optionalSets, 40);
  assert.equal(dec5.exercises.filter((e) => isContinuousTrainingExercise(e.exerciseName)).length, 1);

  for (const ex of dec5.exercises) {
    assert.ok(getExerciseFormGuide(ex.exerciseName), `Form guide missing for ${ex.exerciseName}`);
    if (workoutPlan.isOptionalPlanExercise(ex)) {
      // Ensure DB-hydrated rows (where optional field is absent) still resolve as optional
      assert.equal(
        workoutPlan.isOptionalPlanExercise({ exerciseName: ex.exerciseName, cues: ex.cues }),
        true,
        `${ex.exerciseName} must remain optional when hydrated from DB cues`
      );
    }
  }
});

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stepEntry(date, value) {
  return {
    id: `${date}-${value}`,
    date,
    steps: value,
  };
}

function loadTypescriptModule(path) {
  const filename = resolve(path);
  if (moduleCache.has(filename)) {
    return moduleCache.get(filename).exports;
  }

  const source = readFileSync(path, "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
    fileName: path,
  }).outputText;
  const compiledModule = { exports: {} };
  moduleCache.set(filename, compiledModule);
  const contextRequire = (specifier) => {
    if (specifier.startsWith("@/")) {
      const resolvedPath = resolve(specifier.replace("@/", "src/"));
      try {
        return loadTypescriptModule(`${resolvedPath}.ts`);
      } catch {
        try {
          return loadTypescriptModule(`${resolvedPath}.tsx`);
        } catch {
          return require(resolvedPath);
        }
      }
    }
    if (specifier.startsWith(".")) {
      const resolvedPath = resolve(dirname(filename), specifier);
      try {
        return loadTypescriptModule(`${resolvedPath}.ts`);
      } catch {
        try {
          return loadTypescriptModule(`${resolvedPath}.tsx`);
        } catch {
          return require(resolvedPath);
        }
      }
    }
    return require(specifier);
  };

  vm.runInNewContext(output, {
    exports: compiledModule.exports,
    module: compiledModule,
    require: contextRequire,
    __filename: filename,
    __dirname: dirname(filename),
  }, {
    filename,
  });
  return compiledModule.exports;
}
