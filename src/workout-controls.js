"use strict";

let removedSet=null;
function lastExerciseSetup(previous,exercise) {
  const last=previous?.exercise;
  if (!last) return "";
  return (last.settings && last.settings!==exercise.settings ? `<p class="muted">Last setup · ${esc(last.settings)}</p>` : "") +
    (last.notes && last.notes!==exercise.notes ? `<p class="muted">Last exercise notes · ${esc(last.notes)}</p>` : "");
}
let workoutLock=null;
let pendingLock=false;
let wakeUnavailable=false;
function canHoldWakeLock() {
  const active=state.active;
  return Boolean(state.timerPreferences.keepAwake && active && !active.logDay &&
    active.runningSince!==null && route()==="workouts" && document.visibilityState==="visible");
}
function updateWakeStatus() {
  const item=$("wake-status");
  if (!item) return;
  const message=!state.timerPreferences.keepAwake ? "" :
    !navigator.wakeLock || wakeUnavailable ? "Screen wake lock unavailable right now." :
    workoutLock && !workoutLock.released ? "Screen will stay awake during this workout." :
    "Screen wake lock enabled for active workouts.";
  if (item.textContent!==message) item.textContent=message;
}
async function syncWakeLock() {
  updateWakeStatus();
  if (!canHoldWakeLock()) {
    if (workoutLock && !workoutLock.released) {
      const lock=workoutLock;
      workoutLock=null;
      try { await lock.release(); } catch {}
    }
    updateWakeStatus();
    return;
  }
  if (!navigator.wakeLock || pendingLock || (workoutLock && !workoutLock.released)) return;
  pendingLock=true;
  try {
    const lock=await navigator.wakeLock.request("screen");
    wakeUnavailable=false;
    if (!canHoldWakeLock()) await lock.release();
    else {
      workoutLock=lock;
      lock.addEventListener("release",()=>{
        if (workoutLock===lock) workoutLock=null;
        updateWakeStatus();
      });
    }
  } catch {wakeUnavailable=true;}
  finally {pendingLock=false;updateWakeStatus();}
}
function wakeToggle() {
  return button("wake-toggle","Keep screen awake",`aria-pressed="${Boolean(state.timerPreferences.keepAwake)}"`);
}

function previousSetInExercise(exercise,index) {
  const target=exercise.sets[index];
  if (!target || target.done) return null;
  return exercise.sets.slice(0,index).reverse().find(set=>set.done && set.type===target.type &&
    sideOf(set)===sideOf(target) && (set.minutes===null)===(target.minutes===null)) ?? null;
}
const skippedSets = exercises => exercises.filter(e=>e.skipped).reduce((n,e)=>n+e.sets.filter(s=>!s.done).length,0);
function restFor(exercise,set) {
  return state.timerPreferences.duration ?? set?.rest ?? exercise.rest;
}
function restExplanation(exercise,set) {
  const reason=state.timerPreferences.duration!==null ? " · workout override" :
    set?.rest!==null && set?.rest!==undefined ? " · set setting" : " · exercise default";
  return "Rest "+clock(restFor(exercise,set))+reason;
}
function refreshRestLabels() {
  if (!state.active) return;
  for (const label of $("content").querySelectorAll("[data-rest-explanation]")) {
    const exercise=state.active.exercises[Number(label.closest("[data-exercise]").dataset.exercise)];
    const set=exercise.sets[Number(label.closest("[data-set]")?.dataset.set)];
    label.textContent=restExplanation(exercise,set);
  }
}

function nextGroupedExercise(workout,exercise,row) {
  const set=exercise.sets[row];
  const type=set.type;
  if (type!=="superset" && type!=="circuit") return null;
  const group=exercise[type]?.trim();
  if (!group) return null;
  const round=exercise.sets.slice(0,row).filter(item=>item.type===type).length;
  const i=workout.exercises.indexOf(exercise);
  const order=[...workout.exercises.slice(i+1),...workout.exercises.slice(0,i)];
  return order.find(station=>{
    if (station.skipped || station[type]?.trim()!==group) return false;
    const stationSet=station.sets.filter(item=>item.type===type)[round];
    return stationSet && !stationSet.done;
  }) ?? null;
}

