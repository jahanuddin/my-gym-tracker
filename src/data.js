"use strict";

const LEGACY_KEY = "my-gym-tracker-v1";
const KEY = "my-gym-tracker-v2";
const MAX_TIMESTAMP = 8640000000000000;
const copy = value => JSON.parse(JSON.stringify(value));
const uid = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
const setTypes = { working:"Working", warmup:"Warm-up", superset:"Superset", drop:"Drop set", failure:"Failure", amrap:"AMRAP", circuit:"Circuit" };
const groups = ["Quadriceps", "Glutes", "Hamstrings", "Adductors", "Calves", "Chest", "Back", "Shoulders", "Triceps", "Biceps", "Arms", "Core", "Cardio"];
const legacyGroups = ["Quadriceps, Glutes", "Quadriceps", "Hamstrings", "Adductors", "Glutes", "Calves"];
const setRow = (weight = 0, reps = 10) => ({ type: "working", weight, reps, rest: null, minutes: null, rir: null, rpe: null, done: false });
const blankExercise = () => ({
  key: uid(), name: "", muscle: "", equipment: "", rest: 90, settings: "", notes: "",
  difficulty: null, increment: null, superset: "", sets: [setRow()]
});
function legExercises(sets) {
  return PLAN.map((exercise, index) => ({
    ...blankExercise(), key: exercise.id, name: exercise.name, muscle: legacyGroups[index],
    equipment: "Technogym", rest: exercise.rest,
    sets: exercise.sets.map(([weight, reps], row) => ({
      ...setRow(weight, reps), ...(sets ? {
        weight: sets[index][row].weight, reps: sets[index][row].reps, done: sets[index][row].done
      } : {})
    }))
  }));
}

const LEG_ROUTINE_ID = "leg-day";
const legRoutine = () => ({ id: LEG_ROUTINE_ID, name: "Leg day", kind: "Lower body", exercises: legExercises() });
const emptyDeleted = () => ({ routines: [], history: [], unfinished: [] });

function machineExercise(machine) {
  return {
    ...blankExercise(), key: machine.id, name: machine.name, muscle: machine.muscles,
    equipment: [machine.brand ?? "Technogym",machine.equipment].filter(Boolean).join(" · "), rest: machine.rest,
    sets: machine.sets.map(([weight, reps]) => setRow(weight, reps))
  };
}

const PUSH_ROUTINE_ID = "chest-shoulders-triceps";
const PULL_ROUTINE_ID = "back-biceps";
const ARMS_ROUTINE_ID = "biceps-triceps";
const presets = [
  { flag: "pushRoutineAdded", id: PUSH_ROUTINE_ID, name: "Chest, Shoulders & Triceps", machines: PUSH_MACHINES },
  { flag: "pullRoutineAdded", id: PULL_ROUTINE_ID, name: "Back & Biceps", machines: PULL_MACHINES },
  { flag: "armsRoutineAdded", id: ARMS_ROUTINE_ID, name: "Biceps & Triceps", machines: ARM_ROUTINE_EXERCISES }
];
function withPresets(saved) {
  const result = { ...saved, routines: [...saved.routines] };
  for (const {flag, id, name, machines} of presets) {
    if (result[flag]) continue;
    const exists = result.routines.some(item => item.id === id) ||
      result.deleted.routines.some(item => item.routine.id === id);
    if (!exists) {
      if (result.routines.length >= 500) continue;
      result.routines.push({ id, name, kind: "Upper body", exercises: machines.map(machineExercise) });
    }
    result[flag] = true;
  }
  return result;
}
const emptyTimer = () => ({ deadline: 0, remaining: null, name: "" });
const defaultTimerPreferences = () => ({ duration: null, sound: false, keepAwake:false, vibrateRest:false, vibrateSets:false });
function freshState() {
  return withPresets({
    version: 2, theme: "dark", unit:"kg", accent:"lime", routines: [legRoutine()], history: [], plans: [],
    deleted: emptyDeleted(), active: null, timer: emptyTimer(), timerPreferences: defaultTimerPreferences(),
    coach: emptyCoach(), dashboard: dashboardDefaults(), backup:initialBackup(), weeklyGoal:3, autoCollapse:true
  });
}
const between = (v, min, max) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const whole = (v, min, max) => Number.isInteger(v) && between(v, min, max);
const text = (v, max = 200) => typeof v === "string" && v.length <= max;
const id = v => text(v) && v.length > 0;
const date = v => text(v, 64) && Number.isFinite(Date.parse(v));
const day = v => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  date(v) && new Date(v).toISOString().slice(0, 10) === v;
const list = (v, test, max = 10000) => Array.isArray(v) && v.length <= max && v.every(test);
const nullable = (v, test) => v === null || test(v);
const validLegacySet = s => s && between(s.weight, 0, 1000) && whole(s.reps, 1, 200) && typeof s.done === "boolean";
const validLegacySets = sets => Array.isArray(sets) && sets.length === PLAN.length &&
  PLAN.every((e, i) => list(sets[i], validLegacySet) && sets[i].length === e.sets.length);

