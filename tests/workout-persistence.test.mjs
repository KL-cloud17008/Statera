import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { createRequire } from "node:module";
import vm from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
const require = createRequire(import.meta.url);
const ts = require("typescript");
const copy = (value) => structuredClone(value);

// Execute real action/library code with an isolated in-memory repository. The
// repository models transaction rollback and the cross-request user row lock;
// it never loads environment credentials or connects to the production DB.
function fixture({ now } = {}) {
  const TestDate = now == null ? Date : class extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return new Date(now).getTime(); }
  };
  const state = { plans: [], sessions: [], sets: [], invalidations: [], locks: 0, writes: 0, failSetWrite: false };
  let auth = { id: "owner", timezone: "America/New_York" };
  let serial = 0;
  let tail = Promise.resolve();
  const cache = new Map();
  const matches = (row, where = {}) => Object.entries(where).every(([key, value]) => {
    if (key === "workoutPlan") return matches(state.plans.find((plan) => plan.id === row.workoutPlanId) ?? {}, value);
    if (key === "workoutSession") return matches(state.sessions.find((session) => session.id === row.workoutSessionId) ?? {}, value);
    const current = row[key];
    if (value instanceof Date) return current instanceof Date && current.getTime() === value.getTime();
    if (value && typeof value === "object") {
      if ("not" in value && current === value.not) return false;
      if ("in" in value && !value.in.includes(current)) return false;
      if ("gte" in value && !(current >= value.gte)) return false;
      if ("lte" in value && !(current <= value.lte)) return false;
      return true;
    }
    return current === value;
  });
  const attach = (model, row) => {
    if (!row) return null;
    const result = copy(row);
    if (model === "sessions") {
      result.workoutPlan = copy(state.plans.find((plan) => plan.id === row.workoutPlanId) ?? null);
      result.sets = copy(state.sets.filter((set) => set.workoutSessionId === row.id));
      result._count = { sets: result.sets.length };
    }
    return result;
  };
  const client = {};
  for (const [name, model] of [["workoutPlan", "plans"], ["workoutSession", "sessions"], ["sessionSet", "sets"]]) {
    const list = ({ where, orderBy, take } = {}) => {
      let rows = state[model].filter((row) => matches(row, where));
      if (orderBy && !Array.isArray(orderBy)) {
        const [key, direction] = Object.entries(orderBy)[0];
        rows = [...rows].sort((a, b) => (a[key] > b[key] ? 1 : a[key] < b[key] ? -1 : 0) * (direction === "desc" ? -1 : 1));
      }
      return (take ? rows.slice(0, take) : rows).map((row) => attach(model, row));
    };
    client[name] = {
      findMany: async (args) => list(args),
      findFirst: async (args) => list(args)[0] ?? null,
      create: async ({ data }) => {
        if (model === "sets" && state.failSetWrite) throw new Error("Simulated failed write");
        const record = { id: name + ++serial, completed: false, workoutPlanId: null, createdAt: new Date(), notes: null, ...copy(data) };
        if (model === "plans" && data.exercises?.create) record.exercises = data.exercises.create.map((exercise, index) => ({ id: record.id + "-" + index, ...copy(exercise) }));
        state[model].push(record); state.writes++;
        return attach(model, record);
      },
      update: async ({ where, data }) => {
        const row = state[model].find((row) => matches(row, where));
        assert.ok(row, "update must target an existing owned record");
        Object.assign(row, copy(data)); state.writes++;
        return attach(model, row);
      },
      updateMany: async ({ where, data }) => {
        const rows = state[model].filter((row) => matches(row, where));
        rows.forEach((row) => Object.assign(row, copy(data))); state.writes += rows.length;
        return { count: rows.length };
      },
      delete: async ({ where }) => {
        const rows = state[model].filter((row) => matches(row, where));
        state[model] = state[model].filter((row) => !matches(row, where)); state.writes += rows.length;
        if (model === "sessions") state.sets = state.sets.filter((set) => !rows.some((row) => row.id === set.workoutSessionId));
        return rows[0];
      },
    };
  }
  client.$transaction = async (operation) => {
    let release, snapshot;
    const tx = { ...client };
    delete tx.$transaction;
    tx.$queryRaw = async (_strings, userId) => {
      assert.equal(userId, "owner");
      const previous = tail;
      tail = new Promise((resolve) => { release = resolve; });
      await previous;
      state.locks++;
      snapshot = copy({ plans: state.plans, sessions: state.sessions, sets: state.sets, writes: state.writes });
      return [{ id: userId }];
    };
    try { return await operation(tx); }
    catch (error) { if (snapshot) Object.assign(state, snapshot); throw error; }
    finally { release?.(); }
  };
  function load(path) {
    const filename = resolve(path);
    if (cache.has(filename)) return cache.get(filename).exports;
    const compiledModule = { exports: {} }; cache.set(filename, compiledModule);
    const output = ts.transpileModule(readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 }, fileName: filename }).outputText;
    vm.runInNewContext(output, { module: compiledModule, exports: compiledModule.exports, Date: TestDate, FormData, Number, Map, Set, JSON,
      require: (specifier) => {
        if (specifier === "@/lib/db") return { prisma: client };
        if (specifier === "@/lib/current-user") return { getOrCreateCurrentUser: async () => auth };
        if (specifier === "next/cache") return { revalidatePath: (path) => state.invalidations.push(path) };
        if (specifier.startsWith("@/")) return load(resolve(specifier.replace("@/", "src/")) + ".ts");
        if (specifier.startsWith(".")) return load(resolve(dirname(filename), specifier) + ".ts");
        return require(specifier);
      },
    }, { filename });
    return compiledModule.exports;
  }
  const defaults = load("src/lib/default-workout-plan.ts");
  const version = load("src/lib/workout-plan-version.ts");
  state.plans = copy(defaults.DEFAULT_WORKOUT_PLAN).map((day) => ({
    id: "plan-" + day.dayOfWeek, userId: "owner", isActive: true, ...copy(day),
    exercises: day.exercises.map((exercise, i) => ({ id: "exercise-" + day.dayOfWeek + "-" + i, sortOrder: i, ...copy(exercise) })),
  }));
  const addSession = (overrides = {}) => {
    const plan = state.plans[0];
    const row = {
      id: "session-" + ++serial, userId: "owner", workoutPlanId: plan.id, completed: false,
      createdAt: new Date(), date: new Date(), trainingDate: new Date(), endTime: null,
      notes: JSON.stringify({ label: plan.sessionName, source: "plan", loadUnit: "kg", planTemplateVersion: defaults.DEFAULT_WORKOUT_PLAN_VERSION, planContentHash: version.getWorkoutPlanContentHash(plan) }), ...overrides,
    };
    state.sessions.push(row); return row;
  };
  const form = (sessionId, values = {}) => {
    const data = new FormData();
    const fields = { sessionId, exerciseName: state.plans[0].exercises[0].exerciseName, planExerciseId: "foreign-exercise", setNumber: "1", weightUsed: "25.5", repsCompleted: "12", actualRPE: "7", notes: "", expectedSet: "null", ...values };
    for (const [key, value] of Object.entries(fields)) if (value !== undefined) data.set(key, value);
    return data;
  };
  return { state, actions: load("src/actions/workout.ts"), load, client, addSession, form, setAuth: (value) => { auth = value; } };
}

test("concurrent starts and retries return the same open session", async () => {
  const f = fixture();
  const results = await Promise.all(Array.from({ length: 5 }, () => f.actions.startWorkoutSession("plan-1")));
  assert.equal(new Set(results.map((result) => result.sessionId)).size, 1);
  assert.equal(f.state.sessions.length, 1);
  assert.equal(f.state.locks, 5);
  assert.equal((await f.actions.startWorkoutSession("plan-2")).sessionId, results[0].sessionId);
});

test("planned and custom starts share the same concurrency boundary", async () => {
  const f = fixture(); const form = new FormData();
  form.set("exercises", JSON.stringify([{ name: "Cable Curl", sets: 2, reps: "10-15", restSeconds: 60, muscleGroup: "Arms" }]));
  const results = await Promise.all([f.actions.startWorkoutSession("plan-1"), f.actions.startCustomWorkoutSession(form)]);
  assert.equal(results[0].sessionId, results[1].sessionId); assert.equal(f.state.sessions.length, 1);
});

test("custom workouts persist ordered groups and visible load cues", async () => {
  const f = fixture({ now: "2026-11-20T15:00:00Z" });
  const definition = [
    { exerciseId: "chest-fly", name: "Chest Fly", muscleGroup: "Chest", sets: 2, reps: "8-12", restSeconds: 0, supersetGroup: "  Pec deck  " },
    { exerciseId: "reverse-fly", name: "Reverse Pec Deck", muscleGroup: "Shoulders", sets: 2, reps: "8-12", restSeconds: 90, supersetGroup: "Pec deck" },
    { exerciseId: "crunch", name: "Decline Bench Crunch", muscleGroup: "Core", sets: 3, reps: "8-12 · 5 kg plate", restSeconds: 90, notes: "Log the plate weight." },
  ];
  const form = new FormData();
  form.set("label", "Accessory circuit");
  form.set("exercises", JSON.stringify([{ ...definition[0], supersetGroup: 123 }]));
  assert.ok((await f.actions.startCustomWorkoutSession(form)).error);
  assert.equal(f.state.sessions.length, 0);

  form.set("exercises", JSON.stringify(definition));
  const result = await f.actions.startCustomWorkoutSession(form);
  assert.ok(!result.error, result.error);
  const session = await f.actions.getSessionWithSets(result.sessionId);
  assert.equal(session.trainingDate.toISOString().slice(0, 10), "2026-11-20");
  assert.deepEqual(session.sets, []);
  const saved = JSON.parse(session.notes).exercises;
  assert.deepEqual(saved, [{ ...definition[0], supersetGroup: "Pec deck" }, ...definition.slice(1)]);

  const { parseAppSettings } = f.load("src/lib/app-settings.ts");
  const reloaded = parseAppSettings(JSON.stringify({ workoutTemplates: [{ exercises: saved }] }));
  assert.equal(reloaded.workoutTemplates[0].exercises[0].supersetGroup, "Pec deck");
});

test("duplicate save requests create one set and resolve a lost-response retry", async () => {
  const f = fixture(); const session = f.addSession();
  const results = await Promise.all([f.actions.logSet(f.form(session.id)), f.actions.logSet(f.form(session.id))]);
  assert.ok(results.every((result) => !result.error)); assert.equal(f.state.sets.length, 1);
  assert.equal(f.state.sets[0].planExerciseId, f.state.plans[0].exercises[0].id, "ignore client foreign key");
  const writes = f.state.writes;
  assert.equal((await f.actions.logSet(f.form(session.id))).savedSet.weightUsed, 25.5);
  assert.equal(f.state.writes, writes);
});

test("overlapping edits retain the first save and return current data for explicit resolution", async () => {
  const f = fixture(); const session = f.addSession();
  const results = await Promise.all([f.actions.logSet(f.form(session.id)), f.actions.logSet(f.form(session.id, { weightUsed: "30" }))]);
  const conflict = results.find((result) => result.conflict);
  assert.ok(conflict); assert.equal(conflict.savedSet.weightUsed, 25.5); assert.equal(f.state.sets[0].weightUsed, 25.5);
  const resolve = await f.actions.logSet(f.form(session.id, { weightUsed: "30", expectedSet: JSON.stringify(conflict.savedSet) }));
  assert.equal(resolve.savedSet.weightUsed, 30); assert.equal(f.state.sets.length, 1);
});

function undoForm(f, sessionId, expectedSet, restoreSet) {
  return f.form(sessionId, {
    expectedSet: JSON.stringify(expectedSet),
    restoreSet: JSON.stringify(restoreSet),
  });
}

