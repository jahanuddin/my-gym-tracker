"use strict";

const $ = id => document.getElementById(id);
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt = n => n.toLocaleString(undefined, { maximumFractionDigits: 1 });
const when = value => new Date(value).toLocaleDateString(undefined, { year:"numeric", month:"short", day:"numeric" });
const loadLabel = s => s.minutes == null ? massLabel(s.weight) + " × " + s.reps : fmt(s.minutes) + " min";
const clock = seconds => [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, "0")).join(":");
const kinds = ["Lower body","Upper body","Full body","Cardio","Custom"];
let state = freshState();
let editor = null;
let gymEditor = null;
let selectedMuscle = "Chest";
let trashedItem=null;

function notify(message) { $("message").textContent = message; }
const button = (action, label, opts = "") => `<button type="button" data-action="${action}" ${opts}>${label}</button>`;
const link = (route, label) => `<a href="#${route}">${label}</a>`;
const heading = (title, description = "") => `<h1>${esc(title)}</h1>${description ? `<p class="muted">${esc(description)}</p>` : ""}`;
const empty = message => `<p class="muted">${esc(message)}</p>`;
const metric = (n,label) => `<div class="panel"><strong>${esc(n)}</strong><small>${esc(label)}</small></div>`;
const idAttr = id => `data-id="${esc(id)}"`;
const sortedHistory = () => [...state.history].sort((a,b) => Date.parse(b.date) - Date.parse(a.date));
const statSelection = { range: "90", exercise: "", measure: "volume", side: "all" };
const findRoutine = id => state.routines.find(r => r.id === id);
const preferred = () => findRoutine(LEG_ROUTINE_ID) || state.routines[0];
const route = () => Object.keys(views).includes(location.hash.slice(1)) ? location.hash.slice(1) : "dashboard";
function go(next) {
  if (location.hash === "#" + next) render();
  else location.hash = next;
}
function planName(plan) { return esc(findRoutine(plan.routineId)?.name || "Routine removed"); }
function dashboard() {
  const last = sortedHistory()[0];
  const today = localDay();
  const monday = new Date();
  monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
  const week = sortedHistory().filter(h => localDay(new Date(h.date)) >= localDay(monday) && localDay(new Date(h.date)) <= today);
  const muscles = new Set(week.flatMap(h => h.exercises.filter(e => e.sets.some(s => s.done && s.type !== "warmup"))
    .flatMap(e => e.muscle.split(",").map(m => m.trim()).filter(Boolean))));
  const upcoming = state.plans.filter(p => p.day >= today && findRoutine(p.routineId)).sort((a,b) => a.day.localeCompare(b.day));
  const todayPlan = upcoming.find(p => p.day === today);
  const programNext = nextProgram();
  const programToday = !todayPlan && programNext?.date === today;
  const restDay = !todayPlan && programNext && programNext.date > today;
  const routine = todayPlan ? findRoutine(todayPlan.routineId) : programToday ? programNext.routine : restDay ? null : preferred();
  const consistency=weeklyConsistency(state.history,state.weeklyGoal);
  const days = new Set(week.map(h => localDay(new Date(h.date))));
  return heading("Dashboard") + dashboardLayout({
    today:`<section class="panel feature"><p class="muted">Today’s workout · ${esc(when(new Date()))}</p>
      <h2>${esc(state.active?.name || routine?.name || (restDay ? "No workout scheduled today" : "No routine yet"))}</h2>
      <p class="muted">${state.active ? "Unfinished workout saved on this device." : todayPlan ? "Planned for today" : routine ? "Ready to start" :
        restDay ? "Next · "+esc(programNext.routine.name)+" · "+esc(programNext.date) : "Create a routine in Workouts."}</p>
      <div class="row">${state.active ? button("continue","Continue unfinished workout",'class="primary"') : routine ? button(programToday ? "program-start" : "start","Quick-start workout",idAttr(routine.id)+' class="primary"') : link("workouts","Open workouts")}
      ${!state.active && routine ? button("short-open","Short workout",idAttr(routine.id)+(programToday ? ' data-program="true"' : "")) : ""}
      ${!state.active && last ? button("repeat","Repeat last workout") : ""}</div></section>`,
    metrics:`<div class="metrics">${metric(consistency.thisWeek+"/"+consistency.goal,"Weekly workouts")}${metric(consistency.streak+" wk","Goal streak")}${metric(massLabel(state.history.reduce((v,h)=>v+totals(h.exercises).volume,0)),"Working volume")}</div>`,
    weekly:`<section class="panel"><h2>Weekly training</h2><p>${days.size} of 7 days trained</p><p class="muted">${esc([...muscles].join(" · ") || "No muscle groups logged this week.")}</p>${link("calendar","See calendar and weekly review")}</section>`,
    upcoming:`<section class="panel"><h2>Upcoming workouts</h2>${programNext ? `<p>Program · ${esc(programNext.routine.name)} <small>${esc(programNext.date)}</small></p>${link("program","View program")}` : ""}${upcoming.slice(0,4).map(p=>`<p>${planName(p)} <small>${esc(p.day)}</small></p>`).join("") || empty("Nothing planned yet.")}${link("calendar","Open calendar")}</section>`,
    recent:`<section class="panel"><h2>Recent activity</h2>${sortedHistory().slice(0,4).map(h=>`<p>${esc(h.name)} <small>${esc(when(h.date))}</small></p>`).join("") || empty("No sessions saved yet.")}${link("analytics","View workout history")}</section>`,
    records:recentRecordCard(state.history),
    recovery:`<section class="panel"><h2>Recovery check-in</h2><p class="muted">Log how you feel and compare it with today’s training.</p>${link("recovery","Open recovery")}</section>`
  }) + backupReminder();
}
function recordList(best, limit = Infinity) {
  return [...best.values()].slice(0,limit).map(r => `<div class="item row between"><span>${esc(r.name)}</span><strong>${loadLabel(r.set)}</strong></div>`).join("") || empty("Complete a weighted working set to log a record.");
}
function input(label, field, value, attrs = "") {
  return `<label>${label}<input data-field="${field}" value="${esc(value)}" ${attrs}></label>`;
}
function numeric(label, field, value, min, max, step = 1, {hintId,hintText}={}) {
  const caption=hintId ? `<span class="set-field-caption"><span id="${hintId}-label">${label}</span>
    <small id="${hintId}" data-previous-for="${field}" ${hintText ? "" : "hidden"}>${esc(hintText)}</small></span>` : label;
  const attributes=hintId ? `aria-labelledby="${hintId}-label"${hintText ? ` aria-describedby="${hintId}"` : ""}` : "";
  return input(caption,field,value,`type="number" min="${min}" max="${max}" step="${step}" inputmode="${step === 1 ? "numeric" : "decimal"}" ${attributes}`);
}
function select(label, field, value, options) {
  return `<label>${label}<select data-field="${field}">${options.map(([key,name]) => `<option value="${esc(key)}" ${key === value ? "selected" : ""}>${esc(name)}</option>`).join("")}</select></label>`;
}
function area(label,field,value) {
  return `<label>${label}<textarea data-field="${field}" maxlength="2000">${esc(value)}</textarea></label>`;
}
function targetPreview(exercise) {
  const range = parseRepRange(exercise.repRange);
  const suggestion = workoutTarget(exercise);
  return (range ? `<p class="muted">Working rep range · ${range.join("–")}</p>` : "") +
    (suggestion ? `<div class="target"><strong>Next-session target${suggestion.index === undefined ? "" : " · Set " + (suggestion.index+1)}</strong>
      <p class="muted">${esc(suggestion.label)}</p>${suggestion.updates ? button("use-target",suggestion.action) :
        suggestion.weight === undefined ? "" : button("use-target","Use " + loadLabel(suggestion))}</div>` : "");
}
function exerciseCard(e,i,mode,length) {
  const building = mode === "edit";
  const reference = EXERCISE_CATALOG.find(p => p.id === e.key);
  if (!building && e.skipped) {
    const done=e.sets.filter(set=>set.done).length;
    return `<article class="panel" data-exercise="${i}"><div class="row between"><div><h3>${esc(e.name)}</h3>
      <p class="muted">Skipped · ${done} logged sets kept</p></div>${button("unskip-exercise","Undo skip")}</div></article>`;
  }
  const previous = building ? null : latestExercise(state.history,exerciseKey(e));
  const swap = swapOptions(e,building ? selectedGym() : activeGym());
  const canSaveSwap = !building && templateExerciseIndex(state.active,e) >= 0;
  const editIdentity = building || (!reference && !e.sets.some(s => s.done));
  const collapsed=!building && Boolean(e.collapsed);
  const toggleLabel=collapsed ? "Expand" : "Collapse";
  const bodyId="exercise-body-"+i;
  const picture=exercisePicture(reference,true);
  return `<article class="panel" data-exercise="${i}"><div class="row exercise-card-header">
    ${building ? picture : `<span data-exercise-thumbnail ${collapsed || !picture ? "hidden" : ""}>${picture}</span>`}
    <div class="exercise-card-title"><h3 tabindex="-1">${esc(e.name || "New exercise")}</h3>
    <small>${esc([e.muscle,e.equipment].filter(Boolean).join(" · "))}</small>
    ${building ? "" : `<small data-exercise-progress>${exerciseStatus(e)}</small>`}</div>
    ${building ? "" : button("toggle-exercise",toggleLabel,`aria-expanded="${!collapsed}" aria-controls="${bodyId}"
      aria-label="${toggleLabel} ${esc(e.name)}"`)}</div>
    <div id="${bodyId}" data-exercise-body ${collapsed ? "hidden" : ""}>
    ${!building ? `<div class="row exercise-rest-controls">${button("exercise-rest","Rest")}
      ${state.active.logDay ? "" : `<small data-rest-explanation>${restExplanation(e)}</small>`}</div>` : ""}
    ${!building && e.circuit ? `<p class="muted">Circuit · ${esc(e.circuit)}</p>` : ""}
    ${!building && e.settings ? `<p class="muted">Setup · ${esc(e.settings)}</p>` : ""}
    ${!building && e.notes ? `<p class="muted">Exercise notes · ${esc(e.notes)}</p>` : ""}
    ${lastExerciseSetup(previous,e)}
    ${reference ? `<p class="muted">${esc(reference.cue)}</p>${reference.warm ? `<p class="muted">Suggested warm-up · ${esc(reference.warm)}</p>` : ""}` : ""}
    ${previous ? `<p class="muted">Last logged ${esc(when(previous.date))}</p>` : ""}
    ${previous ? button("machine-stats","View exercise stats",idAttr(exerciseKey(e))) : ""}
    ${building ? "" : `<div data-target-preview>${targetPreview(e)}</div>`}
    <details ${building && !e.name ? "open" : ""}><summary>Exercise details</summary>
    <div class="fields">
    ${editIdentity ? input("Exercise name","name",e.name,'maxlength="200" required')+input("Muscle groups (comma-separated)","muscle",e.muscle,'maxlength="200" list="muscles"')+input("Equipment or machine model","equipment",e.equipment,'maxlength="200"') : ""}
    ${numeric("Default rest (s)","rest",e.rest,0,3600)}${numeric("Difficulty (1–5)","difficulty",e.difficulty,1,5)}
    ${massInput("Smallest weight increment","increment",e.increment,0.01,100)}
    ${building ? select("Short workout priority","shortPriority",e.shortPriority ?? "auto",[["auto","Automatic"],["keep","Keep"],["optional","Optional"]]) : ""}
    ${input("Rep range (optional)","repRange",e.repRange,'placeholder="10–12" maxlength="9"')}
    ${input("Machine settings","settings",e.settings,'maxlength="200"')}${input("Superset group","superset",e.superset,'maxlength="40"')}
    ${input("Circuit group","circuit",e.circuit,'maxlength="40"')}
    </div>${area("Exercise notes","notes",e.notes)}
    <p class="muted">For a circuit, give stations the same group name and mark their sets Circuit. Rest starts after the last station in each round.</p>
    ${select(building ? "Substitute exercise" : "Swap for today","substitution","",swap)}
    <p class="muted">Alternatives for the same muscle come first. If an exercise hurts, stop and choose a movement you can do comfortably.</p>
    ${canSaveSwap ? select("Swap in workout and routine","substitution-save","",swap.filter(([key])=>key!=="custom")) : ""}</details>
    <details><summary>Warm-up and plate calculator</summary>
      <div data-warmup-preview>${warmupPreview(e)}</div>
      ${plateCalculator(e,building)}
    </details>
    ${removedSet?.exercise===e ? `<p>${button("undo-removed-set","Undo remove set",e.sets.length>=100 ? "disabled" : "")}</p>` : ""}
    ${e.sets.map((s,j) => {
      const last=comparableSet(s,j,e.sets,previous?.exercise.sets);
      const detail=lastSetDetail(last);
      return `<div class="set" data-set="${j}"><div class="row between"><strong>Set ${j+1}</strong>
      ${building ? "" : `<small data-last-set-detail ${detail ? "" : "hidden"}>${detail}</small>`}
      ${building ? button("remove-set","Remove set",e.sets.length === 1 ? "disabled" : "") : button("tick",s.done ? "✓ Done" : "Mark done",`aria-pressed="${s.done}" aria-label="Set ${j+1} ${s.done ? "done" : "complete"}"`)}</div>
      <div class="fields">${setLoadInputs(s,last,building ? null : i+"-"+j)}
      ${select("Set type","type",s.type,Object.entries(setTypes))}
      ${select("Side","side",sideOf(s),Object.entries(sideNames))}</div>
      ${!building ? button("repeat-set","Repeat last set",previousSetInExercise(e,j) ? "" : "hidden") : ""}
      <details><summary>Set details</summary><div class="fields">${numeric("Rest (s)","rest",s.rest,0,3600)}${numeric("RIR","rir",s.rir,0,10)}${numeric("RPE","rpe",s.rpe,1,10,"any")}${numeric("Cardio time (min)","minutes",s.minutes,0.1,1440,"any")}</div>${!building ? button("remove-set","Remove set",e.sets.length === 1 ? "disabled" : "") : ""}</details></div>`;
    }).join("")}
    <div class="row">${button("add-set","Add set",e.sets.length >= 100 ? "disabled" : "")}
    ${button("add-pair","Add left/right pair",e.sets.length > 98 ? "disabled" : "")}
    ${button("move-up","Move up",i === 0 ? "disabled" : "")}${button("move-down","Move down",i === length-1 ? "disabled" : "")}
    ${!building ? button("skip-exercise","Skip exercise") : ""}
    ${button("remove-exercise","Remove exercise",length === 1 ? "disabled" : "")}</div></div></article>`;
}
function addExercise() {
  return `<div class="panel">${select("Add exercise","addExercise","",[["","Choose an exercise"],...EXERCISE_CATALOG.map(e=>[e.id,e.name]),["custom","Custom exercise"]])}
    <datalist id="muscles">${groups.map(m=>`<option value="${esc(m)}"></option>`).join("")}</datalist></div>`;
}
function workouts() {
  if (editor) return heading("Workout builder") + `<div class="panel fields">${input("Routine name","name",editor.name,'maxlength="200" required')}${select("Workout type","kind",editor.kind,kinds.map(k=>[k,k]))}</div>
    ${removedExercisesPanel(editor)}${editor.exercises.map((e,i)=>exerciseCard(e,i,"edit",editor.exercises.length)).join("")}${addExercise()}
    <div class="row">${button("save-routine","Save routine",'class="primary"')}${button("cancel-editor","Cancel")}</div>`;
  if (state.active) {
    const a=state.active,t=totals(a.exercises);
    const description=a.logDay ? "Logging a session for "+a.logDay : a.id===PUSH_ROUTINE_ID ?
      "The starting weights are editable. Use loads you can control on each machine." :
      [PULL_ROUTINE_ID,ARMS_ROUTINE_ID].includes(a.id) ? "Enter a comfortable starting load for each exercise." : "";
    return heading(a.name,description) + (a.gym ? `<p class="muted">${esc(a.gym.name)}</p>` : "") +
      `<div class="row workout-view-controls">${button("focus-toggle",focusMode ? "Full workout" : "Focus mode")}${!a.logDay ? wakeToggle() : ""}${link("library","Exercise library")}</div>
      <p id="wake-status" class="muted" role="status"></p>` +
      (!focusMode && !a.logDay ? restSettings() : "") +
      `<div class="metrics">${metric(t.count+"/"+t.slots,"Sets completed")}${metric(massLabel(t.volume),"Session volume")}
      ${a.logDay ? `<div class="panel"><strong id="past-minutes">${esc(a.historicalMinutes ?? "—")}</strong><small>Workout minutes</small></div>` : '<div class="panel"><strong id="duration"></strong><small>Workout time</small></div>'}</div>
      <progress id="set-progress" aria-label="Sets completed" value="${t.count}" max="${t.slots}"></progress>
      ${skippedSets(a.exercises) ? `<p class="muted">${skippedSets(a.exercises)} sets skipped</p>` : ""}${removedExercisesPanel(a)}` +
      (focusMode ? focusPanel(a) : `<div class="panel row">${!a.logDay ? button("pause",a.runningSince===null ? "Resume workout" : "Pause workout") : ""}
        ${button("reuse","Use last session’s weights")}${button("reset","Reset workout")}${button("discard","Discard workout",'class="danger"')}${link("deleted","Deleted items")}</div>
        ${a.exercises.map((e,i)=>exerciseCard(e,i,"active",a.exercises.length)).join("")}${addExercise()}`) +
      `<div class="panel">${a.logDay ? numeric("Workout duration (minutes)","historicalMinutes",a.historicalMinutes,0,1440,"any") : ""}
        ${area("Session notes","notes",a.notes)}${button("finish","Save session",`class="primary" ${t.count===0 ? "disabled" : ""}`)}</div>`;
  }
  if (shortDraft) return shortWorkoutView();
  return heading("Workouts","Build a routine or start a saved workout.")+
    `<div class="row">${button("new","Create routine",'class="primary"')}${state.history.length ? button("repeat","Repeat last workout") : ""}</div>
    <div class="section-shortcuts">${link("deleted","Deleted items")}${link("setup","Programme templates and setup")}</div>`+
    deletionUndo("unfinished") + deletionUndo("routine") + weeklyRecommendation() +
    orderedRoutines().map(r=>`<section class="panel"><div class="row between"><h2>${esc(r.name)}</h2>
    ${routineWeekdays(r) ? `<span class="workout-day">${esc(routineWeekdays(r))}</span>` : ""}</div>
    <p class="muted">${esc(r.kind)} · ${r.exercises.length} exercises${r.removedExercises?.length ? " · "+r.removedExercises.length+" removed" : ""}</p><div class="row">
    ${button("start","Start",idAttr(r.id)+' class="primary"')}${button("short-open","Short workout",idAttr(r.id))}${button("edit","Edit",idAttr(r.id))}${button("duplicate","Duplicate",idAttr(r.id))}${button("delete-routine","Delete",idAttr(r.id)+' class="danger"')}</div></section>`).join("");
}
function deletionUndo(kind) {
  if (trashedItem?.kind!==kind) return "";
  const [action,label]={
    routine:["restore-routine","Undo routine deletion"],
    history:["restore-history","Undo workout deletion"],
    unfinished:["restore-unfinished-workout","Undo discard"]
  }[kind];
  return `<div class="panel row"><span>${esc(trashedItem.name)} moved to Deleted items.</span>
    ${button(action,label,idAttr(trashedItem.id))}</div>`;
}
function canRestoreLegPreset() {
  return !findRoutine(LEG_ROUTINE_ID) && !state.deleted.routines.some(entry => entry.routine.id === LEG_ROUTINE_ID);
}
function deletedItems() {
  const deletedRoutines = state.deleted.routines.map(({routine, plans}) => `<div class="item row between">
    <div><strong>${esc(routine.name)}</strong><div class="muted">${routine.exercises.length} exercises · ${plans.length} planned dates</div></div>
    <div class="row">${button("restore-routine","Restore",idAttr(routine.id))}${button("purge-routine","Delete permanently",idAttr(routine.id)+' class="danger"')}</div></div>`).join("");
  const deletedHistory = state.deleted.history.map(session => `<div class="item row between">
    <div><strong>${esc(session.name)}</strong><div class="muted">${esc(when(session.date))} · ${totals(session.exercises).count} sets</div></div>
    <div class="row">${button("restore-history","Restore",idAttr(session.id))}${button("purge-history","Delete permanently",idAttr(session.id)+' class="danger"')}</div></div>`).join("");
  const unfinished=state.deleted.unfinished.map(({id,discardedAt,workout})=>{
    const summary=totals(workout.exercises);
    return `<div class="item row between"><div><strong>${esc(workout.name)}</strong>
      <div class="muted">${esc(when(discardedAt))} · ${summary.count}/${summary.slots} sets logged</div></div>
      <div class="row">${button("restore-unfinished-workout","Restore",idAttr(id)+
        ` aria-label="Restore unfinished ${esc(workout.name)}" ${state.active ? "disabled" : ""}`)}
      ${button("purge-unfinished-workout","Delete permanently",idAttr(id)+' class="danger"')}</div></div>`;
  }).join("");
  return heading("Deleted items","Restore a routine or workout on this device.") + link("workouts","Back to workouts") +
    `<section class="panel" aria-labelledby="deleted-unfinished-title"><h2 id="deleted-unfinished-title">Unfinished workouts</h2>
      ${unfinished && state.active ? empty("Save your active workout or move it to Deleted items before restoring another.") : ""}
      ${unfinished || empty("No discarded unfinished workouts.")}</section>` +
    `<section class="panel"><h2>Deleted routines</h2>${deletedRoutines || empty("No deleted routines.")}</section>
    <section class="panel"><h2>Deleted workout sessions</h2>${deletedHistory || empty("No deleted workout sessions.")}</section>` +
    (canRestoreLegPreset() ? `<section class="panel"><h2>Original Leg day routine</h2>
      <p>Bring back the six original exercises with their starting weights and reps.</p>
      ${button("restore-leg-preset","Restore original Leg day",'class="primary"')}</section>` : "");
}
function analytics() {
  const legacyAdvice = legExercises().map(e => {
    const previous = latestExercise(state.history,e.key);
    if (!previous) return "";
    const met = e.sets.every((s,i) => previous.exercise.sets[i]?.done && previous.exercise.sets[i].reps >= s.reps);
    return `<p><strong>${esc(e.name)}</strong> · ${met ? "Targets met. If recovered, consider an extra rep or the smallest available increment." : "Repeat a manageable load until the target reps are comfortable."}</p>`;
  }).join("");
  return heading("Workout history") + deletionUndo("history") + `<div class="section-shortcuts">${link("csv","Import or export CSV")}</div><div class="grid"><section class="panel"><h2>Personal records</h2><p class="muted">Compare weights on the same machine.</p>${recordList(records(state.history))}</section>
  <section class="panel"><h2>Progression notes</h2>${legacyAdvice || empty("Log a Leg day session to see target comparisons.")}</section></div>
  <section class="panel"><div class="row between"><h2>Saved sessions</h2>${link("deleted","Deleted items")}</div>${sortedHistory().map(h=>{
    const t=totals(h.exercises);
    return `<article class="item"><div class="row between"><div><strong>${esc(h.name)}</strong><p class="muted">${esc(when(h.date))} · ${t.count}/${t.slots} sets · ${massLabel(t.volume)}${h.duration === null ? "" : " · "+clock(Math.floor(h.duration/1000))}</p></div>${button("delete-history","Delete",idAttr(h.id)+' class="danger"')}</div>
    ${button("repeat-saved","Repeat this workout",idAttr(h.id))}
    <details><summary>View completed sets</summary>${h.notes ? `<p>${esc(h.notes)}</p>` : ""}${h.exercises.map(e=>`<p><strong>${esc(e.name)}</strong> · ${e.sets.filter(s=>s.done).map(s=>loadLabel(s)+(sideOf(s)==="both" ? "" : " · "+sideNames[sideOf(s)])+" ("+setTypes[s.type]+(s.rir === null ? "" : ", RIR "+s.rir)+(s.rpe === null ? "" : ", RPE "+s.rpe)+")").join(", ") || "No sets logged"}${e.notes ? " · "+esc(e.notes) : ""}${e.settings ? " · Machine: "+esc(e.settings) : ""}${e.difficulty === null ? "" : " · Difficulty "+e.difficulty+"/5"}</p>`).join("")}</details></article>`;
  }).join("") || empty("No sessions saved yet.")}</section>`;
}
function stats() {
  const history = sortedHistory();
  const exercises = new Map();
  for (const item of history) for (const e of item.exercises) {
    const key = exerciseKey(e);
    if (e.sets.some(set => set.done) && !exercises.has(key)) exercises.set(key,exerciseName(e));
  }
  if (!exercises.has(statSelection.exercise)) statSelection.exercise = "";
  const key = statSelection.exercise;
  const measures = Object.entries(statMeasures).filter(([,m]) => key ? !m.totalOnly : !m.exerciseOnly);
  if (!measures.some(([id]) => id === statSelection.measure)) statSelection.measure = "volume";
  const measure = statSelection.measure;
  const rows = statSeries(history,statSelection.range,key,statSelection.side);
  const sets = rows.flatMap(row => key ? row.sets : row.exercises.flatMap(e => e.sets)).filter(strengthSet);
  const points = statValues(rows,measure,key);
  const best = key ? sets.reduce((best,set) => set.weight > 0 && better(set,best) ? set : best,null) : null;
  const first = points[0], last = points[points.length-1];
  const change = first?.value > 0 && points.length > 1 ? (last.value - first.value) / first.value * 100 : null;
  return heading("Progress") + `<div class="section-shortcuts">${link("muscles","Open weekly muscle map")}</div>
    <div class="panel fields">
    ${select("Date range","stat-range",statSelection.range,statRanges)}
    ${select("Exercise","stat-exercise",key,[["","All workouts"],...[...exercises].sort((a,b) => a[1].localeCompare(b[1]))])}
    ${select("Chart","stat-measure",measure,measures.map(([id,m]) => [id,m.name]))}
    ${key ? select("Side","stat-side",statSelection.side,[["all","All sets"],["both","Both sides"],["left","Left"],["right","Right"]]) : ""}</div>
    <div class="metrics">${metric(rows.length,"Workouts")}${metric(massLabel(statMeasures.volume.value(sets)),"Strength volume")}
    ${metric(sets.length,"Strength sets")}${metric(statMeasures.reps.value(sets),"Strength reps")}
    ${key ? metric(best ? loadLabel(best) : "—","Best set in range") : metric(fmt(rows.reduce((n,r) => n + (r.duration ?? 0)/60000,0))+" min","Logged workout time")}
    ${metric(change === null ? "—" : (change > 0 ? "+" : "")+fmt(change)+"%","Chart first to last")}</div>
    ${massAwareChart(points,statMeasures[measure])}${measure==="estimated" ? `<p class="muted">Estimated from working sets of up to 12 reps. One-rep sets use the weight logged.</p>` : ""}
    ${key ? repRecords(sets) : ""}`;
}
function massAwareChart(points,measure) {
  if (measure.unit!=="kg") return progressChart(points,measure);
  return progressChart(points.map(point=>({...point,value:displayMass(point.value)})),{...measure,unit:massUnit()});
}
function progressChart(points,measure) {
  if (!points.length) return `<section class="panel"><h2>${measure.name}</h2>${empty("No matching data for this chart and date range.")}</section>`;
  const drawn = points.slice(-90);
  const max = drawn.reduce((highest,point) => Math.max(highest,point.value),1);
  const firstTime = drawn[0].date.getTime(), lastTime = drawn[drawn.length-1].date.getTime();
  const coords = drawn.map(({date,value}) => [
    lastTime === firstTime ? 166 : (date.getTime()-firstTime)/(lastTime-firstTime)*308+12,
    134-value/max*112
  ]);
  return `<section class="panel"><h2>${measure.name}</h2>
    <p class="muted">${points.length > 90 ? "Showing the 90 most recent chart points. " : ""}Latest value ${fmt(points[points.length-1].value)} ${measure.unit}</p>
    <svg class="chart-frame" viewBox="0 0 332 146" role="img" aria-label="${measure.name} over time in ${measure.unit}">
      <line class="axis" x1="12" y1="134" x2="320" y2="134"></line><line class="axis" x1="12" y1="22" x2="320" y2="22"></line>
      <text x="12" y="15">${fmt(max)} ${measure.unit}</text>
      <polyline points="${coords.map(pair => pair.join(",")).join(" ")}"></polyline>
      ${coords.map(([x,y],i) => `<circle cx="${x}" cy="${y}" r="4"><title>${esc(when(drawn[i].date))} · ${fmt(drawn[i].value)} ${measure.unit}</title></circle>`).join("")}</svg>
    <div class="chart-labels"><span>${esc(when(drawn[0].date))}</span><span>${drawn.length > 1 ? esc(when(drawn[drawn.length-1].date)) : ""}</span></div>
    <details><summary>Chart values</summary><table class="stat-table"><thead><tr><th scope="col">Date</th><th scope="col">${measure.name}</th></tr></thead><tbody>
      ${[...drawn].reverse().map(p => `<tr><td>${esc(when(p.date))}</td><td>${fmt(p.value)} ${measure.unit}</td></tr>`).join("")}</tbody></table></details></section>`;
}
function scheduleWorkout(selected) {
  return `<section class="panel"><h2>Schedule a workout</h2>${state.routines.length ? `<form id="plan-form"><div class="fields">
    <label>Date<input type="date" name="day" value="${selected>=localDay() ? selected : localDay()}" min="${localDay()}" required></label>
    <label>Routine<select name="routine">${state.routines.map(r=>`<option value="${esc(r.id)}">${esc(r.name)}</option>`).join("")}</select></label></div>
    <button class="primary">Add to calendar</button></form>` : empty("Create a routine first.")}</section>
    <section class="panel"><h2>Planned workouts</h2>${[...state.plans].sort((a,b)=>a.day.localeCompare(b.day)).map(p=>
      `<div class="item row between"><span>${planName(p)} · ${esc(p.day)}</span>${button("delete-plan","Remove plan",idAttr(p.id))}</div>`
    ).join("") || empty("Nothing planned yet.")}</section>`;
}
function settings() {
  return heading("Settings")+`
  <section class="panel"><h2>Backup and restore</h2><p>Backups include your saved sessions, unfinished workout and Deleted items. Store backups privately.</p>
  <p class="muted">${state.backup.lastExport===null ? "No JSON backup export recorded." :
    "Last JSON export started "+esc(when(new Date(state.backup.lastExport)))+"."}</p>
  <label class="backup-option"><input type="checkbox" id="include-private-backup">Include recovery check-ins and imported Apple workouts</label>
  <div class="row">${button("export","Export JSON backup",'class="primary"')}${button("import","Restore JSON backup")}</div>
  <div class="section-shortcuts">${link("csv","CSV workouts")}${button("csv-export","Export workouts CSV")}</div></section>
  ${storageProtectionPanel()}
  <section class="panel"><h2>Consistency goal</h2>${select("Workouts per week","weekly-goal",String(state.weeklyGoal),
    Array.from({length:7},(_,i)=>[String(i+1),String(i+1)]))}
    <p class="muted">A workout with at least one logged work set counts. Streaks use Monday–Sunday weeks and your current goal.</p></section>
  ${restSettings(true)}
  <section class="panel"><h2>Training preferences</h2>
  ${select("Weight units","unit",state.unit,[["kg","Kilograms"],["lb","Pounds"]])}
  <p class="muted">Workout and recovery displays use this unit. Backup files and workout CSV exports store weights in kg.</p>
  ${select("Auto-collapse and advance","auto-collapse",String(state.autoCollapse),[["true","On"],["false","Off"]])}
  <p class="muted">In the full workout view, the last set closes the exercise and opens the next unfinished one.</p>
  ${muscleGoalSettings()}</section>
  <section class="panel"><h2>Appearance</h2>${select("Theme","theme",state.theme,[["dark","Dark"],["light","Light"]])}
  ${select("Accent colour","accent",state.accent,[["lime","Lime"],["blue","Blue"],["amber","Amber"]])}</section>
  <section class="panel"><h2>Training data and privacy</h2>
  <p class="muted">Workouts, check-ins and imported health data are kept on this device. Review any backup or AI summary before sharing.</p>
  <div class="section-shortcuts">${link("gyms","Gym profiles")}${link("apple","Apple workouts")}${link("recovery","Recovery records")}${link("photos","Progress photos")}</div></section>
  <section class="panel"><h2>Install on iPhone</h2><p>In Safari, open Share and choose Add to Home Screen. Open the tracker online once from the Home Screen to prepare offline use.</p>
  <p class="muted">On a new installation, restore a private JSON backup if your history is missing.</p></section>
  <p class="muted">Version 2.8.6</p>`;
}
function restSettings(showSound = false) {
  const { duration, sound, vibrateRest, vibrateSets } = state.timerPreferences;
  return `<section class="panel rest-config"><h2>Rest duration</h2>
    ${numeric("Custom rest (seconds)","rest-duration",duration,15,600)}
    <div class="row">${[[90,"1:30"],[120,"2:00"],[null,"By exercise"]].map(([seconds,label]) =>
      button("rest-preset",label,`data-seconds="${seconds ?? ""}" aria-pressed="${seconds === duration}"`)).join("")}</div>
    <p class="rest-mode" id="rest-duration-hint">${restDurationHint(duration)}</p>
    ${showSound ? select("Rest sound","rest-sound",String(sound),[["false","Off"],["true","On"]])+
      (typeof navigator.vibrate==="function" ? vibrationSetting("Vibrate when rest ends","vibrateRest",vibrateRest)+
      vibrationSetting("Vibrate on set completion","vibrateSets",vibrateSets) :
      empty("Vibration is unavailable in this browser. You can use rest sound instead.")) : ""}
    </section>`;
}
function vibrationSetting(label,field,value) {
  return select(label,field,String(value),[["false","Off"],["true","On"]]);
}
function restDurationHint(duration) {
  return duration === null ? "By exercise. A custom set rest takes priority. The bottom button starts a 1:30 rest." :
    "Workout override · " + clock(duration) + ". Applies to each new rest.";
}
function exercisePicture(reference,expandable=false) {
  const guide=reference && exerciseGuides[reference.id];
  if (guide) {
    const thumb=`<img class="exercise-photo exercise-guide-thumb" src="${exerciseGuidePath(reference.id)}" alt="" width="74" height="70" loading="lazy">`;
    return expandable ? button("exercise-guide",thumb,
      `${idAttr(reference.id)} class="exercise-guide-button" aria-label="View form for ${esc(reference.name)}" aria-haspopup="dialog"`) : thumb;
  }
  if (reference?.photo) {
    return `<img class="exercise-photo" src="${reference.photo}" alt="${esc(reference.name)} machine reference">`;
  }
  if (reference?.illustration) {
    return `<span class="exercise-photo machine-picture machine-${reference.illustration}" aria-hidden="true"></span>`;
  }
  return "";
}
function exerciseGuideFigure(reference) {
  const guide=exerciseGuides[reference.id];
  if (!guide) return "";
  const credit=exerciseGuideCredits[guide.credit];
  const description=guide.description ?? reference.name+" shown in two positions.";
  const credits=credit ? `<small><a href="${esc(guide.source)}" target="_blank" rel="noopener noreferrer">${esc(credit[0])}</a> ·
    <a href="https://creativecommons.org/licenses/${credit[1]}/" target="_blank" rel="noopener noreferrer">CC ${credit[1].toUpperCase().replace("/"," ")}</a> · Adapted for display</small>` : "";
  return `<figure class="exercise-guide-figure">
    <img src="${exerciseGuidePath(reference.id)}" alt="${esc(description)}" loading="lazy">
    ${guide.note || credits ? `<figcaption>${guide.note ? `<span>${esc(guide.note)}</span>` : ""}${credits}</figcaption>` : ""}
    </figure>`;
}
function showExerciseGuide(id) {
  const reference=EXERCISE_CATALOG.find(item=>item.id===id);
  if (!reference || !exerciseGuides[id]) return;
  const dialog=$("exercise-guide");
  if (dialog.open) return;
  $("exercise-guide-title").textContent=reference.name;
  $("exercise-guide-content").innerHTML=exerciseGuideFigure(reference)+`<p>${esc(reference.cue)}</p>`;
  if (typeof dialog.showModal==="function") dialog.showModal();
  else {
    dialog.setAttribute("open","");
    dialog.querySelector("button").focus();
  }
}
function closeExerciseGuide() {
  const dialog=$("exercise-guide");
  if (typeof dialog.close==="function") dialog.close();
  else dialog.removeAttribute("open");
}
function library() {
  const logged = new Map();
  for (const session of sortedHistory()) for (const exercise of session.exercises) {
    if (!exercise.sets.some(set=>set.done)) continue;
    if (!logged.has(exercise.key)) logged.set(exercise.key,new Map());
    const locations=logged.get(exercise.key);
    const key=exerciseKey(exercise);
    const gym=gymNamed(exercise.gym?.id)?.name ?? exercise.gym?.name ?? "No gym profile";
    if (!locations.has(key)) locations.set(key,gym);
  }
  function libraryStats(id) {
    const locations=logged.get(id);
    if (!locations) return "";
    return `<div class="row">${[...locations].map(([key,gym])=>button("machine-stats",
      locations.size===1 ? "View exercise stats" : "View stats · "+esc(gym),idAttr(key))).join("")}</div>`;
  }
  const destinations = editor ? [["draft","Open routine draft"]] : [
    ...(state.active ? [["active","Current workout"]] : []),
    ...state.routines.map(r => ["routine:" + r.id, r.name]),
    ["new", "New routine"]
  ];
  return heading("Exercise library","Tap an exercise to see its guide and add it to a workout.") +
    `<div class="panel"><label>Search exercises<input id="library-search" type="search" placeholder="Name, muscle or equipment" autocomplete="off"></label>
    <p class="muted" id="library-count" role="status">${EXERCISE_CATALOG.length} exercises</p></div>` +
    '<div class="grid library-list">' + EXERCISE_CATALOG.map(e => `<details class="panel" data-library-search="${esc([e.name,e.muscles,e.brand ?? "Technogym",e.equipment].join(" ").toLowerCase())}">
      <summary class="library-summary">${exercisePicture(e)}<strong>${esc(e.name)}</strong><span class="library-chevron" aria-hidden="true">▸</span></summary>
      ${exerciseGuideFigure(e)}
      <p class="muted">${esc(e.muscles)}</p>
      ${e.targets ? `<p class="muted">${esc(e.targets)}</p>` : ""}
      <p>${esc(e.cue)}</p>
      ${libraryStats(e.id)}
      <form class="library-add" data-library-exercise="${esc(e.id)}">
        <label>Add to<select name="destination">${destinations.map(([value,name])=>`<option value="${esc(value)}">${esc(name)}</option>`).join("")}</select></label>
        <button class="primary">Add exercise</button>
      </form></details>`).join("") + "</div>";
}
const views = {dashboard,workouts,stats,program,setup:setupTraining,gyms:gymProfiles,muscles:muscleMap,apple:appleWorkouts,library,calendar:calendarView,analytics,settings,deleted:deletedItems,csv:csvTransfer,
  recovery:recoveryDashboard,weight:weightCheckIn,photos:progressPhotos,
  ai:aiAnalysis};
