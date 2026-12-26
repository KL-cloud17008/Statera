import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import vm from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const clone = (value) => JSON.parse(JSON.stringify(value));
const saved = { weightUsed: 42.5, repsCompleted: 10, actualRPE: 7, notes: null };
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

// Execute the actual client components with a small deterministic hook host.
// We call their rendered event handlers, inspect their next render, and replace
// only platform dependencies. No DOM/Android behavior is claimed by this suite.
function fixture(sharedStorage = new Map()) {
  let active, hookIndex = 0;
  const modules = new Map();
  const env = { now: 1_800_000_000_000, blockStorage: false, requests: [], navigation: [], notices: [], vibrations: [], focus: [], intervals: new Set(), storage: sharedStorage };
  const window = new EventTarget();
  Object.assign(window, {
    localStorage: {
      get length() { return sharedStorage.size; }, key: (index) => [...sharedStorage.keys()][index] ?? null,
      getItem: (key) => sharedStorage.get(key) ?? null,
      setItem: (key, value) => { if (env.blockStorage) throw new Error("Storage blocked"); sharedStorage.set(key, value); },
      removeItem: (key) => { if (env.blockStorage) throw new Error("Storage blocked"); sharedStorage.delete(key); },
    },
    confirm: () => true,
    setInterval: (fn) => { env.intervals.add(fn); return fn; }, clearInterval: (fn) => env.intervals.delete(fn),
    setTimeout: (fn) => { fn(); return fn; }, clearTimeout: () => {},
  });
  const document = new EventTarget(); document.visibilityState = "visible";
  env.window = window; env.document = document;
  class ClockDate extends Date { constructor(...args) { super(...(args.length ? args : [env.now])); } static now() { return env.now; } }
  env.actions = {
    logSet: async (form) => { env.requests.push(Object.fromEntries(form)); return { savedSet: saved }; },
    saveCompletedWorkoutSet: async (form) => { env.requests.push({ history: true, ...Object.fromEntries(form) }); return { savedSet: saved }; },
    deleteCompletedWorkoutSet: async (form) => { env.requests.push({ removeHistory: true, ...Object.fromEntries(form) }); return {}; },
    updateCompletedWorkoutDate: async (form) => { env.requests.push({ dateHistory: true, ...Object.fromEntries(form) }); return { trainingDate: form.get("trainingDate") }; },
    startWorkoutSession: async (planId) => { env.requests.push({ planId }); return { sessionId: "session" }; },
    completeSession: async (sessionId) => { env.requests.push({ complete: sessionId }); return {}; },
    discardWorkoutSession: async (sessionId) => { env.requests.push({ discard: sessionId }); return {}; },
    updateOpenSessionFlexibility: async (form) => { env.requests.push({ flex: true, ...Object.fromEntries(form) }); return {}; },
  };
  const hooks = {
    useState: (initial) => { const index = hookIndex++; const host = active; if (!(index in host.slots)) host.slots[index] = typeof initial === "function" ? initial() : initial; return [host.slots[index], (value) => { host.slots[index] = typeof value === "function" ? value(host.slots[index]) : value; }]; },
    useRef: (value) => { const index = hookIndex++; return active.slots[index] ??= { current: value }; },
    useSyncExternalStore: (_subscribe, snapshot) => { hookIndex++; return snapshot(); },
    useMemo: (calculate) => { hookIndex++; return calculate(); },
    useEffect: (effect, deps) => {
      const index = hookIndex++, host = active, previous = host.slots[index];
      if (!previous || !deps || deps.some((value, i) => !Object.is(value, previous.deps[i]))) {
        host.effects.push(() => { previous?.cleanup?.(); host.slots[index] = { deps, cleanup: effect() }; });
      }
    },
    useTransition: () => {
      const [pending, setPending] = hooks.useState(false);
      return [pending, (operation) => { setPending(true); Promise.resolve(operation()).finally(() => setPending(false)); }];
    },
  };
  const jsx = (type, props, key) => {
    if (props?.ref) props.ref.current = { focus: () => env.focus.push(props["aria-label"]), scrollIntoView: () => {} };
    return { type, key, props: props ?? {} };
  };
  const ui = new Proxy({}, { get: (_target, name) => name });
  function load(path) {
    let filename = resolve(path);
    if (!existsSync(filename)) filename += existsSync(filename + ".tsx") ? ".tsx" : ".ts";
    if (modules.has(filename)) return modules.get(filename).exports;
    const compiledModule = { exports: {} }; modules.set(filename, compiledModule);
    const output = ts.transpileModule(readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX }, fileName: filename }).outputText;
    vm.runInNewContext(output, {
      module: compiledModule, exports: compiledModule.exports, Date: ClockDate, FormData, Event, Error, Number, Map, Set, JSON, window, document,
      navigator: { get onLine() { return env.online !== false; }, vibrate: (pattern) => env.vibrations.push(pattern) }, crypto: { randomUUID },
      require: (name) => {
        if (name === "react") return hooks;
        if (name === "react/jsx-runtime") return { jsx, jsxs: jsx, Fragment: "Fragment" };
        if (name === "next/navigation") return { useRouter: () => ({ push: (path) => env.navigation.push(path), refresh: () => env.navigation.push("refresh") }) };
        if (name === "next/link") return { default: "Link" };
        if (name === "sonner") return { toast: { error: (message) => env.notices.push(message), success: (message) => env.notices.push(message) } };
        if (name === "lucide-react" || name.startsWith("@/components/ui/")) return ui;
        if (name === "@/actions/workout") return env.actions;
        if (name === "@/actions/mobility" || name === "@/components/settings/AppSettingsProvider") return {};
        if (name === "@/lib/utils") return { cn: (...parts) => parts.filter(Boolean).join(" ") };
        if (name.startsWith("@/")) return load(name.replace("@/", "src/"));
        if (name.startsWith(".")) return load(resolve(dirname(filename), name));
        return require(name);
      },
    }, { filename });
    return compiledModule.exports;
  }
  env.load = load;
  env.lib = load("src/lib/workout-entry-state.ts");
  env.offline = load("src/lib/offline-workout.ts");
  env.mount = (name, props) => {
    const Component = typeof name === "function" ? name : load(`src/components/workout/${name}.tsx`)[name];
    const host = { slots: [], effects: [], props };
    host.render = (nextProps) => {
      if (nextProps) host.props = { ...host.props, ...nextProps };
      active = host; hookIndex = 0; host.tree = Component(host.props);
      host.effects.splice(0).forEach((effect) => effect()); return host;
    };
    host.nodes = (type) => nodes(host.tree).filter((node) => typeof type === "function" ? type(node) : node.type === type || node.type?.name === type);
    host.button = (label) => { const button = host.nodes((node) => ["Button", "button"].includes(node.type) && (text(node) === label || node.props["aria-label"] === label))[0]; assert.ok(button, `Missing button: ${label}`); return button; };
    host.input = (field) => { const input = host.nodes("Input").find((node) => node.props["aria-label"]?.endsWith(field)); assert.ok(input, `Missing input: ${field}`); return input; };
    host.change = (field, value) => { host.input(field).props.onChange({ target: { value } }); return host.render(); };
    host.submit = () => host.nodes("form")[0].props.onSubmit({ preventDefault() {} });
    host.unmount = () => host.slots.forEach((slot) => slot?.cleanup?.());
    return host.render();
  };
  return env;
}

function nodes(node) {
  if (Array.isArray(node)) return node.flatMap(nodes);
  if (!node || typeof node !== "object") return [];
  return [node, ...nodes(node.props?.children)];
}
function text(node) {
  if (Array.isArray(node)) return node.map(text).join("");
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node !== "object") return String(node);
  return text(node.props?.children);
}
function entryProps(overrides = {}) {
  return { sessionId: "session", planExerciseId: "row", exerciseName: "Machine Row", setNumber: 1, isFinisher: false, logged: null, previous: { weightUsed: 40, repsCompleted: 10 }, onSaved() {}, ...overrides };
}
function loggerProps(overrides = {}) {
  return { sessionId: "session", sessionName: "Upper A", exercises: [
    { id: "row", exerciseName: "Machine Row", sets: 2, reps: "8–12", exerciseType: "STANDARD", restSeconds: 90, targetRPE: "6–7" },
    { id: "curl", exerciseName: "Cable Curl", sets: 1, reps: "10–15", exerciseType: "STANDARD", restSeconds: 60 },
  ], existingSets: [], previousSets: [], startTime: new Date(1_800_000_000_000).toISOString(), trainingDate: "2027-01-15", isStale: false, ...overrides };
}

test("keyboard resize reveals the active row minimally and restores position unless the user scrolls", () => {
  const env = fixture();
  const { window, document } = env;
  const viewport = Object.assign(new EventTarget(), { height: 800, offsetTop: 0 });
  const attrs = new Set();
  const form = Object.assign(new EventTarget(), {
    querySelector: selector => selector === ".exercise-selector" ? null : document.activeElement,
    contains: node => node === document.activeElement,
    hasAttribute: name => attrs.has(name),
    toggleAttribute: (name, enabled) => enabled ? attrs.add(name) : attrs.delete(name),
    closest: () => null,
  });
  Object.assign(window, {
    visualViewport: viewport, innerHeight: 800, innerWidth: 360, scrollY: 50,
    scrollBy: ({ top }) => { window.scrollY += top; },
    scrollTo: ({ top }) => { window.scrollY = top; },
  });
  document.querySelector = () => null;
  document.activeElement = {
    getBoundingClientRect: () => ({ top: 420 - window.scrollY, bottom: 490 - window.scrollY }),
  };
  const { useEntryViewport } = env.load("src/components/workout/entry-viewport.ts");
  const host = env.mount(useEntryViewport, { current: form });
  const resize = height => { viewport.height = height; viewport.dispatchEvent(new Event("resize")); };
  form.dispatchEvent(new Event("focusin"));
  assert.equal(window.scrollY, 50);
  resize(340);
  assert.equal(attrs.has("data-keyboard"), true);
  assert.equal(window.scrollY, 158);
  resize(340);
  assert.equal(window.scrollY, 158);
  resize(800);
  assert.equal(attrs.has("data-keyboard"), false);
  assert.equal(window.scrollY, 50);
  form.dispatchEvent(new Event("focusin"));
  resize(340);
  window.dispatchEvent(new Event("touchmove"));
  window.scrollY = 205;
  resize(800);
  assert.equal(window.scrollY, 205);
  host.unmount();
});