test("correcting an earlier live set and undoing it keep its position, metadata and the next set intact", async () => {
  const f = fixture(), session = f.addSession({ startTime: new Date("2026-12-14T17:00:00Z") });
  const { savedSet: original } = await f.actions.logSet(f.form(session.id, { notes: "Rope", isAMRAP: "true" }));
  await f.actions.logSet(f.form(session.id, { setNumber: "2", repsCompleted: "9" }));
  const before = copy(f.state);
  const change = f.form(session.id, {
    weightUsed: "27.5", repsCompleted: "11", actualRPE: "8", notes: "Rope\nSlow negative",
    expectedSet: JSON.stringify(original),
  });
  const edited = await f.actions.logSet(change);
  assert.ok(!edited.error, edited.error);
  assert.deepEqual(f.state.sets, [
    { ...before.sets[0], weightUsed: 27.5, repsCompleted: 11, actualRPE: 8, notes: "Rope\nSlow negative" },
    before.sets[1],
  ]);
  assert.deepEqual(await f.actions.logSet(change), edited);
  assert.equal(f.state.writes, before.writes + 1);
  const undo = undoForm(f, session.id, edited.savedSet, original);
  assert.ok(!(await f.actions.undoOpenWorkoutSet(undo)).error);
  assert.ok(!(await f.actions.undoOpenWorkoutSet(undo)).error, "retrying Undo makes no further change");
  assert.equal(f.state.writes, before.writes + 2);
  assert.deepEqual(f.state.sets, before.sets);
  assert.deepEqual(f.state.sessions, before.sessions);
});

test("stale Undo cannot delete, overwrite or resurrect a live set after a timing change", async () => {
  const f = fixture(), { id } = f.addSession();
  const save = (seconds, expectedSet) => f.actions.logSet(f.form(id, {
    duration: String(seconds), repsCompleted: undefined, expectedSet: JSON.stringify(expectedSet),
  }));
  const first = (await save(60, null)).savedSet;
  const second = (await save(55, first)).savedSet;
  const { duration, ...missingTime } = first;
  assert.equal(duration, 60);
  assert.equal((await save(50, missingTime)).conflict, true);
  const staleDelete = await f.actions.undoOpenWorkoutSet(undoForm(f, id, first, null));
  assert.equal(staleDelete.conflict, true);
  assert.equal(staleDelete.savedSet.duration, 55);
  const undoEdit = undoForm(f, id, second, first);
  const [third, staleRestore] = await Promise.all([save(45, second), f.actions.undoOpenWorkoutSet(undoEdit)]);
  assert.equal(staleRestore.conflict, true);
  assert.equal(staleRestore.savedSet.duration, 45);
  assert.equal(f.state.sets[0].duration, 45);
  assert.ok(!(await f.actions.undoOpenWorkoutSet(undoForm(f, id, third.savedSet, second))).error);
  assert.equal(f.state.sets[0].duration, 55);
  const remove = undoForm(f, id, second, null);
  assert.ok(!(await f.actions.undoOpenWorkoutSet(remove)).error);
  const writes = f.state.writes;
  assert.ok(!(await f.actions.undoOpenWorkoutSet(remove)).error);
  assert.equal((await f.actions.undoOpenWorkoutSet(undoEdit)).conflict, true);
  assert.equal(f.state.writes, writes);
  assert.deepEqual(f.state.sets, []);
});

test("live corrections and Undo require valid baselines, the owner and an open session", async () => {
  const f = fixture(), { id } = f.addSession(), foreign = f.addSession({ userId: "other" });
  const { savedSet } = await f.actions.logSet(f.form(id));
  const before = copy(f.state.sets);
  const original = { ...savedSet, repsCompleted: 8 };
  assert.equal((await f.actions.logSet(f.form(id, { weightUsed: "50", expectedSet: undefined }))).conflict, true);
  for (const invalid of [
    undoForm(f, id, undefined, null),
    undoForm(f, id, null, null),
    undoForm(f, id, savedSet, undefined),
    undoForm(f, id, savedSet, { ...original, actualRPE: 13 }),
    undoForm(f, foreign.id, savedSet, null),
    undoForm(f, foreign.id, savedSet, original),
  ]) assert.ok((await f.actions.undoOpenWorkoutSet(invalid)).error);
  await f.actions.completeSession(id);
  const completed = copy(f.state.sessions);
  for (const restore of [null, original]) {
    assert.ok((await f.actions.undoOpenWorkoutSet(undoForm(f, id, savedSet, restore))).error);
  }
  assert.deepEqual(f.state.sets, before);
  assert.deepEqual(f.state.sessions, completed);
});

test("invalid partial, infinite and fractional integer input is rejected before any DB transaction", async () => {
  const f = fixture(); const session = f.addSession();
  for (const values of [{ weightUsed: "20kg" }, { weightUsed: "Infinity" }, { weightUsed: "0x10" }, { weightUsed: "1e2" }, { repsCompleted: "12.5" }, { actualRPE: "6.5" }, { duration: "2s" }, { setNumber: "1abc" }, { setNumber: "0x1" }, { expectedSet: "{}" }]) {
    assert.ok((await f.actions.logSet(f.form(session.id, values))).error, JSON.stringify(values));
  }
  assert.equal(f.state.locks, 0); assert.equal(f.state.sets.length, 0);
});

test("completion retries preserve end time and late saves cannot mutate completed history", async () => {
  const f = fixture(); const session = f.addSession();
  await f.actions.logSet(f.form(session.id)); await f.actions.completeSession(session.id);
  const snapshot = copy(f.state); const endTime = f.state.sessions[0].endTime;
  await f.actions.completeSession(session.id);
  assert.equal(f.state.sessions[0].endTime.getTime(), endTime.getTime()); assert.equal(f.state.writes, snapshot.writes);
  assert.ok((await f.actions.logSet(f.form(session.id, { repsCompleted: "8", expectedSet: undefined }))).error);
  assert.deepEqual(f.state.sets, snapshot.sets);
  assert.ok((await f.actions.discardWorkoutSession(session.id)).error);
});

test("empty completion fails, finish racing a queued save does not create a partial history", async () => {
  const f = fixture(); const session = f.addSession();
  assert.ok((await f.actions.completeSession(session.id)).error);
  const [saved, completed] = await Promise.all([f.actions.logSet(f.form(session.id)), f.actions.completeSession(session.id)]);
  assert.ok(!saved.error && !completed.error); assert.equal(f.state.sessions[0].completed, true); assert.equal(f.state.sets.length, 1);
});

test("explicit history edits fill missed sets and correct values without reopening or redating the workout", async () => {
  const f = fixture();
  const session = f.addSession({ completed: true, startTime: new Date("2026-10-20T10:00Z"), endTime: new Date("2026-10-20T11:00Z"), trainingDate: new Date("2026-10-20") });
  const other = f.addSession({ completed: true });
  const open = f.addSession();
  const snapshots = { session: copy(session), other: copy(other), open: copy(open), plans: copy(f.state.plans) };
  assert.ok(!(await f.actions.saveCompletedWorkoutSet(f.form(session.id))).error);
  const first = f.state.sets[0];
  assert.equal(first.planExerciseId, f.state.plans[0].exercises[0].id);
  assert.ok(!(await f.actions.saveCompletedWorkoutSet(f.form(session.id, { weightUsed: "30", expectedSet: JSON.stringify({ weightUsed: 25.5, repsCompleted: 12, actualRPE: 7, notes: null }) }))).error);
  assert.ok(!(await f.actions.saveCompletedWorkoutSet(f.form(session.id, { setNumber: "2", repsCompleted: "10" }))).error);
  assert.ok(!(await f.actions.saveCompletedWorkoutSet(f.form(session.id, { exerciseName: "Extra exercise", planExerciseId: "foreign", weightUsed: "0" }))).error);
  assert.equal(f.state.sets.length, 3);
  assert.equal(f.state.sets[0].weightUsed, 30);
  assert.equal(f.state.sets[2].planExerciseId, null);
  assert.deepEqual(session, snapshots.session);
  assert.deepEqual(other, snapshots.other);
  assert.deepEqual(open, snapshots.open);
  assert.deepEqual(f.state.plans, snapshots.plans);
  assert.ok(f.state.invalidations.includes(`/workout/history/${session.id}`));
  assert.ok(f.state.invalidations.includes("/workout/exercise/Extra%20exercise"));
  assert.ok((await f.actions.logSet(f.form(session.id))).error, "live logging remains unable to modify completed history");
  assert.ok((await f.actions.saveCompletedWorkoutSet(f.form(open.id))).error, "history editor cannot modify an open workout");
});

test("a completed workout can move from Tuesday to Monday without changing sets, timing, plan or other sessions", async () => {
  const f = fixture({ now: "2026-11-03T15:00:00Z" });
  const session = f.addSession({ completed: true, date: new Date("2026-11-02"), trainingDate: new Date("2026-11-03"),
    startTime: new Date("2026-11-02T13:00Z"), endTime: new Date("2026-11-02T14:00Z") });
  session.notes = JSON.stringify({ ...JSON.parse(session.notes), loadUnit: "lb" });
  const other = f.addSession({ completed: true, workoutPlanId: "plan-2", trainingDate: new Date("2026-11-02") });
  f.state.sets.push({ id: "retained-history", workoutSessionId: session.id, exerciseName: "Saved row", setNumber: 1,
    weightUsed: 100, repsCompleted: 12, actualRPE: 7, duration: 40, isAMRAP: true, notes: "Keep this" });
  const before = copy({ session, other, sets: f.state.sets, plans: f.state.plans });
  assert.equal((await f.actions.getWorkoutPlanDayStatuses("owner")).find(day => day.dayOfWeek === 1).status, "view");
  const result = await f.actions.updateCompletedWorkoutDate(f.form(session.id, { trainingDate: "2026-11-02", expectedTrainingDate: "2026-11-03" }));
  assert.ok(!result.error, result.error);
  assert.equal(result.trainingDate, "2026-11-02");
  assert.equal(session.trainingDate.toISOString(), "2026-11-02T00:00:00.000Z");
  assert.deepEqual({ ...session, trainingDate: before.session.trainingDate }, before.session);
  assert.deepEqual(other, before.other);
  assert.deepEqual(f.state.sets, before.sets);
  assert.deepEqual(f.state.plans, before.plans);
  assert.equal(f.state.sessions.length, 2, "two workouts on Monday remain separate");
  assert.equal((await f.actions.getWorkoutPlanDayStatuses("owner")).find(day => day.dayOfWeek === 1).status, "view", "corrected Monday is in the same plan week and still belongs to Lower A");
  assert.equal((await f.actions.getRecentSessions("owner")).find(item => item.id === session.id).trainingDate.toISOString(), "2026-11-02T00:00:00.000Z");
  for (const path of ["/", "/workout", "/workout/plan", "/workout/history", `/workout/history/${session.id}`, "/workout/exercise/Saved%20row"]) assert.ok(f.state.invalidations.includes(path));
});