function migrate(old) {
  if (!validLegacySets(old?.sets) ||
      !list(old.history, h => h && id(h.id) && date(h.date) && validLegacySets(h.sets), Infinity)) {
    throw new Error("Invalid version 1 backup");
  }
  const result = freshState();
  const exercises = legExercises(old.sets);
  result.routines[0].exercises = exercises.map(e => ({ ...e, sets: e.sets.map(s => ({ ...s, done: false })) }));
  if (exercises.some(e => e.sets.some(s => s.done))) {
    result.active = { ...copy(result.routines[0]), exercises, notes: "", elapsed: 0, runningSince: null };
  }
  result.history = old.history.map(h => ({
    id: h.id, date: h.date, name: "Leg day", duration: null, notes: "", exercises: legExercises(h.sets)
  }));
  result.backup=migratedBackup(result.history);
  if (between(old.deadline, 0, MAX_TIMESTAMP)) {
    result.timer = { ...emptyTimer(), deadline: old.deadline, name: text(old.timerName) ? old.timerName : "" };
  }
  return result;
}
const validSet = s => s && Object.prototype.hasOwnProperty.call(setTypes, s.type) && between(s.weight, 0, 1000) &&
  whole(s.reps, 1, 200) && nullable(s.rest, v => whole(v, 0, 3600)) &&
  nullable(s.minutes, v => between(v, 0.1, 1440)) && nullable(s.rir, v => whole(v, 0, 10)) && nullable(s.rpe, v => between(v, 1, 10)) &&
  typeof s.done === "boolean" && optional(s.side, value=>["both","left","right"].includes(value));
const validExercise = e => e && id(e.key) && text(e.name) && e.name.trim() && text(e.muscle) &&
  text(e.equipment) && whole(e.rest, 0, 3600) && text(e.settings) && text(e.notes, 2000) &&
  optional(e.gym,validGymRef) && optional(e.swappedFrom,id) && optional(e.repRange,v=>v==="" || Boolean(parseRepRange(v))) &&
  optional(e.shortPriority,value=>["auto","keep","optional"].includes(value)) && optional(e.skipped,value=>typeof value==="boolean") && optional(e.collapsed,value=>typeof value==="boolean") &&
  text(e.superset, 40) && optional(e.circuit,group=>text(group,40)) && (e.increment === undefined || nullable(e.increment, v => between(v, 0.01, 100))) && nullable(e.difficulty, v => whole(v, 1, 5)) && list(e.sets, validSet, 100) && e.sets.length;
function validRemovedExercises(entries,count) {
  return list(entries,entry=>entry && id(entry.id) && whole(entry.position,0,count+entries.length-1) &&
    validExercise(entry.exercise),Infinity) &&
    new Set(entries.map(entry=>entry.id)).size===entries.length &&
    new Set(entries.map(entry=>entry.position)).size===entries.length;
}
const validRoutine = r => r && optional(r.gym,validGymRef) && id(r.id) && text(r.name) && r.name.trim() && text(r.kind) &&
  list(r.exercises, validExercise, 100) && r.exercises.length &&
  optional(r.removedExercises,entries=>validRemovedExercises(entries,r.exercises.length));
const validSession = h => h && optional(h.programId,id) &&
  optional(h.programDay,day) && optional(h.gym,validGymRef) && id(h.id) && date(h.date) && text(h.name) && text(h.notes, 2000) &&
  nullable(h.duration, v => between(v, 0, Number.MAX_SAFE_INTEGER)) && list(h.exercises, validExercise, 100);
const validPlan = p => p && id(p.id) && id(p.routineId) && day(p.day);
const validActiveWorkout = a => validRoutine(a) && text(a.notes,2000) &&
  optional(a.programId,id) && optional(a.programStep,n=>whole(n,0,Number.MAX_SAFE_INTEGER)) && optional(a.programDay,day) &&
  optional(a.focus,value=>typeof value==="boolean") && optional(a.focusExercise,index=>whole(index,0,99)) &&
  optional(a.logDay,day) && optional(a.historicalMinutes,n=>nullable(n,value=>between(value,0,1440))) &&
  between(a.elapsed,0,Number.MAX_SAFE_INTEGER) && nullable(a.runningSince,v=>between(v,0,MAX_TIMESTAMP));
