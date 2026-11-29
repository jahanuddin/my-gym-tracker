"use strict";

const aiRanges=[...statRanges,["custom","Custom dates"]];
const aiGoals = {
  progress:{name:"Review my progress", prompt:"Identify improvements, plateaus and a few realistic changes for the next sessions."},
  schedule:{name:"Plan my next week", prompt:"Suggest a one-week schedule using my logged routines. Space overlapping muscle sessions and explain where to place rest days."},
  balance:{name:"Review training balance", prompt:"Compare direct muscle-group work where the exercise names support it. Highlight gaps and distinguish direct work from secondary involvement."},
  recovery:{name:"Compare recovery and training", prompt:"Compare same-day recovery entries and workouts if provided. Describe patterns cautiously and flag missing data. Avoid medical conclusions."}
};
function localProgressReview(history) {
  const cutoff=new Date();
  cutoff.setDate(cutoff.getDate()-89);
  const firstDay=localDay(cutoff), today=localDay();
  const recent=history.filter(session=>{
    const day=localDay(new Date(session.date));
    return day>=firstDay && day<=today;
  });
  const lifts=new Map();
  for (const session of recent) {
    const entries=new Map();
    for (const exercise of session.exercises) for (const set of exercise.sets) {
      if (!strengthSet(set) || set.weight<=0) continue;
      const side=sideOf(set), key=JSON.stringify([exerciseKey(exercise),side]);
      if (!entries.has(key)) entries.set(key,{exercise,side,sets:new Map()});
      const series=entries.get(key).sets;
      if (set.weight>(series.get(set.reps)?.weight ?? 0)) series.set(set.reps,set);
    }
    for (const [key,entry] of entries) {
      if (!lifts.has(key)) lifts.set(key,[]);
      if (lifts.get(key).length<3) lifts.get(key).push(entry);
    }
  }
  const matches=[];
  for (const entries of lifts.values()) {
    if (entries.length<2) continue;
    const [latest,before,earlier]=entries;
    const choices=[...latest.sets.values()].filter(set=>before.sets.has(set.reps))
      .sort((a,b)=>b.weight-a.weight || b.reps-a.reps);
    const last=choices[0];
    if (!last) continue;
    const prior=before.sets.get(last.reps), oldest=earlier?.sets.get(last.reps);
    const steady=oldest?.weight===last.weight && prior.weight===last.weight;
    let guidance="";
    if (steady) {
      const available=[last,prior,oldest].every(set=>(set.rir!==null || set.rpe!==null) &&
        (set.rir===null || set.rir>=2) && (set.rpe===null || set.rpe<=8));
      const highEffort=[last,prior,oldest].some(set=>(set.rir!==null && set.rir<=1) || (set.rpe!==null && set.rpe>8));
      const range=parseRepRange(latest.exercise.repRange);
      const increment=latest.exercise.increment;
      guidance=available && range && last.reps>=range[1] && increment && increment<=Math.min(last.weight*0.05,2.5) && last.weight+increment<=1000 ?
        "You logged effort in reserve. Consider the next "+massLabel(increment)+" increment." :
        available ? "You logged effort in reserve. Try one more rep if it fits your target, or confirm the smallest available load increase." :
        highEffort ? "Some sets were logged as hard. Keep this load for now and review how you recover before increasing it." :
        "Record reps in reserve or effort on the next session before deciding whether to increase.";
    }
    const plateau=steady && comparableTrends(exerciseSessions(recent,exerciseKey(latest.exercise)))
      .some(result=>result.side===latest.side && result.plateau);
    if (plateau) guidance="Possible plateau over at least three weeks. "+plateauGuidance(last);
    matches.push({name:exerciseName(latest.exercise)+(latest.side==="both" ? "" : " · "+sideNames[latest.side]),
      reps:last.reps,weight:last.weight,previous:prior.weight,steady,guidance});
    if (matches.length>=5) break;
  }
  return matches;
}
function dayRange(preset, from, to) {
  if (preset==="custom") return day(from) && day(to) && from<=to ? {from,to} : null;
  if (!statRanges.some(([key])=>key===preset)) return null;
  const start=new Date();
  if (preset!=="all") start.setDate(start.getDate()-Number(preset)+1);
  return {from:preset==="all" ? "" : localDay(start),to:localDay()};
}
function aiAnalysis() {
  const recent=localProgressReview(sortedHistory());
  return heading("AI analysis","Choose a question, preview your workout summary, then copy it into ChatGPT.")+
    `<section class="panel"><h2>Progress at a glance</h2><p class="muted">Calculated on this device from the last 90 days. Compares the same exercise, gym, side and rep count.</p>
      ${recent.length ? recent.map(row=>`<div class="item"><strong>${esc(row.name)}</strong>
        <p>${row.steady ? massLabel(row.weight)+" × "+row.reps+" in three comparable sessions." :
          fmt(row.previous)+" → "+massLabel(row.weight)+" × "+row.reps}</p>
        ${row.guidance ? `<p class="muted">${esc(row.guidance)}</p>` : ""}</div>`).join("") :
        empty("Log the same exercise and rep count in two workouts to see a comparison here.")}</section>
    ${progressQuestions()}<form class="panel" id="ai-form"><h2>Build your summary</h2>
    <label>What would you like help with?<select name="goal">${Object.entries(aiGoals).map(([key,goal])=>`<option value="${key}">${goal.name}</option>`).join("")}</select></label>
    <label>Date range<select name="preset" data-field="ai-range">
      ${aiRanges.map(([key,name])=>`<option value="${key}" ${key==="30" ? "selected" : ""}>${name}</option>`).join("")}</select></label>
      <div class="fields" id="ai-custom-dates" hidden><label>From<input name="from" type="date"></label><label>To<input name="to" type="date"></label></div>
      <label class="backup-option"><input type="checkbox" name="notes">Include workout and exercise notes</label>
      <label class="backup-option"><input type="checkbox" name="private">Include recovery check-ins and Apple workout summaries</label>
      <p class="muted">The preview is built on this device. ChatGPT receives the text you choose to paste and submit there. Review it before sharing.</p>
      <button type="submit" class="primary">Preview summary</button></form><div id="ai-output">${aiResults()}</div>`;
}
function aiResults() {
  if (!aiPreview) return "";
  return `<section class="panel"><h2>Summary preview</h2><p class="muted">${aiPreview.sessions.length} workouts ·
    ${aiPreview.data.recovery ? "Includes private check-ins and Apple workout summaries" : "Workout data only"}</p>
    <label>Prompt and workout summary<textarea id="ai-text" readonly rows="12">${esc(aiPreview.text.length>250000 ?
      aiPreview.text.slice(0,250000)+"\n\nPreview shortened. Download the full summary." : aiPreview.text)}</textarea></label>
    <div class="row">${button("ai-copy","Copy prompt and summary",'class="primary"')}
      ${button("ai-download","Download summary")}${button("ai-json","Download JSON")}${button("ai-csv","Download workout CSV")}</div>
    <div class="section-shortcuts"><a href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">Open ChatGPT to paste the summary</a></div>
    <p id="ai-copy-status" role="status" class="muted"></p>
    ${aiPreview.data.recovery ? '<p class="muted">CSV contains workout rows only. The selected private data appears in the summary and JSON.</p>' : ""}
    </section>`;
}
function buildAISummary(form) {
  const input=new FormData(form);
  const range=dayRange(input.get("preset"),input.get("from"),input.get("to"));
  if (!range) return notify("Choose a valid start and end date.");
  const notes=input.has("notes"), includePrivate=input.has("private");
  const goalKey=input.get("goal");
  const goal=Object.prototype.hasOwnProperty.call(aiGoals,goalKey) ? aiGoals[goalKey] : aiGoals.progress;
  const within=date=>date>=range.from && date<=range.to;
  const sessions=sortedHistory().filter(h=>within(localDay(new Date(h.date))));
  const period=(range.from || "All time")+" to "+range.to;
  const best=[...records(sessions).values()].map(record=>({exercise:record.name,weightKg:record.set.weight,reps:record.set.reps}));
  const data={period,goal:goal.name,workouts:sessions.map(session=>({
    date:session.date,name:session.name,gym:session.gym?.name,durationMinutes:session.duration===null ? null : session.duration/60000,
    volumeKg:totals(session.exercises).volume,...(notes ? {notes:session.notes} : {}),
    exercises:session.exercises.filter(e=>e.sets.some(set=>set.done)).map(exercise=>({
      name:exercise.name, gym:exercise.gym?.name,...(notes ? {notes:exercise.notes,machineSettings:exercise.settings} : {}),
      sets:exercise.sets.flatMap((set,index)=>set.done ? [{set:index+1,type:set.type,weightKg:set.minutes===null ? set.weight : null,
        reps:set.minutes===null ? set.reps : null,minutes:set.minutes,side:sideOf(set),rir:set.rir,rpe:set.rpe}] : [])
    }))
  })),bestSetsInPeriod:best};
  if (includePrivate) {
    data.recovery=state.coach.recovery.filter(entry=>within(entry.day)).map(entry=>({date:entry.day,
      metrics:Object.fromEntries(Object.entries(entry.values).map(([key,value])=>[recoveryFields[key].name+" ("+recoveryFields[key].unit+")",value]))}));
    data.appleWorkouts=state.coach.imports.filter(entry=>within(localDay(new Date(entry.start))))
      .map(({activity,start,minutes})=>({activity,start,minutes}));
  }
  if (goalKey==="schedule") {
    const program=state.coach.program;
    data.savedRoutines=orderedRoutines().map(routine=>({
      name:routine.name, days:program?.schedule?.filter(([,id])=>routine.id===id).map(([weekday])=>fullWeekdays[weekday]) ?? [],
      exercises:routine.exercises.map(exercise=>exercise.name)
    }));
  }
  const volume=sessions.reduce((n,session)=>n+totals(session.exercises).volume,0);
  const prompt="Use the workout summary below. "+goal.prompt+
    " Compare like-for-like exercises and gym machines. Point out gaps in the data. Treat estimates and associations as uncertain. Avoid medical conclusions.";
  const lines=[prompt,"","WORKOUT SUMMARY",period,`${sessions.length} workouts · ${fmt(volume)} kg logged volume`,
    "", "Best sets in this period",...best.map(item=>`- ${item.exercise}: ${item.weightKg} kg × ${item.reps}`)];
  if (data.savedRoutines?.length) {
    lines.push("", "SAVED ROUTINES", ...data.savedRoutines.map(routine=>`- ${routine.name}`+
      (routine.days.length ? " ("+routine.days.join(", ")+")" : "")+": "+routine.exercises.join(", ")));
  }
  for (const session of data.workouts) {
    const duration=session.durationMinutes===null ? "" : ` · ${fmt(session.durationMinutes)} min`;
    lines.push("",`${localDay(new Date(session.date))} · ${session.name}${session.gym ? " · "+session.gym : ""}${duration} · ${fmt(session.volumeKg)} kg volume`);
    if (session.notes) lines.push("Session notes: "+session.notes);
    for (const exercise of session.exercises) {
      lines.push(exercise.name+(exercise.gym && exercise.gym!==session.gym ? " · "+exercise.gym : ""));
      for (const set of exercise.sets) {
        const load=set.minutes===null ? `${set.weightKg} kg × ${set.reps}` : `${set.minutes} min`;
        lines.push(`- Set ${set.set}, ${setTypes[set.type]}${set.side==="both" ? "" : " · "+sideNames[set.side]}: ${load}`+
          (set.rir===null ? "" : " · RIR "+set.rir)+(set.rpe===null ? "" : " · RPE "+set.rpe));
      }
      if (exercise.notes) lines.push("Exercise notes: "+exercise.notes);
      if (exercise.machineSettings) lines.push("Settings: "+exercise.machineSettings);
    }
  }
  if (includePrivate) lines.push("", "PRIVATE RECOVERY DATA",...data.recovery.map(entry=>entry.date+" · "+
    Object.entries(entry.metrics).map(([key,value])=>key+": "+value).join(" · ")), ...data.appleWorkouts.map(entry=>
    `${localDay(new Date(entry.start))} · ${entry.activity}${entry.minutes===null ? "" : " · "+fmt(entry.minutes)+" min"}`));
  aiPreview={data,sessions,notes,text:lines.join("\n")};
  $("ai-output").innerHTML=aiResults();
  $("ai-output").scrollIntoView({block:"start"});
}
async function copyAISummary() {
  if (!aiPreview) return;
  const status=$("ai-copy-status");
  if (aiPreview.text.length>250000) {
    status.textContent="Download the full summary or choose a shorter period to copy it.";
    return;
  }
  try {
    await navigator.clipboard.writeText(aiPreview.text);
    status.textContent="Prompt and summary copied.";
  } catch {
    const field=$("ai-text");
    if (!field) return;
    field.focus();
    field.select();
    field.setSelectionRange(0,field.value.length);
    status.textContent="Text selected. Use your browser’s Copy command.";
  }
}