test("date corrections are retry-safe and concurrent edits require an explicit current baseline", async () => {
  const f = fixture({ now: "2026-11-02T15:00:00Z" }), session = f.addSession({ completed: true, trainingDate: new Date("2026-11-02") });
  const other = f.addSession({ completed: true, trainingDate: new Date("2026-11-01") });
  const form = (date, baseline = "2026-11-02") => f.form(session.id, { trainingDate: date, expectedTrainingDate: baseline });
  const results = await Promise.all([f.actions.updateCompletedWorkoutDate(form("2026-11-01")), f.actions.updateCompletedWorkoutDate(form("2026-11-01"))]);
  assert.ok(results.every(result => !result.error));
  assert.equal(f.state.writes, 1);
  assert.ok(!(await f.actions.updateCompletedWorkoutDate(form("2026-11-01"))).error, "lost-response retry succeeds");
  assert.equal(f.state.writes, 1);
  const conflict = await f.actions.updateCompletedWorkoutDate(form("2026-10-31"));
  assert.equal(conflict.conflict, true);
  assert.equal(conflict.trainingDate, "2026-11-01");
  assert.equal(f.state.writes, 1);
  assert.ok(!(await f.actions.updateCompletedWorkoutDate(form("2026-10-31", conflict.trainingDate))).error);
  assert.equal((await f.actions.updateCompletedWorkoutDate(form("2026-11-01"))).conflict, true, "an old retry cannot undo a newer correction");
  assert.deepEqual((await f.actions.getRecentSessions("owner")).map(item => item.id), [other.id, session.id]);
});

test("date corrections reject invalid, future, foreign and open sessions before making any change", async () => {
  const f = fixture({ now: "2026-11-02T15:00:00Z" });
  const session = f.addSession({ completed: true, trainingDate: new Date("2026-11-02") });
  const foreign = f.addSession({ userId: "other", completed: true });
  const open = f.addSession();
  for (const values of [{ trainingDate: "" }, { trainingDate: "2026-02-30" }, { trainingDate: "01/11/2026" },
    { trainingDate: "2026-11-03" }, { expectedTrainingDate: undefined }, { expectedTrainingDate: "invalid" },
    { sessionId: foreign.id }, { sessionId: open.id }, { sessionId: "missing" }]) {
    assert.ok((await f.actions.updateCompletedWorkoutDate(f.form(session.id, { trainingDate: "2026-11-01", expectedTrainingDate: "2026-11-02", ...values }))).error);
  }
  assert.equal(f.state.writes, 0);
  assert.equal(f.state.invalidations.length, 0);
  const original = copy(f.state.sessions);
  f.client.workoutSession.update = async () => { throw new Error("Simulated failed date write"); };
  await assert.rejects(f.actions.updateCompletedWorkoutDate(f.form(session.id, { trainingDate: "2026-11-01", expectedTrainingDate: "2026-11-02" })), /Simulated failed date write/);
  assert.deepEqual(f.state.sessions, original);
  f.setAuth(null);
  assert.ok((await f.actions.updateCompletedWorkoutDate(f.form(session.id))).error);
  assert.equal(f.state.writes, 0);
});

test("manual history dates use the user's calendar today", async () => {
  for (const [timezone, allowed] of [["America/New_York", false], ["Asia/Tokyo", true]]) {
    const f = fixture({ now: "2026-11-02T00:30:00Z" });
    f.setAuth({ id: "owner", timezone });
    const session = f.addSession({ completed: true, trainingDate: new Date("2026-11-03") });
    const result = await f.actions.updateCompletedWorkoutDate(f.form(session.id, { trainingDate: "2026-11-02", expectedTrainingDate: "2026-11-03" }));
    assert.equal(Boolean(result.error), !allowed);
    if (allowed) assert.equal(session.trainingDate.toISOString(), "2026-11-02T00:00:00.000Z");
    else {
      assert.equal(f.state.writes, 0);
      assert.ok(!(await f.actions.updateCompletedWorkoutDate(f.form(session.id, { trainingDate: "2026-11-01", expectedTrainingDate: "2026-11-03" }))).error);
      assert.equal(session.trainingDate.toISOString(), "2026-11-01T00:00:00.000Z");
    }
  }
});

test("history saves are retry-safe and stale edits require explicit conflict resolution", async () => {
  const f = fixture(), session = f.addSession({ completed: true });
  const results = await Promise.all([f.actions.saveCompletedWorkoutSet(f.form(session.id)), f.actions.saveCompletedWorkoutSet(f.form(session.id))]);
  assert.ok(results.every((result) => !result.error));
  assert.equal(f.state.sets.length, 1);
  const writes = f.state.writes;
  await f.actions.saveCompletedWorkoutSet(f.form(session.id));
  assert.equal(f.state.writes, writes);
  const stale = await f.actions.saveCompletedWorkoutSet(f.form(session.id, { weightUsed: "35" }));
  assert.equal(stale.conflict, true);
  assert.equal(stale.savedSet.weightUsed, 25.5);
  assert.equal(f.state.sets[0].weightUsed, 25.5);
  assert.ok(!(await f.actions.saveCompletedWorkoutSet(f.form(session.id, { weightUsed: "35", expectedSet: JSON.stringify(stale.savedSet) }))).error);
  assert.ok((await f.actions.saveCompletedWorkoutSet(f.form(session.id, { expectedSet: undefined }))).error);
});

test("history corrections enforce ownership, valid input and completed state", async () => {
  const f = fixture(), foreign = f.addSession({ userId: "other", completed: true });
  const owner = f.addSession({ completed: true });
  for (const values of [{ weightUsed: "NaN" }, { weightUsed: "30kg" }, { repsCompleted: "8.5" }, { actualRPE: "11" }, { setNumber: "51" }, { expectedSet: "{}" }, { exerciseName: "At-home mobility primer" }]) {
    assert.ok((await f.actions.saveCompletedWorkoutSet(f.form(owner.id, values))).error);
  }
  assert.ok((await f.actions.saveCompletedWorkoutSet(f.form(foreign.id))).error);
  assert.equal(f.state.sets.length, 0);
  f.setAuth(null);
  assert.ok((await f.actions.saveCompletedWorkoutSet(f.form(owner.id))).error);
  assert.ok((await f.actions.deleteCompletedWorkoutSet(f.form(owner.id))).error);
  assert.equal(f.state.writes, 0);
});

test("history edits preserve timed/AMRAP metadata and normalize legacy loads atomically", async () => {
  const f = fixture(), session = f.addSession({ completed: true, notes: "Legacy Upper A" });
  const exerciseName = f.state.plans[0].exercises[0].exerciseName;
  f.state.sets.push({ id: "legacy", workoutSessionId: session.id, exerciseName, setNumber: 1, weightUsed: 100, repsCompleted: 12, actualRPE: 7, notes: "original", duration: 30, isAMRAP: true });
  const baseline = { weightUsed: f.load("src/lib/units.ts").poundsToKg(100), repsCompleted: 12, actualRPE: 7, notes: "original" };
  const result = await f.actions.saveCompletedWorkoutSet(f.form(session.id, { weightUsed: "50", notes: "corrected", expectedSet: JSON.stringify(baseline) }));
  assert.ok(!result.error);
  assert.equal(f.state.sets[0].weightUsed, 50);
  assert.equal(f.state.sets[0].duration, 30);
  assert.equal(f.state.sets[0].isAMRAP, true);
  assert.equal(JSON.parse(f.state.sessions[0].notes).loadUnit, "kg");
  const rollback = fixture(), old = rollback.addSession({ completed: true, notes: "legacy" });
  rollback.state.sets.push({ id: "old", workoutSessionId: old.id, exerciseName, setNumber: 1, weightUsed: 100 });
  const snapshot = copy(rollback.state);
  rollback.state.failSetWrite = true;
  await assert.rejects(rollback.actions.saveCompletedWorkoutSet(rollback.form(old.id, { setNumber: "2" })), /Simulated failed write/);
  assert.deepEqual(rollback.state.sets, snapshot.sets);
  assert.deepEqual(rollback.state.sessions, snapshot.sessions);
});

test("history set removal checks current values and ownership, is retry-safe, and keeps completion metadata", async () => {
  const f = fixture(), session = f.addSession({ completed: true, endTime: new Date("2026-10-20T11:00Z") });
  await f.actions.saveCompletedWorkoutSet(f.form(session.id, { duration: "30", isAMRAP: "true" }));
  const original = copy(session);
  const remove = f.form(session.id, { expectedSet: JSON.stringify({ weightUsed: 25.5, repsCompleted: 12, actualRPE: 7, notes: null }), expectedDuration: "30", expectedAMRAP: "true" });
  const wrongDuration = f.form(session.id, { expectedSet: remove.get("expectedSet"), expectedDuration: "20", expectedAMRAP: "true" });
  assert.equal((await f.actions.deleteCompletedWorkoutSet(wrongDuration)).conflict, true);
  assert.ok((await f.actions.deleteCompletedWorkoutSet(f.form(session.id))).error, "missing baseline cannot remove a set");
  const foreign = f.addSession({ userId: "other", completed: true });
  remove.set("sessionId", foreign.id);
  assert.ok((await f.actions.deleteCompletedWorkoutSet(remove)).error);
  remove.set("sessionId", session.id);
  assert.ok(!(await f.actions.deleteCompletedWorkoutSet(remove)).error);
  const writes = f.state.writes;
  assert.ok(!(await f.actions.deleteCompletedWorkoutSet(remove)).error);
  assert.equal(f.state.writes, writes);
  assert.equal(f.state.sets.length, 0);
  assert.deepEqual(session, original);
  const open = f.addSession();
  remove.set("sessionId", open.id);
  assert.ok((await f.actions.deleteCompletedWorkoutSet(remove)).error);
});

test("all workout reads and mutations enforce authenticated record ownership", async () => {
  const f = fixture(); const foreign = f.addSession({ userId: "other" });
  assert.equal(await f.actions.getSessionWithSets(foreign.id), null);
  assert.equal((await f.actions.getWorkoutPlans("other")).length, 0);
  assert.equal((await f.actions.getWorkoutPlanDayStatuses("other")).length, 0);
  assert.equal(await f.actions.getTodaysPlan("other"), null);
  assert.equal((await f.actions.getPreviousSessionSets("other", "plan-1")).length, 0);
  assert.equal((await f.actions.getRecentSessions("other")).length, 0);
  assert.equal((await f.actions.getExerciseHistory("other", "Cable Curl")).length, 0);
  assert.ok((await f.actions.logSet(f.form(foreign.id))).error);
  assert.ok((await f.actions.completeSession(foreign.id)).error);
  await f.actions.discardWorkoutSession(foreign.id); assert.equal(f.state.sessions.length, 1);
  f.setAuth(null);
  assert.equal(await f.actions.getSessionWithSets(foreign.id), null);
  assert.ok((await f.actions.startWorkoutSession("plan-1")).error); assert.equal(f.state.writes, 0);
});

test("stale open snapshot is refreshed without deleting entries or relabeling legacy pounds", async () => {
  const f = fixture(); const session = f.addSession({ notes: JSON.stringify({ label: "Old plan", source: "plan", planTemplateVersion: "old" }) });
  f.state.sets.push({ id: "set", workoutSessionId: session.id, exerciseName: "Retired exercise", setNumber: 1, weightUsed: 100 });
  const saved = copy(f.state.sets);
  assert.equal(await f.load("src/lib/workout-plan-seed.ts").ensureDefaultWorkoutPlans(f.client, "owner"), true);
  assert.equal(f.state.sessions.length, 1); assert.deepEqual(f.state.sets, saved);
  assert.equal(JSON.parse(f.state.sessions[0].notes).loadUnit, "lb");
  assert.equal(JSON.parse(f.state.sessions[0].notes).planTemplateVersion, f.load("src/lib/default-workout-plan.ts").DEFAULT_WORKOUT_PLAN_VERSION);
});

