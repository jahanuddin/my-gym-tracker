import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createContext, runInContext } from "node:vm";

const read = path => readFileSync(new URL("../"+path,import.meta.url),"utf8");
const sources = [...read("index.html").matchAll(/<script defer src="([^"]+)"/g)]
  .map(([,filename])=>({filename,code:read(filename)}));
class FixedDate extends Date {
  constructor(...args) {
    super(...(args.length ? args : [FixedDate.now()]));
  }
  static now() {
    return new Date(2026,11,2,12).getTime();
  }
}
function tracker(check) {
  const data=new Map();
  const elements=new Map();
  const element=()=>({addEventListener(){},setAttribute(){},querySelectorAll(){return [];},querySelector(){return null;}});
  const document={
    documentElement:{dataset:{}},
    getElementById(id) {
      if (!elements.has(id)) elements.set(id,element());
      return elements.get(id);
    },
    querySelector:element,
    addEventListener(){}
  };
  const context=createContext({
    assert,Date:FixedDate,document,crypto:globalThis.crypto,
    window:{addEventListener(){}},navigator:{},location:{hash:"#dashboard"},
    localStorage:{getItem:key=>data.get(key) ?? null,setItem:(key,value)=>data.set(key,value)},
    setInterval(){},confirm:()=>true
  });
  for (const {filename,code} of sources) runInContext(code,context,{filename});
  return runInContext(check,context,{filename:"regression scenario"});
}

test("loads an unfinished workout after a device clock correction",()=>tracker(`
  const incoming=freshState();
  incoming.history=[{id:"saved",date:"2026-12-01T12:00:00Z",name:"Earlier session",notes:"",duration:60000,exercises:legExercises()}];
  incoming.active={...legRoutine(),notes:"Session in progress",elapsed:12345,runningSince:Date.now()+3600000,focus:true,focusExercise:3};
  incoming.active.exercises[0].sets[0].done=true;
  const restored=readState(JSON.parse(JSON.stringify(incoming)));
  assert.equal(restored.history[0].id,"saved");
  assert.equal(restored.active.notes,"Session in progress");
  assert.equal(restored.active.exercises[0].sets[0].done,true);
  assert.equal(restored.active.runningSince,Date.now());
  assert.equal(restored.active.focusExercise,3);
  assert.equal(elapsed(restored.active),12345);
`));

test("assigns mixed CSV weight-unit columns per row and flags ambiguous rows",()=>tracker(`
  const incoming=readWorkoutCSV([
    "Date,Workout Name,Exercise Name,Reps,Weight (kg),Weight (lb),Weight,Unit",
    "2026-12-01,Sample,Curl,8,10,,,",
    "2026-12-01,Sample,Curl,8,,22,,",
    "2026-12-01,Sample,Curl,8,10,22,,",
    "2026-12-01,Sample,Curl,8,,,12,kg",
    "2026-12-01,Sample,Curl,8,14,,,lb",
    "2026-12-01,Sample,Curl,8,,,30,",
  ].join("\\n"));
  const rows=incoming.workouts.values().next().value.exercises.get("curl").sets;
  assert.deepEqual(rows.map(({weight,unit})=>[weight,unit]),[[10,"kg"],[22,"lb"],[12,"kg"],[30,null]]);
  assert.equal(incoming.skipped,2);
  assert.equal(incoming.missingUnits,true);
`));

test("rejects impossible ISO dates without dropping other rows",()=>tracker(`
  assert.equal(parseWorkoutDate("2026-02-30T09:00:00Z"),null);
  assert.equal(parseWorkoutDate("2026-11-29T24:00:00Z"),null);
  assert.equal(parseWorkoutDate("2028-02-29T09:00:00+01:00"),"2028-02-29T08:00:00.000Z");
  assert.equal(parseWorkoutDate("2026-11-29 09:30:00 +0100"),"2026-11-29T08:30:00.000Z");
  const imported=readWorkoutCSV([
    "Date,Workout Name,Exercise Name,Reps,Weight (kg)",
    "2026-02-30T09:00:00Z,Invalid,Leg press,8,80",
    "2028-02-29T09:00:00Z,Valid,Leg press,8,85"
  ].join("\\n"));
  assert.equal(imported.skipped,1);
  assert.equal(imported.workouts.size,1);
`));

test("shows distinct exercise stats links for separate gyms",()=>tracker(`
  const first=exerciseAtGym(legExercises()[0],{id:"a",name:"Synthetic A",machines:[]});
  const second=exerciseAtGym(legExercises()[0],{id:"b",name:"Synthetic B",machines:[]});
  first.sets[0].done=true;
  second.sets[0].done=true;
  state.history=[{id:"record",date:"2026-12-01T12:00:00Z",name:"Sample",exercises:[first,second]}];
  const output=library();
  assert(output.includes(idAttr(exerciseKey(first))));
  assert(output.includes(idAttr(exerciseKey(second))));
  assert(output.includes("View stats · Synthetic A"));
  assert(output.includes("View stats · Synthetic B"));
`));