test("Resume and View render direct links without invoking the start action", () => {
  const env = fixture();
  const resume = env.mount("WorkoutSessionActionButton", { planId: "plan", status: "resume" });
  assert.equal(resume.nodes("Link")[0].props.href, "/workout");
  assert.equal(text(resume.tree), "Resume session");
  assert.equal(resume.nodes("Button")[0].props.onClick, undefined);
  const view = env.mount("WorkoutSessionActionButton", { planId: "plan", status: "view" });
  assert.equal(view.nodes("Link")[0].props.href, "/workout/history");
  const specific = env.mount("WorkoutSessionActionButton", { planId: "plan", status: "view", sessionId: "saved-upper-a" });
  assert.equal(specific.nodes("Link")[0].props.href, "/workout/history/saved-upper-a");
  assert.deepEqual(env.requests, []);
});

test("history set entry uses the explicit correction action and retains interrupted drafts", async () => {
  const env = fixture(); let calls = 0;
  env.actions.saveCompletedWorkoutSet = async (form) => {
    env.requests.push({ history: true, ...Object.fromEntries(form) });
    if (++calls === 1) throw new Error("Connection interrupted");
    return { savedSet: saved };
  };
  const host = env.mount("SetInput", { ...entryProps(), saveMode: "history", showPrevious: false });
  host.change("weight", "42.5").change("reps", "10").change("RPE", "7");
  host.submit(); await flush(); host.render();
  assert.match(text(host.tree), /Connection interrupted/);
  assert.equal(host.input("weight").props.value, "42.5");
  host.submit(); await flush(); host.render();
  assert.equal(env.requests.length, 2);
  assert.ok(env.requests.every((request) => request.history));
  assert.equal(env.requests[0].expectedSet, "null");
  assert.equal(env.lib.readWorkoutStorage(env.lib.workoutDraftKey("session", "Machine Row", 1)), null);
});

test("Friday triceps preserves offline entries and history for current and older variations", async () => {
  const bar = "Straight-bar cable pressdown";
  const rope = "Rope cable pressdown";
  const overhead = "Straight-bar overhead cable extension";
  for (const [exerciseName, variation, options] of [
    ["Triceps Pressdown", rope, [bar, rope]],
    ["Triceps Pressdown or Overhead Extension", overhead, [bar, rope, overhead]],
  ]) {
    const env = fixture();
    env.online = false;
    const props = entryProps({ exerciseName, offlineLogging: true });
    const host = env.mount("SetInput", props);
    assert.deepEqual(host.nodes("option").slice(1).map(option => text(option)), options);
    host.nodes("select")[0].props.onChange({ target: { value: variation } });
    host.render();
    assert.equal(host.button("Save set 1").props.disabled, true);
    host.change("weight", "17.5").change("reps", "12");
    host.button("Add note").props.onClick();
    host.render().change("notes", "Kept elbows steady");
    host.submit();
    await flush();

    const [queued] = env.lib.queuedWorkoutSets("session");
    assert.equal(queued.values.notes, `${variation}\nKept elbows steady`);
    assert.equal(env.lib.workoutSetForm("session", exerciseName, 1, queued.draft, queued.values).get("notes"), queued.values.notes);
    const history = fixture().mount("SetInput", { ...props, saveMode: "history", logged: { ...queued.values, setNumber: 1 } });
    assert.equal(history.nodes("select")[0].props.value, variation);
    assert.equal(history.input("notes").props.value, "Kept elbows steady");
  }
});

test("a continuous kettlebell flow queues one duration and reopens without extra set targets", async () => {
  const env = fixture();
  env.online = false;
  const exerciseName = "Kettlebell Halo → Uppercut → Pullover";
  const props = entryProps({ exerciseName, timed: true, offlineLogging: true });
  const editor = env.mount("SetInput", props);
  editor.change("weight", "6").change("duration", "115");
  assert.equal(editor.nodes("Input").some((input) => input.props["aria-label"]?.endsWith("reps")), false);
  assert.equal(editor.button("Save flow").props.disabled, false);
  editor.submit();
  await flush();

  const [queued] = env.lib.queuedWorkoutSets("session");
  assert.equal(env.lib.queuedWorkoutSets("session").length, 1);
  assert.equal(queued.values.duration, 115);
  assert.equal(queued.values.repsCompleted, null);
  const { exercises } = loggerProps();
  const plan = [{ ...exercises[0], exerciseName, sets: 1, reps: "Self-paced flow", exerciseType: "TIMED", restSeconds: 0 }];
  const reopened = env.mount("SessionLogger", loggerProps({ exercises: plan, offlineLogging: true, offlineMode: true }));
  assert.equal(reopened.nodes("SetInput")[0].props.timed, true);
  assert.match(text(reopened.tree), /Continuous flow/);
  assert.doesNotMatch(text(reopened.tree), /Set 1 \/ 1/);

  const history = fixture().mount("WorkoutHistoryEditor", loggerProps({
    exercises: plan,
    existingSets: [{ ...queued.values, exerciseName, setNumber: 1, isAMRAP: false }],
  }));
  assert.equal(history.nodes("SetInput")[0].props.logged.duration, 115);
  assert.doesNotMatch(text(history.tree), /Add set/);
});

test("history editor exposes missing sets, additional exercises and saved-set removal without starting a session", async () => {
  const env = fixture(), props = loggerProps();
  const host = env.mount("WorkoutHistoryEditor", props);
  host.nodes("WorkoutHistoryDateEditor")[0].props.onPendingChange(true); host.render();
  assert.equal(host.nodes("SetInput")[0].props.disabled, true, "date saving blocks competing set edits");
  host.nodes("WorkoutHistoryDateEditor")[0].props.onPendingChange(false); host.render();
  let editor = host.nodes("SetInput")[0];
  assert.equal(editor.props.saveMode, "history");
  assert.equal(editor.props.logged, null);
  assert.equal(editor.props.prefill, undefined, "missed performances are not fabricated from previous sessions");
  editor.props.onSaved("", saved); host.render();
  assert.equal(host.nodes("SetInput")[0].props.setNumber, 2);
  host.button("Add set").props.onClick(); host.render();
  assert.equal(host.nodes("SetInput")[0].props.setNumber, 3);
  host.change("Additional exercise name", "Standing curl");
  host.nodes("form")[0].props.onSubmit({ preventDefault() {} }); host.render();
  editor = host.nodes("SetInput")[0];
  assert.equal(editor.props.exerciseName, "Standing curl");
  editor.props.onSaved("", saved); host.render();
  host.nodes("ExerciseSelector")[0].props.onSelect(host.nodes("ExerciseSelector")[0].props.exercises.length - 1); host.render();
  env.window.confirm = () => false;
  await host.button("Remove saved set").props.onClick(); await flush(); host.render();
  assert.equal(env.requests.length, 0);
  env.window.confirm = () => true;
  host.button("Remove saved set").props.onClick(); await flush(); host.render();
  assert.equal(env.requests.length, 1);
  assert.equal(env.requests[0].removeHistory, true);
  assert.equal(env.requests[0].exerciseName, "Standing curl");
  assert.equal(host.nodes("SetInput")[0].props.logged, null);
});

test("history date drafts recover after interruption and retries do not disturb set drafts", async () => {
  const env = fixture(), first = deferred(), pending = [];
  const setKey = env.lib.workoutDraftKey("session", "Machine Row", 1);
  env.lib.writeWorkoutStorage(setKey, JSON.stringify({ version: 1, fields: { weight: "42.5", reps: "12", rpe: "7", notes: "" }, baseline: null, revision: "set", status: "draft" }));
  const originalSetDraft = env.lib.readWorkoutStorage(setKey);
  const props = { sessionId: "session", trainingDate: "2026-11-02", maxDate: "2026-11-02", onPendingChange: value => pending.push(value) };
  env.actions.updateCompletedWorkoutDate = async form => { env.requests.push(Object.fromEntries(form)); return first.promise; };
  const host = env.mount("WorkoutHistoryDateEditor", props).change("Training date", "2026-11-01");
  assert.equal(env.requests.length, 0, "changing the date does not save automatically");
  host.submit(); host.submit(); host.render();
  assert.equal(env.requests.length, 1);
  assert.equal(host.button("Saving…").props.disabled, true);
  first.reject(new Error("Connection interrupted")); await flush(); host.render();
  assert.match(text(host.tree), /Connection interrupted/);
  assert.equal(host.input("Training date").props.value, "2026-11-01");
  host.unmount();
  const recovered = fixture(env.storage);
  const retry = recovered.mount("WorkoutHistoryDateEditor", props);
  assert.equal(retry.input("Training date").props.value, "2026-11-01");
  await retry.submit(); retry.render();
  assert.equal(recovered.requests[0].expectedTrainingDate, "2026-11-02");
  assert.match(text(retry.tree), /Training date saved/);
  assert.equal(retry.button("Save date").props.disabled, true);
  assert.deepEqual(recovered.navigation, ["refresh"]);
  assert.equal(recovered.lib.readWorkoutStorage(setKey), originalSetDraft);
  assert.equal(recovered.lib.sessionDraftSnapshot("session"), JSON.stringify([setKey]));
  assert.deepEqual(pending, [true, false, true, false]);
});

