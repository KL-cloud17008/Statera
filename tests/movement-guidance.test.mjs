import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve, dirname } from 'node:path';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const settings = { stepGoal: 9000, distanceUnit: 'km', weightGoalTargetDate: null };
const stubs = {
  'next/link': { __esModule: true, default: ({children, href, ...props}) => React.createElement('a',{href,...props},children) },
  'next/navigation': { ...require("next/navigation"), useRouter: () => ({}) },
  '@/actions/mobility': {},
  '@/actions/home-core': {},
  '@/components/settings/AppSettingsProvider': { useAppSettings: () => ({settings}) },
  '@/components/pain/PainCheckInCard': { PainCheckInCard: () => React.createElement('span',null,'Pain check-in') },
  '@/components/workout/WorkoutSessionActionButton': { WorkoutSessionActionButton: ({status}) => React.createElement('a',{href:status==='view'?'/workout/history':'/workout'},status) },
};
const cache = new Map();
function load(file) {
  const path=resolve(file); if(cache.has(path)) return cache.get(path).exports;
  const loadedModule={exports:{}};
  const source=ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
  cache.set(path,loadedModule);
  const localRequire=id=>{
    if(stubs[id]) return stubs[id];
    if(id.startsWith('@/')) { const base=resolve('src',id.slice(2)); try{return load(base+'.ts');}catch(error){ if(error.code!=='ENOENT') throw error; return load(base+'.tsx'); } }
    if(id.startsWith('.')) { const base=resolve(dirname(path),id);try{return load(base+'.ts');}catch(error){if(error.code!=='ENOENT')throw error;return load(base+'.tsx');} }
    return require(id);
  };
  vm.runInThisContext(`(function(require,module,exports){${source}\n})`,{filename:path})(localRequire,loadedModule,loadedModule.exports);
  return loadedModule.exports;
}
const {getPainGuidance,initialRecoveryMode,MOVEMENT_STOP_RULE}=load('src/lib/movement-guidance.ts');
const dates=load('src/lib/dates.ts');
const {addDaysToDateString}=dates;
let today='2026-09-09';
stubs['@/lib/dates']={...dates,getTodayDateString:()=>today};
const {DashboardPageClient}=load('src/components/dashboard/DashboardPageClient.tsx');
function dashboardProps(pain=null) {
  return { stepsEntries:Array.from({length:7},(_,i)=>({id:String(i),date:addDaysToDateString(today,-i),steps:15000})),todaySteps:18000,
    weightStats:{currentWeight:270,trend:'down'},workoutSummary:{weeklyVolume:8115,prevWeeklyVolume:7500,weeklySessions:1,hasCompletedWorkoutToday:false,lastWorkout:null},
    workoutDayStatuses:[{planId:'mon',dayOfWeek:1,status:'resume'}],mobilitySummary:{completedTypes:['POST_WORKOUT'],footFlareLogged:true},latestWeightDate:today,timezone:'America/New_York',trainingDayOfWeek:3,painCheckIn:pain==null?null:{date:today,footPain:pain,lowerBackPain:1} };
}
test("active dashboard progress counts saved plan slots once and separates weekly progress", () => {
  const props = {
    ...dashboardProps(),
    trainingDayOfWeek: 0,
    ledgerBrief: { todayDate: "2026-12-20", plannedWorkingSets: 124, completedWorkingSets: 62 },
    workoutDayStatuses: [{ dayOfWeek: 0, status: "resume", sessionId: "active" }],
    activeSets: [
      { exerciseName: "High-to-Low Cable Chest Press", setNumber: 1 },
      { exerciseName: "High-to-Low Cable Chest Press", setNumber: 1 },
      { exerciseName: "Substitution", planExercise: { exerciseName: "High-to-Low Cable Chest Press" }, setNumber: 2 },
      { exerciseName: "High-to-Low Cable Chest Press", setNumber: 3 },
      { exerciseName: "Pallof Press", setNumber: 1 },
    ],
  };
  const render = (overrides) => renderToStaticMarkup(React.createElement(DashboardPageClient, { ...props, ...overrides }));
  const html = render({});
  assert.match(html, /aria-valuetext="2 of 11 planned sets saved"/);
  assert.match(html, /aria-valuenow="18"/);
  assert.match(html, /aria-valuenow="50"/);
  assert.match(html, /4 optional/);
  assert.match(render({activeSets: []}), /aria-valuetext="0 of 11 planned sets saved"/);
  assert.doesNotMatch(render({activeSets: null}), /Saved sets in this session/);
  for (const status of ["view", "start"]) {
    assert.doesNotMatch(render({workoutDayStatuses: [{ dayOfWeek: 0, status }]}), /Saved sets in this session|is-saved/);
  }
});

