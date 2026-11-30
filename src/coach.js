"use strict";

const weekdays = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
const sideOf = set => set.side || "both";
const sideNames = {both:"Both sides", left:"Left", right:"Right"};
const exerciseKey = exercise => exercise.gym ? JSON.stringify([exercise.gym.id,exercise.key]) : exercise.key;
const exerciseName = exercise => exercise.gym ? exercise.name + " · " + exercise.gym.name : exercise.name;
const emptyCoach = () => ({program:null, gyms:[], gymId:null, imports:[], recovery:[]});
const optional = (value, test) => value === undefined || test(value);
const validGymRef = gym => gym && id(gym.id) && text(gym.name,100);
const validGym = gym => validGymRef(gym) && gym.name.trim() && between(gym.bar,0,100) &&
  list(gym.plates, p => between(p,0.01,100),40) &&
  list(gym.machines, m => m && id(m.key) && text(m.settings) &&
    nullable(m.increment, n => between(n,0.01,100)),500) &&
  new Set(gym.machines.map(machine => machine.key)).size === gym.machines.length;
const validProgram = program => program && id(program.id) &&
  list(program.rotation,id,14) && program.rotation.length &&
  list(program.weekdays, value => whole(value,0,6),7) && program.weekdays.length &&
  optional(program.schedule,schedule=>validWeekSchedule(schedule,program)) && optional(program.started,day) &&
  whole(program.completed,0,Number.MAX_SAFE_INTEGER) && nullable(program.lastDay,day);
const validImportedWorkout = item => item && id(item.activity) && date(item.start) && date(item.end) &&
  Date.parse(item.end) >= Date.parse(item.start) && nullable(item.minutes, n=>between(n,0,100800)) &&
  text(item.source) && text(item.device) &&
  optional(item.averageHeartRate,n=>nullable(n,value=>between(value,20,300))) &&
  optional(item.maxHeartRate,n=>nullable(n,value=>between(value,20,300))) &&
  optional(item.calories,n=>nullable(n,value=>between(value,0,100000)));
const validCoach = coach => coach && nullable(coach.program,validProgram) && list(coach.gyms,validGym,50) &&
  new Set(coach.gyms.map(gym=>gym.id)).size === coach.gyms.length &&
  nullable(coach.gymId, key=>coach.gyms.some(gym=>gym.id===key)) &&
  optional(coach.imports, entries=>list(entries,validImportedWorkout,10000)) &&
  optional(coach.recovery, validRecoveryEntries);

