"use strict";

const workoutSections = [["workouts","Routines"],["program","Program"],["library","Exercise library"],["gyms","Gym profiles"]];
const progressSections = [["stats","Stats"],["calendar","Calendar"],["analytics","History"],["recovery","Recovery"],["ai","AI review"]];
const sectionAliases = {deleted:"workouts",muscles:"stats",apple:"recovery",csv:"analytics"};
const sectionFor = route => sectionAliases[route] ?? route;
function mainSection(route) {
  const section=sectionFor(route);
  if (workoutSections.some(([key])=>key===section)) return "workouts";
  if (progressSections.some(([key])=>key===section)) return "stats";
  return section;
}
function sectionNavigation(route) {
  const parent=mainSection(route);
  if (parent!=="workouts" && parent!=="stats") return "";
  const links=parent==="stats" ? progressSections : workoutSections;
  const linksView=`<nav class="section-nav" aria-label="${parent==="stats" ? "Progress sections" : "Workout sections"}">${
    links.map(([key,title])=>`<a href="#${key}" ${key===sectionFor(route) ? 'aria-current="page"' : ""}>${title}</a>`).join("")
  }</nav>`;
  return route==="workouts" && (state.active || editor || shortDraft) ?
    `<details class="workouts-menu"><summary>Workout sections</summary>${linksView}</details>` : linksView;
}

const initialBackup = () => ({lastExport:null,pendingSince:null,snoozedUntil:0});
const validBackup = backup => backup && nullable(backup.lastExport,n=>between(n,0,8640000000000000)) &&
  nullable(backup.pendingSince,n=>between(n,0,8640000000000000)) && between(backup.snoozedUntil,0,8640000000000000);
function migratedBackup(history) {
  let earliest=Infinity;
  for (const workout of history) earliest=Math.min(earliest,Date.parse(workout.date));
  return {...initialBackup(),pendingSince:Number.isFinite(earliest) ? Math.max(0,earliest) : null};
}
function noteWorkoutChange(now = Date.now()) {
  state.backup.pendingSince ??= now;
}
function backupReminder() {
  const backup=state.backup;
  const due=backup.pendingSince!==null && Date.now()>=backup.snoozedUntil &&
    Date.now()-(backup.lastExport ?? backup.pendingSince)>=7*86400000;
  return due ? `<section class="panel"><h2>Back up your workouts</h2><p class="muted">You have workouts to back up. Save a JSON copy from Settings.</p>
    <div class="row">${link("settings","Open backup settings")}${button("backup-snooze","Remind me in a week")}</div></section>` : "";
}
function storageProtectionPanel() {
  return `<section class="panel"><h2>Storage protection</h2>
    <p id="storage-protection" role="status" class="muted">Checking browser support…</p>
    ${typeof navigator.storage?.persist==="function" ? button("storage-persist","Request persistent storage") : ""}
    <p class="muted">Keep a JSON copy in case you clear website data or change devices.</p></section>`;
}
async function showStorageProtection(request=false) {
  const output=$("storage-protection");
  if (!output) return;
  const storage=navigator.storage;
  if (typeof storage?.persisted!=="function") {
    output.textContent="Persistent storage is unavailable in this browser.";
    return;
  }
  try {
    const granted=request && typeof storage.persist==="function" ? await storage.persist() : await storage.persisted();
    output.textContent=granted ? "Browser granted persistent storage." :
      request ? "Browser kept its usual storage policy." : "Browser-managed storage.";
    const control=output.parentElement?.querySelector('[data-action="storage-persist"]');
    if (control) control.disabled=granted;
  } catch {
    output.textContent="The browser could not check persistent storage.";
  }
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

const recordTypes = {weight:"Heaviest load", reps:"Best at rep count", estimate:"Estimated 1RM"};
function recordAwards(history, onlySession=null) {
  const best=new Map();
  const awards=[];
  const sessions=[...history].reverse().sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
  for (const session of sessions) {
    const earned=new Map();
    for (const exercise of session.exercises) for (const set of exercise.sets) {
      if (!strengthSet(set) || set.weight<=0) continue;
      const side=sideOf(set), identity=exerciseKey(exercise);
      const values=[["weight",set.weight],["reps",set.weight],["estimate",estimatedOneRepMax(set)]];
      for (const [type,value] of values) {
        if (value===null) continue;
        const key=JSON.stringify([identity,side,type,type==="reps" ? set.reps : null]);
        if (value<=(best.get(key) ?? 0)) continue;
        best.set(key,value);
        earned.set(key,{type,value,reps:set.reps,date:session.date,name:exerciseName(exercise)+
          (side==="both" ? "" : " · "+sideNames[side])});
      }
    }
    if (onlySession===session.id) return [...earned.values()];
    if (!onlySession && earned.size) {
      awards.unshift(...earned.values());
      if (awards.length>6) awards.length=6;
    }
  }
  return awards;
}
function recentRecordCard(history) {
  const records=recordAwards(history);
  return `<section class="panel"><h2>Recent PRs</h2>${records.length ? records.map(record=>`<div class="item row between">
    <div><strong>${esc(record.name)}</strong><p class="muted">${record.type==="reps" ? record.reps+"-rep record" : recordTypes[record.type]} · ${esc(when(record.date))}</p></div>
    <strong>${fmt(record.value)} kg${record.type==="weight" ? " × "+record.reps : ""}</strong></div>`).join("") :
    empty("Log a weighted working set to start tracking records.")}</section>`;
}