test("history date conflicts keep the selection until saved values are accepted or explicitly replaced", async () => {
  for (const replace of [false, true]) {
    const env = fixture(); let calls = 0;
    env.actions.updateCompletedWorkoutDate = async form => {
      env.requests.push(Object.fromEntries(form));
      return ++calls === 1 ? { error: "Date changed elsewhere", conflict: true, trainingDate: "2026-10-31" } : { trainingDate: form.get("trainingDate") };
    };
    const host = env.mount("WorkoutHistoryDateEditor", { sessionId: "session", trainingDate: "2026-11-02", maxDate: "2026-11-02" }).change("Training date", "2026-11-01");
    await host.submit(); host.render();
    assert.equal(host.input("Training date").props.value, "2026-11-01");
    assert.match(text(host.tree), /Saved date: 2026-10-31/);
    assert.ok(host.button("Save my date"));
    if (replace) {
      await host.submit(); host.render();
      assert.equal(env.requests[1].expectedTrainingDate, "2026-10-31");
      assert.equal(env.requests[1].trainingDate, "2026-11-01");
    } else {
      host.button("Use saved date").props.onClick(); host.render();
      assert.equal(host.input("Training date").props.value, "2026-10-31");
      assert.equal(env.requests.length, 1);
      assert.deepEqual(env.navigation, ["refresh"]);
    }
  }
});

test("date acknowledgments retain a newer cross-tab selection with the confirmed baseline", async () => {
  const env = fixture(), response = deferred();
  env.actions.updateCompletedWorkoutDate = async () => response.promise;
  const props = { sessionId: "session", trainingDate: "2026-11-02", maxDate: "2026-11-02" };
  const first = env.mount("WorkoutHistoryDateEditor", props).change("Training date", "2026-11-01");
  first.submit();
  const second = env.mount("WorkoutHistoryDateEditor", props).change("Training date", "2026-10-31");
  response.resolve({ trainingDate: "2026-11-01" }); await flush(); first.render(); second.render();
  assert.equal(first.input("Training date").props.value, "2026-10-31");
  assert.match(text(first.tree), /newer selection is still unsaved/);
  env.actions.updateCompletedWorkoutDate = async form => { env.requests.push(Object.fromEntries(form)); return { trainingDate: form.get("trainingDate") }; };
  await second.submit(); second.render();
  assert.equal(env.requests[0].expectedTrainingDate, "2026-11-01");
  assert.equal(env.requests[0].trainingDate, "2026-10-31");
});

test("the date control discloses storage failures and respects a competing save", async () => {
  const env = fixture(); env.blockStorage = true;
  const host = env.mount("WorkoutHistoryDateEditor", { sessionId: "session", trainingDate: "2026-11-02", maxDate: "2026-11-02" }).change("Training date", "2026-11-01");
  assert.match(text(host.tree), /cannot survive a page refresh/);
  host.render({ disabled: true });
  await host.submit();
  assert.equal(env.requests.length, 0);
  assert.equal(host.button("Save date").props.disabled, true);
  host.render({ disabled: false });
  await host.submit(); host.render();
  assert.equal(host.input("Training date").props.value, "2026-11-01");
  assert.match(text(host.tree), /Training date saved/);
});

test("a removed historical set can be accepted from another tab without reviving stale saved values", async () => {
  const env = fixture(); let missing = false;
  env.actions.saveCompletedWorkoutSet = async () => ({ error: "Removed elsewhere", conflict: true, savedSet: null });
  const host = env.mount("SetInput", { ...entryProps(), logged: { setNumber: 1, ...saved }, saveMode: "history", onMissing: () => { missing = true; } });
  host.change("reps", "12"); host.submit(); await flush(); host.render();
  host.button("Use saved set").props.onClick(); host.render();
  assert.equal(missing, true);
  assert.equal(env.lib.readWorkoutStorage(env.lib.workoutDraftKey("session", "Machine Row", 1)), null);
});

test("Start guards double taps, resets after interruption, and navigates after retry", async () => {
  const env = fixture(), first = deferred(); let calls = 0;
  env.actions.startWorkoutSession = async () => { calls++; return calls === 1 ? first.promise : { sessionId: "session" }; };
  const host = env.mount("WorkoutSessionActionButton", { planId: "plan", status: "start" });
  const click = host.button("Start session").props.onClick;
  click(); click(); host.render();
  assert.equal(calls, 1); assert.equal(host.button("Starting...").props.disabled, true);
  first.reject(new Error("Network interrupted")); await flush(); host.render();
  assert.equal(host.button("Start session").props.disabled, false);
  assert.match(env.notices[0], /interrupted/);
  host.button("Start session").props.onClick(); await flush();
  assert.equal(calls, 2); assert.deepEqual(env.navigation, ["/workout", "refresh"]);
});

test("entry drafts survive field edits, set/exercise switches and a fresh page instance; typing does not save", () => {
  const env = fixture();
  const first = env.mount("SetInput", entryProps()).change("weight", "42.5").change("reps", "11").change("RPE", "7");
  assert.equal(first.input("weight").props.value, "42.5");
  assert.equal(first.input("weight").props.onBlur, undefined);
  first.unmount();
  const second = env.mount("SetInput", entryProps({ setNumber: 2 }));
  assert.equal(second.input("weight").props.value, "");
  const other = env.mount("SetInput", entryProps({ exerciseName: "Cable Curl" }));
  assert.equal(other.input("reps").props.value, "");
  const refreshed = fixture(env.storage).mount("SetInput", entryProps());
  assert.equal(refreshed.input("weight").props.value, "42.5");
  assert.equal(refreshed.input("reps").props.value, "11");
  assert.equal(refreshed.input("RPE").props.value, "7");
  assert.deepEqual(env.requests, []);
});

test("previous performance includes the available RPE at the point of entry", () => {
  const env = fixture();
  const host = env.mount("SetInput", entryProps({ previous: { weightUsed: 35, repsCompleted: 10, actualRPE: 6 } }));
  assert.match(text(host.tree), /Previous: 35 kg × 10 · RPE 6/);
});

test("explicit save sends the exact saved baseline, guards double submit, retains failed data and retries", async () => {
  const env = fixture(), request = deferred(), acknowledged = [];
  let calls = 0;
  env.actions.logSet = async (form) => { env.requests.push(Object.fromEntries(form)); return ++calls === 1 ? request.promise : { savedSet: saved }; };
  const host = env.mount("SetInput", entryProps({ logged: { ...saved, weightUsed: 40.125 }, onSaved: (...args) => acknowledged.push(args) }));
  host.change("weight", "42.5"); host.submit(); host.submit(); host.render();
  assert.equal(calls, 1); assert.equal(host.button("Saving…").props.disabled, true);
  assert.equal(JSON.parse(env.requests[0].expectedSet).weightUsed, 40.125);
  request.reject(new Error("Network disconnected")); await flush(); host.render();
  assert.equal(host.input("weight").props.value, "42.5");
  assert.match(text(host.tree), /Network disconnected/);
  const refreshed = fixture(env.storage).mount("SetInput", entryProps({ logged: { ...saved, weightUsed: 40.125 } }));
  assert.equal(refreshed.input("weight").props.value, "42.5");
  host.submit(); await flush(); host.render({ logged: saved });
  assert.equal(calls, 2); assert.equal(env.lib.sessionDraftSnapshot("session"), "[]");
  assert.equal(acknowledged.length, 1); assert.equal(host.button("Saved").props.disabled, true);
});

test("refresh during an unconfirmed request preserves a retryable draft", () => {
  const env = fixture(); env.actions.logSet = () => new Promise(() => {});
  const host = env.mount("SetInput", entryProps()).change("reps", "10"); host.submit(); host.unmount();
  const refreshed = fixture(env.storage).mount("SetInput", entryProps());
  assert.match(text(refreshed.tree), /Save unconfirmed/);
  assert.equal(refreshed.button("Retry save").props.disabled, false);
  assert.equal(refreshed.input("reps").props.value, "10");
});

test("save acknowledgments retain newer cross-tab drafts and rebase them on the actual result", async () => {
  const env = fixture(), request = deferred(), acknowledged = [];
  env.actions.logSet = async () => request.promise;
  const host = env.mount("SetInput", entryProps({ onSaved: (...args) => acknowledged.push(args) })).change("weight", "42.5").change("reps", "10");
  host.submit();
  const key = env.lib.workoutDraftKey("session", "Machine Row", 1);
  const pending = env.lib.parseWorkoutDraft(env.lib.readWorkoutStorage(key));
  env.lib.writeWorkoutStorage(key, JSON.stringify({ ...pending, revision: "other-tab", status: "draft", fields: { ...pending.fields, reps: "12" } }));
  request.resolve({ savedSet: saved }); await flush(); host.render({ logged: saved });
  assert.equal(host.input("reps").props.value, "12");
  assert.deepEqual(clone(env.lib.parseWorkoutDraft(env.lib.readWorkoutStorage(key)).baseline), saved);
  assert.equal(acknowledged.length, 1); assert.equal(acknowledged[0][2], false, "Newer draft keeps the current editor");
  let nextBaseline;
  env.actions.logSet = async (form) => { nextBaseline = JSON.parse(form.get("expectedSet")); return { savedSet: { ...saved, repsCompleted: 12 } }; };
  host.submit(); await flush();
  assert.deepEqual(nextBaseline, saved); assert.equal(env.lib.sessionDraftSnapshot("session"), "[]");
});

test("a conflict preserves the draft until explicit replacement uses the server's current baseline", async () => {
  const env = fixture(); const remote = { ...saved, repsCompleted: 9 }; let calls = 0;
  env.actions.logSet = async (form) => { env.requests.push(Object.fromEntries(form)); return ++calls === 1 ? { error: "Saved elsewhere", conflict: true, savedSet: remote } : { savedSet: saved }; };
  const host = env.mount("SetInput", entryProps({ logged: { ...saved, weightUsed: 40 } })).change("weight", "42.5");
  host.submit(); await flush(); host.render();
  assert.equal(host.input("weight").props.value, "42.5"); assert.match(text(host.tree), /Your draft is preserved/);
  host.button("Replace saved set with my draft").props.onClick(); await flush();
  assert.deepEqual(JSON.parse(env.requests[1].expectedSet), remote); assert.equal(env.lib.sessionDraftSnapshot("session"), "[]");
});