test("counts a workout started from the routine list toward today's programme",()=>tracker(`
  state.coach.program={id:"program",weekdays:[3,5],rotation:[LEG_ROUTINE_ID,ARMS_ROUTINE_ID],
    schedule:[[3,LEG_ROUTINE_ID],[5,ARMS_ROUTINE_ID]],lastDay:null,started:"2026-11-30",completed:0};
  start(legRoutine());
  assert.equal(state.active.programId,"program");
  assert.equal(state.active.programDay,"2026-12-02");
  state.active.exercises[0].sets[0].done=true;
  finish();
  assert.equal(state.history[0].programDay,"2026-12-02");
  assert.equal(nextProgram().date,"2026-12-04");
`));

test("recognises a fixed programme workout completed in the previous week",()=>tracker(`
  state.coach.program={id:"program",weekdays:[1],rotation:[LEG_ROUTINE_ID],schedule:[[1,LEG_ROUTINE_ID]],
    lastDay:"2026-11-30",started:"2026-11-23",completed:1};
  const history=[{date:"2026-11-29T12:00:00Z",programId:"program",programDay:"2026-11-30"}];
  assert.deepEqual(missedTrainingDays("2026-11-30","2026-12-06",history),[]);
  assert.deepEqual(missedTrainingDays("2026-11-30","2026-12-06",[]),["2026-11-30"]);
`));

test("uses identical limits for entering and storing pounds",()=>tracker(`
  state.unit="lb";
  for (const [min,max] of [[0,1000],[0.01,100],[0,100],[0.1,1000]]) {
    for (const weight of [min,max]) {
      assert.equal(storedMass(massFieldValue(weight,min,max),undefined,min,max),weight);
    }
  }
  const field={type:"number",min:String(displayMass(0.01,8)),max:String(displayMass(100,8)),
    value:String(displayMass(0.01,8)),step:"any",valueAsNumber:displayMass(0.01,8)};
  const exercise={increment:5};
  patchField(field,exercise,"increment");
  assert.equal(exercise.increment,0.01);
  assert.equal(field.value,+field.min);
`));

test("compares timed sets only to other timed sets",()=>tracker(`
  const lifting=setRow(25,12), cardio={...setRow(),minutes:5};
  assert.equal(comparableSet(cardio,0,[cardio],[lifting]),undefined);
  assert.equal(comparableSet(lifting,0,[lifting],[cardio]),undefined);
  assert.equal(comparableSet(cardio,1,[lifting,cardio],[lifting,cardio]),cardio);
`));

test("keeps zero-day progress questions in a valid date range",()=>tracker(`
  assert.equal(questionRange("how many workouts in the last 0 days?"),"1");
  assert.equal(questionRange("how has my bench changed over three months?"),"90");
  assert.equal(questionRange("training volume of all time"),"all");
`));

test("advances past skipped exercises and wraps to remaining work",()=>tracker(`
  const workout=legRoutine();
  const [first,completed,skipped,last]=workout.exercises;
  workout.exercises=[first,completed,skipped,last];
  completed.sets.forEach(set=>{set.done=true;});
  skipped.skipped=true;
  last.collapsed=true;
  assert.equal(nextUnfinishedExercise(workout,1),last);
  last.sets.forEach(set=>{set.done=true;});
  assert.equal(nextUnfinishedExercise(workout,3),first);
  first.sets.forEach(set=>{set.done=true;});
  assert.equal(nextUnfinishedExercise(workout,0),undefined);
`));

test("preserves the workout disclosure preference and accepts older backups",()=>tracker(`
  const saved=freshState();
  delete saved.autoCollapse;
  saved.active={...legRoutine(),notes:"",elapsed:0,runningSince:null};
  saved.active.exercises[0].collapsed=true;
  const loaded=readState(JSON.parse(JSON.stringify(saved)));
  assert.equal(loaded.autoCollapse,true);
  assert.equal(loaded.active.exercises[0].collapsed,true);
  saved.autoCollapse=false;
  assert.equal(readState(saved).autoCollapse,false);
`));

test("restores several removed exercises in their original order",()=>tracker(`
  const workout=legRoutine();
  const original=[...workout.exercises];
  const first=removeWorkoutExercise(workout,0);
  const second=removeWorkoutExercise(workout,0);
  const fourth=removeWorkoutExercise(workout,1);
  assert.deepEqual(workout.exercises,[original[2],original[4],original[5]]);
  restoreWorkoutExercise(workout,second.id);
  restoreWorkoutExercise(workout,first.id);
  restoreWorkoutExercise(workout,fourth.id);
  assert.deepEqual(workout.exercises,original);
  assert.equal(workout.removedExercises,undefined);
`));