test("plan version rotation retains all open sets and leaves completed sessions and old plan prescriptions untouched", async () => {
  const f = fixture(); f.state.plans[0].exercises[0].reps = "old prescription";
  const open = f.addSession(); const completed = f.addSession({ completed: true, endTime: new Date("2026-09-01") });
  f.state.sets.push({ id: "open-set", workoutSessionId: open.id, exerciseName: "Retired exercise", setNumber: 1, weightUsed: 25 });
  const originalCompleted = copy(completed), saved = copy(f.state.sets), oldExercises = copy(f.state.plans[0].exercises);
  await f.load("src/lib/workout-plan-seed.ts").ensureDefaultWorkoutPlans(f.client, "owner");
  assert.equal(f.state.sessions.length, 2); assert.deepEqual(f.state.sets, saved);
  assert.deepEqual(f.state.sessions.find((session) => session.id === completed.id), originalCompleted);
  assert.deepEqual(f.state.plans.find((plan) => plan.id === "plan-1").exercises, oldExercises);
  assert.notEqual(f.state.sessions.find((session) => session.id === open.id).workoutPlanId, "plan-1");
});

test("refreshing a weekday plan preserves open swaps, skipped movements, extra sets and their recoverable drafts", async () => {
  const f = fixture(), plan = f.state.plans.find((day) => day.dayOfWeek === 1);
  const session = f.addSession({ workoutPlanId: plan.id });
  const changes = [
    { action: "swap", exerciseName: "Seated Calf Raise", swappedExerciseName: "Leg Press Calf Press" },
    { action: "skip", exerciseName: "Hip Abduction Machine", reason: "equipment_busy" },
    { action: "extra_sets", exerciseName: "Leg Press Calf Press", extraSets: "1" },
  ];
  for (const change of changes) {
    const result = await f.actions.updateOpenSessionFlexibility(f.form(session.id, change));
    assert.ok(!result.error, result.error);
  }
  const before = JSON.parse(session.notes);
  plan.exercises[0].reps = "older prescription";
  const ensure = f.load("src/lib/workout-plan-seed.ts").ensureDefaultWorkoutPlans;
  assert.equal(await ensure(f.client, "owner"), true);
  assert.equal(await ensure(f.client, "owner"), false, "the refreshed session is stable on a second read");
  assert.notEqual(session.workoutPlanId, plan.id);
  const after = JSON.parse(session.notes);
  for (const key of ["swaps", "skippedExercises", "extraSetsByExercise"]) {
    assert.ok(before[key]);
    assert.deepEqual(after[key], before[key]);
  }
  const recovered = await f.actions.logSet(f.form(session.id, { exerciseName: "Leg Press Calf Press", setNumber: "4" }));
  assert.ok(!recovered.error, recovered.error);
  assert.equal(f.state.sets[0].exerciseName, "Leg Press Calf Press");
});

function installV30SundayPump(f) {
  const old = f.state.plans.find((day) => day.dayOfWeek === 6);
  old.id = "old-sunday";
  old.dayOfWeek = 0;
  old.sessionName = "Sunday — Weak-point pump: glutes, abs and forearms";
  old.exercises.splice(4, 0, {
    id: "leg-raise", exerciseName: "Captain's Chair / Hanging Leg Raise",
    sets: 3, reps: "10-15", tempo: "controlled", restSeconds: 60, targetRPE: "7-8",
    cues: "Lower abs focus: curl pelvis upward under control without swinging; bend knees if needed. Skip if lower-back pain is 3/10 or higher or symptoms increase.",
    supersetGroup: null, exerciseType: "ACCESSORY",
  });
  old.exercises.forEach((exercise, index) => { exercise.sortOrder = index; });
  return old;
}

function v30SessionNotes(f, plan) {
  return JSON.stringify({
    label: plan.sessionName, dayOfWeek: plan.dayOfWeek, source: "plan", loadUnit: "kg",
    workoutPlanId: plan.id, planTemplateVersion: "six-day-sun-fri-v30",
    planContentHash: f.load("src/lib/workout-plan-version.ts").getWorkoutPlanContentHash(plan),
  });
}

test("activating the Saturday schedule keeps historical and unfinished Sunday workouts under their original plan", async () => {
  const f = fixture({ now: "2027-01-03T13:00:00Z" });
  const old = installV30SundayPump(f);
  const exerciseName = "Captain's Chair / Hanging Leg Raise";
  const notes = v30SessionNotes(f, old);
  const open = f.addSession({ workoutPlanId: old.id, notes, trainingDate: new Date("2026-12-13") });
  const completed = f.addSession({ workoutPlanId: old.id, notes, trainingDate: new Date("2026-12-06"), completed: true });
  for (const session of [open, completed]) {
    f.state.sets.push({
      id: "leg-" + session.id, workoutSessionId: session.id, exerciseName, planExerciseId: "leg-raise",
      setNumber: 1, weightUsed: null, repsCompleted: 12, actualRPE: 7, notes: null,
    });
  }
  const before = copy({ sessions: f.state.sessions, sets: f.state.sets, exercises: old.exercises });
  const plans = await f.actions.getWorkoutPlans("owner");
  assert.equal(old.isActive, false);
  assert.deepEqual(Array.from(plans, (p) => p.dayOfWeek), [1, 2, 3, 4, 5, 6]);
  assert.ok(plans.every((p) => p.exercises.every((ex) => ex.exerciseName !== exerciseName)));
  assert.equal(await f.actions.getTodaysPlan("owner"), null);
  assert.equal((await f.actions.startWorkoutSession(plans[0].id)).sessionId, open.id);
  assert.deepEqual(f.state.sessions, before.sessions);
  assert.deepEqual(f.state.sets, before.sets);
  assert.deepEqual(old.exercises, before.exercises);
});

test("v30 Friday and the Sunday pump done Saturday still link to their completed sessions after rotation", async () => {
  const f = fixture({ now: "2026-12-20T13:00:00Z" });
  const friday = f.state.plans.find((day) => day.dayOfWeek === 5);
  const carry = friday.exercises.find((exercise) => exercise.exerciseName === "Kettlebell Farmer Walk");
  friday.sessionName = "Upper C — Chest, rear delts, glutes, carries and warrior flow";
  friday.exercises.push({
    ...carry, id: "retired", exerciseName: "Kettlebell Warrior Flow", optional: true,
    sets: 1, reps: "Up to 5 min · self-paced", restSeconds: 0, sortOrder: 7,
  });
  carry.cues = "Placed Friday right before Saturday rest so grip and CNS recover cleanly. " + carry.cues;
  const pump = installV30SundayPump(f);
  const completed = (plan, date) => {
    const session = f.addSession({
      workoutPlanId: plan.id, notes: v30SessionNotes(f, plan), completed: true,
      trainingDate: new Date(date), endTime: new Date(date + "T16:00:00Z"),
    });
    for (const exercise of plan.exercises) {
      if (exercise.optional || /Hanging Leg Raise|Hammer Curl/.test(exercise.exerciseName)) continue;
      for (let setNumber = 1; setNumber <= exercise.sets; setNumber++) {
        f.state.sets.push({
          id: session.id + "-" + exercise.id + "-" + setNumber, workoutSessionId: session.id,
          planExerciseId: exercise.id, exerciseName: exercise.exerciseName, setNumber, weightUsed: 20,
          repsCompleted: exercise.exerciseType === "TIMED" ? null : 10,
          duration: exercise.exerciseType === "TIMED" ? 60 : null,
        });
      }
    }
    return session;
  };
  const upper = completed(friday, "2026-12-18");
  const saturday = completed(pump, "2026-12-19");
  const history = copy({ sessions: f.state.sessions, sets: f.state.sets });
  const statuses = await f.actions.getWorkoutPlanDayStatuses("owner");
  for (const [dayOfWeek, session] of [[5, upper], [6, saturday]]) {
    const day = statuses.find((entry) => entry.dayOfWeek === dayOfWeek);
    assert.equal(day.status, "view", "completed day " + dayOfWeek);
    assert.equal(day.sessionId, session.id);
    assert.notEqual(day.planId, session.workoutPlanId);
  }
  assert.equal(statuses.find((entry) => entry.dayOfWeek === 0).status, "start");
  assert.deepEqual(f.state.sessions, history.sessions);
  assert.deepEqual(f.state.sets, history.sets);
});

test("concurrent first plan reads do not create duplicate defaults", async () => {
  const f = fixture(); f.state.plans = [];
  const ensure = f.load("src/lib/workout-plan-seed.ts").ensureDefaultWorkoutPlans;
  await Promise.all([ensure(f.client, "owner"), ensure(f.client, "owner")]);
  assert.equal(f.state.plans.length, 6); assert.equal(new Set(f.state.plans.map((plan) => plan.dayOfWeek)).size, 6);
});

test("an open Upper C keeps both fly records while adopting the same-station superset", async () => {
  const f = fixture();
  const oldPlan = f.state.plans.find((plan) => plan.dayOfWeek === 5);
  const savedFly = oldPlan.exercises.find((exercise) => /Chest Fly/.test(exercise.exerciseName));
  const savedReverseFly = oldPlan.exercises.find((exercise) => /Reverse Pec Deck/.test(exercise.exerciseName));
  oldPlan.exercises = [
    { ...savedFly, sets: 2, sortOrder: 0, supersetGroup: null },
    { ...savedReverseFly, sets: 2, sortOrder: 1, supersetGroup: null },
  ];
  const notes = JSON.stringify({ label: oldPlan.sessionName, source: "plan", loadUnit: "kg", dayOfWeek: 5, planTemplateVersion: "five-day-mon-fri-v13" });
  const open = f.addSession({ workoutPlanId: oldPlan.id, notes });
  const completed = f.addSession({ workoutPlanId: oldPlan.id, notes, completed: true });
  for (const exercise of oldPlan.exercises.slice(0, 2)) {
    for (const setNumber of [1, 2]) {
      f.state.sets.push({ id: `${exercise.id}-${setNumber}`, workoutSessionId: open.id, exerciseName: exercise.exerciseName, setNumber, weightUsed: 25, repsCompleted: 12, actualRPE: 6, notes: null });
    }
  }
  const saved = copy(f.state.sets), oldHistory = copy(completed);
  await f.actions.getWorkoutPlans("owner");
  const session = await f.actions.getSessionWithSets(open.id);
  assert.equal(session.id, open.id);
  const visible = f.load("src/lib/workout-session-exercises.ts").mergeSavedSessionExercises(session.workoutPlan.exercises, session.sets);
  assert.equal(visible[0].exerciseName, savedFly.exerciseName);
  assert.equal(visible[1].exerciseName, savedReverseFly.exerciseName);
  assert.equal(visible[0].supersetGroup, visible[1].supersetGroup);
  assert.equal(visible[0].sets, 3);
  assert.equal(visible[1].sets, 3);
  assert.deepEqual(f.state.sets, saved);
  for (const exercise of visible.slice(0, 2)) {
    const result = await f.actions.logSet(f.form(open.id, { exerciseName: exercise.exerciseName, setNumber: "3" }));
    assert.ok(!result.error, result.error);
  }
  assert.equal(f.state.sets.length, 6);
  assert.deepEqual(f.state.sets.slice(0, 4), saved);
  assert.deepEqual(f.state.sessions.find(s => s.id === completed.id), oldHistory);
  assert.equal(oldPlan.exercises[0].sets, 2);
});

