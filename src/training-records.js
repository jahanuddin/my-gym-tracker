"use strict";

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
    <div><strong>${esc(record.name)}</strong><p class="record-details"><span class="record-badge">${record.type==="reps" ? record.reps+"-rep record" : recordTypes[record.type]}</span> <small>${esc(when(record.date))}</small></p></div>
    <strong>${massLabel(record.value)}${record.type==="weight" ? " × "+record.reps : ""}</strong></div>`).join("") :
    empty("Log a weighted working set to start tracking records.")}</section>`;
}
function weeklyConsistency(history,goal,today=localDay()) {
  const counts=new Map();
  for (const session of history) {
    const date=localDay(new Date(session.date));
    if (!day(date) || date>today || !session.exercises.some(exercise=>exercise.sets.some(set=>set.done && set.type!=="warmup"))) continue;
    const {from}=weekFor(date);
    counts.set(from,(counts.get(from) ?? 0)+1);
  }
  const {from}=weekFor(today);
  const thisWeek=counts.get(from) ?? 0;
  const cursor=dateAtNoon(from);
  if (thisWeek<goal) cursor.setDate(cursor.getDate()-7);
  let streak=0;
  while ((counts.get(localDay(cursor)) ?? 0)>=goal) {
    streak++;
    cursor.setDate(cursor.getDate()-7);
  }
  return {thisWeek,streak,goal};
}

const validMuscleGoal = goal => goal && whole(goal.min,1,100) && whole(goal.max,goal.min,100);
function muscleGoalSettings() {
  const goal=state.muscleGoal;
  return `<form id="muscle-goal-form"><h3>Weekly muscle targets</h3>
    <p class="muted">Set your own direct working sets range per muscle, or leave both fields empty to show counts without a goal.</p>
    <div class="fields"><label>Minimum sets<input name="min" type="number" inputmode="numeric" min="1" max="100" value="${goal?.min ?? ""}"></label>
    <label>Maximum sets<input name="max" type="number" inputmode="numeric" min="1" max="100" value="${goal?.max ?? ""}"></label></div>
    <button>Save muscle target</button></form>`;
}
function saveMuscleGoal(form) {
  const data=new FormData(form);
  const emptyInputs=data.get("min")==="" && data.get("max")==="";
  const target={min:Number(data.get("min")),max:Number(data.get("max"))};
  if (!emptyInputs && !validMuscleGoal(target)) return notify("Enter both targets between 1 and 100. The maximum should be at least the minimum.");
  if (emptyInputs) delete state.muscleGoal;
  else state.muscleGoal=target;
  notify(persist() ? "Muscle target updated." : "Muscle target updated for this tab.");
}
function weeklyMuscleChart(counts) {
  const goal=state.muscleGoal;
  const muscles=[...new Set([...Object.keys(mapRegions.front),...Object.keys(mapRegions.back),...counts.keys()])];
  const max=Math.max(1,goal?.max ?? 0,...muscles.map(muscle=>counts.get(muscle)?.direct ?? 0));
  return `<section class="panel"><h2>Weekly sets by muscle</h2>
    <p class="muted">${goal ? "Goal per muscle · "+goal.min+"–"+goal.max+" direct sets. " : ""}Secondary sets are listed separately. Counts build through Sunday.</p>
    <ul class="muscle-bars">${muscles.map(muscle=>{
      const direct=counts.get(muscle)?.direct ?? 0, indirect=counts.get(muscle)?.indirect ?? 0;
      const status=!goal ? "" : direct<goal.min ? " · Below goal" : direct>goal.max ? " · Above goal" : " · In range";
      return `<li><label>${esc(muscle)} <span class="muted">${direct} direct · ${indirect} secondary${status}</span>
        <progress value="${direct}" max="${max}" aria-label="${esc(muscle)}, ${direct} direct sets"></progress></label></li>`;
    }).join("")}</ul>${link("settings","Edit weekly muscle target")}</section>`;
}