test("storage failure is disclosed and failed removal does not resurrect a discarded draft", () => {
  const env = fixture(); const host = env.mount("SetInput", entryProps()).change("reps", "10");
  env.blockStorage = true; host.change("reps", "11");
  assert.match(text(host.tree), /storage is unavailable/);
  host.button("Discard draft").props.onClick(); host.render();
  assert.equal(host.input("reps").props.value, ""); assert.equal(env.lib.sessionDraftSnapshot("session"), "[]");
});

test("client entry validation accepts decimals and rejects invalid ranges, exponent text, RPE-only and long notes", () => {
  const env = fixture(); const fields = { weight: "0", reps: "1000", rpe: "1", notes: "" };
  assert.equal(env.lib.parseEntry(fields).values.repsCompleted, 1000);
  assert.equal(env.lib.parseEntry({ ...fields, weight: ".125" }).values.weightUsed, 0.125);
  for (const change of [{ weight: "1500.1" }, { weight: "0x10" }, { weight: "1e2" }, { reps: "1.5" }, { reps: "1001" }, { rpe: "0" }, { rpe: "7.5" }, { notes: "x".repeat(241) }, { weight: "", reps: "", rpe: "7" }]) {
    assert.ok(env.lib.parseEntry({ ...fields, ...change }).error, JSON.stringify(change));
  }
});

test("the current-set editor advances after success, shows the last saved load, and restores draft selection", () => {
  const env = fixture(), host = env.mount("SessionLogger", loggerProps());
  let editor = host.nodes("SetInput")[0];
  assert.equal(editor.props.exerciseName, "Machine Row"); assert.equal(editor.props.setNumber, 1);
  const firstKey = editor.key;
  editor.props.onSaved("Machine Row:1", saved); host.render(); editor = host.nodes("SetInput")[0];
  assert.equal(editor.props.setNumber, 2); assert.equal(editor.key, firstKey, "keep the entry form mounted"); assert.equal(editor.props.prefill.weightUsed, 42.5);
  assert.equal(editor.props.shouldAdvance, undefined, "do not reopen the keyboard");
  assert.equal(env.lib.parseRestState(env.lib.readWorkoutStorage(env.lib.restStorageKey("session"))).deadline, env.now + 90_000);
  const draftKey = env.lib.workoutDraftKey("session", "Cable Curl", 1);
  env.lib.writeWorkoutStorage(draftKey, JSON.stringify({ version: 1, fields: { weight: "10", reps: "", rpe: "", notes: "" }, baseline: null, revision: "draft", status: "draft" }));
  const reopened = env.mount("SessionLogger", loggerProps({ existingSets: [{ exerciseName: "Machine Row", setNumber: 1, ...saved }] }));
  assert.equal(reopened.nodes("SetInput")[0].props.exerciseName, "Cable Curl");
  assert.equal(reopened.button("Finish session").props.disabled, true);
});

function editLastSet(logger) {
  const trigger = logger.nodes("button").find((node) => text(node).includes("Edit last set"));
  assert.ok(trigger && !trigger.props.disabled);
  trigger.props.onClick();
  logger.render();
  return logger.nodes("SetInput").find(({ props }) => props.onCancelEdit);
}

test("edit last set corrects one row, keeps the next draft and timer, then returns to the same set", async () => {
  const env = fixture();
  const host = env.mount("SessionLogger", loggerProps());
  const first = host.nodes("SetInput")[0];
  assert.equal(host.nodes("button").some((node) => text(node).includes("Edit last")), false);
  first.props.onSaved("Machine Row:1", saved);
  host.render();
  const rest = env.lib.readWorkoutStorage(env.lib.restStorageKey("session"));
  const second = host.nodes("SetInput")[0];
  const entry = env.mount("SetInput", second.props).change("weight", "50").change("reps", "8");
  const draftKey = env.lib.workoutDraftKey("session", "Machine Row", 2);
  const untouched = env.storage.get(draftKey);
  env.now += 15_000;
  const edit = editLastSet(host);
  assert.equal(edit.props.setNumber, 1);
  assert.equal(host.nodes("SetInput")[0].props.disabled, true);
  const modal = env.mount("SetInput", edit.props);
  assert.equal(modal.input("reps").props.value, "10");
  assert.equal(modal.button("Save changes").props.disabled, true);
  modal.button("Add note").props.onClick();
  modal.render().change("reps", "11").change("RPE", "8").change("notes", "Full range");
  const corrected = { ...saved, repsCompleted: 11, actualRPE: 8, notes: "Full range" };
  env.actions.logSet = async form => {
    env.requests.push(Object.fromEntries(form));
    return { savedSet: corrected };
  };
  modal.submit(); modal.submit(); await flush(); host.render();
  assert.equal(env.requests.length, 1);
  assert.equal(env.requests[0].setNumber, "1");
  assert.deepEqual(JSON.parse(env.requests[0].expectedSet), saved);
  assert.equal(env.requests[0].repsCompleted, "11");
  assert.equal(host.nodes("Dialog").length, 0);
  assert.equal(host.nodes("SetInput")[0].key, second.key);
  assert.equal(host.nodes("SetInput")[0].props.prefill.repsCompleted, 11);
  entry.render(host.nodes("SetInput")[0].props);
  assert.equal(entry.input("weight").props.value, "50");
  assert.equal(entry.input("reps").props.value, "8");
  assert.equal(env.storage.get(draftKey), untouched);
  assert.equal(env.lib.readWorkoutStorage(env.lib.restStorageKey("session")), rest);
  assert.match(text(host.tree), /1\/3 sets synced/);
  assert.equal(host.nodes("ExerciseCard")[0].props.loggedSets.length, 1);
});

test("an older superset correction leaves the last performed exercise and live target intact", async () => {
  const env = fixture();
  const [a,b] = loggerProps().exercises.map(ex => ({ ...ex, sets: 3, supersetGroup: "A" }));
  const existingSets = [a,b].map(ex => ({ exerciseName: ex.exerciseName, setNumber: 1, ...saved }));
  const host = env.mount("SessionLogger", loggerProps({ exercises: [a,b], existingSets }));
  const current = host.nodes("SetInput")[0];
  assert.equal(current.props.exerciseName, a.exerciseName);
  assert.equal(current.props.setNumber, 2);
  const rows = env.mount("SetRows", host.nodes("SetRows")[0].props);
  const row = rows.nodes("SetRow").find(node => node.props.number === 1);
  assert.equal(row.props.exerciseName, a.exerciseName);
  assert.equal(row.props.saved.weightUsed, saved.weightUsed);
  const open = env.mount(row.type, row.props).nodes("button")[0];
  assert.match(open.props["aria-label"], /^Edit Machine Row, Set 1/);
  assert.equal(open.props["aria-haspopup"], "dialog");
  open.props.onClick(); host.render();
  const edit = host.nodes("SetInput")[1];
  edit.props.onSaved("", { ...saved, weightUsed: 52 });
  host.render();
  assert.equal(host.nodes("SetInput")[0].key, current.key);
  assert.equal(host.nodes("SetInput")[0].props.exerciseName, a.exerciseName);
  assert.equal(host.nodes("SetInput")[0].props.setNumber, 2);
  assert.equal(env.lib.readWorkoutStorage(env.lib.restStorageKey("session")), null);
  assert.equal(editLastSet(host).props.exerciseName, b.exerciseName);
  const modal = env.mount("SetInput", host.nodes("SetInput")[1].props).change("weight", "0");
  modal.button("Cancel").props.onClick();
  host.render();
  assert.equal(host.nodes("SetInput").length, 1);
  assert.equal(env.lib.sessionDraftSnapshot("session"), "[]");
  assert.equal(host.nodes("ExerciseCard")[1].props.loggedSets[0].weightUsed, 42.5);
});

test("queued correction can be canceled, reopened, changed and synced once without resetting rest", async () => {
  const env = fixture();
  env.online = false;
  const host = env.mount("SessionLogger", loggerProps({ offlineLogging: true }));
  const entry = env.mount("SetInput", host.nodes("SetInput")[0].props).change("reps", "10");
  entry.submit(); await flush(); host.render();
  const rest = env.lib.readWorkoutStorage(env.lib.restStorageKey("session"));
  const original = env.lib.queuedWorkoutSnapshot("session");
  const modal = env.mount("SetInput", editLastSet(host).props);
  assert.equal(modal.nodes("fieldset")[0].props.disabled, false);
  modal.change("reps", "13"); host.render();
  assert.equal(env.lib.queuedWorkoutSets("session").length, 0);
  assert.equal(host.nodes("ExerciseCard")[0].props.loggedSets[0].repsCompleted, 10);
  modal.button("Cancel").props.onClick(); host.render();
  assert.deepEqual(JSON.parse(env.lib.queuedWorkoutSnapshot("session")), JSON.parse(original));
  env.now += 12_000;
  const retry = env.mount("SetInput", editLastSet(host).props).change("reps", "9");
  retry.submit(); await flush(); host.render();
  assert.equal(host.nodes("SetInput")[0].props.setNumber, 2);
  assert.equal(env.lib.queuedWorkoutSets("session").length, 1);
  assert.equal(env.lib.readWorkoutStorage(env.lib.restStorageKey("session")), rest);
  env.online = true;
  host.render(); await flush(); host.render();
  assert.equal(env.requests.length, 1);
  assert.equal(env.requests[0].repsCompleted, "9");
  assert.equal(env.requests[0].expectedSet, "null");
  assert.equal(env.lib.queuedWorkoutSets("session").length, 0);
});