test("both lower-day calf increases retain set one, allow sets two and three, and preserve completed history", async () => {
  for (const dayOfWeek of [1, 3]) {
    const f = fixture();
    const oldPlan = f.state.plans.find((plan) => plan.dayOfWeek === dayOfWeek);
    const calf = oldPlan.exercises.find((exercise) => /Calf/.test(exercise.exerciseName));
    calf.sets = 1;
    calf.cues = "One initial set; no automatic increase.";
    const notes = JSON.stringify({
      label: oldPlan.sessionName, source: "plan", loadUnit: "kg",
      dayOfWeek, planTemplateVersion: "five-day-mon-fri-v8",
      planContentHash: f.load("src/lib/workout-plan-version.ts").getWorkoutPlanContentHash(oldPlan),
    });
    const open = f.addSession({ workoutPlanId: oldPlan.id, notes });
    const completed = f.addSession({ workoutPlanId: oldPlan.id, notes, completed: true, endTime: new Date("2026-10-01") });
    const saved = { exerciseName: calf.exerciseName, setNumber: 1, weightUsed: 30, repsCompleted: 15, actualRPE: 6, notes: null };
    f.state.sets.push(
      { id: "open-calf", workoutSessionId: open.id, ...saved },
      { id: "historical-calf", workoutSessionId: completed.id, ...saved },
    );
    const originalCompleted = copy(completed), originalSets = copy(f.state.sets), oldExercises = copy(oldPlan.exercises);
    const ensure = f.load("src/lib/workout-plan-seed.ts").ensureDefaultWorkoutPlans;
    assert.equal(await ensure(f.client, "owner"), true);
    const current = await f.actions.getSessionWithSets(open.id);
    assert.equal(current.id, open.id);
    assert.equal(current.workoutPlan.dayOfWeek, dayOfWeek);
    const visible = f.load("src/lib/workout-session-exercises.ts").mergeSavedSessionExercises(current.workoutPlan.exercises, current.sets);
    assert.equal(visible.find((exercise) => exercise.exerciseName === calf.exerciseName).sets, 3);
    assert.deepEqual(f.state.sets, originalSets);
    assert.equal(JSON.parse(current.notes).loadUnit, "kg");
    for (const setNumber of [2, 3]) {
      const result = await f.actions.logSet(f.form(open.id, { exerciseName: calf.exerciseName, setNumber: String(setNumber), weightUsed: "30", repsCompleted: "15", actualRPE: "6" }));
      assert.ok(!result.error, result.error);
    }
    assert.deepEqual(f.state.sets.filter((set) => set.workoutSessionId === open.id).map((set) => set.setNumber), [1, 2, 3]);
    assert.deepEqual(f.state.sets.find((set) => set.id === "open-calf"), originalSets[0]);
    assert.deepEqual(f.state.sets.find((set) => set.id === "historical-calf"), originalSets[1]);
    assert.deepEqual(f.state.sessions.find((session) => session.id === completed.id), originalCompleted);
    assert.deepEqual(oldPlan.exercises, oldExercises);
    const writes = f.state.writes;
    assert.equal(await ensure(f.client, "owner"), false);
    assert.equal(f.state.writes, writes);
  }
});

test("the lower-day arm finishers refresh open sessions separately and preserve completed history", async () => {
  for (const dayOfWeek of [1, 3]) {
    const f = fixture();
    const oldPlan = f.state.plans.find((plan) => plan.dayOfWeek === dayOfWeek);
    const previousFinisher = oldPlan.exercises.at(-1);
    oldPlan.exercises = oldPlan.exercises.map((exercise) => exercise === previousFinisher
      ? { ...exercise, exerciseName: "G1 Legacy Arm Finisher" } : exercise);
    const notes = JSON.stringify({
      label: oldPlan.sessionName, source: "plan", loadUnit: "kg", dayOfWeek,
      planTemplateVersion: "five-day-mon-fri-v9",
      planContentHash: f.load("src/lib/workout-plan-version.ts").getWorkoutPlanContentHash(oldPlan),
    });
    const open = f.addSession({ workoutPlanId: oldPlan.id, notes });
    const completed = f.addSession({ workoutPlanId: oldPlan.id, notes, completed: true, endTime: new Date("2026-10-12") });
    const saved = { exerciseName: oldPlan.exercises[1].exerciseName, setNumber: 1, weightUsed: 20, repsCompleted: 10, actualRPE: 6, notes: null };
    f.state.sets.push(
      { id: "open-lower-set", workoutSessionId: open.id, ...saved },
      { id: "historical-lower-set", workoutSessionId: completed.id, ...saved },
    );
    const originalCompleted = copy(completed), originalSets = copy(f.state.sets), oldExercises = copy(oldPlan.exercises);
    const plans = await f.actions.getWorkoutPlans("owner");
    for (const day of [1, 3]) {
      const lastExercise = plans.find((plan) => plan.dayOfWeek === day).exercises.at(-1);
      assert.equal(lastExercise.exerciseName, day === 1 ? "Triceps Pressdown, bar" : "E1 Seated Machine Preacher Curl");
      assert.equal(lastExercise.sets, 2);
    }
    const current = await f.actions.getSessionWithSets(open.id);
    assert.equal(current.id, open.id);
    assert.notEqual(current.workoutPlanId, oldPlan.id);
    assert.equal(JSON.parse(current.notes).planTemplateVersion, f.load("src/lib/default-workout-plan.ts").DEFAULT_WORKOUT_PLAN_VERSION);
    const visible = f.load("src/lib/workout-session-exercises.ts").mergeSavedSessionExercises(current.workoutPlan.exercises, current.sets);
    const finisher = visible.at(-1);
    assert.equal(finisher.exerciseName, dayOfWeek === 1 ? "Triceps Pressdown, bar" : "E1 Seated Machine Preacher Curl");
    assert.equal(finisher.sets, 2);
    assert.equal(finisher.supersetGroup, null);
    assert.deepEqual(f.state.sets, originalSets);
    for (const setNumber of [1, 2]) {
      const result = await f.actions.logSet(f.form(open.id, { exerciseName: finisher.exerciseName, setNumber: String(setNumber), weightUsed: "15", repsCompleted: "12", actualRPE: "6" }));
      assert.ok(!result.error, result.error);
      const persisted = f.state.sets.find((set) => set.workoutSessionId === open.id && set.exerciseName === finisher.exerciseName && set.setNumber === setNumber);
      assert.equal(persisted.planExerciseId, finisher.id);
    }
    assert.equal(f.state.sets.filter((set) => set.workoutSessionId === open.id && set.exerciseName === finisher.exerciseName).length, 2);
    assert.deepEqual(f.state.sets.find((set) => set.id === "open-lower-set"), originalSets[0]);
    assert.deepEqual(f.state.sets.find((set) => set.id === "historical-lower-set"), originalSets[1]);
    assert.deepEqual(f.state.sessions.find((session) => session.id === completed.id), originalCompleted);
    assert.deepEqual(oldPlan.exercises, oldExercises);
    const writes = f.state.writes;
    await f.actions.getWorkoutPlans("owner");
    assert.equal(f.state.writes, writes);
  }
});

test("Tuesday refresh keeps old incline records and drafts separate from the flat press", async () => {
  for (const hasSavedInclineSet of [false, true]) {
    const f = fixture();
    const oldPlan = f.state.plans.find(plan => plan.dayOfWeek === 2);
    oldPlan.sessionName = "Upper A — Incline Machine Press + Row / Pulldowns + Shoulders";
    const movements = oldPlan.exercises;
    const press = { ...movements[0], exerciseName: "A1 Incline Machine Chest Press", cues: "Supported incline pressing." };
    const neutral = { ...movements[1], exerciseName: "B1 Neutral-Grip Lat Pulldown", sets: 2 };
    oldPlan.exercises = [press, movements[3], neutral, { ...movements[2], sets: 1 }, movements[4]]
      .map((exercise, sortOrder) => ({ ...exercise, sortOrder }));
    const oldExercises = copy(oldPlan.exercises);
    const notes = JSON.stringify({ label: oldPlan.sessionName, source: "plan", loadUnit: "kg", dayOfWeek: 2,
      planTemplateVersion: "five-day-mon-fri-v11", planContentHash: f.load("src/lib/workout-plan-version.ts").getWorkoutPlanContentHash(oldPlan) });
    const open = f.addSession({ workoutPlanId: oldPlan.id, notes });
    const completed = f.addSession({ workoutPlanId: oldPlan.id, notes, completed: true, endTime: new Date() });
    const saved = [{ exerciseName: oldExercises[1].exerciseName, setNumber: 1, weightUsed: 50, repsCompleted: 10, actualRPE: 6, notes: null }];
    for (const exercise of oldExercises.slice(2, 4)) saved.push(...Array.from({ length: exercise.sets }, (_, index) => ({ exerciseName: exercise.exerciseName, setNumber: index + 1, weightUsed: 45, repsCompleted: 10, actualRPE: 6, notes: null })));
    for (const exercise of oldExercises.slice(4)) saved.push(...[1, 2].map(setNumber => ({ exerciseName: exercise.exerciseName, setNumber, weightUsed: 15, repsCompleted: 12, actualRPE: 6, notes: null })));
    if (hasSavedInclineSet) saved.push({ exerciseName: oldExercises[0].exerciseName, setNumber: 1, weightUsed: 40, repsCompleted: 12, actualRPE: 7, notes: "Incline machine" });
    for (const session of [open, completed]) f.state.sets.push(...saved.map((set, index) => ({ id: `${session.id}-${index}`, workoutSessionId: session.id, ...set })));
    const originalSets = copy(f.state.sets), originalCompleted = copy(completed);
    const plans = await f.actions.getWorkoutPlans("owner");
    const updated = plans.find(plan => plan.dayOfWeek === 2);
    assert.match(updated.sessionName, /Chest press, pulldowns, row, delts and abs/);
    assert.equal(updated.exercises[0].exerciseName, "A1 Machine Chest Press");
    assert.equal(updated.exercises[0].sets, 3);
    assert.equal(updated.exercises[0].reps, "4-6");
    assert.equal(updated.exercises[0].targetRPE, "7");
    assert.deepEqual(updated.exercises.map(exercise => exercise.sets), [3, 3, 2, 3, 3, 2, 3, 2, 2]);
    const current = await f.actions.getSessionWithSets(open.id);
    assert.equal(current.id, open.id);
    assert.equal(current.workoutPlanId, updated.id);
    assert.notEqual(current.workoutPlanId, oldPlan.id);
    const meta = JSON.parse(current.notes);
    assert.equal(meta.label, updated.sessionName);
    assert.equal(meta.planTemplateVersion, f.load("src/lib/default-workout-plan.ts").DEFAULT_WORKOUT_PLAN_VERSION);
    assert.ok(meta.retainedExerciseNames.includes("A1 Incline Machine Chest Press"), "old device drafts remain recoverable");
    const visible = f.load("src/lib/workout-session-exercises.ts").mergeSavedSessionExercises(current.workoutPlan.exercises, current.sets);
    assert.equal(visible[0].exerciseName, "A1 Machine Chest Press");
    assert.deepEqual(Array.from(visible.slice(0, 9), exercise => exercise.sets), [3, 3, 2, 3, 3, 2, 3, 2, 2]);
    const retained = ["B1 Neutral-Grip Lat Pulldown", ...(hasSavedInclineSet ? ["A1 Incline Machine Chest Press"] : [])];
    assert.deepEqual(Array.from(visible.slice(9), exercise => exercise.exerciseName), retained);
    assert.deepEqual(f.state.sets, originalSets, "incline performance must never be relabelled as standard pressing");
    const historical = await f.actions.getSessionWithSets(completed.id);
    assert.equal(historical.workoutPlan.sessionName, oldPlan.sessionName);
    assert.deepEqual(historical.workoutPlan.exercises, oldExercises);
    assert.deepEqual(f.state.sessions.find(session => session.id === completed.id), originalCompleted);
    const result = await f.actions.logSet(f.form(open.id, { exerciseName: "A1 Machine Chest Press", weightUsed: "35", repsCompleted: "6", actualRPE: "6" }));
    assert.ok(!result.error, result.error);
    assert.equal(f.state.sets.find(set => set.workoutSessionId === open.id && set.exerciseName === "A1 Machine Chest Press").planExerciseId, updated.exercises[0].id);
    const closeSecond = await f.actions.logSet(f.form(open.id, { exerciseName: updated.exercises[2].exerciseName, setNumber: "2", weightUsed: "45", repsCompleted: "10", actualRPE: "6" }));
    assert.ok(!closeSecond.error, closeSecond.error);
    for (const [exercise, repsCompleted] of [[updated.exercises[1], "6"], [updated.exercises[4], "12"]]) {
      const added = await f.actions.logSet(f.form(open.id, { exerciseName: exercise.exerciseName, setNumber: "3", weightUsed: "15", repsCompleted, actualRPE: "6" }));
      assert.ok(!added.error, added.error);
      assert.equal(f.state.sets.find(set => set.workoutSessionId === open.id && set.exerciseName === exercise.exerciseName && set.setNumber === 3).planExerciseId, exercise.id);
    }
    for (const set of originalSets) assert.deepEqual(f.state.sets.find(currentSet => currentSet.id === set.id), set);
    const writes = f.state.writes;
    await f.actions.getWorkoutPlans("owner");
    assert.equal(f.state.writes, writes, "refresh is idempotent");
  }
});