const gymNamed = key => state.coach.gyms.find(gym => gym.id === key);
const selectedGym = () => gymNamed(state.coach.gymId);
function exerciseAtGym(exercise, gym) {
  if (!gym) return exercise;
  const machine = gym.machines.find(item => item.key === exercise.key);
  return { ...exercise, gym:{id:gym.id,name:gym.name}, settings:machine?.settings || exercise.settings,
    increment:machine?.increment ?? exercise.increment };
}
function activeGym() {
  return gymNamed(state.active?.gym?.id);
}
const workoutGymSnapshot = () => state.active?.gym ? {...state.active.gym,machines:[]} : null;
function nextProgram() {
  const plan = state.coach.program;
  if (!plan) return null;
  const fixed = plan.schedule?.filter(([,id])=>findRoutine(id));
  const rotation = plan.rotation.map(findRoutine).filter(Boolean);
  if (!rotation.length) return null;
  const next = new Date();
  if (plan.lastDay && plan.lastDay >= localDay(next)) {
    const [year,month,dayOfMonth] = plan.lastDay.split("-").map(Number);
    next.setFullYear(year,month-1,dayOfMonth+1);
  }
  const days = fixed ? fixed.map(([weekday])=>weekday) : plan.weekdays;
  if (!days.length) return null;
  while (!days.includes(next.getDay())) next.setDate(next.getDate()+1);
  const routine = fixed ? findRoutine(fixed.find(([weekday])=>weekday===next.getDay())[1]) : rotation[plan.completed % rotation.length];
  return {routine,date:localDay(next),rotation};
}
function program() {
  const plan = state.coach.program;
  const next = nextProgram();
  const selected = plan?.weekdays ?? [1,3,5];
  const order = plan?.rotation ?? weeklyPlans.three.days.map(([,id])=>id).filter(findRoutine);
  const monday = new Date();
  monday.setDate(monday.getDate()-(monday.getDay()+6)%7);
  const completedThisWeek = plan ? state.history.filter(h=>h.programId===plan.id &&
    localDay(new Date(h.date)) >= localDay(monday) && localDay(new Date(h.date)) <= localDay()).length : 0;
  return heading("Program","Choose your training days and the order your routines should repeat.") +
    `<div class="section-shortcuts">${link("calendar","Calendar")}${link("setup","Programme templates and setup")}</div>` +
    (next ? `<section class="panel feature"><h2>Next · ${esc(next.routine.name)}</h2><p>${esc(next.date)} · ${completedThisWeek}/${new Set(selected).size} program workouts this week</p>
      <p class="muted">${plan.schedule ? plan.schedule.filter(([,id])=>findRoutine(id)).map(([weekday,id])=>
        fullWeekdays[weekday]+" · "+esc(findRoutine(id).name)).join("<br>") : next.rotation.map(r=>esc(r.name)).join(" → ")}</p>
      <div class="row">${button("program-start",state.active ? "Continue unfinished workout" : "Start next program workout")}
      ${state.active ? "" : button("short-open","Short workout",idAttr(next.routine.id)+' data-program="true"')}</div></section>` : "") +
    weeklyRecommendation() +
    (state.routines.length ? `<form class="panel" id="program-form"><h2>Custom program</h2>
      <label>Schedule style<select name="style"><option value="fixed" ${plan?.schedule || !plan ? "selected" : ""}>Fixed weekdays</option>
        <option value="rotation" ${plan && !plan.schedule ? "selected" : ""}>Flexible rotation</option></select></label>
      <fieldset><legend>Training days</legend><div class="row weekdays">${weekdayOrder.map(i=>`<label><input type="checkbox" name="weekday" value="${i}" ${selected.includes(i) ? "checked" : ""}>${weekdays[i]}</label>`).join("")}</div></fieldset>
      <p class="muted">Fixed weekdays pair your selected days with the workouts below, Monday to Sunday. A flexible rotation picks up where you left off.</p>
      <div id="program-slots">${[...order,...Array(Math.max(0,3-order.length)).fill("")].map((key,i)=>programSlot(key,i+1)).join("")}</div>
      <div class="row"><button type="submit" class="primary">Save program</button>${button("program-slot","Add slot")}${plan ? button("program-clear","Remove program",'class="danger"') : ""}</div>
    </form>` : empty("Create or restore a routine in Workouts to start a program."));
}
function programSlot(key, slot) {
  return `<label>Workout ${slot}<select name="routine"><option value="">Leave empty</option>${state.routines.map(r=>`<option value="${esc(r.id)}" ${r.id===key ? "selected" : ""}>${esc(r.name)}</option>`).join("")}</select></label>`;
}
function saveProgram(form) {
  const inputs = new FormData(form);
  const rotation = inputs.getAll("routine").filter(findRoutine);
  const selected = inputs.getAll("weekday").map(Number);
  const days = weekdayOrder.filter(day=>selected.includes(day));
  const fixed = inputs.get("style")==="fixed";
  if (fixed && days.length!==rotation.length) return notify("For fixed weekdays, choose one workout for each selected day.");
  const schedule = fixed ? days.map((weekday,index)=>[weekday,rotation[index]]) : undefined;
  const previous = state.coach.program;
  const sameOrder = JSON.stringify(previous?.rotation) === JSON.stringify(rotation) &&
    JSON.stringify(previous?.schedule) === JSON.stringify(schedule);
  const plan = {id:sameOrder ? previous.id : uid(), rotation,weekdays:days,
    completed:sameOrder ? previous.completed : 0,lastDay:sameOrder ? previous.lastDay : null,
    started:sameOrder ? previous.started ?? localDay() : localDay(),
    ...(schedule ? {schedule} : {})};
  if (!validProgram(plan)) return notify("Choose at least one workout and one training day.");
  state.coach.program = plan;
  notify(persist() ? "Program saved." : "Program kept in this tab.");
  render();
}
function gymProfiles() {
  const gyms = state.coach.gyms;
  const current = selectedGym();
  const edited = gymNamed(gymEditor) || {id:"",name:"",bar:20,plates:[20,10,5,2.5,1.25],machines:[]};
  const catalog = new Map(EXERCISE_CATALOG.map(e=>[e.id,e.name]));
  for (const {exercises} of state.routines) for (const e of exercises) catalog.set(e.key,e.name);
  for (const machine of edited.machines) if (!catalog.has(machine.key)) catalog.set(machine.key,"Custom exercise");
  return heading("Gym profiles","Store the equipment and machine settings for each location.") +
    `<section class="panel"><h2>Active gym</h2>
    ${select("Gym for new workouts","gym-select",current?.id ?? "",[["","No gym profile"],...gyms.map(gym=>[gym.id,gym.name])])}
    <div class="row">${button("gym-new","Create profile")}${current ? button("gym-edit","Edit selected gym",idAttr(current.id)) : ""}</div>
    <p class="muted">New workouts use the selected gym. Machine records are grouped by gym and equipment.</p></section>` +
    (gymEditor !== null ? `<form id="gym-form" class="panel"><h2>${edited.id ? "Edit gym profile" : "New gym profile"}</h2>
      <div class="fields"><label>Gym name<input name="name" maxlength="100" required value="${esc(edited.name)}"></label>
      <label>Bar weight (${massUnit()})<input name="bar" type="number" inputmode="decimal" min="0" max="${displayMass(100,8)}" step="any" required value="${massFieldValue(edited.bar,0,100)}"></label>
      <label>Plate inventory per side (${massUnit()})<input name="plates" value="${esc(edited.plates.map(value=>massFieldValue(value,0.01,100)).join(", "))}" maxlength="250"></label></div>
      <p class="muted">Enter one value for each available plate per side. Repeat weights for extra plates, for example 20, 20, 5, 2.5.</p>
      <details><summary>Available machines and settings</summary><div class="grid">${[...catalog].map(([key,name])=>{
        const config = edited.machines.find(m=>m.key===key);
        return `<fieldset class="machine-config" data-machine="${esc(key)}"><legend>${esc(name)}</legend>
          <label><input type="checkbox" name="available" ${config ? "checked" : ""}>Available</label>
          <label>Seat or machine settings<input name="machine-settings" maxlength="200" value="${esc(config?.settings)}"></label>
          <label>Load increment (${massUnit()})<input name="machine-increment" type="number" inputmode="decimal" step="any" min="${displayMass(0.01,8)}" max="${displayMass(100,8)}" value="${massFieldValue(config?.increment,0.01,100) ?? ""}"></label></fieldset>`;
      }).join("")}</div></details>
      <div class="row"><button class="primary">Save gym</button>${button("gym-cancel","Cancel")}
      ${edited.id ? button("gym-delete","Delete gym",idAttr(edited.id)+' class="danger"') : ""}</div></form>` : "");
}
function saveGym(form) {
  const data = new FormData(form);
  const name = String(data.get("name")).trim();
  const plateText = String(data.get("plates")).trim();
  const previous=gymNamed(gymEditor);
  const gym = {id:previous?.id ?? uid(), name,
    bar:storedMass(Number(data.get("bar")),previous?.bar,0,100),
    plates:plateText ? plateText.split(",").map((part,i)=>storedMass(Number(part.trim()),previous?.plates[i],0.01,100)) : [],
    machines:[...form.querySelectorAll("[data-machine]")].filter(field=>field.querySelector('[name="available"]').checked).map(field=>{
      const increment = field.querySelector('[name="machine-increment"]').value;
      return {key:field.dataset.machine, settings:field.querySelector('[name="machine-settings"]').value.trim(),
        increment:increment === "" ? null : storedMass(Number(increment),previous?.machines.find(machine=>machine.key===field.dataset.machine)?.increment,0.01,100)};
    })};
  if (!validGym(gym)) return notify("Check the gym name, bar weight, plate values and machine increments.");
  const index = state.coach.gyms.findIndex(item=>item.id===gym.id);
  if (index < 0 && state.coach.gyms.length >= 50) return notify("Remove a gym profile before adding another.");
  if (index < 0) state.coach.gyms.push(gym);
  else state.coach.gyms[index]=gym;
  state.coach.gymId=gym.id;
  gymEditor=null;
  notify(persist() ? "Gym profile saved." : "Gym profile kept in this tab.");
  render();
}
function swapOptions(exercise, gym) {
  const muscles = exercise.muscle.toLowerCase().split(",").map(value=>value.trim()).filter(Boolean);
  const primary = muscles[0];
  const available = gym?.machines.length ? new Set(gym.machines.map(m=>m.key)) : null;
  const choices = new Map(EXERCISE_CATALOG.map(item=>[item.id,item]));
  for (const routine of state.routines) for (const item of routine.exercises) {
    if (!choices.has(item.key)) choices.set(item.key,{id:item.key,name:item.name,muscles:item.muscle});
  }
  return [["","Choose an exercise"],...[...choices.values()].filter(item=>item.id!==exercise.key && (!available || available.has(item.id)))
    .sort((a,b)=>Number(itemMuscles(b).includes(primary))-Number(itemMuscles(a).includes(primary)))
    .map(item=>[item.id,item.name]),["custom","Custom exercise"]];
}
const itemMuscles = item => item.muscles.toLowerCase().split(/[·,]/).map(value=>value.trim());
function templateExerciseIndex(active, exercise) {
  const template = findRoutine(active.id);
  const key = exercise.swappedFrom ?? exercise.key;
  if (template?.exercises.filter(item=>item.key===key).length !== 1) return -1;
  if (active.exercises.filter(item=>(item.swappedFrom ?? item.key)===key).length !== 1) return -1;
  return template.exercises.findIndex(item=>item.key===key);
}