test("a timed correction keeps its duration baseline and stays open on a conflict", async () => {
  const env = fixture();
  const timed = { ...loggerProps().exercises[0], exerciseName: "Farmer walk", exerciseType: "TIMED", sets: 1 };
  const set = { ...saved, repsCompleted: null, duration: 60 };
  const host = env.mount("SessionLogger", loggerProps({ exercises: [timed], existingSets: [{ ...set, exerciseName: timed.exerciseName, setNumber: 1 }] }));
  const edit = env.mount("SetInput", editLastSet(host).props).change("duration", "75");
  env.actions.logSet = async form => {
    env.requests.push(Object.fromEntries(form));
    return { error: "Changed elsewhere", conflict: true, savedSet: { ...set, duration: 80 } };
  };
  edit.submit(); await flush(); edit.render(); host.render();
  assert.equal(env.requests[0].duration, "75");
  assert.equal(JSON.parse(env.requests[0].expectedSet).duration, 60);
  assert.equal(host.nodes("Dialog").length, 1);
  assert.equal(host.button("Finish session").props.disabled, true);
  edit.button("Use saved set").props.onClick(); host.render();
  assert.equal(host.nodes("Dialog").length, 0);
  assert.equal(host.nodes("SetInput")[0].props.logged.duration, 80);
  assert.equal(env.requests.length, 1);
});

test("save/finish/discard operations cannot overlap; completion failure remains retryable", async () => {
  const env = fixture(), host = env.mount("SessionLogger", loggerProps({ isStale: true })), request = deferred();
  host.nodes("SetInput")[0].props.onPendingChange(true); host.render();
  host.button("Finish session").props.onClick(); host.button("Discard old session").props.onClick();
  assert.deepEqual(env.requests, []); assert.equal(host.button("Discard old session").props.disabled, true);
  host.nodes("SetInput")[0].props.onPendingChange(false); host.render();
  env.actions.completeSession = async () => request.promise;
  host.button("Finish session").props.onClick(); host.render();
  assert.equal(host.nodes("SetInput")[0].props.disabled, true);
  request.reject(new Error("Could not finish")); await flush(); host.render();
  assert.equal(host.nodes("SetInput")[0].props.disabled, false); assert.match(text(host.tree), /Could not finish/);
  env.actions.completeSession = async () => ({});
  host.button("Finish session").props.onClick(); await flush();
  assert.deepEqual(env.navigation, ["/workout/history", "refresh"]);
});

test("zero-rest paired slots advance to their partner before rest, including unequal set counts and refresh", () => {
  const env = fixture();
  const props = loggerProps({ exercises: [
    { id: "neutral", exerciseName: "Neutral pulldown", sets: 3, reps: "8–12", exerciseType: "WORKING", restSeconds: 0, supersetGroup: "B" },
    { id: "close", exerciseName: "Close pulldown", sets: 2, reps: "10–12", exerciseType: "WORKING", restSeconds: 120, supersetGroup: "B" },
  ] });
  const host = env.mount("SessionLogger", props);
  const finishSet = () => { const editor = host.nodes("SetInput")[0]; editor.props.onSaved(`${editor.props.exerciseName}:${editor.props.setNumber}`, saved); host.render(); };
  finishSet();
  assert.equal(host.nodes("SetInput")[0].props.exerciseName, "Close pulldown");
  assert.equal(host.nodes("SetInput")[0].props.setNumber, 1);
  assert.equal(env.lib.readWorkoutStorage(env.lib.restStorageKey("session")), null);
  const reopened = env.mount("SessionLogger", { ...props, existingSets: [{ exerciseName: "Neutral pulldown", setNumber: 1, ...saved }] });
  assert.equal(reopened.nodes("SetInput")[0].props.exerciseName, "Close pulldown");
  finishSet();
  assert.equal(host.nodes("SetInput")[0].props.exerciseName, "Neutral pulldown");
  assert.equal(host.nodes("SetInput")[0].props.setNumber, 2);
  assert.equal(env.lib.parseRestState(env.lib.readWorkoutStorage(env.lib.restStorageKey("session"))).deadline, env.now + 120_000);
  finishSet(); finishSet();
  assert.equal(host.nodes("SetInput")[0].props.exerciseName, "Neutral pulldown");
  assert.equal(host.nodes("SetInput")[0].props.setNumber, 3);
  finishSet(); assert.match(text(host.tree), /All planned sets saved/);
});

test("the rest timer uses a persisted deadline through background throttling and refresh", () => {
  const env = fixture(); env.lib.startSessionRest("session", 90, env.now);
  const host = env.mount("RestTimer", { sessionId: "session", defaultSeconds: 90 });
  assert.equal(text(host.nodes((node) => node.props.role === "timer")[0]), "1:30");
  env.document.visibilityState = "hidden"; env.now += 65_000;
  env.document.dispatchEvent(new Event("visibilitychange")); host.render();
  assert.equal(text(host.nodes((node) => node.props.role === "timer")[0]), "0:25");
  host.unmount();
  const refreshed = env.mount("RestTimer", { sessionId: "session", defaultSeconds: 60 });
  assert.equal(text(refreshed.nodes((node) => node.props.role === "timer")[0]), "0:25");
  env.now += 30_000; env.document.visibilityState = "visible"; env.window.dispatchEvent(new Event("focus")); refreshed.render();
  assert.equal(text(refreshed.nodes((node) => node.props.role === "timer")[0]), "0:00");
  assert.equal(env.vibrations.length, 1); refreshed.render(); assert.equal(env.vibrations.length, 1);
  assert.equal(refreshed.button("Restart").props.disabled, undefined);
  refreshed.unmount();
  const reopened = fixture(env.storage);
  reopened.now = env.now;
  reopened.mount("RestTimer", { sessionId: "session" });
  assert.equal(reopened.vibrations.length, 0, "an expired timer cannot alert twice after a reload");
});

test("sets queued in airplane mode survive a reload, advance locally, and retain conflicting edits", async () => {
  const env = fixture();
  env.online = false;
  const acknowledged = [];
  const first = env.mount("SetInput", entryProps({ offlineLogging: true, onSaved: (...args) => acknowledged.push(args) }));
  first.change("reps", "11");
  first.submit();
  await flush();
  assert.equal(env.requests.length, 0);
  assert.equal(acknowledged[0][3], true);
  const reopened = fixture(env.storage);
  reopened.online = false;
  const host = reopened.mount("SessionLogger", loggerProps({ offlineLogging: true }));
  assert.equal(host.nodes("SetInput")[0].props.setNumber, 2);
  assert.equal(host.button("Finish session").props.disabled, true);
  assert.match(text(host.tree), /1 set on this device awaiting sync/);
  reopened.actions.logSet = async form => {
    reopened.requests.push(Object.fromEntries(form));
    return { error: "Set changed on another device", conflict: true, savedSet: saved };
  };
  reopened.online = true;
  host.render();
  await flush();
  host.render();
  const key = reopened.lib.workoutDraftKey("session", "Machine Row", 1);
  assert.equal(reopened.lib.parseWorkoutDraft(reopened.lib.readWorkoutStorage(key)).fields.reps, "11");
  assert.equal(reopened.lib.parseWorkoutDraft(reopened.lib.readWorkoutStorage(key)).conflict.savedSet.repsCompleted, 10);
  assert.equal(reopened.requests.length, 1);
  assert.equal(host.button("Finish session").props.disabled, true);
});

test("an offline workout is available only for the current account on the browser", () => {
  const env = fixture();
  const session = { ...loggerProps(), id: "session", sets: [] };
  env.offline.bindOfflineWorkoutAccount("owner");
  assert.equal(env.offline.rememberOfflineWorkout({ accountId: "owner", session, backPainGateActive: false }), true);
  assert.equal(env.offline.parseOfflineWorkout(env.offline.readOfflineWorkoutSnapshot()).session.id, "session");
  env.offline.bindOfflineWorkoutAccount(null);
  assert.equal(env.offline.readOfflineWorkoutSnapshot(), null);
  env.offline.bindOfflineWorkoutAccount("other");
  assert.equal(env.offline.readOfflineWorkoutSnapshot(), null);
});

test("introductory curl sets are actionable, explicit confirmation unlocks targets, and refresh retains the choice", () => {
  for (const [name,target,intro] of [["E1 Seated Leg Curl — Working Sets",3,2],["C2 Seated Leg Curl",4,3]]) {
    const env=fixture(), props=loggerProps({exercises:[{id:"curl",exerciseName:name,sets:target,reps:"10-15",restSeconds:120,exerciseType:"WORKING",cues:"Introduction: lower volume"}]});
    const host=env.mount("SessionLogger",props);
    assert.equal(host.nodes("ExerciseCard")[0].props.exercise.sets,intro);
    env.now += 14*86400000;host.render();assert.equal(host.nodes("ExerciseCard")[0].props.exercise.sets,intro);
    env.window.confirm=()=>false;host.button("Confirm recovery & enable target set").props.onClick();host.render();assert.equal(host.nodes("ExerciseCard")[0].props.exercise.sets,intro);
    env.window.confirm=()=>true;host.button("Confirm recovery & enable target set").props.onClick();host.render();assert.equal(host.nodes("ExerciseCard")[0].props.exercise.sets,target);
    assert.equal(env.mount("SessionLogger",props).nodes("ExerciseCard")[0].props.exercise.sets,target);
    const fresh=fixture(), introduction=fresh.mount("SessionLogger",props);
    for(let i=0;i<intro;i++){introduction.nodes("SetInput")[0].props.onSaved("",saved);introduction.render();}
    assert.match(text(introduction.tree),/All planned sets saved/);
  }
});

test("Tuesday 3/3 and unequal historical pairs have no phantom sets or completion blocks",()=>{
  for(const [counts,expected] of [
    [[3,3],[["First",1],["Partner",1],["First",2],["Partner",2],["First",3],["Partner",3]]],
    [[2,1],[["First",1],["Partner",1],["First",2]]],
    [[2,3],[["First",1],["Partner",1],["First",2],["Partner",2],["Partner",3]]],
  ]){
    const env=fixture(),host=env.mount("SessionLogger",loggerProps({exercises:counts.map((sets,i)=>({id:String(i),exerciseName:i?"Partner":"First",sets,reps:"10-15",restSeconds:i?120:0,supersetGroup:"B",exerciseType:"WORKING"}))}));
    const observed=[];
    for(let n=0;n<counts[0]+counts[1];n++){const editor=host.nodes("SetInput")[0];observed.push([editor.props.exerciseName,editor.props.setNumber]);editor.props.onSaved("",saved);host.render();}
    assert.deepEqual(observed,expected);
    assert.match(text(host.tree),/All planned sets saved/);
  }
});