test("Upper B refresh preserves flat press records separately from the incline press", async () => {
  for (const retainOldCableSets of [false, true]) {
    const f = fixture();
    const oldPlan = f.state.plans.find((plan) => plan.dayOfWeek === 4);
    const previous = JSON.parse(readFileSync("tests/fixtures/thursday-programme.json", "utf8"));
    oldPlan.exercises = previous.exercises.map((exercise, index) => ({ id: `old-thursday-${index}`, sortOrder: index, ...exercise }));
    const oldExercises = copy(oldPlan.exercises);
    const notes = JSON.stringify({ label: oldPlan.sessionName, source: "plan", loadUnit: "kg", dayOfWeek: 4,
      planTemplateVersion: "five-day-mon-fri-v10", planContentHash: f.load("src/lib/workout-plan-version.ts").getWorkoutPlanContentHash(oldPlan) });
    const open = f.addSession({ workoutPlanId: oldPlan.id, notes });
    const completed = f.addSession({ workoutPlanId: oldPlan.id, notes, completed: true, endTime: new Date() });
    const saved = [
      ...[1,2,3].map(setNumber => ({ exerciseName: oldExercises[0].exerciseName, setNumber, weightUsed: 40, repsCompleted: 10, actualRPE: 6, notes: null })),
      { exerciseName: oldExercises[1].exerciseName, setNumber: 1, weightUsed: 55, repsCompleted: 12, actualRPE: 6, notes: null },
      ...(retainOldCableSets ? oldExercises.slice(4,6).map(exercise => ({ exerciseName: exercise.exerciseName, setNumber: 1, weightUsed: 15, repsCompleted: 15, actualRPE: 6, notes: null })) : []),
    ];
    for (const session of [open, completed]) {
      f.state.sets.push(...saved.map((set, index) => ({ id: `${session.id}-saved-${index}`, workoutSessionId: session.id, ...set })));
    }
    const originalSets = copy(f.state.sets), originalCompleted = copy(completed);
    const plans = await f.actions.getWorkoutPlans("owner");
    const updatedPlan = plans.find(plan => plan.dayOfWeek === 4);
    const current = await f.actions.getSessionWithSets(open.id);
    assert.equal(current.id, open.id);
    assert.equal(current.completed, false);
    assert.equal(current.workoutPlanId, updatedPlan.id);
    assert.notEqual(current.workoutPlanId, oldPlan.id);
    assert.equal(JSON.parse(current.notes).planTemplateVersion, f.load("src/lib/default-workout-plan.ts").DEFAULT_WORKOUT_PLAN_VERSION);
    assert.equal(updatedPlan.exercises[0].exerciseName, "A1 Incline Machine Chest Press");
    assert.equal(updatedPlan.exercises[1].exerciseName, "Chest-Supported T-Bar Row");
    assert.deepEqual(updatedPlan.exercises.slice(-3).map(exercise => exercise.exerciseName), ["Abdominal Crunch Machine / Plate-Weighted Decline Bench Crunch", "Rotary Torso Machine", "Back Extension Machine"]);
    const visible = f.load("src/lib/workout-session-exercises.ts").mergeSavedSessionExercises(current.workoutPlan.exercises, current.sets);
    const count = updatedPlan.exercises.length;
    assert.deepEqual(Array.from(visible.slice(0, count), exercise => exercise.exerciseName), updatedPlan.exercises.map(exercise => exercise.exerciseName));
    assert.equal(updatedPlan.exercises.reduce((sum, exercise) => sum + exercise.sets, 0), 24);
    assert.equal(visible.find(exercise => exercise.exerciseName === oldExercises[0].exerciseName).sets, 3, "all previously logged press sets remain visible");
    const retained = [...oldExercises.slice(0, 2), ...(retainOldCableSets ? oldExercises.slice(4, 6) : [])];
    assert.deepEqual(Array.from(visible.slice(count), exercise => exercise.exerciseName), retained.map(exercise => exercise.exerciseName));
    assert.deepEqual(f.state.sets, originalSets);
    for (const exercise of updatedPlan.exercises.slice(-4)) {
      const performance = exercise.exerciseType === "TIMED" ? { repsCompleted: undefined, duration: "95" } : { repsCompleted: "12" };
      const result = await f.actions.logSet(f.form(open.id, { exerciseName: exercise.exerciseName, weightUsed: "10", actualRPE: "6", ...performance }));
      assert.ok(!result.error, result.error);
      assert.equal(f.state.sets.find(set => set.workoutSessionId === open.id && set.exerciseName === exercise.exerciseName).planExerciseId, exercise.id);
    }
    const incline = updatedPlan.exercises[0];
    const inclineResult = await f.actions.logSet(f.form(open.id, { exerciseName: incline.exerciseName, weightUsed: "35", repsCompleted: "6", actualRPE: "7" }));
    assert.ok(!inclineResult.error, inclineResult.error);
    assert.equal(f.state.sets.find(set => set.workoutSessionId === open.id && set.exerciseName === incline.exerciseName).planExerciseId, incline.id);
    for (const set of originalSets) assert.deepEqual(f.state.sets.find(currentSet => currentSet.id === set.id), set);
    assert.deepEqual(f.state.sessions.find(session => session.id === completed.id), originalCompleted);
    assert.deepEqual(oldPlan.exercises, oldExercises);
    const writes = f.state.writes;
    await f.actions.getWorkoutPlans("owner");
    assert.equal(f.state.writes, writes);
  }
});

test("plan reset never silently discards an active workout", async () => {
  const f = fixture(); f.addSession(); const before = copy(f.state);
  assert.ok((await f.actions.resetCurrentWorkoutPlan()).error);
  assert.deepEqual(f.state.plans, before.plans); assert.deepEqual(f.state.sessions, before.sessions);
});

test("retained exercise names and extra logged sets stay visible without mutating plan order", () => {
  const f = fixture(); const exercises = f.state.plans[0].exercises; const before = copy(exercises);
  const result = f.load("src/lib/workout-session-exercises.ts").mergeSavedSessionExercises(exercises, [{ exerciseName: exercises[0].exerciseName, setNumber: 7 }, { exerciseName: "Retired exercise", setNumber: 2 }]);
  assert.equal(result[0].sets, 7); assert.equal(result.at(-1).exerciseName, "Retired exercise");
  assert.deepEqual(Array.from(result.slice(0, exercises.length), (exercise) => exercise.exerciseName), exercises.map((exercise) => exercise.exerciseName));
  assert.deepEqual(exercises, before);
});

test("failed normalization/save rolls back legacy values and metadata together", async () => {
  const f = fixture(); const session = f.addSession({ notes: JSON.stringify({ label: "Legacy", source: "plan" }) });
  f.state.sets.push({ id: "old", workoutSessionId: session.id, exerciseName: f.state.plans[0].exercises[1].exerciseName, setNumber: 1, weightUsed: 100 });
  const before = copy({ sets: f.state.sets, sessions: f.state.sessions }); f.state.failSetWrite = true;
  await assert.rejects(f.actions.logSet(f.form(session.id)), /Simulated failed write/);
  assert.deepEqual(f.state.sets, before.sets); assert.deepEqual(f.state.sessions, before.sessions);
  f.state.failSetWrite = false; assert.ok(!(await f.actions.logSet(f.form(session.id))).error);
  assert.equal(JSON.parse(f.state.sessions[0].notes).loadUnit, "kg"); assert.equal(f.state.sets[0].weightUsed, 45.359237);
});

test("previous performance survives plan IDs changing and remains scoped to the owner", async () => {
  const f = fixture(); const previous = f.addSession({ completed: true });
  f.state.sets.push({ id: "previous-set", workoutSessionId: previous.id, exerciseName: f.state.plans[0].exercises[0].exerciseName, setNumber: 1, weightUsed: 30, repsCompleted: 10, actualRPE: 7 });
  const next = copy(f.state.plans[0]); next.id = "new-plan"; f.state.plans.push(next);
  const history = await f.actions.getPreviousSessionSets("owner", "new-plan");
  assert.equal(history[0].weightUsed, 30); assert.equal(history[0].repsCompleted, 10);
  assert.equal(history[0].actualRPE, 7);
});

test("correcting an open set preserves stored duration and AMRAP when the editor does not submit them", async () => {
  const f = fixture(); const session = f.addSession();
  const baseline = { weightUsed: 25.5, repsCompleted: 12, actualRPE: 7, notes: null };
  f.state.sets.push({ id: "timed-set", workoutSessionId: session.id, exerciseName: f.state.plans[0].exercises[0].exerciseName,
    setNumber: 1, ...baseline, duration: 45, isAMRAP: true });
  assert.ok(!(await f.actions.logSet(f.form(session.id, { repsCompleted: "13", expectedSet: JSON.stringify(baseline) }))).error);
  assert.equal(f.state.sets[0].duration, 45); assert.equal(f.state.sets[0].isAMRAP, true); assert.equal(f.state.sets[0].repsCompleted, 13);
});

test("Friday offers the Upper C & carry plan and timed sets save, retry and edit on that calendar day", async () => {
  const f = fixture({ now: "2026-11-13T17:30:00Z" });
  const plan = await f.actions.getTodaysPlan("owner");
  assert.equal(plan.dayOfWeek, 5);
  const { sessionId } = await f.actions.startWorkoutSession(plan.id);
  const movement = { exerciseName: "Kettlebell Farmer Walk", weightUsed: "12", repsCompleted: undefined };
  const initial = f.form(sessionId, { ...movement, duration: "60" });
  const saved = await f.actions.logSet(initial);
  assert.equal(saved.savedSet.duration, 60);
  assert.equal(saved.savedSet.repsCompleted, null);
  assert.deepEqual(await f.actions.logSet(initial), saved);
  assert.equal(f.state.sets.length, 1);
  assert.equal(f.state.sessions[0].trainingDate.toISOString(), "2026-11-13T00:00:00.000Z");

  const expectedSet = JSON.stringify(saved.savedSet);
  assert.ok(!(await f.actions.logSet(f.form(sessionId, { ...movement, duration: "54", expectedSet }))).error);
  const conflict = await f.actions.logSet(f.form(sessionId, { ...movement, duration: "58", expectedSet }));
  assert.equal(conflict.conflict, true);
  assert.equal(conflict.savedSet.duration, 54);
  assert.ok(!(await f.actions.completeSession(sessionId)).error);
  const edit = await f.actions.saveCompletedWorkoutSet(f.form(sessionId, { ...movement, duration: "56", expectedSet: JSON.stringify(conflict.savedSet) }));
  assert.equal(edit.savedSet.duration, 56);
  const previous = await f.actions.getPreviousSessionSets("owner", plan.id);
  assert.equal(previous[0].duration, 56);
});

