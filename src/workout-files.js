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
function csvWeight(cell) {
  const kg=cell("weightkg"), lb=cell("weightlb","weightlbs");
  const unit=normal(cell("weightunit","unit"));
  const declared=["kg","kgs","kilograms"].includes(unit) ? "kg" :
    ["lb","lbs","pounds"].includes(unit) ? "lb" : null;
  // A row can use one of two unit-labelled columns. Reject rows that fill both.
  if ((kg && lb) || (kg && declared==="lb") || (lb && declared==="kg")) return null;
  const raw=kg || lb || cell("weight");
  const weight=raw ? csvNumber(raw) : 0;
  const unitForRow=kg ? "kg" : lb ? "lb" : declared;
  const max=unitForRow==="kg" ? 1000 : 1000*poundsPerKilogram;
  return between(weight,0,max) ? {weight,unit:unitForRow} : null;
}
function readWorkoutCSV(input) {
  const [header,...rows]=parseCSV(input);
  const fields=new Map(header?.map((value,index)=>[fieldName(value),index]));
  const hevy=fields.has("exercisetitle") && fields.has("starttime") && fields.has("title");
  const strong=fields.has("exercisename") && fields.has("date") && fields.has("workoutname");
  if (!hevy && !strong) throw Error("Choose a Hevy or Strong workout export.");
  const workouts=new Map();
  let skipped=0, missingUnits=false;
  for (const row of rows) {
    const cell=(...keys)=>keys.map(key=>(row[fields.get(key)] ?? "").trim()).find(Boolean) ?? "";
    const date=csvDate(cell(hevy ? "starttime" : "date"));
    const title=cell(hevy ? "title" : "workoutname").slice(0,200);
    const exercise=cell(hevy ? "exercisetitle" : "exercisename").slice(0,150);
    const time=csvNumber(cell("durationseconds","seconds"));
    const reps=csvNumber(cell("reps"));
    const load=csvWeight(cell);
    if (!date || !title || !exercise || !load ||
        (!whole(reps,1,200) && !between(time,1,86400))) { skipped++; continue; }
    const minutes=between(time,1,86400) && !whole(reps,1,200) ? time/60 : null;
    if (minutes!==null && minutes<0.1) {skipped++;continue;}
    if (load.weight>0 && !load.unit) missingUnits=true;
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
      typeValue==="circuit" ? "circuit" : typeValue.includes("drop") || typeValue==="d" ? "drop" :
      typeValue.includes("failure") || typeValue==="f" ? "failure" :
      typeValue==="amrap" ? "amrap" : "working";
    const rpe=csvNumber(cell("rpe")), rir=csvNumber(cell("rir"));
    item.sets.push({...load,reps:whole(reps,1,200) ? reps : 1,minutes,type,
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