function validDeletedWorkouts(entries) {
  return list(entries,entry=>entry && id(entry.id) && whole(entry.discardedAt,0,MAX_TIMESTAMP) &&
    typeof entry.wasRunning==="boolean" && validActiveWorkout(entry.workout) &&
    entry.workout.runningSince===null && (!entry.wasRunning || !entry.workout.logDay),Infinity) &&
    new Set(entries.map(entry=>entry.id)).size===entries.length;
}
const validDeleted = d => d && list(d.routines, entry => entry && validRoutine(entry.routine) &&
  list(entry.plans, p => validPlan(p) && p.routineId === entry.routine.id, 5000), Infinity) &&
  list(d.history, validSession, Infinity) && optional(d.unfinished,validDeletedWorkouts);
function readState(raw) {
  if (raw?.version === undefined || raw.version === 1) return migrate(raw);
  if (raw.version !== 2 || !["dark", "light"].includes(raw.theme) ||
      presets.some(({flag}) => raw[flag] !== undefined && typeof raw[flag] !== "boolean") ||
      !list(raw.routines, validRoutine, 500) ||
      new Set(raw.routines.map(r => r.id)).size !== raw.routines.length ||
      !list(raw.history, validSession, Infinity) || !list(raw.plans, validPlan, 5000) ||
      (raw.deleted !== undefined && !validDeleted(raw.deleted)) || !optional(raw.coach,validCoach) ||
      !optional(raw.dashboard,validDashboard) || !optional(raw.backup,validBackup) ||
      !optional(raw.unit,unit=>["kg","lb"].includes(unit)) ||
      !optional(raw.accent,accent=>["lime","blue","amber"].includes(accent)) ||
      !optional(raw.muscleGoal,validMuscleGoal) ||
      !optional(raw.weeklyGoal,goal=>whole(goal,1,7)) ||
      !optional(raw.autoCollapse,value=>typeof value==="boolean") ||
      !nullable(raw.active,validActiveWorkout) ||
      !between(raw.timer?.deadline, 0, MAX_TIMESTAMP) || !text(raw.timer.name) ||
      (raw.timer.remaining !== undefined && !nullable(raw.timer.remaining, v => between(v, 1, 3600000))) ||
      (raw.timerPreferences !== undefined && !(raw.timerPreferences &&
        nullable(raw.timerPreferences.duration, v => whole(v, 15, 600)) && typeof raw.timerPreferences.sound === "boolean" &&
        ["keepAwake","vibrateRest","vibrateSets"].every(key=>optional(raw.timerPreferences[key],value=>typeof value==="boolean"))))) {
    throw new Error("Invalid version 2 backup");
  }
  let active=raw.active;
  const now=Date.now();
  if (active?.runningSince > now) {
    // The device clock may have moved back since the workout was started.
    active={...active,runningSince:now};
  }
  return withPresets({
    ...raw, active, unit:raw.unit ?? "kg", accent:raw.accent ?? "lime", deleted: {...emptyDeleted(), ...raw.deleted}, timer: { ...emptyTimer(), ...raw.timer },
    timerPreferences:{...defaultTimerPreferences(),...raw.timerPreferences}, coach:{...emptyCoach(),...raw.coach},
    dashboard:raw.dashboard ?? dashboardDefaults(), backup:raw.backup ?? migratedBackup(raw.history), weeklyGoal:raw.weeklyGoal ?? 3,
    autoCollapse:raw.autoCollapse ?? true
  });
}

function totals(exercises) {
  let count = 0, volume = 0, slots = 0;
  for (const e of exercises) {
    slots += e.sets.length;
    for (const set of e.sets) {
      if (set.done) {
        count++;
        if (set.minutes === null && set.type !== "warmup") volume += set.weight * set.reps;
      }
    }
  }
  return { count, volume, slots };
}
const better = (a, b) => !b || a.weight > b.weight || (a.weight === b.weight && a.reps > b.reps);
function records(history) {
  const entries = new Map();
  for (const session of history) for (const e of session.exercises) for (const s of e.sets) {
    const key = sideOf(s) === "both" ? exerciseKey(e) : JSON.stringify([exerciseKey(e),sideOf(s)]);
    if (s.done && s.type !== "warmup" && s.minutes === null && s.weight > 0 && better(s, entries.get(key)?.set)) {
      const name = exerciseName(e) + (sideOf(s) === "both" ? "" : " · " + sideNames[sideOf(s)]);
      entries.set(key, { name, set: s });
    }
  }
  return entries;
}
function latestExercise(history, key) {
  for (const session of [...history].sort((a, b) => Date.parse(b.date) - Date.parse(a.date))) {
    const e = session.exercises.find(e => exerciseKey(e) === key && e.sets.some(s => s.done));
    if (e) return { exercise: e, date: session.date };
  }
  return null;
}
function localDay(date = new Date()) {
  const adjusted = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return adjusted.toISOString().slice(0, 10);
}
function elapsed(active, now = Date.now()) {
  return active.elapsed + (active.runningSince === null ? 0 : Math.max(0, now - active.runningSince));
}