function firstStationForNextRound(workout,exercise,row) {
  const type=exercise.sets[row].type;
  if (type!=="superset" && type!=="circuit") return null;
  const group=exercise[type]?.trim();
  if (!group) return null;
  return workout.exercises.find(station=>!station.skipped && station[type]?.trim()===group &&
    station.sets.some(set=>set.type===type && !set.done)) ?? null;
}

const unfinishedExercise = exercise => !exercise.skipped && exercise.sets.some(set=>!set.done);
function nextUnfinishedExercise(workout,index) {
  return workout.exercises.slice(index+1).find(unfinishedExercise) ?? workout.exercises.find(unfinishedExercise);
}
function exerciseStatus(exercise) {
  const completed=exercise.sets.filter(set=>set.done).length;
  const count=completed+" of "+exercise.sets.length+(exercise.sets.length===1 ? " set" : " sets");
  return completed===exercise.sets.length ? count+" · Complete" : count;
}
function syncExerciseCard(card,exercise) {
  const collapsed=Boolean(exercise.collapsed);
  const label=collapsed ? "Expand" : "Collapse";
  const thumbnail=card.querySelector("[data-exercise-thumbnail]");
  thumbnail.hidden=collapsed || !thumbnail.firstElementChild;
  card.querySelector("[data-exercise-body]").hidden=collapsed;
  card.querySelector("[data-exercise-progress]").textContent=exerciseStatus(exercise);
  const toggle=card.querySelector('[data-action="toggle-exercise"]');
  toggle.textContent=label;
  toggle.setAttribute("aria-label",label+" "+exercise.name);
  toggle.setAttribute("aria-expanded",String(!collapsed));
}

function removedExercisesPanel(workout) {
  const removed=workout.removedExercises;
  if (!removed?.length) return "";
  return `<section class="panel" aria-labelledby="removed-exercises-title">
    <h2 id="removed-exercises-title" tabindex="-1">Removed exercises</h2>
    ${removed.map(({id,exercise})=>`<div class="item row between">
      <div><strong>${esc(exercise.name)}</strong><p class="muted">${exerciseStatus(exercise)}</p></div>
      ${button("restore-exercise","Restore",idAttr(id)+` aria-label="Restore ${esc(exercise.name)}"`)}</div>`).join("")}
    </section>`;
}
function removeWorkoutExercise(workout,index) {
  const removed=workout.removedExercises ??= [];
  // Positions include earlier removals so restoring in any order keeps the original slots.
  let position=index;
  for (const entry of [...removed].sort((a,b)=>a.position-b.position)) {
    if (entry.position<=position) position++;
  }
  const [exercise]=workout.exercises.splice(index,1);
  if (!exercise.name.trim()) exercise.name="Custom exercise";
  const entry={id:uid(),position,exercise};
  removed.unshift(entry);
  if (workout.focusExercise===index) delete workout.focusExercise;
  else if (workout.focusExercise>index) workout.focusExercise--;
  return entry;
}
function restoreWorkoutExercise(workout,id) {
  const removed=workout.removedExercises;
  const entry=removed?.find(item=>item.id===id);
  if (!entry || workout.exercises.length>=100) return null;
  const index=entry.position-removed.filter(item=>item.position<entry.position).length;
  const {exercise}=entry;
  delete exercise.collapsed;
  workout.exercises.splice(index,0,exercise);
  removed.splice(removed.indexOf(entry),1);
  if (!removed.length) delete workout.removedExercises;
  if (workout.focusExercise>=index) workout.focusExercise++;
  return {exercise,index};
}