test("removed exercise drafts remain reachable under original names after plan refresh",()=>{
  const env=fixture(),key=env.lib.workoutDraftKey("session","Removed curl",3);
  env.lib.writeWorkoutStorage(key,JSON.stringify({version:1,fields:{weight:"22.5",reps:"12",rpe:"7",notes:""},baseline:null,revision:"recovery",status:"draft"}));
  const host=env.mount("SessionLogger",loggerProps());
  assert.equal(host.nodes("SetInput")[0].props.exerciseName,"Removed curl");assert.equal(host.nodes("SetInput")[0].props.setNumber,3);
  assert.match(text(host.tree),/original exercise names/);
  assert.equal(host.button("Finish session").props.disabled,true);
  assert.equal(env.lib.parseWorkoutDraft(env.lib.readWorkoutStorage(key)).fields.weight,"22.5");
});

test("Thursday triset alternates all three identities while preserving programmed rest",()=>{
 const env=fixture(),host=env.mount("SessionLogger",loggerProps({exercises:["Overhead Cable Triceps Extension","Cable Lateral Raise","Bayesian curl"].map((exerciseName,i)=>({id:String(i),exerciseName,sets:3,reps:"10-15",restSeconds:120,supersetGroup:"C",exerciseType:"WORKING"}))}));
 const names=[];for(let i=0;i<9;i++){const editor=host.nodes("SetInput")[0];names.push(editor.props.exerciseName);editor.props.onSaved("",saved);host.render();assert.equal(env.lib.parseRestState(env.lib.readWorkoutStorage(env.lib.restStorageKey("session"))).duration,120);}
 assert.deepEqual(names,["Overhead Cable Triceps Extension","Cable Lateral Raise","Bayesian curl","Overhead Cable Triceps Extension","Cable Lateral Raise","Bayesian curl","Overhead Cable Triceps Extension","Cable Lateral Raise","Bayesian curl"]);
 assert.match(text(host.tree),/All planned sets saved/);
});

test("shoulder press is gated but existing entries survive; previous performance ignores only safe label changes",()=>{
 const env=fixture(),props=loggerProps({backPainGateActive:true,exercises:[{id:"press",exerciseName:"C1 Seated Machine Shoulder Press",sets:2,exerciseType:"WORKING"},{id:"ext",exerciseName:"D1 Seated Leg Extension",sets:2,exerciseType:"WORKING"}],previousSets:[{exerciseName:"D1 Leg Extension",setNumber:1,...saved}]});
 const host=env.mount("SessionLogger",props);assert.equal(host.nodes("SetInput")[0].props.exerciseName,"D1 Seated Leg Extension");assert.equal(host.nodes("SetInput")[0].props.previous.weightUsed,42.5);
 const retained=env.mount("SessionLogger",{...props,existingSets:[{exerciseName:"C1 Seated Machine Shoulder Press",setNumber:1,...saved}]});assert.ok(retained.nodes("ExerciseCard").some(n=>n.props.exercise.exerciseName==="C1 Seated Machine Shoulder Press"));
});

test("mobile workout UI surfaces partial badges, superset badges, RPE hints, previous variation sets, and 48px touch targets", () => {
  const env = fixture();
  const baseExercise = { id: "fly", exerciseName: "Seated Machine Chest Fly", sets: 3, reps: "8-12", tempo: "controlled", restSeconds: 0, targetRPE: "6-7", cues: null, supersetGroup: "Pec deck", exerciseType: "WORKING" };
  const unstarted = env.mount("ExerciseCard", { exercise: baseExercise, index: 0, loggedSets: [], selectedSet: null, draftSetNumbers: [], onSelect() {} });
  assert.match(text(unstarted.tree), /Pec deck/);
  assert.match(text(unstarted.tree), /0\/3 sets logged/);
  assert.match(text(unstarted.tree), /8-12 · RPE 6-7/);

  const partial = env.mount("ExerciseCard", { exercise: baseExercise, index: 0, loggedSets: [{ setNumber: 1, ...saved }], selectedSet: 2, draftSetNumbers: [], onSelect() {} });
  assert.match(text(partial.tree), /1\/3 sets logged/);
  // Active sets are in the editor; inactive movements expose a review list.
  assert.equal(partial.nodes("details").length, 0);
  partial.render({ selectedSet: null });
  assert.ok(partial.nodes("button").some(node => node.props["aria-haspopup"] === "dialog"));
  assert.ok(partial.nodes("div").some(node => node.props["aria-label"] === "Seated Machine Chest Fly sets"));

  const flowCard = env.mount("ExerciseCard", { exercise: { ...baseExercise, exerciseName: "Kettlebell Warrior Flow", sets: 1, reps: "Up to 5 min · self-paced", targetRPE: "5-6", supersetGroup: null, exerciseType: "TIMED" }, index: 7, loggedSets: [], selectedSet: 1, draftSetNumbers: [], onSelect() {} });
  assert.doesNotMatch(text(flowCard.tree), / · RPE /);

  const triceps = env.mount("SetInput", entryProps({ exerciseName: "Triceps Pressdown", previous: { weightUsed: 22.5, repsCompleted: 12, actualRPE: 7 } }));
  assert.match(text(triceps.tree), /Previous: 22\.5 kg × 12 · RPE 7/);
  assert.match(triceps.button("Use previous").props.className, /min-h-12/);
  assert.match(triceps.nodes("fieldset")[0].props.className, /entry-fields set-grid/);
  triceps.button("Use previous").props.onClick();
  triceps.render();
  assert.equal(triceps.input("weight").props.value, "22.5");
  assert.equal(triceps.input("reps").props.value, "12");
  assert.match(triceps.button("Discard draft").props.className, /min-h-12/);

  const logger = fixture().mount("SessionLogger", loggerProps({ exercises: [
    baseExercise,
    { ...baseExercise, id: "rev", exerciseName: "Reverse Pec Deck", restSeconds: 90 },
  ] }));
  assert.equal(logger.nodes("ExerciseSelector").length, 1);
  assert.equal(logger.nodes("SetRows").length, 1);
  const supersetPill = logger.nodes("p").find((node) => text(node).includes("Superset · Round 1"));
  assert.match(supersetPill.props.className, /bg-accent-subtle/);
});

test("one-tap weight/rep steppers, repeat-last-set quick-fill, PR card highlight, and mobile sticky bar work cleanly", () => {
  const env = fixture();

  // 1. Main lift uses 2.5 kg weight steppers and 1 rep steppers
  const mainLift = env.mount("SetInput", entryProps({
    exerciseName: "A1 Incline Machine Chest Press",
    isMainLift: true,
    previous: { weightUsed: 80, repsCompleted: 6, actualRPE: 7 },
  }));
  mainLift.button("+2.5 kg").props.onClick();
  mainLift.render();
  assert.equal(mainLift.input("weight").props.value, "82.5");
  mainLift.button("+1").props.onClick();
  mainLift.render();
  assert.equal(mainLift.input("reps").props.value, "7");
  mainLift.button("−2.5 kg").props.onClick();
  mainLift.render();
  assert.equal(mainLift.input("weight").props.value, "80");

  // 2. Cable / accessory uses 1 kg weight steppers and Repeat last set copies Set 1 values + RPE
  const cableSet2 = env.mount("SetInput", entryProps({
    exerciseName: "Cable Curl",
    setNumber: 2,
    isMainLift: false,
    previous: { weightUsed: 14, repsCompleted: 10, actualRPE: 7 },
    prefill: { weightUsed: 15, repsCompleted: 11, actualRPE: 8 },
  }));
  assert.equal(cableSet2.input("weight").props.value, "15");
  assert.equal(cableSet2.input("reps").props.value, "11");
  cableSet2.button("+1 kg").props.onClick();
  cableSet2.render();
  assert.equal(cableSet2.input("weight").props.value, "16");
  assert.doesNotMatch(text(cableSet2.tree), /Repeat last set|Use previous/);
  cableSet2.button("Discard draft").props.onClick();
  cableSet2.render();
  cableSet2.button("Repeat last set").props.onClick();
  cableSet2.render();
  assert.equal(cableSet2.input("weight").props.value, "15");
  assert.equal(cableSet2.input("reps").props.value, "11");
  assert.equal(cableSet2.input("RPE").props.value, "8");

  // 3. ExerciseCard highlights PR / +Load when logged set beats previous session
  const prCard = env.mount("ExerciseCard", {
    exercise: { id: "row", exerciseName: "Machine Row", sets: 2, reps: "8-12", tempo: null, restSeconds: 90, targetRPE: "7", cues: null, supersetGroup: null, exerciseType: "MAIN" },
    index: 0,
    loggedSets: [{ setNumber: 1, weightUsed: 45, repsCompleted: 10, actualRPE: 7, notes: null }],
    selectedSet: 2,
    draftSetNumbers: [],
    progressionHit: true,
    onSelect() {},
  });
  assert.match(text(prCard.tree), /PR \/ \+Load/);

  // 4. Mobile sticky session action bar surfaces active rest (+15s / Skip rest), Prev/Next, progress, and Finish
  const barEnv = fixture();
  barEnv.lib.startSessionRest("session", 90, barEnv.now);
  const session = barEnv.mount("SessionLogger", loggerProps({
    existingSets: [{ exerciseName: "Machine Row", setNumber: 1, weightUsed: 45, repsCompleted: 10, actualRPE: 7, notes: null }],
    previousSets: [{ exerciseName: "Machine Row", setNumber: 1, weightUsed: 40, repsCompleted: 10, actualRPE: 7 }],
  }));
  const stickyBar = session.nodes("aside").find((n) => n.props["aria-label"] === "Mobile session action bar");
  assert.ok(stickyBar, "Mobile sticky session action bar is mounted");
  assert.match(text(stickyBar), /1:30/);
  assert.match(text(stickyBar), /1\/3/);

  session.button("+15s").props.onClick();
  session.render();
  assert.match(text(session.nodes("aside").find((n) => n.props["aria-label"] === "Mobile session action bar")), /1:45/);

  const nextBarBtn = session.nodes("Button").find((n) => n.props["aria-label"] === "Next exercise in session bar");
  nextBarBtn.props.onClick();
  session.render();
  assert.equal(session.nodes("SetInput")[0].props.exerciseName, "Cable Curl");

  session.button("Skip rest").props.onClick();
  session.render();
  assert.doesNotMatch(text(session.nodes("aside").find((n) => n.props["aria-label"] === "Mobile session action bar")), /Skip rest/);

  session.button("Finish").props.onClick();
  assert.deepEqual(barEnv.requests, [{ complete: "session" }]);
});