function render(focus = false) {
  document.documentElement.dataset.theme = state.theme;
  document.documentElement.dataset.accent = state.accent;
  const activeRoute = route();
  releasePhotoURLs();
  $("nav").querySelectorAll("a").forEach(a => {
    if (a.hash === "#"+mainSection(activeRoute)) a.setAttribute("aria-current","page");
    else a.removeAttribute("aria-current");
  });
  $("content").innerHTML = sectionNavigation(activeRoute) + views[activeRoute]();
  if (focus) {
    window.scrollTo(0,0);
    $("content").focus({preventScroll:true});
  }
  tickClock();
  syncWakeLock();
  if (activeRoute==="settings") showStorageProtection();
  if (activeRoute==="photos") showPhotoGallery();
}
const timerControls = Object.fromEntries(["start","pause","minus","plus","stop"].map(action =>
  [action,document.querySelector('[data-action="timer-'+action+'"]')]));
let observedRestDeadline = 0;
let soundContext;
function prepareRestSound() {
  if (!state.timerPreferences.sound) return;
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  try {
    soundContext ??= new Audio();
    if (soundContext.state !== "running") soundContext.resume().catch(()=>{});
  } catch {}
}
function playRestSound() {
  if (!state.timerPreferences.sound || soundContext?.state !== "running") return;
  const time = soundContext.currentTime;
  const tone = soundContext.createOscillator();
  const volume = soundContext.createGain();
  tone.frequency.value = 660;
  volume.gain.setValueAtTime(0.12,time);
  volume.gain.exponentialRampToValueAtTime(0.001,time+0.36);
  tone.connect(volume).connect(soundContext.destination);
  tone.start(time);
  tone.stop(time+0.36);
}
function vibrate(pattern) {
  try { navigator.vibrate?.(pattern); } catch {}
}
const restRemaining = (now = Date.now()) => Math.max(0,state.timer.remaining ?? state.timer.deadline-now);
function tickClock() {
  const now = Date.now();
  const restTime = restRemaining(now);
  const resting = restTime > 0;
  const paused = state.timer.remaining !== null;
  const workoutTime = state.active ? clock(Math.floor(elapsed(state.active, now) / 1000)) : null;
  const showWorkout = !resting && workoutTime !== null;
  $("clock").textContent = showWorkout ? workoutTime : clock(Math.ceil(restTime/1000));
  $("timer-label").textContent = showWorkout ?
    (state.active.runningSince === null ? "Workout paused" : "Workout time") :
    paused ? "Rest paused" : "Rest timer";
  const restStatus = $("rest-status");
  const complete = !resting && Boolean(state.timer.deadline);
  const status = complete ? "Rest complete" : "";
  if (restStatus.textContent !== status) restStatus.textContent = status;
  if (complete && state.timer.deadline === observedRestDeadline) {
    playRestSound();
    if (state.timerPreferences.vibrateRest) vibrate([140,80,140]);
  }
  observedRestDeadline = resting && !paused ? state.timer.deadline : 0;
  timerControls.start.hidden = resting;
  timerControls.start.textContent = "Rest " + clock(state.timerPreferences.duration ?? 90);
  timerControls.pause.textContent = paused ? "Resume" : "Pause";
  timerControls.pause.setAttribute("aria-label",paused ? "Resume rest" : "Pause rest");
  for (const action of ["pause","minus","plus","stop"]) timerControls[action].hidden = !resting;
  if ($("duration") && workoutTime !== null) $("duration").textContent = workoutTime;
}
function startTimer(seconds,name) {
  state.timer = { ...emptyTimer(), deadline: seconds ? Date.now()+seconds*1000 : 0, name };
  persist();
  tickClock();
}
function pauseRest() {
  const remaining = restRemaining();
  if (!remaining) return tickClock();
  const paused = state.timer.remaining !== null;
  state.timer.remaining = paused ? null : Math.min(3600000,remaining);
  state.timer.deadline = paused ? Date.now()+remaining : 0;
  persist();
  tickClock();
}
function adjustRest(seconds) {
  const remaining = restRemaining();
  if (!remaining) return tickClock();
  const next = Math.min(3600000,remaining+seconds*1000);
  if (next <= 0) {
    state.timer.remaining = null;
    state.timer.deadline = Date.now();
    observedRestDeadline = state.timer.deadline;
  } else if (state.timer.remaining !== null) {
    state.timer.remaining = next;
  } else {
    state.timer.deadline = Date.now()+next;
  }
  persist();
  tickClock();
}
function setRestDuration(seconds) {
  state.timerPreferences.duration = seconds;
  notify(persist() ? "Rest duration updated." : "Rest duration updated for this tab.");
  const input = $("content").querySelector('[data-field="rest-duration"]');
  input.value = seconds ?? "";
  $("rest-duration-hint").textContent = restDurationHint(seconds);
  for (const preset of $("content").querySelectorAll('[data-action="rest-preset"]')) {
    preset.setAttribute("aria-pressed",preset.dataset.seconds === String(seconds ?? ""));
  }
  refreshRestLabels();
  tickClock();
}
function start(routine, { fromProgram = false, repeat = false, logDay = null } = {}) {
  if (!routine) return;
  if (editor && !confirm("Discard unsaved changes to this routine?")) return;
  editor = null;
  if (!state.active) {
    removedSet=null;
    focusMode=false;
    shortDraft=null;
    state.active = {...copy(routine),notes:"",elapsed:0,runningSince:logDay ? null : Date.now()};
    delete state.active.removedExercises;
    if (logDay) {
      state.active.logDay=logDay;
      state.active.historicalMinutes=null;
      state.timer=emptyTimer();
    }
    const gym = !repeat && selectedGym();
    if (gym) {
      state.active.gym = {id:gym.id,name:gym.name};
      state.active.exercises = state.active.exercises.map(exercise=>exerciseAtGym(exercise,gym));
    }
    const next=!repeat && !logDay ? nextProgram() : null;
    const scheduledToday=next?.routine.id===routine.id && next.date===localDay();
    if (next && (fromProgram || scheduledToday)) {
      state.active.programId=state.coach.program.id;
      state.active.programStep=state.coach.program.completed;
      if (state.coach.program.schedule) state.active.programDay=next.date;
    }
    state.active.exercises.forEach(e => {
      delete e.skipped;
      delete e.collapsed;
      e.sets.forEach(s => { s.done=false; });
    });
    persist();
  }
  go("workouts");
}
function repeatWorkout(last=sortedHistory()[0]) {
  if (state.active) return go("workouts");
  if (!last?.exercises.length) return;
  const exercises = last.exercises.map(exercise => ({
    ...exercise, difficulty:null,
    sets:exercise.sets.map(set => ({ ...set, rir:null, rpe:null }))
  }));
  start({ id:uid(), name:last.name, kind:"Custom", exercises, ...(last.gym ? {gym:last.gym} : {}) },{repeat:true});
}
function finish() {
  const a=state.active, t=totals(a.exercises);
  const skipped=skippedSets(a.exercises);
  if (!t.count) return;
  const partial=t.count+skipped<t.slots;
  const removedLogs=a.removedExercises?.some(({exercise})=>exercise.sets.some(set=>set.done));
  if (partial || removedLogs) {
    const label=partial ? `Save this partial workout (${t.count}/${t.slots-skipped} sets)?` : "Save this workout?";
    const warning=removedLogs ? " Restore exercises first if you want to keep their logged sets in this session." : "";
    if (!confirm(label+warning)) return;
  }
  const sessionDate=a.logDay ? dateAtNoon(a.logDay).toISOString() : new Date().toISOString();
  const duration=a.logDay ? (a.historicalMinutes==null ? null : a.historicalMinutes*60000) : elapsed(a);
  const session={id:uid(),date:sessionDate,name:a.name,duration,notes:a.notes,
    exercises:a.exercises.map(({collapsed,...exercise})=>exercise),...(a.gym ? {gym:a.gym} : {}),...(a.programId ? {programId:a.programId} : {}),
    ...(a.programDay ? {programDay:a.programDay} : {})};
  state.history.unshift(session);
  noteWorkoutChange();
  const improved=recordAwards(state.history,session.id);
  const plan = state.coach.program;
  if (plan && a.programId === plan.id && a.programStep === plan.completed) {
    plan.completed++;
    plan.lastDay = a.programDay ?? localDay();
  }
  if (a.id === LEG_ROUTINE_ID && !a.gym) {
    // Preserve the original app's carry-forward behavior for the legacy routine.
    const routine = findRoutine(a.id);
    for (const e of routine?.exercises || []) {
      const logged = a.exercises.find(exercise => exercise.key === e.key);
      if (!logged) continue;
      e.sets.forEach((set, index) => {
        const previous = comparableSet(set,index,e.sets,logged.sets);
        if (previous) { set.weight = previous.weight; set.reps = previous.reps; }
      });
    }
  }
  state.active=null;
  removedSet=null;
  state.timer=emptyTimer();
  const saved = persist();
  notify((saved ? "Workout saved." : "Workout logged for this tab.") + (improved.length ? " Personal records: "+[...new Set(improved.map(r=>r.name))].join(", ")+ "." : ""));
  go("analytics");
}
function saveRoutine() {
  if (!validRoutine(editor)) {
    notify("Enter a routine name and a name for every exercise.");
    return;
  }
  const index = state.routines.findIndex(r=>r.id === editor.id);
  if (index >= 0) state.routines[index]=editor;
  else if (state.routines.length < 500) state.routines.push(editor);
  else return notify("Remove a routine before adding another.");
  editor=null;
  notify(persist() ? "Routine saved." : "Routine kept in this tab.");
  render();
}
function patchField(target, object, field) {
  if (target.type !== "number") {
    object[field]=target.value;
    return;
  }
  const minimum = Number(target.min), maximum = Number(target.max), n = target.valueAsNumber;
  const bounds=field==="weight" ? [0,1000] : field==="increment" ? [0.01,100] : null;
  const nullableField = ["difficulty","rir","rpe","minutes","increment","historicalMinutes"].includes(field) || (field === "rest" && "done" in object);
  if (target.value === "" && nullableField) object[field]=null;
  else if (between(n,minimum,maximum) && (target.step === "any" || Number.isInteger(n))) {
    const value=bounds ? storedMass(n,object[field],...bounds) : n;
    if (!bounds || between(value,...bounds)) object[field]=value;
  }
  target.value=(bounds ? massFieldValue(object[field],...bounds) : object[field]) ?? "";
}
function chosenExercise(key) {
  const machine = EXERCISE_CATALOG.find(e => e.id === key && e.equipment);
  if (machine) return machineExercise(machine);
  const leg = legExercises().find(e=>e.key===key);
  if (leg) return leg;
  if (key !== "custom") {
    for (const routine of state.routines) {
      const exercise = routine.exercises.find(item=>item.key===key);
      if (exercise) {
        const replacement=copy(exercise);
        delete replacement.gym;
        delete replacement.swappedFrom;
        replacement.sets.forEach(set=>{set.done=false;set.rir=null;set.rpe=null;});
        return replacement;
      }
    }
  }
  return {...blankExercise(),name:"Custom exercise"};
}
function addFromLibrary(form) {
  const key = form.dataset.libraryExercise;
  if (!EXERCISE_CATALOG.some(exercise => exercise.id === key)) return;
  const destination = new FormData(form).get("destination");
  let target;
  if (destination === "draft") {
    target = editor;
  } else if (destination === "active" && !editor) {
    target = state.active;
  } else if (destination === "new" && !editor) {
    editor = { id: uid(), name: "", kind: "Custom", exercises: [] };
    target = editor;
  } else if (!editor && typeof destination === "string" && destination.startsWith("routine:")) {
    const saved = findRoutine(destination.slice("routine:".length));
    if (!saved) return;
    if (saved.exercises.length >= 100) return notify("This routine already has 100 exercises.");
    editor = copy(saved);
    target = editor;
  }
  if (!target) return;
  if (target.exercises.length >= 100) return notify("This workout already has 100 exercises.");
  const exercise = chosenExercise(key);
  target.exercises.push(target===state.active ? exerciseAtGym(exercise,activeGym() || workoutGymSnapshot()) : exercise);
  if (target === editor) {
    notify("Added " + exercise.name + " to the draft. Save routine to keep it.");
  } else {
    notify(persist() ? "Added " + exercise.name + " to your workout." : "Exercise added for this tab.");
  }
  go("workouts");
}
function restoreRoutine(id) {
  const entry = state.deleted.routines.find(item => item.routine.id === id);
  if (!entry || findRoutine(id)) return;
  if (state.routines.length >= 500) return notify("Remove a routine before restoring another.");
  const plans = entry.plans.filter(plan => !state.plans.some(saved => saved.id === plan.id));
  if (state.plans.length + plans.length > 5000) return notify("Remove some planned dates before restoring this routine.");
  state.routines.push(entry.routine);
  state.plans.push(...plans);
  state.deleted.routines.splice(state.deleted.routines.indexOf(entry),1);
  notify(persist() ? "Routine restored." : "Routine restored for this tab.");
  render();
}
function refreshExerciseTools(container,exercise) {
  for (const control of container.querySelectorAll('[data-action="repeat-set"]')) {
    const row=Number(control.closest("[data-set]").dataset.set);
    control.hidden=!previousSetInExercise(exercise,row);
  }
  const warmup=container.querySelector("[data-warmup-preview]");
  if (warmup) warmup.innerHTML=warmupPreview(exercise);
  const target = container.querySelector("[data-target-preview]");
  if (target) target.innerHTML=targetPreview(exercise);
}
function activeSummary() {
  const t=totals(state.active.exercises);
  const metrics=$("content").querySelectorAll(".metrics strong");
  $("set-progress").value=t.count;
  metrics[0].textContent=t.count+"/"+t.slots;
  metrics[1].textContent=massLabel(t.volume);
  document.querySelector('[data-action="finish"]').disabled = !t.count;
}
$("content").addEventListener("input", event => {
  if (event.target.id !== "library-search") return;
  const words = event.target.value.toLowerCase().trim().split(/\s+/);
  const phrase = words.join(" ");
  const cards = [...$("content").querySelectorAll("[data-library-search]")];
  const exactMatches = cards.filter(card => card.dataset.librarySearch.includes(phrase));
  const visible = new Set(exactMatches.length ? exactMatches :
    cards.filter(card => words.every(word => card.dataset.librarySearch.includes(word))));
  for (const card of cards) card.hidden = !visible.has(card);
  const matches = visible.size;
  $("library-count").textContent = matches ? matches + (matches === 1 ? " exercise" : " exercises") : "No matching exercises.";
});
$("content").addEventListener("change", event=>{
  const target=event.target, field=target.dataset.field;
  if (target.form?.id==="ai-form") {
    aiPreview=null;
    $("ai-output").replaceChildren();
    $("ai-custom-dates").hidden=target.form.elements.preset.value!=="custom";
    return;
  }
  if (!field) return;
  if (field==="calendar-jump") {
    if (!day(target.value)) return;
    calendarDay=target.value;
    calendarMonth=target.value.slice(0,7)+"-01";
    render();
    $("content").querySelector('[data-field="calendar-jump"]')?.focus({preventScroll:true});
    return;
  }
  if (field==="focus-exercise" && state.active) {
    const index=Number(target.value);
    if (!whole(index,0,state.active.exercises.length-1)) return;
    state.active.focusExercise=index;
    persist();
    render();
    $("content").querySelector('[data-field="focus-exercise"]')?.focus({preventScroll:true});
    return;
  }
  if (field==="historicalMinutes" && state.active?.logDay) {
    patchField(target,state.active,field);
    $("past-minutes").textContent=state.active.historicalMinutes ?? "—";
    persist();
    return;
  }
  const displayPreferences={theme:["light","dark"],unit:["kg","lb"],accent:["lime","blue","amber"]};
  if (Object.prototype.hasOwnProperty.call(displayPreferences,field) && displayPreferences[field].includes(target.value)) {
    state[field]=target.value;
    persist();
    render();
    $("content").querySelector('[data-field="'+field+'"]')?.focus();
    return;
  }
  if (field==="setup-activate") {
    trainingSetup.activate=target.checked;
    return;
  }
  if (field==="setup-equipment" || field==="setup-template") {
    if (field==="setup-equipment" && setupEquipment.some(([key])=>key===target.value)) trainingSetup.equipment=target.value;
    if (field==="setup-template") trainingSetup.template=target.value;
    render();
    $("content").querySelector('[data-field="'+field+'"]')?.focus();
    return;
  }
  if (field==="vibrateRest" || field==="vibrateSets") {
    state.timerPreferences[field]=target.value==="true";
    if (state.timerPreferences[field]) vibrate(35);
    persist();
    return;
  }
  if (field==="auto-collapse") {
    state.autoCollapse=target.value==="true";
    persist();
    return;
  }
  if (field==="weekly-goal") {
    const goal=Number(target.value);
    if (!whole(goal,1,7)) return;
    state.weeklyGoal=goal;
    notify(persist() ? "Weekly goal saved." : "Weekly goal kept in this tab.");
    return;
  }
  if (field==="weight-day") {
    const value=recoveryEntry(target.value)?.values.weight;
    target.form.elements.weight.value=massFieldValue(value,recoveryFields.weight.min,recoveryFields.weight.max) ?? "";
    return;
  }
  if (field === "recovery-day") return chooseRecoveryDay(target.value);
  if (field.startsWith("recovery-")) {
    if (field === "recovery-metric" && recoveryField(target.value)) recoveryView.metric=target.value;
    if (field === "recovery-range" && statRanges.some(([key])=>key===target.value)) recoveryView.range=target.value;
    if (field === "recovery-exercise") recoveryView.exercise=target.value;
    $("recovery-insights").innerHTML=recoveryInsights();
    $("recovery-insights").querySelector('[data-field="'+field+'"]').focus();
    return;
  }
  if (field === "gym-select") {
    state.coach.gymId = gymNamed(target.value)?.id ?? null;
    gymEditor = null;
    persist();
    render();
    return;
  }
  if (field === "rest-duration") {
    if (target.value === "") return setRestDuration(null);
    if (!whole(target.valueAsNumber,15,600)) {
      target.value = state.timerPreferences.duration ?? "";
      return notify("Enter a rest duration from 15 to 600 seconds.");
    }
    return setRestDuration(target.valueAsNumber);
  }
  if (field === "rest-sound") {
    state.timerPreferences.sound = target.value === "true";
    prepareRestSound();
    persist();
    return;
  }
  if (field.startsWith("stat-")) {
    const value = target.value;
    if (field === "stat-range") statSelection.range = value;
    if (field === "stat-exercise") {
      statSelection.exercise = value;
      statSelection.measure = value ? "weight" : "volume";
      statSelection.side = "all";
    }
    if (field === "stat-measure") statSelection.measure = value;
    if (field === "stat-side") statSelection.side = value;
    render();
    $("content").querySelector('[data-field="'+field+'"]').focus();
    return;
  }
  const routine=editor || state.active;
  if (!routine) return;
  const container=target.closest("[data-exercise]");
  const exercise=container ? routine.exercises[Number(container.dataset.exercise)] : null;
  const row=target.closest("[data-set]");
  const set=row ? exercise.sets[Number(row.dataset.set)] : null;
  if (["substitution","substitution-save","addExercise"].includes(field)) {
    const key=target.value;
    if (!key) return;
    const adding = field === "addExercise";
    if (adding && routine.exercises.length >= 100) { target.value=""; return; }
    if (!adding && exercise.sets.some(s=>s.done) && !confirm("Replace this exercise and its logged sets?")) {
      target.value="";
      return;
    }
    const replacement = chosenExercise(key);
    const workoutExercise = editor ? replacement : exerciseAtGym(replacement,activeGym() || workoutGymSnapshot());
    if (adding) routine.exercises.push(workoutExercise);
    else {
      if (field === "substitution-save") {
        const templateIndex = templateExerciseIndex(routine,exercise);
        if (templateIndex < 0 || !confirm("Use this replacement in this workout and future sessions from this routine?")) {
          target.value="";
          return;
        }
        findRoutine(routine.id).exercises[templateIndex]=copy(replacement);
      } else if (!editor) workoutExercise.swappedFrom=exercise.swappedFrom ?? exercise.key;
      routine.exercises[Number(container.dataset.exercise)]=workoutExercise;
    }
    if (!editor) persist();
    render();
    return;
  }
  const object=set || exercise || routine;
  const changed=object[field] !== target.value;
  if (field === "repRange") {
    const range = target.value.trim();
    if (range && !parseRepRange(range)) {
      target.value=exercise.repRange ?? "";
      return notify("Enter a rep range such as 10–12.");
    }
    exercise.repRange=range;
  } else patchField(target,object,field);
  if (exercise && changed && ["name","equipment"].includes(field)) {
    if (!editor && field === "name" && !exercise.name.trim()) {
      exercise.name = "Custom exercise";
      target.value = exercise.name;
    }
    // A changed machine or name gets a separate history identity.
    exercise.key=uid();
    if (field === "name") {
      container.querySelector("h3").textContent=exercise.name || "New exercise";
      if (!editor && !focusMode) syncExerciseCard(container,exercise);
    }
  }
  if (exercise && ["weight","increment","side","type","minutes","repRange","reps"].includes(field)) {
    refreshExerciseTools(container,exercise);
  }
  if (!editor && exercise && (["side","type","minutes"].includes(field) ||
      (changed && ["name","equipment"].includes(field)))) refreshPreviousSets(container,exercise);
  if (exercise && field==="rest" && !editor) refreshRestLabels();
  if (!editor) { persist(); activeSummary(); }
});
$("content").addEventListener("submit", event=>{
  event.preventDefault();
  if (event.target.id==="weight-form") return saveWeightCheckIn(event.target);
  if (event.target.id==="progress-photo-form") return saveProgressPhoto(event.target);
  if (event.target.id==="training-question") return answerTrainingQuestion(event.target);
  if (event.target.id==="training-setup") return saveTrainingSetup(event.target);
  if (event.target.id==="muscle-goal-form") return saveMuscleGoal(event.target);
  if (event.target.id==="dashboard-form") return configureDashboard(event.target);
  if (event.target.id==="csv-form") return saveWorkoutCSV(event.target);
  if (event.target.id==="ai-form") return buildAISummary(event.target);
  if (event.target.id==="past-form") {
    if (state.active) return notify("Save or discard your current workout before logging a past session.");
    const fields=new FormData(event.target);
    const date=fields.get("day"), routine=findRoutine(fields.get("routine"));
    if (!routine || !day(date) || date>localDay()) return;
    return start({...routine,id:uid()},{logDay:date});
  }
  if (event.target.id === "recovery-form") return saveRecovery(event.target);
  if (event.target.id === "program-form") return saveProgram(event.target);
  if (event.target.id === "gym-form") return saveGym(event.target);
  if (event.target.matches(".plate-form")) return calculatePlates(event.target);
  if (event.target.dataset.libraryExercise) return addFromLibrary(event.target);
  if (event.target.id !== "plan-form") return;
  const fields=new FormData(event.target);
  const date=fields.get("day"), routineId=fields.get("routine");
  if (!day(date) || date < localDay() || !findRoutine(routineId) || state.plans.length >= 5000) return;
  if (state.plans.some(p=>p.day === date && p.routineId === routineId)) return notify("That workout is already planned for this date.");
  state.plans.push({id:uid(), day:date, routineId});
  persist();
  notify("Workout added to the calendar.");
  render();
});
document.addEventListener("click", event=>{
  const b=event.target.closest("button[data-action]");
  if (!b) return;
  const action=b.dataset.action, id=b.dataset.id;
  const routine=findRoutine(id), a=state.active;
  const current=editor || a;
  const index=Number(b.closest("[data-exercise]")?.dataset.exercise ?? b.dataset.index);
  const exercise=current?.exercises[index];
  const row=Number(b.closest("[data-set]")?.dataset.set);
  switch (action) {
    case "exercise-guide": return showExerciseGuide(id);
    case "close-exercise-guide": return closeExerciseGuide();
    case "start": return start(routine);
    case "storage-persist": return showStorageProtection(true);
    case "backup-snooze":
      state.backup.snoozedUntil=Date.now()+7*86400000;
      persist(); break;
    case "wake-toggle":
      if (!a || a.logDay) return;
      state.timerPreferences.keepAwake=!state.timerPreferences.keepAwake;
      wakeUnavailable=false;
      persist();
      b.setAttribute("aria-pressed",String(state.timerPreferences.keepAwake));
      return syncWakeLock();
    case "toggle-exercise":
      if (editor || focusMode || !exercise || exercise.skipped) return;
      if (exercise.collapsed) delete exercise.collapsed;
      else exercise.collapsed=true;
      syncExerciseCard(b.closest("[data-exercise]"),exercise);
      persist();
      return;
    case "repeat-set": {
      const before=exercise && previousSetInExercise(exercise,row);
      if (!before || exercise.skipped) return;
      Object.assign(exercise.sets[row],{weight:before.weight,reps:before.reps,minutes:before.minutes});
      notify(persist() ? "Previous set values copied. Log the set when ready." : "Previous set values copied for this tab.");
      render();
      $("content").querySelector(focusMode ? ".focus-log" : '[data-exercise="'+index+'"] [data-set="'+row+'"] [data-field="weight"]')?.focus({preventScroll:true});
      return;
    }
    case "skip-exercise":
    case "unskip-exercise": {
      if (!a || !exercise) return;
      const skipping=action==="skip-exercise";
      if (skipping) exercise.skipped=true;
      else delete exercise.skipped;
      if (focusMode) {
        if (skipping) delete a.focusExercise;
        else a.focusExercise=index;
      }
      persist();
      notify(exercise.name+(skipping ? " skipped. Logged sets kept." : " restored."));
      render();
      const target=focusMode ? $("content").querySelector(".focus-log, [data-action=finish]") :
        $("content").querySelector(`[data-exercise="${index}"] [data-action="${skipping ? "unskip-exercise" : "skip-exercise"}"]`);
      target?.focus({preventScroll:true});
      return;
    }
    case "setup-back":
      trainingSetup.step=Math.max(1,trainingSetup.step-1);
      render();
      return $("training-setup").querySelector("select")?.focus();
    case "apply-weekly": return saveWeeklyRecommendation(id);
    case "dashboard-reset":
      state.dashboard=dashboardDefaults();
      notify(persist() ? "Dashboard defaults restored." : "Dashboard defaults restored for this tab.");
      break;
    case "focus-toggle":
      if (!a) return;
      focusMode=!focusMode;
      a.focus=focusMode;
      delete a.focusExercise;
      persist();
      render();
      $("content").querySelector('[data-action="focus-toggle"]')?.focus({preventScroll:true});
      return;
    case "short-open":
      if (a || !routine) return;
      if (editor && !confirm("Discard unsaved changes to this routine?")) return;
      editor=null;
      shortDraft={id:routine.id,minutes:20,program:b.dataset.program==="true"};
      return go("workouts");
    case "short-time":
      if (!shortDraft) return;
      shortDraft.minutes=Number(b.dataset.minutes);
      break;
    case "short-start": {
      if (!shortDraft || a) return;
      const planned=findRoutine(shortDraft.id);
      if (!planned) return;
      const {exercises}=shortRoutine(planned,shortDraft.minutes,state.timerPreferences.duration);
      const next=nextProgram();
      const fromProgram=next?.routine.id===planned.id && (shortDraft.program || next.date===localDay());
      return start({id:uid(),name:planned.name.slice(0,192)+" · Short",kind:planned.kind,exercises},{fromProgram});
    }
    case "short-cancel": shortDraft=null; break;
    case "review-week":
      if (!day(id)) return;
      calendarDay=id;
      calendarMonth=id.slice(0,7)+"-01";
      render();
      $("content").querySelector("#weekly-review")?.focus();
      return;
    case "calendar-prev": return moveCalendarMonth(-1);
    case "calendar-next": return moveCalendarMonth(1);
    case "calendar-day":
      if (!day(id)) return;
      calendarDay=id;
      render();
      $("content").querySelector('[data-action="calendar-day"][aria-pressed="true"]')?.focus({preventScroll:true});
      return;
    case "csv-pick": return $("csv-file").click();
    case "csv-export": return exportWorkoutCSV();
    case "csv-cancel": csvPreview=null; break;
    case "ai-copy": return copyAISummary();
    case "ai-download": return aiPreview && downloadFile(aiPreview.text,"text/plain;charset=utf-8","gym-analysis.txt");
    case "ai-json": return aiPreview && downloadFile(JSON.stringify(aiPreview.data,null,2),"application/json","gym-analysis.json");
    case "ai-csv": return aiPreview && downloadFile(encodeCSV([csvHeaders,...exportRows(aiPreview.sessions,aiPreview.notes)]),
      "text/csv;charset=utf-8","gym-analysis.csv");
    case "photo-delete": return deleteProgressPhoto(id);
    case "recovery-edit":
      chooseRecoveryDay(id);
      $("recovery-form").scrollIntoView({block:"start"});
      return;
    case "recovery-delete":
      if (!confirm("Delete this recovery check-in?")) return;
      state.coach.recovery=state.coach.recovery.filter(entry=>entry.day!==id);
      notify(persist() ? "Recovery check-in deleted." : "Recovery check-in removed for this tab.");
      break;
    case "recovery-clear":
      if (!confirm("Delete all recovery check-ins on this device?")) return;
      state.coach.recovery=[];
      notify(persist() ? "Recovery check-ins deleted." : "Recovery check-ins removed for this tab.");
      break;
    case "program-start":
      if (a) return go("workouts");
      return start(nextProgram()?.routine,{fromProgram:true});
    case "program-slot": {
      const slots = $("program-slots");
      if (slots.children.length >= 14) return notify("The program supports up to 14 workout slots.");
      slots.insertAdjacentHTML("beforeend",programSlot("",slots.children.length+1));
      slots.lastElementChild.querySelector("select").focus();
      return;
    }
    case "program-clear":
      if (!confirm("Remove this program rotation?")) return;
      state.coach.program=null; persist(); break;
    case "gym-new": gymEditor=""; break;
    case "gym-edit": gymEditor=id; break;
    case "gym-cancel": gymEditor=null; break;
    case "gym-delete":
      if (!confirm("Delete this gym profile? Logged workouts are kept.")) return;
      state.coach.gyms=state.coach.gyms.filter(gym=>gym.id!==id);
      if (state.coach.gymId===id) state.coach.gymId=null;
      gymEditor=null; persist(); break;
    case "apple-import": return $("apple-file").click();
    case "apple-clear":
      if (!confirm("Delete all imported Apple workouts on this device?")) return;
      state.coach.imports=[]; persist(); break;
    case "muscle-pick": return pickMuscle(id);
    case "continue": return go("workouts");
    case "repeat": return repeatWorkout();
    case "repeat-saved": {
      const session=state.history.find(item=>item.id===id);
      if (session) return repeatWorkout(session);
      return;
    }
    case "machine-stats":
      statSelection.exercise=id;
      statSelection.measure="weight";
      statSelection.side="all";
      return go("stats");
    case "use-target": {
      const target = workoutTarget(exercise);
      if (!target?.updates && target?.weight === undefined) return;
      for (const update of target.updates ?? [target]) {
        const set = exercise.sets[update.index];
        set.weight = update.weight;
        set.reps = update.reps;
      }
      notify(persist() ? "Target applied. You can still edit the set." : "Target applied for this tab.");
      break;
    }
    case "new":
      editor={id:uid(),name:"",kind:"Custom",exercises:[blankExercise()]}; break;
    case "edit": editor=copy(routine); break;
    case "cancel-editor": editor=null; break;
    case "save-routine": return saveRoutine();
    case "duplicate":
      if (state.routines.length >= 500) return;
      editor={...copy(routine),id:uid(),name:(routine.name.slice(0,193)+" (copy)")}; break;
    case "delete-routine":
      if (!routine || !confirm("Move this routine and its scheduled dates to Deleted items?")) return;
      trashedItem={kind:"routine",id: routine.id,name:routine.name};
      state.deleted.routines.unshift({routine, plans:state.plans.filter(p=>p.routineId===id)});
      state.routines=state.routines.filter(r=>r.id!==id);
      state.plans=state.plans.filter(p=>p.routineId!==id);
      notify(persist() ? "Routine moved to Deleted items." : "Routine moved for this tab."); break;
    case "restore-routine":
      if (trashedItem?.id===id) trashedItem=null;
      return restoreRoutine(id);
    case "restore-leg-preset":
      if (!canRestoreLegPreset()) return;
      if (state.routines.length >= 500) return notify("Remove a routine before restoring another.");
      state.routines.push(legRoutine());
      notify(persist() ? "Original Leg day restored." : "Leg day restored for this tab.");
      return go("workouts");
    case "purge-routine":
      if (!confirm("Permanently delete this routine and its scheduled dates?")) return;
      if (trashedItem?.id===id) trashedItem=null;
      state.deleted.routines=state.deleted.routines.filter(item=>item.routine.id!==id);
      notify(persist() ? "Routine permanently deleted." : "Routine removed for this tab."); break;
    case "delete-plan": state.plans=state.plans.filter(p=>p.id!==id); persist(); break;
    case "delete-history": {
      const index = state.history.findIndex(h=>h.id===id);
      if (index < 0 || !confirm("Move this saved session to Deleted items?")) return;
      trashedItem={kind:"history",id,name:state.history[index].name};
      state.deleted.history.unshift(...state.history.splice(index,1));
      notify(persist() ? "Session moved to Deleted items." : "Session moved for this tab."); break;
    }
    case "restore-history": {
      const index = state.deleted.history.findIndex(h=>h.id===id);
      if (index < 0) return;
      if (trashedItem?.id===id) trashedItem=null;
      state.history.push(...state.deleted.history.splice(index,1));
      noteWorkoutChange();
      notify(persist() ? "Session restored." : "Session restored for this tab."); break;
    }
    case "purge-history": {
      const index = state.deleted.history.findIndex(h=>h.id===id);
      if (index < 0 || !confirm("Permanently delete this saved session?")) return;
      if (trashedItem?.id===id) trashedItem=null;
      state.deleted.history.splice(index,1);
      notify(persist() ? "Session permanently deleted." : "Session removed for this tab."); break;
    }
    case "rest-preset": return setRestDuration(b.dataset.seconds === "" ? null : Number(b.dataset.seconds));
    case "timer-start":
      prepareRestSound();
      return startTimer(state.timerPreferences.duration ?? 90,"Manual");
    case "timer-pause":
      prepareRestSound();
      return pauseRest();
    case "timer-stop": return startTimer(0,"");
    case "timer-minus": return adjustRest(-15);
    case "timer-plus": return adjustRest(15);
    case "exercise-rest":
      prepareRestSound();
      return startTimer(restFor(exercise),exercise.name);
    case "tick": {
      if (exercise.skipped) return;
      const s=exercise.sets[row];
      s.done=!s.done;
      b.textContent=s.done ? "✓ Done" : "Mark done";
      b.setAttribute("aria-pressed",s.done);
      b.setAttribute("aria-label","Set "+(row+1)+(s.done ? " done" : " complete"));
      const liveCompletion=s.done && !a.logDay;
      const nextStation=liveCompletion ? nextGroupedExercise(a,exercise,row) : null;
      const collapse=!focusMode && state.autoCollapse && s.done && !unfinishedExercise(exercise);
      let nextExercise=nextStation;
      if (collapse) {
        exercise.collapsed=true;
        nextExercise ??= (liveCompletion ? firstStationForNextRound(a,exercise,row) : null) ??
          nextUnfinishedExercise(a,index);
      }
      if (!focusMode && nextExercise) delete nextExercise.collapsed;
      if (liveCompletion) {
        if (state.timerPreferences.vibrateSets) vibrate(35);
        prepareRestSound();
        if (focusMode) {
          const next=nextStation ?? firstStationForNextRound(a,exercise,row);
          a.focusExercise=next ? a.exercises.indexOf(next) : index;
        }
        startTimer(nextStation ? 0 : restFor(exercise,s),nextStation ? "" : exercise.name);
      } else persist();

      if (nextStation && !collapse) notify(setTypes[s.type]+" · Next exercise is "+nextStation.name+".");
      if (focusMode) {
        render();
        $("content").querySelector(".focus-log, [data-action=finish]")?.focus({preventScroll:true});
        return;
      }
      const card=b.closest("[data-exercise]");
      refreshExerciseTools(card,exercise);
      syncExerciseCard(card,exercise);
      activeSummary();
      if (nextExercise) {
        const nextIndex=a.exercises.indexOf(nextExercise);
        const nextCard=$("content").querySelector('[data-exercise="'+nextIndex+'"]');
        syncExerciseCard(nextCard,nextExercise);
        nextCard.scrollIntoView({block:"start"});
        if (collapse) nextCard.querySelector("h3").focus({preventScroll:true});
      } else if (collapse) {
        const save=$("content").querySelector('[data-action="finish"]');
        save.scrollIntoView({block:"center"});
        save.focus({preventScroll:true});
      }
      if (collapse) notify(exercise.name+" complete. "+(nextExercise ? "Next is "+nextExercise.name+"." : "Ready to save your session."));
      return;
    }
    case "pause":
      a.elapsed=elapsed(a);
      a.runningSince=a.runningSince === null ? Date.now() : null;
      persist(); break;
    case "discard": return discardUnfinishedWorkout();
    case "restore-unfinished-workout": return restoreUnfinishedWorkout(id);
    case "purge-unfinished-workout": return purgeUnfinishedWorkout(id);
    case "reset":
      if (!confirm("Reset this workout and clear its completed sets?" +
        (a.removedExercises?.length ? " This also clears the Removed exercises list." : ""))) return;
      delete a.removedExercises;
      removedSet=null;
      if (findRoutine(a.id)) a.exercises=copy(findRoutine(a.id).exercises)
        .map(exercise=>exerciseAtGym(exercise,activeGym() || workoutGymSnapshot()));
      a.exercises.forEach(e=>{
        delete e.skipped;
        delete e.collapsed;
        e.sets.forEach(s=>{s.done=false;});
      });
      delete a.focusExercise;
      a.elapsed=0;
      a.runningSince=a.logDay ? null : Date.now();
      startTimer(0,""); break;
    case "reuse":
      for (const e of a.exercises) {
        const last=latestExercise(state.history,exerciseKey(e));
        e.sets.forEach((s,i)=>{
          const previous=comparableSet(s,i,e.sets,last?.exercise.sets);
          if (!s.done && previous?.done) { s.weight=previous.weight; s.reps=previous.reps; }
        });
      }
      persist(); break;
    case "finish": return finish();
    case "add-set": exercise.sets.push(setRow()); if (!editor) persist(); break;
    case "add-pair": {
      if (exercise.sets.length > 98) return;
      const base = exercise.sets.find(s=>s.type==="working" && s.minutes===null);
      exercise.sets.push(...["left","right"].map(side=>({...setRow(base?.weight,base?.reps),side})));
      if (!editor) persist();
      break;
    }
    case "warmup-add": {
      const sets = warmupSets(exercise);
      if (!sets.length || exercise.sets.length+sets.length>100) return;
      if (exercise.sets.some(s=>s.type==="warmup") && !confirm("Add more warm-up sets to this exercise?")) return;
      const firstWork = exercise.sets.findIndex(s=>!s.done && s.type==="working");
      exercise.sets.splice(firstWork < 0 ? exercise.sets.length : firstWork,0,...sets);
      if (!editor) persist();
      notify("Warm-up sets added. Adjust the loads if needed.");
      break;
    }
    case "remove-set": {
      if (exercise.sets.length<=1 || !exercise.sets[row]) return;
      if (exercise.sets[row].done && !confirm("Remove this completed set?")) return;
      const [set]=exercise.sets.splice(row,1);
      removedSet={exercise,set,row};
      if (!editor) persist(); break;
    }
    case "undo-removed-set":
      if (!removedSet || removedSet.exercise!==exercise || exercise.sets.length>=100) return;
      exercise.sets.splice(removedSet.row,0,removedSet.set);
      removedSet=null;
      if (!editor) persist(); break;
    case "move-up":
    case "move-down": {
      const next=index+(action === "move-up" ? -1 : 1);
      current.exercises[index]=current.exercises[next];
      current.exercises[next]=exercise;
      if (!editor) persist(); break;
    }
    case "remove-exercise": {
      if (!exercise || current.exercises.length<=1) return;
      if (exercise.sets.some(set=>set.done) && !confirm("Move this exercise and its logged sets to Removed exercises?")) return;
      const entry=removeWorkoutExercise(current,index);
      if (!editor) persist();
      notify(entry.exercise.name+" moved to Removed exercises.");
      render();
      const undo=$("content").querySelector('[data-action="restore-exercise"][data-id="'+entry.id+'"]');
      undo.scrollIntoView({block:"center"});
      undo.focus({preventScroll:true});
      return;
    }
    case "restore-exercise": {
      if (!current) return;
      if (current.exercises.length>=100) return notify("This workout already has 100 exercises. Remove one to make room.");
      const result=restoreWorkoutExercise(current,id);
      if (!result) return;
      if (focusMode && !editor && unfinishedExercise(result.exercise)) a.focusExercise=result.index;
      if (!editor) persist();
      notify(result.exercise.name+" restored.");
      render();
      const content=$("content");
      const restored=content.querySelector(`[data-exercise="${result.index}"] h3, [data-exercise="${result.index}"] .focus-log`);
      const target=restored ?? $("removed-exercises-title") ?? content.querySelector(".focus-log, [data-action=finish]");
      target?.scrollIntoView({block:"center"});
      target?.focus({preventScroll:true});
      return;
    }
    case "export": return exportBackup();
    case "import": return $("backup-file").click();
    default: return;
  }
  render();
});
function pickMuscle(muscle) {
  selectedMuscle=muscle;
  render();
  [...$("content").querySelectorAll('[data-action="muscle-pick"]')].find(b=>b.dataset.id===muscle)?.focus();
}
$("content").addEventListener("click",event=>{
  if (event.target.matches("[data-muscle]")) pickMuscle(event.target.dataset.muscle);
});
$("content").addEventListener("keydown",event=>{
  if (event.target.matches("[data-muscle]") && (event.key==="Enter" || event.key===" ")) {
    event.preventDefault();
    pickMuscle(event.target.dataset.muscle);
  }
});
$("backup-file").addEventListener("change",event=>restoreBackup(event.target));
$("apple-file").addEventListener("change",event=>importAppleFile(event.target));
$("csv-file").addEventListener("change",event=>previewWorkoutCSV(event.target));
window.addEventListener("hashchange",()=>{
  if ($("exercise-guide").open) closeExerciseGuide();
  if (route()!=="ai") aiPreview=null;
  if (route()!=="csv") csvPreview=null;
  if (route()!=="workouts") shortDraft=null;
  if (location.hash !== "#content") render(true);
});
function pageBecameVisible() {
  tickClock();
  syncWakeLock();
}
document.addEventListener("visibilitychange",pageBecameVisible);
window.addEventListener("pageshow",pageBecameVisible);
load();
focusMode=Boolean(state.active?.focus);
render();
setInterval(tickClock,250);

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js",{updateViaCache:"none"}).catch(()=>{});
}