function lastSetDetail(set,showEmpty=false) {
  if (!set?.done) return showEmpty ? "No matching set logged yet." : "";
  return set.minutes===null ? "" : "Last time · "+fmt(set.minutes)+" min";
}
function previousSetHint(set,field) {
  if (!set?.done || set.minutes!==null) return "";
  const value=field==="weight" ? massLabel(set.weight) : set.reps;
  return "(last "+value+")";
}
function setLoadInputs(set,previous,rowKey) {
  const hint=field=>rowKey ? {hintId:"previous-"+field+"-"+rowKey,hintText:previousSetHint(previous,field)} : undefined;
  return massInput("Weight","weight",set.weight,0,1000,hint("weight"))+
    numeric("Reps","reps",set.reps,1,200,1,hint("reps"));
}
function refreshPreviousSets(card,exercise) {
  const history=latestExercise(state.history,exerciseKey(exercise));
  for (const row of card.querySelectorAll("[data-set]")) {
    const index=Number(row.dataset.set);
    const previous=comparableSet(exercise.sets[index],index,exercise.sets,history?.exercise.sets);
    const detail=row.querySelector("[data-last-set-detail]");
    const detailText=lastSetDetail(previous,focusMode);
    detail.textContent=detailText;
    detail.hidden=!detailText;
    for (const hint of row.querySelectorAll("[data-previous-for]")) {
      const field=hint.dataset.previousFor;
      const hintText=previousSetHint(previous,field);
      hint.textContent=hintText;
      hint.hidden=!hintText;
      const input=row.querySelector('[data-field="'+field+'"]');
      if (hintText) input.setAttribute("aria-describedby",hint.id);
      else input.removeAttribute("aria-describedby");
    }
  }
}

function saveUnfinishedWorkouts(unfinished,active=state.active,timer=state.timer) {
  const previous=state;
  state={...state,active,timer,deleted:{...state.deleted,unfinished}};
  if (persist()) return true;
  state=previous;
  return false;
}
function discardUnfinishedWorkout() {
  const active=state.active;
  if (!active || !confirm("Move this unfinished workout to Deleted items?")) return;
  const discardedAt=Date.now();
  const entry={id:uid(),discardedAt,wasRunning:active.runningSince!==null && !active.logDay,
    workout:{...active,elapsed:elapsed(active,discardedAt),runningSince:null}};
  if (!saveUnfinishedWorkouts([entry,...state.deleted.unfinished],null,emptyTimer())) return;
  removedSet=null;
  focusMode=false;
  trashedItem={kind:"unfinished",id:entry.id,name:active.name};
  notify("Unfinished workout moved to Deleted items.");
  render();
  $("content").querySelector('[data-action="restore-unfinished-workout"]')?.focus();
}
function restoreUnfinishedWorkout(id) {
  const entry=state.deleted.unfinished.find(item=>item.id===id);
  if (!entry) return;
  if (state.active) return notify("Save your active workout or move it to Deleted items first.");
  if (editor) return notify("Save or cancel routine edits first.");
  const active={...entry.workout,runningSince:entry.wasRunning ? Date.now() : null};
  if (!saveUnfinishedWorkouts(state.deleted.unfinished.filter(item=>item!==entry),active,emptyTimer())) return;
  if (trashedItem?.id===id) trashedItem=null;
  removedSet=null;
  shortDraft=null;
  focusMode=Boolean(active.focus);
  notify("Unfinished workout restored.");
  go("workouts");
}
function purgeUnfinishedWorkout(id) {
  const remaining=state.deleted.unfinished.filter(item=>item.id!==id);
  if (remaining.length===state.deleted.unfinished.length || !confirm("Permanently delete this unfinished workout?")) return;
  if (!saveUnfinishedWorkouts(remaining)) return;
  if (trashedItem?.id===id) trashedItem=null;
  notify("Unfinished workout permanently deleted.");
  render();
}