function warmupSets(exercise) {
  const goal = exercise.sets.find(set=>!set.done && set.type==="working" && set.minutes===null && set.weight>0);
  if (!goal) return [];
  const step = exercise.increment || 1;
  return [[0.5,8],[0.7,4]].map(([fraction,reps])=>({
    ...setRow(Math.round(Math.floor(goal.weight*fraction/step)*step*100)/100,reps),
    type:"warmup", ...(sideOf(goal)==="both" ? {} : {side:sideOf(goal)})
  })).filter((set,i,items)=>set.weight>0 && set.weight<goal.weight && (i===0 || set.weight!==items[i-1].weight));
}
function warmupPreview(exercise) {
  const sets=warmupSets(exercise);
  return sets.length ? `<p class="muted">Suggested warm-ups · ${sets.map(loadLabel).join(", ")}. Use the nearest available load.</p>
    ${button("warmup-add","Add warm-up sets",exercise.sets.length+sets.length>100 ? "disabled" : "")}` :
    `<p class="muted">Enter a working weight to calculate warm-ups.</p>`;
}
function plateLoad(total, bar, inventory) {
  if (bar > total) return null;
  const limit = Math.floor((Math.round(total*100)-Math.round(bar*100))/2);
  const sums = new Map([[0,[]]]);
  for (const plate of inventory) {
    const cents = Math.round(plate*100);
    for (const [sum,plates] of [...sums]) {
      const next = sum+cents;
      if (next<=limit && (!sums.has(next) || sums.get(next).length>plates.length+1)) sums.set(next,[...plates,plate]);
    }
  }
  let best = 0;
  for (const sum of sums.keys()) best=Math.max(best,sum);
  return {total:(best*2+Math.round(bar*100))/100, plates:sums.get(best).sort((a,b)=>b-a)};
}
function plateCalculator(exercise, building) {
  const isMachine = exercise.equipment.toLowerCase().includes("plate-loaded");
  const gym = building ? selectedGym() : activeGym();
  const plates = gym ? gym.plates.map(value=>massFieldValue(value,0.01,100)) : massUnit()==="lb" ? [45,25,10,5,2.5] : [20,10,5,2.5,1.25];
  const bar = isMachine ? 0 : gym ? massFieldValue(gym.bar,0,100) : massUnit()==="lb" ? 45 : 20;
  const weight = exercise.sets.find(set=>set.type==="working" && set.minutes===null)?.weight ?? 0;
  return `<form class="plate-form"><div class="fields">
    <label>Total load (${massUnit()})<input name="total" type="number" inputmode="decimal" min="0" max="${displayMass(1000,8)}" step="any" required value="${massFieldValue(weight,0,1000)}"></label>
    <label>${isMachine ? "Base load" : "Bar"} (${massUnit()})<input name="base" type="number" inputmode="decimal" min="0" max="${displayMass(100,8)}" step="any" required value="${bar}"></label>
    <label>Available plates per side (${massUnit()})<input name="plates" value="${plates.join(", ")}" maxlength="250"></label></div>
    <button>Calculate plates</button><p role="status" class="muted"></p></form>`;
}
function calculatePlates(form) {
  const data = new FormData(form);
  const total = Number(data.get("total")), bar=Number(data.get("base"));
  const raw = String(data.get("plates")).trim();
  const plates = raw ? raw.split(",").map(value=>Number(value.trim())) : [];
  const status = form.querySelector('[role="status"]');
  if (!between(total,0,displayMass(1000,8)) || !between(bar,0,displayMass(100,8)) ||
      !list(plates,n=>between(n,displayMass(0.01,8),displayMass(100,8)),40)) {
    status.textContent="Check the load, base weight and plate values.";
    return;
  }
  const result = plateLoad(total,bar,plates);
  status.textContent = !result ? "The base weight exceeds the target." :
    (result.plates.length ? result.plates.map(value=>value.toLocaleString(undefined,{maximumFractionDigits:2})).join(" + ") + " "+massUnit()+" per side" : "No added plates") +
    " · " + result.total.toLocaleString(undefined,{maximumFractionDigits:2}) + " "+massUnit()+" total" + (Math.abs(result.total-total)<0.005 ? "." : " (closest available at or below target).");
}