test('dashboard shows training and matching mobility without weight or step summaries',()=>{
  for (const pain of [null,0,1,2]) {
    const html=renderToStaticMarkup(React.createElement(DashboardPageClient,dashboardProps(pain)));
    assert.doesNotMatch(html,/Required foot-flare|recovery only|Foot pain|No flare signal|Readiness|High step load/i);
    assert.match(html,/Session in progress/);assert.match(html,/Lower A primer/);
    assert.match(html,/Matched to the Monday session/);
    assert.match(html,/Today&#x27;s mobility/);
    assert.doesNotMatch(html,/270\.0|122\.5|18,000|of 9,000|Weigh in|Training totals|Last session|This week/);
  }
});
test("the weekly calendar links to recorded days and today's catch-up, without the retired flow", () => {
  const props = {
    ...dashboardProps(),
    trainingDayOfWeek: 0,
    ledgerBrief: {todayDate: "2026-12-20", completedWorkingSets: 109, plannedWorkingSets: 124, recentStepDaysLogged: 6},
    workoutDayStatuses: [
      {dayOfWeek: 6, status: "view", sessionId: "earlier", planId: "sat"},
      {dayOfWeek: 0, status: "start", planId: "today"},
    ],
    weekDayStatuses: [{dayOfWeek: 6, status: "partial"}, {dayOfWeek: 0, status: "rest"}],
  };
  const html = renderToStaticMarkup(React.createElement(DashboardPageClient, props));
  assert.match(html,/href="\/workout\/history\/earlier"[^>]+aria-label="Saturday 19, Partial"/);
  assert.match(html,/href="\/workout"[^>]+aria-current="date"[^>]+aria-label="Sunday 20, Today"/);
  assert.match(html,/15 to target/);
  assert.match(html,/aria-valuenow="88"/);
  assert.doesNotMatch(html,/Warrior Flow/i);
});

test("navigation marks only the most specific training page as current", () => {
  const {currentNavItem} = load("src/components/layout/nav-items.ts");
  for (const [path, href] of [["/", "/"], ["/workout", "/workout"], ["/workout/plan", "/workout/plan"],
    ["/workout/history/old", "/workout/history"], ["/workout/analytics", "/workout/analytics"],
    ["/workout/journal", "/workout"], ["/steps/connect", "/steps"]]) {
    assert.equal(currentNavItem(path).href,href);
  }
});

test('reported pain protections distinguish stable 3 from above 3',()=>{
  assert.match(getPainGuidance(3).text,/only if stable/);assert.match(getPainGuidance(3).text,/gait and form stay normal/);
  assert.match(getPainGuidance(4).text,/Reduce load, range, or pace/);
  assert.match(getPainGuidance(2).text,/if stable/);
  assert.equal(getPainGuidance(null).attention,false);
  for (const pain of [null,0,2,3,4,8]) assert.equal(initialRecoveryMode(pain),'standard');
  for (const word of ['sharp pain','limping','swelling','warmth','numbness','tingling','weakness','rest or night']) assert.ok(MOVEMENT_STOP_RULE.includes(word));
  const html=renderToStaticMarkup(React.createElement(DashboardPageClient,dashboardProps(3)));
  assert.match(html,/continue only if stable/);assert.doesNotMatch(html,/Recovery only|Required foot-flare/);
});

test('dashboard keeps the Saturday pump, the earlier Sunday catch-up and normal Sunday rest',()=>{
  today='2027-01-03';
  try {
    const html=renderToStaticMarkup(React.createElement(DashboardPageClient,{...dashboardProps(),workoutDayStatuses:[],trainingDayOfWeek:0}));
    assert.match(html,/Complete rest/);
    assert.match(html,/Complete Rest Day/);
    assert.match(html,/No lifting and no sauna on Sunday/i);
    assert.doesNotMatch(html,/sauna only|sauna is optional|15–20 minute sauna/i);
    assert.doesNotMatch(html,/\d{1,2}:\d{2} (?:AM|PM)/);
    assert.match(html,/Logged today/);
    assert.doesNotMatch(html,/Weak-point pump primer|View today&#x27;s exercises|of 9,000|18,000|missed workout/i);
  } finally { today='2026-09-09'; }
  today='2027-01-02';
  try {
    const html=renderToStaticMarkup(React.createElement(DashboardPageClient,{...dashboardProps(),workoutDayStatuses:[],trainingDayOfWeek:6}));
    assert.match(html,/Catch-up &amp; weak-point pump \(2 Jan\)/);
    assert.match(html,/37 sets/);
    assert.match(html,/Weak-point pump primer/);
    assert.match(html,/View today&#x27;s exercises/);
    assert.doesNotMatch(html,/No strength session scheduled today|hanging leg raise/i);
  } finally { today='2026-09-09'; }
  today='2027-01-09';
  try {
    const html=renderToStaticMarkup(React.createElement(DashboardPageClient,{...dashboardProps(),workoutDayStatuses:[],trainingDayOfWeek:6}));
    assert.match(html,/Weak-point pump: glutes, abs and forearms/);
    assert.match(html,/18 sets/);
    assert.match(html,/Weak-point pump primer/);
    assert.match(html,/View today&#x27;s exercises/);
    assert.doesNotMatch(html,/No strength session scheduled today|weekly catch-up|hanging leg raise/i);
  } finally { today='2026-09-09'; }
  today='2026-12-19';
  try {
    const html=renderToStaticMarkup(React.createElement(DashboardPageClient,{...dashboardProps(),workoutDayStatuses:[],trainingDayOfWeek:6}));
    assert.match(html,/Weak-point pump: glutes, abs and forearms/);
    assert.match(html,/Weak-point pump primer/);
    assert.doesNotMatch(html,/hanging leg raise|sauna only|weekly catch-up/i);
  } finally { today='2026-09-09'; }
  today='2026-12-20';
  try {
    const html=renderToStaticMarkup(React.createElement(DashboardPageClient,{...dashboardProps(),workoutDayStatuses:[],trainingDayOfWeek:0}));
    assert.match(html,/Catch-up &amp; weak points/);
    assert.match(html,/High-to-Low Cable Chest Press/);
    assert.match(html,/Catch-up primer/);
    assert.match(html,/Chest, shoulder &amp; hip prep block/);
    assert.match(html,/Before training/);
    assert.doesNotMatch(html,/hanging leg raise|sauna only|weak-point pump primer|zero lifting/i);
  } finally { today='2026-09-09'; }
  today='2026-12-05';
  try {
    const html=renderToStaticMarkup(React.createElement(DashboardPageClient,{...dashboardProps(),workoutDayStatuses:[{planId:'one-off-plan:2026-12-05',dayOfWeek:6,status:'start'}],trainingDayOfWeek:6}));
    assert.match(html,/Saturday catch-up/);
    assert.match(html,/View today&#x27;s exercises/);
    assert.doesNotMatch(html,/No strength session scheduled today/);
  } finally { today='2026-09-09'; }
});

test("the same upper-body primer follows Sunday's catch-up when resumed, without changing the recurring split", async () => {
  const { getOneOffWorkoutDayForDate } = load("src/lib/one-off-workout-plans.ts");
  const { getPlanDay } = load("src/lib/plan-preview.ts");
  const mobility = load("src/lib/mobility.ts");
  const { MobilityPageClient } = load("src/components/mobility/MobilityPageClient.tsx");
  const openSessions = [];
  stubs["@/lib/db"] = { prisma: {
    workoutSession: { findMany: async () => openSessions },
    workoutPlan: { findFirst: async ({ where }) => getPlanDay(where.dayOfWeek) },
  } };
  stubs["@/lib/workout-plan-seed"] = { ensureDefaultWorkoutPlans: async () => {} };
  const { resolveActiveTrainingSession } = load("src/lib/active-training-session.ts");
  const resolveFor = (date) => resolveActiveTrainingSession("test", "America/New_York", new Date(date));
  const catchUp = getOneOffWorkoutDayForDate("2026-12-20");

  assert.equal((await resolveFor("2026-12-19")).sessionKey, "SATURDAY_ACCESSORY");
  const sunday = await resolveFor("2026-12-20");
  assert.equal(sunday.source, "today-plan");
  assert.equal(sunday.planDayOfWeek, 0);
  assert.equal(sunday.sessionName, catchUp.sessionName);
  assert.equal((await resolveFor("2026-12-25")).sessionKey, "REST");
  assert.equal((await resolveFor("2026-12-26")).sessionKey, "REST");
  assert.equal((await resolveFor("2026-12-27")).sessionKey, "UPPER_WEAK_POINTS");
  assert.equal((await resolveFor("2026-12-28")).sessionKey, "LOWER_A");
  assert.equal((await resolveFor("2027-01-03")).sessionKey, "REST");
  openSessions.push({
    trainingDate: new Date("2026-12-20"),
    workoutPlanId: "catch-up",
    workoutPlan: { ...catchUp, isActive: false },
    notes: JSON.stringify({ label: catchUp.sessionName, source: "plan", oneOffDate: "2026-12-20" }),
  });
  const resumed = await resolveFor("2026-12-21");
  assert.equal(resumed.isResumed, true);
  assert.equal(resumed.source, "open-session");
  assert.equal(resumed.sessionKey, sunday.sessionKey);
  for (const [session, weekday] of [[sunday, 0], [resumed, 1]]) {
    const programDay = mobility.getMobilityProgramDay(session.sessionKey, weekday);
    const html = renderToStaticMarkup(React.createElement(MobilityPageClient, {
      dayOfWeek: programDay,
      sessionName: session.sessionName,
      isResumedSession: session.isResumed,
      completedTypes: [],
    }));
    assert.match(html, /Catch-up primer/);
    assert.match(html, /Chest, shoulder &amp; hip prep block/);
    assert.match(html, /Mark primer complete/);
    assert.match(html, /Mark recovery complete/);
    assert.doesNotMatch(html.replace(/<[^>]+>/g, " "), /Sauna only|Friday|Upper C|No later recovery scheduled/i);
  }
  openSessions[0].workoutPlan = { ...getPlanDay(6), dayOfWeek: 0, sessionName: "Sunday — Weak-point pump: glutes, abs and forearms" };
  openSessions[0].notes = null;
  assert.equal((await resolveFor("2026-12-21")).sessionKey, "SATURDAY_ACCESSORY");
});
test("Dashboard shows two rest days, Upper & Weak Points with its own warm-up, then Lower A", () => {
  const render = (todayDate, trainingDayOfWeek) => renderToStaticMarkup(React.createElement(DashboardPageClient, {
    ...dashboardProps(), trainingDayOfWeek,
    ledgerBrief: { todayDate, plannedWorkingSets: 124, completedWorkingSets: 68 },
    workoutDayStatuses: [1, 2, 3, 4, 0].map(dayOfWeek => ({ dayOfWeek, status: "start" })),
  }));
  for (const [date, weekday] of [["2026-12-25", 5], ["2026-12-26", 6]]) {
    const rest = render(date, weekday);
    assert.match(rest, /Complete rest/);
    assert.doesNotMatch(rest, /Upper C|Weak-point pump|Before training/);
  }
  const html = render("2026-12-27", 0);
  assert.match(html, /<h2[^>]*>Upper &amp; Weak Points<\/h2>/);
  assert.doesNotMatch(html, /Christmas|catch-up/i);
  assert.match(html, /18 sets \+ 2 optional/);
  assert.match(html, /~52 min/);
  assert.match(html, /Friday 25, Rest/);
  assert.match(html, /Saturday 26, Rest/);
  assert.match(html, /Sunday 27, Today/);
  assert.match(html, /Upper &amp; Weak Points primer/);
  assert.doesNotMatch(html, /Sauna only|Lateral Raise|Farmer Walk|Reverse Pec Deck/i);
  const monday = render("2026-12-28", 1);
  assert.match(monday, /Lower A/);
  assert.doesNotMatch(monday, /Upper &amp; Weak Points/);
});

test("Friday dashboard shows Upper C and its matching primer", () => {
  today = "2026-12-11";
  try {
    const html = renderToStaticMarkup(React.createElement(DashboardPageClient, { ...dashboardProps(), workoutDayStatuses: [], trainingDayOfWeek: 5 }));
    assert.match(html, /Upper C/);
    assert.match(html, /Upper C &amp; carries primer/);
    assert.doesNotMatch(html, /No strength session scheduled today/);
  } finally { today = "2026-09-09"; }
});
test("Sunday dashboard surfaces optional Weekly Catch-Up Generator without turning rest into a missed workout", () => {
  const pageSource = readFileSync("src/app/(app)/page.tsx", "utf8");
  assert.match(pageSource, /showSundayCatchUp/);
  assert.match(pageSource, /WeeklyCatchUpBuilder/);
  const catchUpSource = readFileSync("src/components/workout/WeeklyCatchUpBuilder.tsx", "utf8");
  assert.match(catchUpSource, /Optional Weekly Catch-Up Generator/);
  assert.match(catchUpSource, /Sunday is a complete rest day/);
  today = "2027-01-03";
  try {
    const html = renderToStaticMarkup(
      React.createElement(DashboardPageClient, {
        ...dashboardProps(),
        workoutDayStatuses: [],
        trainingDayOfWeek: 0,
        catchUpSlot: React.createElement("div", null, "Optional Weekly Catch-Up Generator"),
      })
    );
    assert.match(html, /Complete Rest Day/);
    assert.match(html, /Optional Weekly Catch-Up Generator/);
    assert.doesNotMatch(html, /missed workout|sauna only|15–20 minute sauna/i);
  } finally { today = "2026-09-09"; }
});
test('logged step totals no longer trigger a mobility query or automatic mode',()=>{
  const page=readFileSync('src/app/(app)/mobility/page.tsx','utf8');
  assert.doesNotMatch(page,/getStepsEntries|highStepLoad/);
  const source=readFileSync('src/components/mobility/MobilityPageClient.tsx','utf8');
  assert.doesNotMatch(source,/highStepLoad \|\||recentStepTotal >|Required when soles are irritated or step load is high/);
});