test("the plan starts a new status week on Monday and tracks Friday Upper C and Saturday's session with Sunday off", async () => {
  const f = fixture({ now: "2026-11-16T14:30:00Z" }); // Monday
  f.addSession({ completed: true, trainingDate: new Date("2026-11-09") }); // Prior Monday
  let statuses = await f.actions.getWorkoutPlanDayStatuses("owner");
  assert.equal(statuses.find((status) => status.dayOfWeek === 1).status, "start");
  assert.equal(statuses.find((status) => status.dayOfWeek === 0), undefined);
  assert.equal(statuses.find((status) => status.dayOfWeek === 5).status, "start");
  assert.equal(statuses.find((status) => status.dayOfWeek === 6).status, "start");
  const { sessionId } = await f.actions.startWorkoutSession("plan-5");
  statuses = await f.actions.getWorkoutPlanDayStatuses("owner");
  assert.equal(statuses.find((status) => status.dayOfWeek === 5).status, "resume");
  await f.actions.logSet(f.form(sessionId, { exerciseName: "A1 Seated Machine Chest Fly" }));
  await f.actions.completeSession(sessionId);
  statuses = await f.actions.getWorkoutPlanDayStatuses("owner");
  assert.equal(statuses.find((status) => status.dayOfWeek === 5).status, "view");
});

test("unmatched open plans remain recoverable with their sets", async () => {
  const f = fixture(); const unusualPlan = copy(f.state.plans[0]);
  unusualPlan.id = "unmatched"; unusualPlan.dayOfWeek = 0; unusualPlan.isActive = false; f.state.plans.push(unusualPlan);
  const session = f.addSession({ workoutPlanId: unusualPlan.id, notes: "Old custom plan" });
  f.state.sets.push({ id: "retained", workoutSessionId: session.id, exerciseName: "Saved exercise", setNumber: 1, weightUsed: 20 });
  const before = copy({ sessions: f.state.sessions, sets: f.state.sets });
  await f.load("src/lib/workout-plan-seed.ts").ensureDefaultWorkoutPlans(f.client, "owner");
  assert.deepEqual(f.state.sessions, before.sessions); assert.deepEqual(f.state.sets, before.sets);
  assert.equal((await f.actions.startWorkoutSession("plan-1")).sessionId, session.id);
});

test("training dates stay on the local calendar across noon, midnight and DST", () => {
  const cases = [
    ["2026-09-10T15:59:59Z", "America/New_York", "2026-09-10T00:00:00.000Z", 4],
    ["2026-09-10T16:00:00Z", "America/New_York", "2026-09-10T00:00:00.000Z", 4],
    ["2026-09-10T04:00:00Z", "America/New_York", "2026-09-10T00:00:00.000Z", 4],
    ["2026-03-08T07:30:00Z", "America/New_York", "2026-03-08T00:00:00.000Z", 0],
    ["2026-11-01T06:30:00Z", "America/New_York", "2026-11-01T00:00:00.000Z", 0],
    ["2026-11-14T18:30:00Z", "Europe/London", "2026-11-14T00:00:00.000Z", 6],
    ["2026-11-15T18:30:00Z", "Europe/London", "2026-11-15T00:00:00.000Z", 0],
    ["2026-11-16T00:00:00Z", "Europe/London", "2026-11-16T00:00:00.000Z", 1],
    ["2026-09-09T15:00:00Z", "Asia/Tokyo", "2026-09-10T00:00:00.000Z", 4],
  ];
  const script = `
    const fs = require("node:fs"), vm = require("node:vm"), path = require("node:path"), ts = require("typescript");
    function load(filename) {
      const compiledModule = { exports: {} };
      const output = ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
      vm.runInNewContext(output, { module: compiledModule, exports: compiledModule.exports, Date, Intl,
        require: (name) => load(path.resolve(path.dirname(filename), name) + ".ts") });
      return compiledModule.exports;
    }
    const dates = load(path.resolve("src/lib/dates.ts"));
    const cases = JSON.parse(process.argv[1]);
    process.stdout.write(JSON.stringify(cases.map(([timestamp, timezone]) => {
      const instant = new Date(timestamp);
      return [dates.getTrainingDate(instant, timezone).toISOString(), dates.getTrainingDayOfWeek(instant, timezone), dates.getTrainingDayNumber(instant, timezone)];
    })));
  `;
  const expected = cases.map(([, , iso, weekday]) => [iso, weekday, weekday === 0 ? null : weekday]);
  for (const timezone of ["UTC", "America/New_York", "Asia/Tokyo"]) {
    const result = spawnSync(process.execPath, ["-e", script, JSON.stringify(cases)], { cwd: process.cwd(), env: { ...process.env, TZ: timezone }, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), expected, `process timezone ${timezone}`);
  }
});

test("rotated plans authorize recovered drafts only from the owned old exercise identities",async()=>{
 const f=fixture();const oldName="Retired draft movement";f.state.plans[0].exercises[0].exerciseName=oldName;
 const session=f.addSession();await f.load("src/lib/workout-plan-seed.ts").ensureDefaultWorkoutPlans(f.client,"owner");
 assert.ok(JSON.parse(f.state.sessions[0].notes).retainedExerciseNames.includes(oldName));
 const result=await f.actions.logSet(f.form(session.id,{exerciseName:oldName,weightUsed:"22.5",repsCompleted:"12",actualRPE:"7"}));
 assert.ok(!result.error,result.error);assert.equal(f.state.sets[0].exerciseName,oldName);assert.equal(f.state.sets[0].planExerciseId,null);
 assert.ok((await f.actions.logSet(f.form(session.id,{exerciseName:"Foreign injected exercise"}))).error);
});

test("an earlier one-off stays resumable and linked to history when its optional finisher is retired", async () => {
  const f = fixture({ now: "2026-12-20T15:00:00Z" });
  const preview = await f.actions.getTodaysPlan("owner");
  const { sessionId } = await f.actions.startWorkoutSession(preview.id);
  const session = f.state.sessions.find((s) => s.id === sessionId);
  const plan = f.state.plans.find((p) => p.id === session.workoutPlanId);
  plan.exercises.push({
    ...plan.exercises.at(-1), id: "old-flow", exerciseName: "Kettlebell Warrior Flow",
    exerciseType: "TIMED", sets: 1, restSeconds: 0, reps: "Up to 5 min · self-paced", sortOrder: 7,
  });
  session.notes = JSON.stringify({
    ...JSON.parse(session.notes), planTemplateVersion: "six-day-mon-sat-v31",
    planContentHash: f.load("src/lib/workout-plan-version.ts").getWorkoutPlanContentHash(plan),
  });
  const open = await f.actions.getSessionWithSets(sessionId);
  assert.ok(f.load("src/lib/workout-session-state.ts").isCurrentPlanBackedWorkoutSession(open));
  session.completed = true;
  const snapshot = copy(f.state.sessions);
  const current = await f.actions.getTodaysPlan("owner");
  assert.equal(current.completedSessionId, sessionId);
  assert.ok(!current.exercises.some((ex) => /Warrior Flow/.test(ex.exerciseName)));
  assert.equal(plan.exercises.at(-1).exerciseName, "Kettlebell Warrior Flow");
  assert.deepEqual(f.state.sessions, snapshot);
});

test("the Dec 20 one-off starts, resumes and finishes on local Sunday without altering the weekly plan", async () => {
  // New York is still on Sunday even though the server clock is already Monday UTC.
  const f = fixture({ now: "2026-12-21T04:00:00Z" });
  const recurring = await f.actions.getWorkoutPlans("owner");
  assert.deepEqual(Array.from(recurring, (day) => day.dayOfWeek), [1, 2, 3, 4, 5, 6]);
  const preview = await f.actions.getTodaysPlan("owner");
  assert.equal(preview.id, "one-off-plan:2026-12-20");
  assert.equal(preview.dayOfWeek, 0);
  assert.equal(preview.sessionName, "Sunday — Catch-up & weak points");
  const sundayStatus = async () => {
    const entries = await f.actions.getWorkoutPlanDayStatuses("owner");
    assert.equal(entries.filter((day) => day.dayOfWeek === 0).length, 1);
    return entries.find((day) => day.dayOfWeek === 0);
  };
  assert.equal((await sundayStatus()).status, "start");

  const started = await f.actions.startWorkoutSession(preview.id);
  assert.ok(started.sessionId, started.error);
  const open = await f.actions.getSessionWithSets(started.sessionId);
  assert.equal(open.trainingDate.toISOString().slice(0, 10), "2026-12-20");
  assert.equal(JSON.parse(open.notes).oneOffDate, "2026-12-20");
  assert.equal(open.workoutPlan.isActive, false);
  assert.ok(f.load("src/lib/workout-session-state.ts").isCurrentPlanBackedWorkoutSession(open));
  const { isOptionalPlanExercise } = f.load("src/lib/default-workout-plan.ts");
  assert.deepEqual(open.workoutPlan.exercises.filter(isOptionalPlanExercise).map((ex) => ex.exerciseName), [
    "Cable External Rotation", "Pallof Press",
  ]);
  const required = open.workoutPlan.exercises.filter((ex) => !isOptionalPlanExercise(ex));
  assert.equal(required.reduce((total, ex) => total + ex.sets, 0), 11);
  for (const exercise of required) {
    for (let i = 1; i <= exercise.sets; i++) {
      const result = await f.actions.logSet(f.form(started.sessionId, {
        exerciseName: exercise.exerciseName, setNumber: String(i),
      }));
      assert.ok(!result.error, result.error);
      if (exercise === required[0] && i === 1) {
        const status = await sundayStatus();
        assert.equal(status.status, "resume");
        assert.equal(status.sessionId, started.sessionId);
        const reloaded = await f.actions.getTodaysPlan("owner");
        assert.equal(reloaded.id, open.workoutPlanId);
        assert.equal(reloaded.completedSessionId, undefined);
        const monday = fixture({ now: "2026-12-21T13:00:00Z" });
        Object.assign(monday.state, copy(f.state));
        const carried = (await monday.actions.getWorkoutPlanDayStatuses("owner")).find((s) => s.status === "resume");
        assert.equal(carried.oneOffDate, "2026-12-20");
        assert.equal(carried.sessionId, started.sessionId);
        assert.equal((await f.actions.startWorkoutSession(reloaded.id)).sessionId, started.sessionId);
        assert.equal((await f.actions.getSessionWithSets(started.sessionId)).sets.length, 1);
      }
    }
  }
  assert.ok(!(await f.actions.completeSession(started.sessionId)).error);
  const done = await sundayStatus();
  assert.equal((await f.actions.getTodaysPlan("owner")).completedSessionId, started.sessionId);
  assert.equal(done.status, "view");
  assert.equal(done.sessionId, started.sessionId);
  assert.equal(f.state.sessions.length, 1);
  assert.deepEqual(await f.actions.getWorkoutPlans("owner"), recurring);

  const nextSunday = fixture({ now: "2027-01-03T14:00:00Z" });
  Object.assign(nextSunday.state, copy(f.state));
  assert.equal(await nextSunday.actions.getTodaysPlan("owner"), null);
  const nextWeek = await nextSunday.actions.getWorkoutPlanDayStatuses("owner");
  assert.deepEqual(Array.from(nextWeek, (day) => day.dayOfWeek), [1, 2, 3, 4, 5, 6]);
  assert.ok(nextWeek.every((day) => day.status === "start"));
  for (const planId of [preview.id, open.workoutPlanId]) {
    assert.ok((await nextSunday.actions.startWorkoutSession(planId)).error);
  }
  const historical = await nextSunday.actions.getSessionWithSets(started.sessionId);
  assert.equal(historical.completed, true);
  assert.equal(historical.sets.length, 11);
  assert.equal(historical.workoutPlanId, open.workoutPlanId);
});

