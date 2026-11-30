"use strict";

const recoveryFields = {
  sleep: { name:"Sleep", unit:"h", label:"Sleep (hours)", min:0, max:24 },
  energy: { name:"Energy", unit:"/ 5", label:"Energy", rating:["Very low","Low","Moderate","Good","High"] },
  soreness: { name:"Muscle soreness", unit:"/ 5", label:"Muscle soreness", rating:["None","Mild","Moderate","High","Very high"] },
  readiness: { name:"Training readiness", unit:"/ 5", label:"Training readiness", rating:["Very low","Low","Moderate","Good","High"] },
  weight: { name:"Body weight", unit:"kg", label:"Body weight (kg)", min:0.1, max:1000 },
  waist: { name:"Waist", unit:"cm", label:"Waist (cm)", min:1, max:500 },
  hips: { name:"Hips", unit:"cm", label:"Hips (cm)", min:1, max:500 },
  chest: { name:"Chest measurement", unit:"cm", label:"Chest (cm)", min:1, max:500 },
  arm: { name:"Upper arm", unit:"cm", label:"Upper arm (cm)", min:1, max:200 },
  glucose: { name:"Blood glucose", unit:"mmol/L", label:"Blood glucose (mmol/L)", min:0.1, max:100 },
  rhr: { name:"Resting heart rate", unit:"bpm", label:"Resting heart rate (bpm)", min:1, max:300, integer:true },
  hrv: { name:"Heart rate variability", unit:"ms", label:"Heart rate variability (ms)", min:0, max:5000 },
  steps: { name:"Steps", unit:"steps", label:"Steps", min:0, max:300000, integer:true },
  water: { name:"Water intake", unit:"L", label:"Water intake (L)", min:0, max:50 },
  protein: { name:"Protein intake", unit:"g", label:"Protein intake (g)", min:0, max:1000 }
};
const quickFields = ["sleep","energy","soreness","readiness"];
const recoveryView = {day:null,metric:"sleep",range:"30",exercise:""};
const recoveryField = key => Object.prototype.hasOwnProperty.call(recoveryFields,key) ? recoveryFields[key] : null;
function validRecoveryValue(value, field) {
  if (!field) return false;
  if (field.rating) return whole(value,1,5);
  return field.integer ? whole(value,field.min,field.max) : between(value,field.min,field.max);
}
function validRecoveryEntry(entry) {
  return entry && day(entry.day) && entry.values && typeof entry.values==="object" && !Array.isArray(entry.values) &&
    Object.keys(entry.values).length > 0 && Object.entries(entry.values).every(([key,value]) =>
      validRecoveryValue(value,recoveryField(key)));
}
function validRecoveryEntries(entries) {
  return list(entries,validRecoveryEntry,10000) &&
    new Set(entries.map(entry=>entry.day)).size===entries.length;
}
function recoveryEntry(day) {
  return state.coach.recovery.find(entry=>entry.day===day);
}
function recoveryValue(key,value) {
  if (value === undefined) return "—";
  return key==="weight" ? massLabel(value) : fmt(value) + " " + recoveryFields[key].unit;
}
function recoveryInput(key,value) {
  const field = recoveryFields[key];
  if (field.rating) {
    return `<label>${field.label}<select name="${key}"><option value="">Skip</option>${field.rating.map((name,index)=>
      `<option value="${index+1}" ${value===index+1 ? "selected" : ""}>${index+1} · ${name}</option>`).join("")}</select></label>`;
  }
  const weight=key==="weight", shown=weight ? massFieldValue(value,field.min,field.max) : value;
  return `<label>${weight ? "Body weight ("+massUnit()+")" : field.label}<input type="number" name="${key}" value="${shown ?? ""}"
    min="${weight ? displayMass(field.min,8) : field.min}" max="${weight ? displayMass(field.max,8) : field.max}" step="${field.integer ? "1" : "any"}" inputmode="${field.integer ? "numeric" : "decimal"}"></label>`;
}
function recoveryRangeEntries() {
  const start=new Date();
  if (recoveryView.range!=="all") start.setDate(start.getDate()-Number(recoveryView.range)+1);
  const cutoff=recoveryView.range==="all" ? "" : localDay(start);
  const today=localDay();
  return state.coach.recovery.filter(entry=>entry.day>=cutoff && entry.day<=today)
    .sort((a,b)=>a.day.localeCompare(b.day));
}
function sameDayTraining(days, exercise) {
  const results=new Map();
  for (const session of state.history) {
    const date=localDay(new Date(session.date));
    if (!days.has(date)) continue;
    const sets=session.exercises.filter(item=>!exercise || exerciseKey(item)===exercise)
      .flatMap(item=>item.sets).filter(strengthSet);
    if (!sets.length) continue;
    const value=exercise ? sets.reduce((best,set)=>Math.max(best,set.weight),0) : statMeasures.volume.value(sets);
    const before=results.get(date) ?? 0;
    results.set(date,exercise ? Math.max(before,value) : before+value);
  }
  return results;
}
function recoveryComparison(entries, metricKey) {
  const choices=new Map();
  for (const session of state.history) for (const exercise of session.exercises) {
    if (exercise.sets.some(strengthSet)) choices.set(exerciseKey(exercise),exerciseName(exercise));
  }
  if (!choices.has(recoveryView.exercise)) recoveryView.exercise="";
  const exercise=recoveryView.exercise;
  const matched=sameDayTraining(new Set(entries.map(entry=>entry.day)),exercise);
  const rows=entries.filter(entry=>matched.has(entry.day)).slice(-14).reverse();
  const title=exercise ? "Heaviest set" : "Strength volume";
  return `<section class="panel"><h2>Recovery and training</h2>
    ${select("Compare with","recovery-exercise",exercise,[["","All strength workouts"],...[...choices].sort((a,b)=>a[1].localeCompare(b[1]))])}
    <p class="muted">Shows the latest days with this measurement and logged working sets. Training volume can vary by routine.</p>
    ${rows.length ? `<table class="stat-table recovery-comparison"><thead><tr><th scope="col">Date</th>
      <th scope="col">${recoveryFields[metricKey].name}</th><th scope="col">${title}</th></tr></thead><tbody>
      ${rows.map(entry=>`<tr><th scope="row">${esc(entry.day)}</th><td>${recoveryValue(metricKey,entry.values[metricKey])}</td>
        <td>${massLabel(matched.get(entry.day))}</td></tr>`).join("")}</tbody></table>` :
      empty("Save a check-in and log a strength workout on the same day to compare them here.")}</section>`;
}
function recoveryInsights() {
  const key=recoveryView.metric;
  const entries=recoveryRangeEntries().filter(entry=>entry.values[key] !== undefined);
  const chart=entries.map(entry=>({date:new Date(entry.day+"T12:00:00"),value:entry.values[key]}));
  return `<section class="panel"><h2>Trends</h2><div class="fields">
    ${select("Recovery metric","recovery-metric",key,Object.entries(recoveryFields).map(([id,field])=>[id,field.name]))}
    ${select("Date range","recovery-range",recoveryView.range,statRanges)}</div></section>` +
    massAwareChart(chart,recoveryFields[key]) + recoveryComparison(entries,key);
}
function recoveryDashboard() {
  const today=localDay(), chosen=recoveryView.day ?? today;
  const now=recoveryEntry(today)?.values ?? {};
  const selected=recoveryEntry(chosen)?.values ?? {};
  const latest=[...state.coach.recovery].sort((a,b)=>b.day.localeCompare(a.day)).slice(0,7);
  return heading("Recovery","Log how you feel and compare it with your training.") +
    `<div class="section-shortcuts">${link("weight","Log body weight")}${link("photos","Progress photos")}</div><div class="metrics">${metric(recoveryValue("sleep",now.sleep),"Sleep today")}
      ${metric(recoveryValue("readiness",now.readiness),"Readiness today")}
      ${metric(recoveryValue("soreness",now.soreness),"Soreness today")}</div>
    <form id="recovery-form" class="panel"><h2>Daily check-in</h2>
      <label>Check-in date<input type="date" name="day" data-field="recovery-day" value="${esc(chosen)}" max="${today}" required></label>
      <p class="muted">Log as much or as little as you like. Your ratings are self-reported.</p>
      <div class="fields">${quickFields.map(key=>recoveryInput(key,selected[key])).join("")}</div>
      <details><summary>Body measurements and daily activity</summary>
        <div class="fields">${Object.keys(recoveryFields).filter(key=>!quickFields.includes(key))
          .map(key=>recoveryInput(key,selected[key])).join("")}</div></details>
      <div class="row"><button type="submit" class="primary">Save check-in</button>
        ${Object.keys(selected).length ? button("recovery-delete","Delete check-in",idAttr(chosen)+' class="danger"') : ""}</div>
      <p class="muted recovery-privacy">Entries stay in this browser. Choose whether to include them when exporting a backup.</p>
    </form>
    <div id="recovery-insights">${recoveryInsights()}</div>
    <section class="panel"><h2>Recent check-ins</h2>${latest.map(entry=>`<div class="item row between">
      <div><strong>${esc(entry.day)}</strong><p class="muted">${Object.entries(entry.values).map(([key,value])=>
        recoveryFields[key].name + " " + recoveryValue(key,value)).join(" · ")}</p></div>
      ${button("recovery-edit","Edit",idAttr(entry.day))}</div>`).join("") || empty("Your saved check-ins will appear here.")}
      ${state.coach.recovery.length ? button("recovery-clear","Delete all check-ins",'class="danger"') : ""}</section>
    <section class="panel"><h2>Apple workout records</h2>${link("apple","Open Apple workouts")}</section>`;
}
function chooseRecoveryDay(date) {
  if (!day(date) || date>localDay()) return;
  recoveryView.day=date;
  render();
  $("recovery-form").querySelector('[name="day"]').focus({preventScroll:true});
}
function saveRecovery(form) {
  const input=new FormData(form);
  const values={};
  const prior=recoveryEntry(input.get("day"))?.values;
  for (const key of Object.keys(recoveryFields)) {
    const value=input.get(key);
    if (typeof value==="string" && value!=="") values[key]=key==="weight" ? storedMass(Number(value),prior?.weight,recoveryFields.weight.min,recoveryFields.weight.max) : Number(value);
  }
  const entry={day:input.get("day"),values};
  if (!validRecoveryEntry(entry) || entry.day>localDay()) return notify("Enter at least one valid measurement for today or an earlier date.");
  const index=state.coach.recovery.findIndex(item=>item.day===entry.day);
  if (index<0 && state.coach.recovery.length>=10000) return notify("Remove a check-in before saving another.");
  if (index<0) state.coach.recovery.push(entry);
  else state.coach.recovery[index]=entry;
  recoveryView.day=entry.day;
  notify(persist() ? "Recovery check-in saved." : "Recovery check-in kept in this tab.");
  render();
}
function workoutTarget(exercise) {
  const target=nextTarget(exercise,state.history);
  const readiness=recoveryEntry(localDay())?.values.readiness;
  if (!target || readiness===undefined || readiness>2) return target;
  const updates=target.updates ?? (target.weight===undefined ? [] : [target]);
  const raisesTarget=updates.some(update=>update.weight>exercise.sets[update.index].weight ||
    (update.weight===exercise.sets[update.index].weight && update.reps>exercise.sets[update.index].reps));
  return raisesTarget ? {label:"You marked today’s readiness as " + readiness + "/5. Keep your current target or adjust it before the set."} : target;
}

function weightCheckIn() {
  const today=localDay();
  return heading("Log body weight")+
    `<form id="weight-form" class="panel">
    <label>Check-in date<input type="date" name="day" data-field="weight-day" value="${today}" max="${today}" required></label>
    ${recoveryInput("weight",recoveryEntry(today)?.values.weight)}
    <div class="row"><button class="primary">Save body weight</button>${link("recovery","Open recovery")}</div></form>`;
}
function saveWeightCheckIn(form) {
  const fields=new FormData(form);
  const date=fields.get("day"), value=fields.get("weight");
  const prior=recoveryEntry(date);
  const weight=storedMass(Number(value),prior?.values.weight,recoveryFields.weight.min,recoveryFields.weight.max);
  if (!day(date) || date>localDay() || !value || !validRecoveryValue(weight,recoveryFields.weight))
    return notify("Enter a valid weight for today or an earlier date.");
  if (!prior && state.coach.recovery.length>=10000) return notify("Remove a check-in before saving another.");
  if (prior) prior.values.weight=weight;
  else state.coach.recovery.push({day:date,values:{weight}});
  recoveryView.day=date;
  recoveryView.metric="weight";
  notify(persist() ? "Body weight saved." : "Body weight kept in this tab.");
  go("recovery");
}