test("optional Goblet Squat renders Optional badge, finishes at 100% without incomplete prompt when unlogged, supports 1-tap skip, and cycles with calves when logged", async () => {
  // 1. ExerciseCard renders Optional badge for Goblet Squat (both explicit optional:true and DB-hydrated cue)
  const cardEnv = fixture();
  const dbHydratedGoblet = {
    id: "goblet",
    exerciseName: "Goblet Squat",
    sets: 2,
    reps: "8-12",
    tempo: "controlled",
    restSeconds: 0,
    targetRPE: "6-7",
    cues: "Optional quad finisher supersetted with calves; skip cleanly if short on time.",
    supersetGroup: "Goblet & calves",
    exerciseType: "ACCESSORY",
  };
  const gobletCard = cardEnv.mount("ExerciseCard", {
    exercise: dbHydratedGoblet,
    index: 4,
    loggedSets: [],
    selectedSet: null,
    draftSetNumbers: [],
    onSelect() {},
  });
  assert.match(text(gobletCard.tree), /Optional/);
  assert.match(text(gobletCard.tree), /Goblet & calves/);

  // 2. Leaving optional Goblet Squat unlogged while logging mandatory sets reaches 100% and finishes without incomplete confirm
  const finishEnv = fixture();
  let confirmCalls = 0;
  finishEnv.window.confirm = () => {
    confirmCalls += 1;
    return false;
  };
  const lowerExercises = [
    { id: "lunge", exerciseName: "B1 Walking Lunges", sets: 1, reps: "6-10 steps per leg", restSeconds: 120, targetRPE: "6-7", cues: null, supersetGroup: null, exerciseType: "WORKING" },
    dbHydratedGoblet,
    { id: "calf", exerciseName: "Seated Calf Raise", sets: 2, reps: "8-12", tempo: "controlled", restSeconds: 90, targetRPE: "5-6", cues: null, supersetGroup: "Goblet & calves", exerciseType: "WORKING" },
  ];
  const mandatoryDoneSets = [
    { exerciseName: "B1 Walking Lunges", setNumber: 1, ...saved },
    { exerciseName: "Seated Calf Raise", setNumber: 1, ...saved },
    { exerciseName: "Seated Calf Raise", setNumber: 2, ...saved },
  ];
  const readyLogger = finishEnv.mount("SessionLogger", loggerProps({
    sessionName: "Lower A — Walking lunges, calves and triceps",
    exercises: lowerExercises,
    existingSets: mandatoryDoneSets,
  }));
  assert.equal(readyLogger.nodes("Progress")[0].props.value, 100);
  assert.match(text(readyLogger.tree), /3\/3 sets synced/);
  assert.match(text(readyLogger.tree), /All planned sets saved/);
  readyLogger.button("Finish session").props.onClick();
  await flush();
  assert.equal(confirmCalls, 0, "No incomplete-session prompt when only optional Goblet Squat is unlogged");
  assert.deepEqual(finishEnv.requests, [{ complete: "session" }]);

  // 3. 1-tap Skip optional advances straight to the paired calf machine
  const skipEnv = fixture();
  const skipLogger = skipEnv.mount("SessionLogger", loggerProps({
    sessionName: "Lower A — Walking lunges, calves and triceps",
    exercises: lowerExercises,
    existingSets: [{ exerciseName: "B1 Walking Lunges", setNumber: 1, ...saved }],
  }));
  assert.equal(skipLogger.nodes("SetInput")[0].props.exerciseName, "Goblet Squat");
  skipLogger.button("Skip optional").props.onClick();
  skipLogger.render();
  assert.equal(skipLogger.nodes("SetInput")[0].props.exerciseName, "Seated Calf Raise");
  assert.equal(skipLogger.nodes("SetInput")[0].props.setNumber, 1);

  // 4. Logging Goblet Squat cycles cleanly in the Goblet & calves superset (0s -> 90s rest) and tracks +optional count
  const cycleEnv = fixture();
  const cycleLogger = cycleEnv.mount("SessionLogger", loggerProps({
    sessionName: "Lower A — Walking lunges, calves and triceps",
    exercises: lowerExercises,
    existingSets: [{ exerciseName: "B1 Walking Lunges", setNumber: 1, ...saved }],
  }));
  const logActive = () => {
    const editor = cycleLogger.nodes("SetInput")[0];
    editor.props.onSaved(`${editor.props.exerciseName}:${editor.props.setNumber}`, saved);
    cycleLogger.render();
  };
  assert.equal(cycleLogger.nodes("SetInput")[0].props.exerciseName, "Goblet Squat");
  assert.equal(cycleLogger.nodes("SetInput")[0].props.setNumber, 1);
  logActive(); // Goblet 1 -> Calf 1 (0s rest, no timer started)
  assert.equal(cycleLogger.nodes("SetInput")[0].props.exerciseName, "Seated Calf Raise");
  assert.equal(cycleLogger.nodes("SetInput")[0].props.setNumber, 1);
  assert.equal(cycleEnv.lib.readWorkoutStorage(cycleEnv.lib.restStorageKey("session")), null);
  logActive(); // Calf 1 -> Goblet 2 (90s rest started)
  assert.equal(cycleLogger.nodes("SetInput")[0].props.exerciseName, "Goblet Squat");
  assert.equal(cycleLogger.nodes("SetInput")[0].props.setNumber, 2);
  assert.equal(cycleEnv.lib.parseRestState(cycleEnv.lib.readWorkoutStorage(cycleEnv.lib.restStorageKey("session"))).deadline, cycleEnv.now + 90_000);
  logActive(); // Goblet 2 -> Calf 2
  logActive(); // Calf 2 -> done!
  assert.match(text(cycleLogger.tree), /3\/3 sets synced · \+2 optional/);
  assert.equal(cycleLogger.nodes("Progress")[0].props.value, 100);
});

test("pinned setup notes, remembered crunch variation, Do later deferral, and elapsed/remaining pacing work in active sessions", async () => {
  const env = fixture();
  const crunchName = "Abdominal Crunch Machine / Plate-Weighted Decline Bench Crunch";

  // 1. Logging a crunch variation remembers it automatically on the next session
  const crunchFirst = env.mount("SetInput", entryProps({ exerciseName: crunchName }));
  crunchFirst.nodes("select")[0].props.onChange({ target: { value: "Plate-Weighted Decline Bench Crunch" } });
  crunchFirst.render().change("weight", "20").change("reps", "12");
  crunchFirst.submit();
  await flush();

  const crunchNextSession = fixture(env.storage).mount("SetInput", entryProps({ sessionId: "session-2", exerciseName: crunchName }));
  assert.equal(crunchNextSession.nodes("select")[0].props.value, "Plate-Weighted Decline Bench Crunch");

  // 1b. Squat variation picker defaults to Pendulum Squat and remembers chosen variation across C1 and B3
  const squatFirst = fixture(env.storage).mount("SetInput", entryProps({ sessionId: "session-3", exerciseName: "C1 Pendulum Squat / Goblet Squat" }));
  assert.equal(squatFirst.nodes("select")[0].props.value, "Pendulum Squat");
  squatFirst.nodes("select")[0].props.onChange({ target: { value: "Goblet Squat" } });
  squatFirst.render().change("weight", "24").change("reps", "10");
  squatFirst.submit();
  await flush();

  const squatWed = fixture(env.storage).mount("SetInput", entryProps({ sessionId: "session-4", exerciseName: "B3 Pendulum Squat / Goblet Squat" }));
  assert.equal(squatWed.nodes("select")[0].props.value, "Goblet Squat");

  // 2. SessionLogger shows elapsed/remaining pacing, supports Do later deferral without skipping, and persists pinned setup notes
  const sessionEnv = fixture();
  const logger = sessionEnv.mount("SessionLogger", loggerProps({
    exercises: [
      { id: "row", exerciseName: "Machine Row", sets: 2, reps: "8–12", exerciseType: "WORKING", restSeconds: 90, targetRPE: "7" },
      { id: "curl", exerciseName: "Cable Curl", sets: 2, reps: "10–12", exerciseType: "ACCESSORY", restSeconds: 60 },
    ],
  }));

  assert.match(text(logger.tree), /0m elapsed · ~\d+m left/);

  // Pin setup note on Machine Row
  logger.button("Pin setup note").props.onClick();
  logger.render();
  logger.change("setup note", "Seat pin 4 · chest pad 2");
  logger.button("Save").props.onClick();
  logger.render();
  assert.match(text(logger.tree), /Seat pin 4 · chest pad 2/);

  // Tap Do later -> jumps to Cable Curl without marking Machine Row skipped
  logger.button("Do later").props.onClick();
  logger.render();
  assert.equal(logger.nodes("SetInput")[0].props.exerciseName, "Cable Curl");
  const rowCard = logger.nodes("ExerciseCard").find((n) => n.props.exercise.exerciseName === "Machine Row");
  assert.equal(rowCard.props.deferred, true);
  assert.equal(rowCard.props.exercise.skippedReason, undefined);
});