test("Christmas is startable only on local Sunday and preserves history, drafts and Monday's plan", async () => {
  const id = "one-off-plan:2026-12-27";
  for (const now of ["2026-12-25T13:00:00Z", "2026-12-27T04:59:59Z"]) {
    const rest = fixture({ now });
    assert.equal(await rest.actions.getTodaysPlan("owner"), null);
    assert.equal((await rest.actions.getWeeklyCatchUpReport("owner")).isRestDay, true);
    assert.ok((await rest.actions.startWorkoutSession(id)).error);
    assert.equal(rest.state.writes, 0);
  }
  const f = fixture({ now: "2026-12-27T05:00:00Z" });
  const old = f.addSession({ completed: true, workoutPlanId: "plan-5", trainingDate: new Date("2026-12-18") });
  f.state.sets.push({ id: "prev", workoutSessionId: old.id, exerciseName: "High-to-Low Cable Chest Press",
    setNumber: 1, weightUsed: 20, repsCompleted: 15, actualRPE: null });
  const before = copy(f.state);
  const preview = await f.actions.getTodaysPlan("owner");
  assert.equal(preview.id, id);
  const statuses = await f.actions.getWorkoutPlanDayStatuses("owner");
  assert.deepEqual(Array.from(statuses, day => day.dayOfWeek), [1,2,3,4,0]);
  assert.equal(statuses.at(-1).planId, id);
  assert.equal(f.state.writes, 0);
  const { sessionId } = await f.actions.startWorkoutSession(id);
  const open = await f.actions.getSessionWithSets(sessionId);
  assert.equal(open.trainingDate.toISOString().slice(0, 10), "2026-12-27");
  assert.equal(open.workoutPlan.isActive, false);
  assert.equal(JSON.parse(open.notes).oneOffDate, "2026-12-27");
  assert.equal((await f.actions.startWorkoutSession(id)).sessionId, sessionId);
  assert.equal((await f.actions.getWorkoutPlanDayStatuses("owner")).at(-1).status, "resume");
  assert.equal((await f.actions.getPreviousSessionSets("owner", open.workoutPlanId))[0].weightUsed, 20);
  assert.equal((await f.actions.getPreviousSessionSets("other", open.workoutPlanId)).length, 0);
  const { isOptionalPlanExercise } = f.load("src/lib/default-workout-plan.ts");
  const { getExerciseFormGuide } = f.load("src/lib/exercise-form-guides.ts");
  for (const ex of open.workoutPlan.exercises) {
    assert.ok(getExerciseFormGuide(ex.exerciseName), ex.exerciseName);
    if (isOptionalPlanExercise(ex)) continue;
    for (let n = 1; n <= ex.sets; n++) {
      const result = await f.actions.logSet(f.form(sessionId, { exerciseName: ex.exerciseName, setNumber: String(n) }));
      assert.ok(!result.error, result.error);
    }
  }
  const monday = fixture({ now: "2026-12-28T05:00:00Z" });
  Object.assign(monday.state, copy(f.state));
  assert.equal((await monday.actions.getWorkoutPlanDayStatuses("owner")).find(s => s.status === "resume").sessionId, sessionId);
  assert.ok(!(await f.actions.completeSession(sessionId)).error);
  assert.equal((await f.actions.getTodaysPlan("owner")).completedSessionId, sessionId);
  assert.equal((await f.actions.getWorkoutPlanDayStatuses("owner")).at(-1).status, "view");
  for (const planId of [id, open.workoutPlanId]) {
    assert.equal((await f.actions.startWorkoutSession(planId)).sessionId, sessionId);
  }
  assert.equal(f.state.sessions.length, 2);
  assert.equal((await f.actions.getSessionWithSets(sessionId)).sets.length, 18);
  assert.deepEqual(f.state.sessions[0], before.sessions[0]);
  assert.deepEqual(f.state.sets[0], before.sets[0]);
  assert.deepEqual(f.state.plans.filter(p => p.isActive), before.plans);

  Object.assign(monday.state, copy(f.state));
  assert.deepEqual((await monday.actions.getTodaysPlan("owner")).exercises, before.plans[0].exercises);
  for (const planId of [id, open.workoutPlanId]) {
    assert.ok((await monday.actions.startWorkoutSession(planId)).error);
  }
  assert.equal((await monday.actions.getSessionWithSets(sessionId)).sets.length, 18);
  assert.equal((await monday.actions.getWeeklyCatchUpReport("owner")).totalLoggedWorkingSets, 0);
});

test("the Dec 5 one-off keeps its history and yields to recurring Saturday training and Sunday rest the following week", async () => {
  const f = fixture({ now: "2026-12-05T14:00:00Z" });
  // Seed prior completed sessions across days (including a 0-rep placeholder that should be ignored)
  const monSession = f.addSession({
    workoutPlanId: "plan-1",
    completed: true,
    trainingDate: new Date("2026-11-30"),
    endTime: new Date("2026-11-30T11:00:00Z"),
  });
  f.state.sets.push({
    id: "mon-zero",
    workoutSessionId: monSession.id,
    exerciseName: "C1 Pendulum Squat",
    setNumber: 1,
    weightUsed: 0,
    repsCompleted: null,
    actualRPE: null,
    notes: null,
  });
  const wedSession = f.addSession({
    workoutPlanId: "plan-3",
    completed: true,
    trainingDate: new Date("2026-11-27"),
    endTime: new Date("2026-11-27T11:00:00Z"),
  });
  f.state.sets.push({
    id: "wed-pend",
    workoutSessionId: wedSession.id,
    exerciseName: "B3 Pendulum Squat",
    setNumber: 1,
    weightUsed: 55,
    repsCompleted: 6,
    actualRPE: 7,
    notes: null,
  });

  // The one-off takes precedence on its date without changing the six recurring days.
  const activePlans = await f.actions.getWorkoutPlans("owner");
  assert.equal(activePlans.length, 6);
  assert.ok(activePlans.every((p) => p.dayOfWeek !== 0));
  assert.ok(activePlans.some((p) => p.dayOfWeek === 5));
  assert.ok(activePlans.some((p) => p.dayOfWeek === 6));

  // Today's plan on Saturday 2026-12-05 resolves to the one-off catch-up
  const todayPlan = await f.actions.getTodaysPlan("owner");
  assert.ok(todayPlan);
  assert.equal(todayPlan.dayOfWeek, 6);
  assert.equal(todayPlan.exercises.length, 16);

  let statuses = await f.actions.getWorkoutPlanDayStatuses("owner");
  assert.equal(statuses.filter((s) => s.dayOfWeek === 6).length, 1);
  assert.equal(statuses.find((s) => s.dayOfWeek === 6)?.status, "start");

  const started = await f.actions.startWorkoutSession(todayPlan.id);
  assert.ok(!started.error, started.error);
  const openSession = await f.actions.getSessionWithSets(started.sessionId);
  assert.equal(openSession.trainingDate.toISOString().slice(0, 10), "2026-12-05");
  assert.equal(openSession.workoutPlan.isActive, false);
  assert.equal(openSession.workoutPlan.exercises.length, 16);
  assert.equal(
    f.load("src/lib/workout-session-state.ts").isCurrentPlanBackedWorkoutSession(openSession),
    true
  );

  statuses = await f.actions.getWorkoutPlanDayStatuses("owner");
  assert.equal(statuses.find((s) => s.dayOfWeek === 6)?.status, "resume");

  // Cross-day lookback resolves real B3 Pendulum Squat (55 kg) and skips 0/null placeholder
  const prevSets = await f.actions.getPreviousSessionSets("owner", openSession.workoutPlanId);
  assert.equal(prevSets.find((s) => /Pendulum Squat/.test(s.exerciseName))?.weightUsed, 55);

  // Monday's C1 Pendulum Squat / Goblet Squat also resolves prior Pendulum Squat history
  const monPrev = await f.actions.getPreviousSessionSets("owner", "plan-1");
  assert.equal(monPrev.find((s) => /Pendulum Squat/.test(s.exerciseName))?.weightUsed, 55);

  const saved = await f.actions.logSet(
    f.form(started.sessionId, { exerciseName: "C1 Pendulum Squat", setNumber: "1", weightUsed: "57.5", repsCompleted: "6", actualRPE: "7" })
  );
  assert.ok(!saved.error, saved.error);
  assert.ok(!(await f.actions.completeSession(started.sessionId)).error);

  statuses = await f.actions.getWorkoutPlanDayStatuses("owner");
  assert.equal(statuses.find((s) => s.dayOfWeek === 6)?.status, "view");
  assert.equal(statuses.find((s) => s.dayOfWeek === 6)?.sessionId, started.sessionId);

  // Friday 2026-12-11 resolves to Friday Upper C (7 exercises ending with carries)
  const friDay = fixture({ now: "2026-12-11T14:00:00Z" });
  friDay.state.plans = copy(f.state.plans);
  friDay.state.sessions = copy(f.state.sessions);
  friDay.state.sets = copy(f.state.sets);
  const friPlan = await friDay.actions.getTodaysPlan("owner");
  assert.ok(friPlan);
  assert.equal(friPlan.dayOfWeek, 5);
  assert.equal(friPlan.exercises.length, 7);

  // Sunday 2026-12-13 has no lifting plan.
  const sunDay = fixture({ now: "2026-12-13T14:00:00Z" });
  sunDay.state.plans = copy(f.state.plans);
  sunDay.state.sessions = copy(f.state.sessions);
  sunDay.state.sets = copy(f.state.sets);
  const sunPlan = await sunDay.actions.getTodaysPlan("owner");
  assert.equal(sunPlan, null);

  // The next Saturday offers the regular six exercises and blocks the expired one-off.
  const nextSat = fixture({ now: "2026-12-12T14:00:00Z" });
  nextSat.state.plans = copy(f.state.plans);
  nextSat.state.sessions = copy(f.state.sessions);
  nextSat.state.sets = copy(f.state.sets);

  const regular = await nextSat.actions.getTodaysPlan("owner");
  assert.equal(regular.dayOfWeek, 6);
  assert.equal(regular.sessionName, nextSat.load("src/lib/default-workout-plan.ts").SATURDAY_ACCESSORY_TITLE);
  assert.equal(regular.exercises.length, 6);
  assert.equal(regular.exercises.reduce((sum, ex) => sum + ex.sets, 0), 18);
  assert.ok(regular.exercises.every((ex) => !/captain|hanging leg raise/i.test(ex.exerciseName)));
  const nextStatuses = await nextSat.actions.getWorkoutPlanDayStatuses("owner");
  assert.equal(nextStatuses.find((s) => s.dayOfWeek === 6).status, "start");
  assert.ok((await nextSat.actions.startWorkoutSession("one-off-plan:2026-12-05")).error);
  const { sessionId } = await nextSat.actions.startWorkoutSession(regular.id);
  assert.ok(sessionId);
  const current = await nextSat.actions.getSessionWithSets(sessionId);
  assert.equal(current.workoutPlan.isActive, true);
  assert.equal(current.trainingDate.toISOString().slice(0, 10), "2026-12-12");
  assert.equal(JSON.parse(current.notes).oneOffDate, undefined);
  assert.equal((await nextSat.actions.getWorkoutPlanDayStatuses("owner")).find((s) => s.dayOfWeek === 6).status, "resume");

  // Completed 2026-12-05 history remains intact with its exact one-off plan and sets
  const historical = await nextSat.actions.getSessionWithSets(started.sessionId);
  assert.equal(historical.completed, true);
  assert.equal(historical.trainingDate.toISOString().slice(0, 10), "2026-12-05");
  assert.equal(historical.workoutPlan.exercises.length, 16);
  assert.equal(historical.sets[0].weightUsed, 57.5);
});
