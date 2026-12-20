import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const filename = "src/lib/workout-entry-state.ts";
const { outputText } = ts.transpileModule(readFileSync(filename, "utf8"), {
  fileName: filename,
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});

const session = "workout:1";
const bench = "Z press: left / right";
const other = "A · row";
const original = { weightUsed: 32.5, repsCompleted: 8, actualRPE: 7, notes: "Seat 3" };
const corrected = { ...original, repsCompleted: 9 };

// Each instance has its own in-memory fallback and can share a browser's durable store.
function browser(storage = new Map()) {
  const window = new EventTarget();
  const api = {};
  window.localStorage = {
    get length() { return storage.size; },
    key: index => [...storage.keys()][index],
    getItem: key => storage.get(key) ?? null,
    setItem(key, value) {
      if (window.blocked) throw new Error("Quota exceeded");
      storage.set(key, value);
    },
    removeItem: key => storage.delete(key),
  };
  vm.runInNewContext(outputText, { exports: api, window, Event, FormData, Date: { now: () => 9000 } }, { filename });
  const key = api.workoutDraftKey(session, bench, 1);
  function read(k = key) {
    return api.parseWorkoutDraft(api.readWorkoutStorage(k));
  }
  function write(revision, status, values, k = key, baseline = read(k)?.baseline ?? null) {
    const next = api.editWorkoutDraft(read(k), {
      version: 1, fields: api.entryFields(values, values.duration != null),
      revision, status, baseline, upload: status === "queued" ? values : undefined,
    });
    return api.writeWorkoutStorage(k, JSON.stringify(next));
  }
  const visible = () => JSON.parse(api.queuedWorkoutSnapshot(session));
  const batch = () => api.queuedWorkoutSets(session);
  return { api, storage, window, key, read, write, visible, batch };
}

test("a queued set stays visible during corrections, survives a reload and can be restored exactly", () => {
  const b = browser();
  const partner = b.api.workoutDraftKey(session, other, 1);
  const current = b.api.workoutDraftKey(session, bench, 2);
  b.write("first", "queued", original);
  b.write("partner", "queued", original, partner);
  b.write("typing", "draft", corrected, current);
  const nextDraft = b.storage.get(current);
  const queued = JSON.parse(b.storage.get(b.key));
  assert.equal(b.api.discardWorkoutEdit(b.key, "first"), false);

  for (const status of ["draft", "pending", "error"]) {
    b.write(status, status, corrected);
    assert.deepEqual(b.visible().map(item => item.exerciseName), [bench, other]);
    assert.deepEqual(b.visible()[0].values, original);
    assert.equal(b.batch().length, 1);
    assert.equal(b.batch()[0].key, partner);
  }
  const reload = browser(b.storage);
  assert.equal(reload.read().fields.reps, "9");
  assert.equal(reload.api.discardWorkoutEdit(b.key, "draft"), false);
  assert.equal(reload.api.discardWorkoutEdit(b.key, "error"), true);
  assert.deepEqual(JSON.parse(b.storage.get(b.key)), queued);
  assert.equal(reload.batch().length, 2);
  assert.equal(b.storage.get(current), nextDraft);
});

test("offline corrections replace one upload in logging order and retain its server baseline until confirmed", () => {
  const b = browser();
  const partner = b.api.workoutDraftKey(session, other, 1);
  const baseline = { ...original, repsCompleted: null, duration: 47 };
  const first = { ...baseline, duration: 55 };
  const second = { ...baseline, duration: 62 };
  b.write("first", "queued", first, b.key, baseline);
  b.write("partner", "queued", original, partner);
  b.write("edit", "draft", second);
  b.write("new", "queued", second);

  // A rejected upload can be retried against the value the user chose to replace.
  const remote = { ...baseline, duration: 51 };
  b.write("new", "error", second);
  b.write("retry", "pending", second, b.key, remote);
  b.write("retry", "queued", second);
  assert.deepEqual(b.visible().map(item => item.exerciseName), [bench, other]);
  assert.equal(b.batch().length, 2);
  const [{ draft, values }] = b.batch();
  assert.equal(draft.previousQueued, undefined);
  const form = b.api.workoutSetForm(session, bench, 1, draft, values);
  assert.equal(form.get("duration"), "62");
  assert.deepEqual(JSON.parse(form.get("expectedSet")), remote);
  assert.equal(b.api.acknowledgeSubmittedDraft(b.key, "retry", second), true);
  assert.equal(b.read(), null);
  assert.equal(b.batch().length, 1);
  assert.equal(b.batch()[0].key, partner);
});

