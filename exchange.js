"use strict";

let csvPreview = null;
let aiPreview = null;
const normal = value => String(value ?? "").trim().toLowerCase().replace(/[\s_-]+/g," ");
const fieldName = value => normal(value).replace(/[^a-z0-9]/g,"");
const sourceMonths = ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];

function downloadFile(contents,type,name) {
  const url=URL.createObjectURL(new Blob([contents],{type}));
  const link=document.createElement("a");
  link.href=url;
  link.download=name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function spreadsheetCell(value) {
  const text=String(value ?? "");
  const safe=typeof value==="string" && (/^[\s\u0000-\u001f]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text)) ? "'"+text : text;
  return '"'+safe.replaceAll('"','""')+'"';
}
function encodeCSV(rows) {
  return "\ufeff"+rows.map(row=>row.map(spreadsheetCell).join(",")).join("\r\n");
}
const csvHeaders=["Workout date","Workout","Gym","Exercise","Set number","Set type","Side","Weight (kg)",
  "Reps","Minutes","RIR","RPE","Set completed","Workout minutes","Session notes","Exercise notes","Machine settings"];
function exportRows(sessions,notes=true) {
  return sessions.flatMap(session=>session.exercises.flatMap(exercise=>exercise.sets.flatMap((set,index)=>!set.done ? [] : [[
    session.date,session.name,session.gym?.name ?? exercise.gym?.name,exercise.name,index+1,setTypes[set.type],sideNames[sideOf(set)],
    set.minutes===null ? set.weight : null,set.minutes===null ? set.reps : null,set.minutes,set.rir,set.rpe,true,
    session.duration===null ? null : Math.round(session.duration/600)/100,notes ? session.notes : "",
    notes ? exercise.notes : "",notes ? exercise.settings : ""
  ]])));
}
function exportWorkoutCSV() {
  const rows=exportRows(sortedHistory());
  if (!rows.length) return notify("Log a workout before exporting CSV.");
  downloadFile(encodeCSV([csvHeaders,...rows]),"text/csv;charset=utf-8","gym-tracker-workouts-"+localDay()+".csv");
}
function parseCSV(input) {
  const raw=input.replace(/^\ufeff/,"");
  const header=raw.split(/\r?\n/,1)[0];
  const delimiter=(header.match(/;/g)?.length ?? 0)>(header.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows=[];
  let row=[], value="", quoted=false, closed=false;
  const finishField=()=>{row.push(value);value="";closed=false;};
  const finishRow=()=>{
    finishField();
    if (row.some(cell=>cell.trim())) rows.push(row);
    row=[];
    if (rows.length>25001) throw Error("Use a CSV with at most 25,000 set rows.");
  };
  for (let i=0;i<raw.length;i++) {
    const char=raw[i];
    if (quoted) {
      if (char==='"' && raw[i+1]==='"') {value+='"';i++;}
      else if (char==='"') {quoted=false;closed=true;}
      else value+=char;
      continue;
    }
    if (char===delimiter) finishField();
    else if (char==="\n" || char==="\r") {
      if (char==="\r" && raw[i+1]==="\n") i++;
      finishRow();
    } else if (char==='"' && !value && !closed) quoted=true;
    else if (!closed && char!=='"') value+=char;
    else if (!/\s/.test(char) || !closed) throw Error("The file contains invalid CSV quoting.");
  }
  if (quoted) throw Error("The file contains an unfinished quoted field.");
  if (row.length || value || closed) finishRow();
  return rows;
}
function csvDate(value) {
  const raw=value.trim();
  const dated=parseWorkoutDate(raw);
  if (dated) return dated;
  const iso=/^(\d{4})-(\d\d)-(\d\d)(?:[ T](\d{1,2}):(\d\d)(?::(\d\d))?)?$/.exec(raw);
  const hevy=/^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4}),?\s+(\d{1,2}):(\d\d)(?::(\d\d))?$/.exec(raw);
  if (!iso && !hevy) return null;
  const parts=iso ? iso.slice(1) : [hevy[3],String(sourceMonths.indexOf(hevy[2].toLowerCase())+1),hevy[1],...hevy.slice(4)];
  const [year,month,day,hour=12,minute=0,second=0]=parts.map(value=>value===undefined ? undefined : Number(value));
  const date=new Date(year,month-1,day,hour,minute,second);
  return date.getFullYear()===year && date.getMonth()===month-1 && date.getDate()===day &&
    date.getHours()===hour && date.getMinutes()===minute && date.getSeconds()===second ? date.toISOString() : null;
}
function csvNumber(value) {
  const cleaned=value.trim().replace(",",".");
  return /^(?:\d+(?:\.\d+)?|\.\d+)$/.test(cleaned) ? Number(cleaned) : null;
}
function csvDuration(value) {
  const match=/^(?:(\d+)h\s*)?(?:(\d+)m\s*)?(?:(\d+)s)?$/i.exec(value.trim());
  if (!match || !match.slice(1).some(Boolean)) return null;
  const [hours,minutes,seconds]=match.slice(1).map(part=>Number(part || 0));
  return (hours*3600+minutes*60+seconds)*1000;
}
const sessionKey = (date,title) => Math.floor(Date.parse(date)/60000)+"|"+normal(title);
function readWorkoutCSV(input) {
  const [header,...rows]=parseCSV(input);
  const fields=new Map(header?.map((value,index)=>[fieldName(value),index]));
  const hevy=fields.has("exercisetitle") && fields.has("starttime") && fields.has("title");
  const strong=fields.has("exercisename") && fields.has("date") && fields.has("workoutname");
  if (!hevy && !strong) throw Error("Choose a Hevy or Strong workout export.");
  const workouts=new Map();
  let skipped=0, missingUnits=false;
  for (const row of rows) {
    const cell=(...keys)=>{
      const key=keys.find(key=>fields.has(key));
      return String(row[fields.get(key)] ?? "").trim();
    };
    const date=csvDate(cell(hevy ? "starttime" : "date"));
    const title=cell(hevy ? "title" : "workoutname").slice(0,200);
    const exercise=cell(hevy ? "exercisetitle" : "exercisename").slice(0,150);
    const time=csvNumber(cell("durationseconds","seconds"));
    const reps=csvNumber(cell("reps"));
    const rawLoad=cell("weightkg","weightlbs","weight");
    const weight=csvNumber(rawLoad) ?? (rawLoad ? -1 : 0);
    if (!date || !title || !exercise || !between(weight,0,2205) ||
        (!whole(reps,1,200) && !between(time,1,86400))) { skipped++; continue; }
    const minutes=between(time,1,86400) && !whole(reps,1,200) ? time/60 : null;
    if (minutes!==null && minutes<0.1) {skipped++;continue;}
    const unitCell=normal(cell("weightunit","unit"));
    const unit=fields.has("weightlbs") || ["lb","lbs","pounds"].includes(unitCell) ? "lb" :
      fields.has("weightkg") || ["kg","kilograms"].includes(unitCell) ? "kg" : null;
    if (weight>0 && !unit) missingUnits=true;
    const key=sessionKey(date,title);
    const end=hevy ? csvDate(cell("endtime")) : null;
    const duration=end && Date.parse(end)>=Date.parse(date) ? Date.parse(end)-Date.parse(date) : csvDuration(cell("duration","workoutduration"));
    if (!workouts.has(key)) workouts.set(key,{date,title,duration,notes:cell("description","workoutnotes").slice(0,2000),exercises:new Map()});
    const session=workouts.get(key);
    const name=normal(exercise);
    if (!session.exercises.has(name)) session.exercises.set(name,{name:exercise,notes:cell("exercisenotes","notes").slice(0,2000),sets:[]});
    const item=session.exercises.get(name);
    if (session.exercises.size>100 || item.sets.length>=100) throw Error("An imported session exceeds the exercise or set limit.");
    const typeValue=normal(cell("settype","setorder"));
    const type=typeValue.includes("warm") || typeValue==="w" ? "warmup" :
      typeValue.includes("drop") || typeValue==="d" ? "drop" : "working";
    const rpe=csvNumber(cell("rpe")), rir=csvNumber(cell("rir"));
    item.sets.push({weight,reps:whole(reps,1,200) ? reps : 1,minutes,unit,type,
      rpe:between(rpe,1,10) ? rpe : null,rir:whole(rir,0,10) ? rir : null});
  }
  if (!workouts.size) throw Error("No usable set rows were found in this file.");
  const names=new Map();
  for (const session of workouts.values()) for (const [key,item] of session.exercises) names.set(key,item.name);
  if (names.size>300) throw Error("Import at most 300 distinct exercise names at a time.");
  return {source:hevy ? "Hevy" : "Strong",workouts,names,missingUnits,skipped};
}
function csvTransfer() {
  const preview=csvPreview;
  const options=new Map(EXERCISE_CATALOG.map(item=>[item.id,item.name]));
  for (const routine of state.routines) for (const e of routine.exercises) {
    if (options.size>=300) break;
    if (!options.has(e.key)) options.set(e.key,e.name);
  }
  const seen=new Set([...state.history,...state.deleted.history].map(session=>sessionKey(session.date,session.name)));
  const duplicate=preview ? [...preview.workouts.keys()].filter(key=>seen.has(key)).length : 0;
  return heading("CSV workouts","Import local files from Hevy or Strong, or export your sets for a spreadsheet.")+
    `<section class="panel"><h2>Workout files</h2><div class="row">${button("csv-pick","Choose workout CSV",'class="primary"')}
      ${button("csv-export","Export workouts CSV")}</div></section>`+
    (preview ? `<form id="csv-form" class="panel"><h2>Review ${preview.source} import</h2>
      <p>${preview.workouts.size} sessions found · ${duplicate} duplicates · ${preview.skipped} unsupported or invalid rows skipped</p>
      ${preview.missingUnits ? `<label>Weight units for rows without units<select name="units" required>
        <option value="">Choose kg or lb</option><option value="kg">Kilograms</option><option value="lb">Pounds</option></select></label>` : ""}
      <label>Gym for imported workouts<select name="gym"><option value="">Unassigned gym</option>
        ${state.coach.gyms.map(gym=>`<option value="${esc(gym.id)}">${esc(gym.name)}</option>`).join("")}</select></label>
      <p class="muted">Confirm each exercise and gym. Unmatched exercises have separate histories. Duplicate matches use the session name and start time.</p>
      <div class="fields">${[...preview.names].map(([key,name])=>`<label>${esc(name)}<select name="mapping" data-csv-name="${esc(key)}">
        <option value="">Keep separate</option>${[...options].map(([id,title])=>`<option value="${esc(id)}" ${normal(title)===key ? "selected" : ""}>${esc(title)}</option>`).join("")}</select></label>`).join("")}</div>
      <div class="row"><button type="submit" class="primary">Import workouts</button>${button("csv-cancel","Cancel import")}</div></form>` : "");
}
async function previewWorkoutCSV(input) {
  const file=input.files[0];
  if (!file) return;
  try {
    if (file.size>5*1024*1024) throw Error("Use a CSV under 5 MB.");
    const preview=readWorkoutCSV(await file.text());
    if (route()!=="csv") return;
    csvPreview=preview;
    render();
  } catch (error) {
    csvPreview=null;
    notify(error instanceof Error ? error.message : "Could not read the CSV file.");
    render();
  } finally {input.value="";}
}
function saveWorkoutCSV(form) {
  if (!csvPreview) return;
  const fields=new FormData(form);
  const units=fields.get("units");
  if (csvPreview.missingUnits && !["kg","lb"].includes(units)) return notify("Choose the CSV’s weight units.");
  const mapping=new Map([...form.querySelectorAll("[data-csv-name]")].map(input=>[input.dataset.csvName,input.value]));
  const gym=gymNamed(fields.get("gym"));
  const seen=new Set([...state.history,...state.deleted.history].map(session=>sessionKey(session.date,session.name)));
  const additions=[];
  for (const [key,session] of csvPreview.workouts) {
    if (seen.has(key)) continue;
    const exercises=[...session.exercises].map(([name,item])=>{
      const match=mapping.get(name);
      const template=match ? chosenExercise(match) : {...blankExercise(),key:"csv:"+name,name:item.name};
      const sets=item.sets.map(row=>({...setRow(),weight:Math.round(row.weight*((row.unit ?? units)==="lb" ? 0.45359237 : 1)*100)/100,
        type:row.type,reps:row.reps,minutes:row.minutes,rir:row.rir,rpe:row.rpe,done:true}));
      return exerciseAtGym({...template,notes:item.notes,sets},gym);
    });
    const workout={id:uid(),date:session.date,name:session.title,duration:session.duration,notes:session.notes,exercises,
      ...(gym ? {gym:{id:gym.id,name:gym.name}} : {})};
    if (!validSession(workout)) return notify("A converted workout is outside the tracker’s supported limits. Check weight units and set values.");
    additions.push(workout);
  }
  if (!additions.length) return notify("There are no new workouts in this file.");
  const pending=state.history, backupBefore={...state.backup};
  state.history=[...additions,...pending];
  noteWorkoutChange();
  if (!persist()) {
    state.history=pending;
    state.backup=backupBefore;
    return notify("Import could not be saved. Existing workouts were kept.");
  }
  csvPreview=null;
  notify(additions.length+" workouts imported.");
  go("analytics");
}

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
        "You logged effort in reserve. Consider the next "+fmt(increment)+" kg increment." :
        available ? "You logged effort in reserve. Try one more rep if it fits your target, or confirm the smallest available load increase." :
        highEffort ? "Some sets were logged as hard. Keep this load for now and review how you recover before increasing it." :
        "Record reps in reserve or effort on the next session before deciding whether to increase.";
    }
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
        <p>${row.steady ? fmt(row.weight)+" kg × "+row.reps+" in three comparable sessions." :
          fmt(row.previous)+" → "+fmt(row.weight)+" kg × "+row.reps}</p>
        ${row.guidance ? `<p class="muted">${esc(row.guidance)}</p>` : ""}</div>`).join("") :
        empty("Log the same exercise and rep count in two workouts to see a comparison here.")}</section>
    <form class="panel" id="ai-form"><h2>Build your summary</h2>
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