const directMuscles = new Map([
  ["press",["Quadriceps","Glutes"]], ["calf",["Calves"]], ["pec-deck-reverse-fly",["Shoulders"]],
  ["chest-press-selection",["Chest"]], ["chest-press-pure",["Chest"]], ["shoulder-press-selection",["Shoulders"]]
]);
function muscleRoles(exercise) {
  const known = exercise.muscle.split(/[·,]/).map(value=>value.trim()).filter(Boolean);
  const primary = directMuscles.get(exercise.key) || known.slice(0,1);
  return {primary,secondary:known.filter(muscle=>!primary.includes(muscle))};
}
const mapRegions = {
  front: {
    Chest:"M39 47 50 48 49 63 37 60Z M51 48 62 47 64 60 52 63Z",
    Shoulders:"M29 46 38 45 37 55 29 59 26 54Z M63 45 72 46 75 54 72 59 64 55Z",
    Biceps:"M28 58 35 57 32 76 24 76Z M65 57 72 58 76 76 68 76Z",
    Core:"M39 63 49 65 61 63 61 83 51 94 39 83Z",
    Quadriceps:"M36 98 47 102 48 127 40 143 33 135Z M54 102 65 98 68 135 60 143 53 127Z",
    Adductors:"M47 102 50 104 49 128 46 137 44 129Z M51 104 54 102 57 129 55 137 52 128Z",
    Calves:"M34 147 42 147 43 159 39 180 34 171Z M58 147 66 147 66 171 61 180 57 159Z"
  },
  back: {
    Shoulders:"M29 46 38 45 38 55 28 59 26 54Z M62 45 71 46 74 54 72 59 62 55Z",
    Back:"M37 45 49 48 60 45 63 58 57 77 55 92 45 92 43 77 36 58Z",
    Triceps:"M27 58 35 56 32 76 24 77Z M65 56 73 58 77 77 69 76Z",
    Glutes:"M38 91 49 93 49 111 39 114 34 107Z M51 93 62 91 66 107 61 114 51 111Z",
    Hamstrings:"M34 113 46 115 45 138 39 144 33 137Z M54 115 66 113 67 137 61 144 55 138Z",
    Calves:"M34 146 42 147 43 160 38 180 33 171Z M58 147 66 146 67 171 62 180 57 160Z"
  }
};
function muscleWeek() {
  const today = new Date();
  const monday = new Date(today);
  monday.setDate(monday.getDate()-(monday.getDay()+6)%7);
  const entries = new Map();
  for (const session of state.history) {
    const trainedDay = localDay(new Date(session.date));
    for (const exercise of session.exercises) {
      const sets = exercise.sets.filter(strengthSet).length;
      if (!sets) continue;
      const {primary,secondary} = muscleRoles(exercise);
      for (const muscle of new Set([...primary,...secondary])) {
        if (!entries.has(muscle)) entries.set(muscle,{direct:0,indirect:0,days:new Set(),last:"",exercises:new Map()});
        const entry = entries.get(muscle);
        entry.last = trainedDay > entry.last ? trainedDay : entry.last;
        entry.exercises.set(exerciseKey(exercise),exerciseName(exercise));
        if (trainedDay < localDay(monday) || trainedDay > localDay(today)) continue;
        entry[primary.includes(muscle) ? "direct" : "indirect"] += sets;
        entry.days.add(trainedDay);
      }
    }
  }
  return entries;
}
function mapFigure(view, counts) {
  const figure = "M50 6C43 6 39 11 39 20Q39 28 45 32L44 40 30 44Q24 46 23 53L20 75 16 96 13 111Q13 116 19 115L24 103 32 80 36 68 38 86 34 101 32 128 33 147 32 171 31 187Q31 193 43 191L46 184 45 172 48 146 50 121 52 146 55 172 54 184 57 191Q69 193 69 187L68 171 67 147 68 128 66 101 62 86 64 68 68 80 76 103 81 115Q87 116 87 111L84 96 80 75 77 53Q76 46 70 44L56 40 55 32Q61 28 61 20C61 11 57 6 50 6Z";
  return `<figure><svg viewBox="0 0 100 196" class="muscle-figure" role="group" aria-label="${view} muscle map">
    <path class="muscle-body" d="${figure}"></path>
    ${Object.entries(mapRegions[view]).map(([muscle,path])=>{
      const record = counts.get(muscle);
      const level = record?.direct ? "direct" : record?.indirect ? "secondary" : "untrained";
      return `<path class="muscle-region ${level}" d="${path}" role="button" tabindex="0" data-muscle="${muscle}" aria-label="${muscle}, ${record?.direct ?? 0} direct sets, ${record?.indirect ?? 0} secondary sets" aria-pressed="${selectedMuscle===muscle}"></path>`;
    }).join("")}</svg><figcaption>${view==="front" ? "Front" : "Back"}</figcaption></figure>`;
}
function muscleMap() {
  const counts = muscleWeek();
  const choices = [...new Set([...Object.keys(mapRegions.front),...Object.keys(mapRegions.back),...counts.keys()])];
  const selected = counts.get(selectedMuscle);
  return heading("Muscle map","This week’s logged working sets, Monday to Sunday.") +
    `<section class="panel"><div class="muscle-maps">${mapFigure("front",counts)}${mapFigure("back",counts)}</div>
      <p class="muted">The brighter shade shows direct work. The darker shade shows secondary involvement only. Each left or right row counts as one set.</p>
      <div class="row">${choices.map(muscle=>button("muscle-pick",esc(muscle),idAttr(muscle)+` aria-pressed="${selectedMuscle===muscle}"`)).join("")}</div></section>
    ${weeklyMuscleChart(counts)}<section class="panel"><h2>${esc(selectedMuscle)}</h2>
      <p>${selected?.direct ?? 0} direct sets · ${selected?.indirect ?? 0} secondary sets · ${selected?.days.size ?? 0} days trained this week</p>
      <p class="muted">${selected?.last ? "Last logged " + esc(selected.last) : "No logged sessions yet."}</p>
      ${selected ? [...selected.exercises].map(([key,name])=>`<div class="item row between"><span>${esc(name)}</span>${button("machine-stats","View stats",idAttr(key))}</div>`).join("") : ""}
    </section>`;
}