test("preserves removed exercises and their logged sets in an unfinished workout backup",()=>tracker(`
  const saved=freshState();
  saved.active={...legRoutine(),notes:"",elapsed:0,runningSince:null,focus:true,focusExercise:1};
  const exercise=saved.active.exercises[0];
  exercise.notes="Keep this note";
  exercise.sets[0]={...setRow(71.5,11),done:true,rir:2};
  const entry=removeWorkoutExercise(saved.active,0);
  assert.equal(saved.active.focusExercise,0);
  assert.equal(totals(saved.active.exercises).count,0);
  const restored=readState(JSON.parse(JSON.stringify(saved))).active;
  restoreWorkoutExercise(restored,entry.id);
  assert.equal(restored.focusExercise,1);
  assert.deepEqual(restored.exercises[0],exercise);
  assert.equal(totals(restored.exercises).count,1);
`));

test("shows previous weight and reps beside the current values",()=>tracker(`
  const current=setRow(30,10);
  const prior={...setRow(25,12),done:true};
  const fields=setLoadInputs(current,prior,"1-0");
  assert(fields.includes("(last 25 kg)"));
  assert(fields.includes("(last 12)"));
  assert(fields.includes('value="30"'));
  assert(fields.includes('value="10"'));
  assert(fields.includes('aria-describedby="previous-weight-1-0"'));
  assert(fields.includes('aria-describedby="previous-reps-1-0"'));
  assert.equal(lastSetDetail(prior,true),"");
  assert.equal(lastSetDetail({...prior,minutes:8},true),"Last time · 8 min");
  assert.equal(lastSetDetail(null,true),"No matching set logged yet.");
  assert.equal(previousSetHint({...prior,done:false},"reps"),"");
  assert.equal(previousSetHint({...prior,minutes:8},"reps"),"");
  assert.equal(previousSetHint({...prior,weight:0},"weight"),"(last 0 kg)");
  state.unit="lb";
  assert.equal(previousSetHint(prior,"weight"),"(last 55.12 lb)");
  assert.equal(previousSetHint(prior,"reps"),"(last 12)");
`));

test("round-trips discarded workouts in backups and resumes without counting time in Deleted items",()=>tracker(`
  start(legRoutine());
  state.active.runningSince=Date.now()-120000;
  state.active.focus=true;
  state.active.focusExercise=1;
  state.active.notes="Sample unfinished note";
  state.active.exercises[0].sets[0]={...setRow(65,11),done:true,rir:2};
  removeWorkoutExercise(state.active,2);
  state.timer={deadline:Date.now()+45000,remaining:null,name:"Leg press"};
  discardUnfinishedWorkout();
  assert.equal(state.active,null);
  assert.equal(state.timer.deadline,0);
  assert.equal(state.history.length,0);
  state=readState(JSON.parse(localStorage.getItem(KEY)));
  const [entry]=state.deleted.unfinished;
  assert.equal(entry.workout.runningSince,null);
  assert.equal(entry.workout.elapsed,120000);
  assert.equal(entry.workout.notes,"Sample unfinished note");
  assert.equal(entry.workout.removedExercises.length,1);
  assert.equal(entry.workout.exercises[0].sets[0].weight,65);
  restoreUnfinishedWorkout(entry.id);
  assert.equal(state.active.runningSince,Date.now());
  assert.equal(state.active.elapsed,120000);
  assert.equal(state.active.focusExercise,1);
  assert.equal(state.active.exercises[0].sets[0].done,true);
  assert.equal(state.deleted.unfinished.length,0);
`));

test("preserves paused dates and active workouts when restoring an unfinished workout",()=>tracker(`
  const old=freshState();
  delete old.deleted.unfinished;
  state=readState(old);
  assert.equal(state.deleted.unfinished.length,0);
  start(legRoutine(),{logDay:"2026-12-01"});
  state.active.historicalMinutes=22;
  discardUnfinishedWorkout();
  const entry=state.deleted.unfinished[0];
  start(legRoutine());
  const active=state.active;
  restoreUnfinishedWorkout(entry.id);
  assert.equal(state.active,active);
  assert.equal(state.deleted.unfinished[0],entry);
  discardUnfinishedWorkout();
  restoreUnfinishedWorkout(entry.id);
  assert.equal(state.active.logDay,"2026-12-01");
  assert.equal(state.active.historicalMinutes,22);
  assert.equal(state.active.runningSince,null);
  assert.equal(state.deleted.unfinished.length,1);
  purgeUnfinishedWorkout(state.deleted.unfinished[0].id);
  assert.equal(state.deleted.unfinished.length,0);
`));

test("keeps an unfinished workout active if discarding fails to save",()=>tracker(`
  start(legRoutine());
  const active=state.active;
  localStorage.setItem(KEY,JSON.stringify(freshState()));
  discardUnfinishedWorkout();
  assert.equal(state.active,active);
  assert.equal(state.deleted.unfinished.length,0);
  assert.match($("warning").textContent,/Another tab changed/);
`));