test("Christmas preview, compact logger, supersets, back gate and offline drafts use the same plan", async () => {
  const env = fixture();
  const { buildOneOffPlanPreview } = env.load("src/lib/one-off-workout-plans.ts");
  const trainingDate = "2026-12-27";
  const plan = buildOneOffPlanPreview(trainingDate);
  for (const ex of plan.exercises) delete ex.optional; // Stored snapshots infer optional from cues.
  const page = env.mount("WorkoutPageClient", { todayPlan: plan, trainingDayOfWeek: 0, offlineAccountId: "owner" });
  const preview = env.mount("WorkoutDayPreview", page.nodes("WorkoutDayPreview")[0].props);
  const banner = env.mount("SessionBanner", preview.nodes("SessionBanner")[0].props);
  assert.match(text(banner.tree), /52 min.*Upper & Weak Points.*18 sets.*2 optional/);
  assert.doesNotMatch(text(banner.tree), /Christmas|catch-up/i);
  assert.equal(preview.nodes("WorkoutSessionActionButton")[0].props.planId, plan.id);
  assert.equal(page.nodes("WeeklyCatchUpBuilder").length, 0);
  const [press, fly, reverse, pushdown, hammer] = plan.exercises;
  const previousSets = [1,2].map(setNumber => ({ exerciseName: press.exerciseName, setNumber, weightUsed: 20, repsCompleted: 15 }));
  const props = loggerProps({ trainingDate, sessionName: plan.sessionName, exercises: plan.exercises, previousSets, offlineLogging: true });
  const host = env.mount("SessionLogger", props);
  const first = host.nodes("SetInput")[0].props;
  assert.equal(first.previous.repsCompleted, 15);
  assert.equal(first.suggestion.targetWeightKg, 20);
  assert.equal(first.suggestion.kind, "limit_load");
  env.online = false;
  const input = env.mount("SetInput", first);
  input.change("weight", "20").change("reps", "11");
  const draftKey = env.lib.workoutDraftKey("session", press.exerciseName, 1);
  assert.equal(env.lib.parseWorkoutDraft(env.storage.get(draftKey)).fields.reps, "11");
  input.submit();
  await flush();
  assert.equal(env.requests.length, 0);
  const reload = fixture(env.storage);
  reload.online = false;
  const reopened = reload.mount("SessionLogger", props);
  assert.equal(reopened.nodes("SetInput")[0].props.setNumber, 2);
  assert.equal(reload.lib.queuedWorkoutSets("session").length, 1);

  const fresh = fixture();
  const paired = fresh.mount("SessionLogger", { ...props, existingSets: previousSets });
  const save = (exercise, round) => {
    const editor = paired.nodes("SetInput")[0].props;
    assert.equal(editor.exerciseName, exercise.exerciseName);
    assert.equal(editor.setNumber, round);
    editor.onSaved(`${editor.exerciseName}:${round}`, saved);
    paired.render();
  };
  for (const [a,b,rounds,seconds] of [[fly, reverse, 3, 75], [pushdown, hammer, 2, 60]]) {
    for (let n = 1; n <= rounds; n++) {
      const key = fresh.lib.restStorageKey("session");
      fresh.lib.writeWorkoutStorage(key, null);
      save(a, n);
      assert.equal(fresh.storage.get(key), undefined);
      save(b, n);
      assert.equal(fresh.lib.parseRestState(fresh.storage.get(key)).deadline, fresh.now + seconds * 1000);
    }
  }
  const gated = fixture().mount("SessionLogger", { ...props, backPainGateActive: true });
  assert.doesNotMatch(gated.nodes("ExerciseCard").map(n => n.props.exercise.exerciseName).join(","), /Crunch|Rotary Torso/);
  assert.match(text(gated.tree), /0\/15 sets synced/);
});

test("Sunday preview keeps optional movements separate after storage and links to completed history", () => {
  const env = fixture();
  const { buildOneOffPlanPreview } = env.load("src/lib/one-off-workout-plans.ts");
  const { isStepGoalSuspendedByPlan } = env.load("src/lib/plan-preview.ts");
  const plan = buildOneOffPlanPreview("2026-12-20");
  assert.equal(isStepGoalSuspendedByPlan("2026-12-20"), false);
  assert.equal(isStepGoalSuspendedByPlan("2027-01-03"), true);
  for (const ex of plan.exercises) delete ex.optional;
  const preview = env.mount("WorkoutDayPreview", { plan, dayOfWeek: 0 });
  const banner = env.mount("SessionBanner", preview.nodes("SessionBanner")[0].props);
  assert.match(text(banner.tree), /11 sets.*4 optional/);
  assert.equal(preview.nodes("summary").length, 8);
  assert.match(text(preview.tree), /Cable External Rotation.*Pallof Press/);
  assert.doesNotMatch(text(preview.tree), /Hanging Leg Raise|Captain.s Chair|Warrior Flow|1 flow/);
  assert.equal(preview.nodes("WorkoutSessionActionButton")[0].props.status, "start");
  preview.render({ plan: { ...plan, completedSessionId: "finished" } });
  const button = env.mount("WorkoutSessionActionButton", preview.nodes("WorkoutSessionActionButton")[0].props);
  assert.equal(button.nodes("Link")[0].props.href, "/workout/history/finished");
});

test("Legacy Sunday Weak-Point Pump retains a saved set and unsaved draft across refresh and gates Captain's Chair when lower-back pain >= 3/10", async () => {
  const env = fixture();
  const planMod = env.mount ? null : null;
  void planMod;
  const sundayExercises = [
    { id: "sun-1", exerciseName: "Machine Glute Kickback", sets: 3, reps: "12-15 per leg", restSeconds: 0, targetRPE: "7", supersetGroup: "Glute pump", exerciseType: "ACCESSORY" },
    { id: "sun-2", exerciseName: "Hip Abduction Machine", sets: 3, reps: "12-15", restSeconds: 60, targetRPE: "7", supersetGroup: "Glute pump", exerciseType: "ACCESSORY" },
    { id: "sun-3", exerciseName: "Abdominal Crunch Machine / Plate-Weighted Decline Bench Crunch", sets: 3, reps: "10-15", restSeconds: 0, targetRPE: "8", supersetGroup: "Core", exerciseType: "ACCESSORY" },
    { id: "sun-4", exerciseName: "Rotary Torso Machine", sets: 3, reps: "10-12 per side", restSeconds: 60, targetRPE: "7", supersetGroup: "Core", exerciseType: "ACCESSORY" },
    { id: "sun-5", exerciseName: "Captain's Chair / Hanging Leg Raise", sets: 3, reps: "10-15", restSeconds: 60, targetRPE: "7-8", supersetGroup: null, exerciseType: "ACCESSORY" },
    { id: "sun-6", exerciseName: "Reverse EZ-Bar Curl", sets: 3, reps: "10-12", restSeconds: 0, targetRPE: "7-8", supersetGroup: "Forearms & brachialis", exerciseType: "ACCESSORY" },
    { id: "sun-7", exerciseName: "Hammer Curl (Rope or Dumbbell)", sets: 3, reps: "10-12", restSeconds: 60, targetRPE: "7-8", supersetGroup: "Forearms & brachialis", exerciseType: "ACCESSORY" },
  ];
  const sundayProps = loggerProps({
    sessionId: "sunday-v30",
    sessionName: "Sunday — Weak-point pump: glutes, abs and forearms",
    exercises: sundayExercises,
  });

  // 1. Save Set 1 on Machine Glute Kickback -> advances directly to superset partner Hip Abduction Machine Set 1
  const host = env.mount("SessionLogger", sundayProps);
  const firstEditor = host.nodes("SetInput")[0];
  assert.equal(firstEditor.props.exerciseName, "Machine Glute Kickback");
  assert.equal(firstEditor.props.setNumber, 1);
  const kickbackSaved = { weightUsed: 25, repsCompleted: 14, actualRPE: 7, notes: null };
  firstEditor.props.onSaved("Machine Glute Kickback:1", kickbackSaved);
  host.render();
  assert.equal(host.nodes("SetInput")[0].props.exerciseName, "Hip Abduction Machine");
  assert.equal(host.nodes("SetInput")[0].props.setNumber, 1);

  // 2. Write an unsaved draft on Hip Abduction Machine Set 1, then simulate full page refresh
  const draftKey = env.lib.workoutDraftKey("sunday-v30", "Hip Abduction Machine", 1);
  env.lib.writeWorkoutStorage(
    draftKey,
    JSON.stringify({ version: 1, fields: { weight: "35", reps: "14", rpe: "7", notes: "" }, baseline: null, revision: "sun-draft", status: "draft" })
  );
  host.unmount();

  const refreshedEnv = fixture(env.storage);
  const refreshed = refreshedEnv.mount("SessionLogger", {
    ...sundayProps,
    existingSets: [{ exerciseName: "Machine Glute Kickback", setNumber: 1, ...kickbackSaved }],
  });
  assert.equal(refreshed.nodes("SetInput")[0].props.exerciseName, "Hip Abduction Machine");
  assert.equal(refreshed.nodes("SetInput")[0].props.setNumber, 1);
  assert.equal(refreshedEnv.lib.parseWorkoutDraft(refreshedEnv.lib.readWorkoutStorage(draftKey)).fields.weight, "35");
  assert.equal(refreshedEnv.lib.parseWorkoutDraft(refreshedEnv.lib.readWorkoutStorage(draftKey)).fields.reps, "14");
  assert.match(text(refreshed.tree), /1\/21 sets synced/);

  // 3. With lower-back pain >= 3/10, Crunch, Rotary Torso, and Captain's Chair / Hanging Leg Raise are gated out
  const gatedEnv = fixture();
  const gated = gatedEnv.mount("SessionLogger", { ...sundayProps, backPainGateActive: true });
  const visibleNames = gated.nodes("ExerciseCard").map((n) => n.props.exercise.exerciseName);
  assert.equal(visibleNames.includes("Captain's Chair / Hanging Leg Raise"), false);
  assert.equal(visibleNames.includes("Abdominal Crunch Machine / Plate-Weighted Decline Bench Crunch"), false);
  assert.equal(visibleNames.includes("Rotary Torso Machine"), false);
  assert.equal(visibleNames.includes("Machine Glute Kickback"), true);
  assert.equal(visibleNames.includes("Hammer Curl (Rope or Dumbbell)"), true);
});