function parseWorkoutDate(value) {
  if (typeof value !== "string") return null;
  const timestamp = value.replace(/^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d) ([+-]\d\d)(\d\d)$/,"$1T$2$3:$4");
  if (!/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/.test(timestamp) ||
      !day(timestamp.slice(0,10)) || !date(timestamp)) return null;
  return new Date(timestamp).toISOString();
}
function importedWorkout(entry) {
  const start = parseWorkoutDate(entry?.startDate);
  const end = parseWorkoutDate(entry?.endDate);
  const activity = typeof entry?.activityType === "string" ? entry.activityType.replace(/^HKWorkoutActivityType/,"") : "";
  const minutes = entry?.durationMinutes ?? (start && end ? (Date.parse(end)-Date.parse(start))/60000 : null);
  const source = typeof entry?.sourceName === "string" ? entry.sourceName.slice(0,200) : "";
  const device = typeof entry?.device === "string" ? entry.device.slice(0,200) : "";
  const metricValue=(value,min,max)=>between(value,min,max) ? value : null;
  const workout = {activity,start,end,minutes,source,device,
    averageHeartRate:metricValue(entry?.averageHeartRate,20,300),
    maxHeartRate:metricValue(entry?.maxHeartRate,20,300),
    calories:metricValue(entry?.calories,0,100000)};
  return validImportedWorkout(workout) ? workout : null;
}
function appleShortcutCSV(content) {
  const [header,...lines]=parseCSV(content);
  const columns=new Map(header?.map((name,index)=>[fieldName(name),index]));
  if (!["activitytype","startdate","enddate"].every(name=>columns.has(name)))
    throw new Error("Shortcut CSV needs activityType, startDate and endDate.");
  return lines.map(line=>{
    const field=name=>line[columns.get(name)]?.trim();
    return {activityType:field("activitytype"),startDate:field("startdate"),endDate:field("enddate"),
      durationMinutes:csvNumber(field("durationminutes") ?? ""),sourceName:field("sourcename"),device:field("device"),
      averageHeartRate:csvNumber(field("averageheartrate") ?? ""),maxHeartRate:csvNumber(field("maxheartrate") ?? ""),
      calories:csvNumber(field("calories") ?? "")};
  });
}
function readWorkoutExport(content, xml, csv = false) {
  let rows;
  if (xml) {
    const clean = content.replace(/<!DOCTYPE\s+HealthData\s*\[[\s\S]*?\]\s*>/,"");
    if (/<!DOCTYPE|<!ENTITY/i.test(clean)) throw new Error("Unsupported XML declaration.");
    const document = new DOMParser().parseFromString(clean,"application/xml");
    if (document.documentElement.localName !== "HealthData" || document.querySelector("parsererror")) throw new Error("Invalid Apple Health XML.");
    rows = [...document.documentElement.children].filter(node=>node.localName==="Workout").map(node=>{
      const duration = node.getAttribute("duration");
      const scale = {s:1/60,min:1,hr:60,h:60}[node.getAttribute("durationUnit")];
      const stats=[...node.children].filter(child=>child.localName==="WorkoutStatistics");
      const heart=stats.find(child=>child.getAttribute("type")==="HKQuantityTypeIdentifierHeartRate" && child.getAttribute("unit")==="count/min");
      const energy=stats.find(child=>child.getAttribute("type")==="HKQuantityTypeIdentifierActiveEnergyBurned" && child.getAttribute("unit")==="kcal");
      const read=(stat,name)=>csvNumber(stat?.getAttribute(name) ?? "");
      const legacyCalories=node.getAttribute("totalEnergyBurnedUnit")==="kcal" ? read(node,"totalEnergyBurned") : null;
      return {averageHeartRate:read(heart,"average"),maxHeartRate:read(heart,"maximum"),
        calories:read(energy,"sum") ?? legacyCalories,activityType:node.getAttribute("workoutActivityType"),startDate:node.getAttribute("startDate"),
        endDate:node.getAttribute("endDate"),durationMinutes:duration && scale ? Number(duration)*scale : null,
        sourceName:node.getAttribute("sourceName"),device:node.getAttribute("device")};
    });
  } else {
    rows = csv ? appleShortcutCSV(content) : JSON.parse(content)?.workouts;
  }
  if (!Array.isArray(rows) || rows.length > 10000) throw new Error("Choose an export with up to 10,000 workouts.");
  return rows.map(importedWorkout).filter(Boolean);
}
const importKey = record => JSON.stringify([record.start,record.end,record.activity.toLowerCase().replace(/[\s_-]+/g,"")]);
function appleWorkouts() {
  const items = [...state.coach.imports].sort((a,b)=>b.start.localeCompare(a.start));
  const history = sortedHistory();
  return heading("Apple workouts","Import workout summaries to this browser from an Apple Health export or an iPhone Shortcut.") +
    `<section class="panel"><h2>Import workouts</h2>
      <p>Unzip the Apple Health export and select export.xml. You can also select a JSON or CSV file from a Shortcut.</p>
      ${button("apple-import","Choose XML, JSON or CSV",'class="primary"')}
      <details><summary>Shortcut JSON format</summary><pre class="import-example">{ "workouts": [{
  "activityType": "Strength training",
  "startDate": "2026-11-28T12:00:00Z",
  "endDate": "2026-11-28T12:45:00Z",
  "durationMinutes": 45,
  "sourceName": "Apple Watch",
  "averageHeartRate": 115
}] }</pre>
      <p class="muted">CSV uses the same field names as column headings. Optionally include maxHeartRate in bpm and calories in kcal.</p></details></section>
      <section class="panel"><h2>Imported workouts</h2><p class="muted">${items.length} stored on this device. Gym session matches are suggested by time.</p>
      ${items.slice(0,50).map(item=>{
        const end = Date.parse(item.end);
        const close = history.filter(h=>Math.abs(Date.parse(h.date)-end)<=30*60000);
        const match = close.sort((a,b)=>Math.abs(Date.parse(a.date)-end)-Math.abs(Date.parse(b.date)-end))[0];
        return `<div class="item"><strong>${esc(item.activity.replace(/([a-z])([A-Z])/g,"$1 $2"))}</strong>
          <p class="muted">${esc(when(item.start))} · ${item.minutes===null ? "Duration unavailable" : fmt(item.minutes)+" min"}${item.source ? " · "+esc(item.source) : ""}</p>
          ${item.averageHeartRate!=null || item.maxHeartRate!=null || item.calories!=null ? `<p>${[
            item.averageHeartRate!=null ? "Average HR "+fmt(item.averageHeartRate)+" bpm" : "",
            item.maxHeartRate!=null ? "Peak HR "+fmt(item.maxHeartRate)+" bpm" : "",
            item.calories!=null ? "Estimated active energy "+fmt(item.calories)+" kcal" : ""
          ].filter(Boolean).join(" · ")}</p>` : ""}
          ${item.device ? `<small>${esc(item.device)}</small>` : ""}${match ? `<p>Possible gym match · ${esc(match.name)}</p>` : ""}</div>`;
      }).join("") || empty("No Apple workouts imported.")}${items.length > 50 ? "<p class=muted>Showing the 50 most recent records.</p>" : ""}
      ${items.length ? button("apple-clear","Delete imported workouts",'class="danger"') : ""}</section>`+
      (items.length ? progressChart(items.filter(item=>item.averageHeartRate!=null).reverse()
        .map(item=>({date:new Date(item.start),value:item.averageHeartRate})),{name:"Average workout heart rate",unit:"bpm"}) : "");
}
async function importAppleFile(input) {
  const file = input.files[0];
  if (!file) return;
  try {
    if (file.size > 32*1024*1024) throw new Error("The file exceeds 32 MB. Use a smaller Shortcut export.");
    const content = await file.text();
    const rows = readWorkoutExport(content,content.trimStart().startsWith("<"),/\.csv$/i.test(file.name));
    if (!rows.length) return notify("No valid workout records were found.");
    const seen = new Set(state.coach.imports.map(importKey));
    const additions = [];
    for (const row of rows) {
      const key = importKey(row);
      if (!seen.has(key)) { additions.push(row); seen.add(key); }
    }
    if (!additions.length) return notify("Those workouts are already imported.");
    if (state.coach.imports.length + additions.length > 10000) return notify("The import would exceed 10,000 saved Apple workouts.");
    state.coach.imports.push(...additions);
    notify(persist() ? additions.length + (additions.length === 1 ? " Apple workout imported." : " Apple workouts imported.") :
      "Apple workouts imported for this tab.");
    render();
  } catch {
    notify(file.size > 32*1024*1024 ? "The file exceeds 32 MB. Use a smaller Shortcut export." :
      "Could not import this file. Choose Apple Health export.xml or a Shortcut workout JSON or CSV file.");
  } finally { input.value=""; }
}