test("acknowledging a queued log or its replacement cannot resurrect the original on cancel", () => {
  for (const replacing of [false, true]) {
    const b = browser();
    b.write("first", "queued", original);
    if (replacing) b.write("replacement", "pending", corrected);
    const otherTab = browser(b.storage);
    otherTab.write("latest", "draft", { ...corrected, repsCompleted: 12 });
    const confirmed = replacing ? corrected : original;
    assert.equal(b.api.acknowledgeSubmittedDraft(b.key, replacing ? "replacement" : "first",
      confirmed, replacing ? "first" : undefined), false);
    assert.equal(otherTab.read().fields.reps, "12");
    assert.equal(otherTab.read().baseline.repsCompleted, confirmed.repsCompleted);
    assert.equal(otherTab.api.discardWorkoutEdit(b.key, "latest"), true);
    assert.equal(b.batch().length, 0);
    assert.equal(b.read(), null);
  }
});

test("late confirmation keeps a newer queued revision and rebases it even while another draft is open", () => {
  const b = browser();
  b.write("first", "queued", original);
  b.write("second", "draft", corrected);
  b.write("second", "queued", corrected);
  b.write("third", "draft", { ...corrected, actualRPE: 8 });
  assert.equal(b.api.acknowledgeSubmittedDraft(b.key, "first", original), false);
  assert.equal(b.api.discardWorkoutEdit(b.key, "third"), true);
  assert.equal(b.batch().length, 1);
  assert.equal(b.read().revision, "second");
  assert.equal(b.read().baseline.repsCompleted, 8);
  assert.equal(b.read().upload.repsCompleted, 9);
});

test("an original restored in another tab during a save cannot overwrite the accepted correction", () => {
  const b = browser();
  b.write("first", "queued", original);
  b.write("replacement", "pending", corrected);
  const otherTab = browser(b.storage);
  assert.equal(otherTab.api.discardWorkoutEdit(b.key, "replacement"), true);
  assert.equal(otherTab.batch()[0].draft.revision, "first");
  assert.equal(b.api.acknowledgeSubmittedDraft(b.key, "replacement", corrected, "first"), true);
  assert.equal(otherTab.batch().length, 0);
});

test("a storage failure does not destroy the previously durable offline set", () => {
  const b = browser();
  b.write("first", "queued", original);
  b.window.blocked = true;
  assert.equal(b.write("edit", "draft", corrected), false);
  assert.equal(b.api.isWorkoutStorageDurable(b.key), false);
  assert.equal(b.read().fields.reps, "9");
  assert.equal(b.batch().length, 0);
  assert.equal(browser(b.storage).read().upload.repsCompleted, 8);
  b.window.blocked = false;
  assert.equal(b.api.discardWorkoutEdit(b.key, "edit"), true);
  assert.equal(b.api.isWorkoutStorageDurable(b.key), true);
  assert.equal(b.batch()[0].values.repsCompleted, 8);
});

test("legacy v1 queues remain editable, and correcting a confirmed set keeps its position and metadata", () => {
  const b = browser();
  b.storage.set(b.key, JSON.stringify({
    version: 1, fields: b.api.entryFields(original), baseline: null,
    revision: "old", status: "queued", upload: original,
  }));
  b.write("new", "queued", original, b.api.workoutDraftKey(session, other, 1));
  b.write("edit", "draft", corrected);
  b.write("edited", "queued", corrected);
  const first = { exerciseName: bench, setNumber: 1, ...original, id: "preserve" };
  const second = { exerciseName: other, setNumber: 1, ...original };
  const input = [first, second];
  const result = b.visible().reduce((sets, { exerciseName, setNumber, values }) =>
    b.api.upsertWorkoutSet(sets, { exerciseName, setNumber, ...values }), input);
  assert.deepEqual(b.visible().map(item => item.exerciseName), [bench, other]);
  assert.equal(result.length, 2);
  assert.equal(result[0].id, "preserve");
  assert.equal(result[0].repsCompleted, 9);
  assert.equal(result[1].exerciseName, other);
  assert.equal(first.repsCompleted, 8);
});
