"use strict";

let focusMode = false;
let shortDraft = null;
let calendarDay = null;
let calendarMonth = null;
const dashboardCards = [
  ["today","Today’s workout"],["metrics","Workout totals"],["records","Recent PRs"],
  ["weekly","Weekly training"],["upcoming","Upcoming workouts"],["recent","Recent activity"],
  ["recovery","Recovery check-in"]
];
const dashboardDefaults = () => ({visible:dashboardCards.slice(0,6).map(([key])=>key),first:"today"});
const validDashboard = options => options && list(options.visible,key=>dashboardCards.some(([id])=>id===key),dashboardCards.length) &&
  options.visible.length>0 && new Set(options.visible).size===options.visible.length &&
  (options.first===null || options.visible.includes(options.first));
function configureDashboard(form) {
  const fields = new FormData(form);
  const visible = fields.getAll("visible");
  const choice = fields.get("first");
  const options = {visible,first:visible.includes(choice) ? choice : null};
  if (!validDashboard(options)) return notify("Choose at least one dashboard card.");
  state.dashboard=options;
  notify(persist() ? "Dashboard updated." : "Dashboard updated for this tab.");
  render();
}
function dashboardLayout(cards) {
  const {visible,first}=state.dashboard;
  const unpinned=visible.filter(key=>key!==first);
  const main=unpinned.filter(key=>key==="today" || key==="metrics");
  const secondary=dashboardCards.map(([key])=>key).filter(key=>unpinned.includes(key) && !main.includes(key));
  return (first ? cards[first] : "")+main.map(key=>cards[key]).join("")+
    (secondary.length ? '<div class="grid">'+secondary.map(key=>cards[key]).join("")+'</div>' : "")+`<details class="panel"><summary>Customise dashboard</summary>
    <form id="dashboard-form"><div class="dashboard-options">${dashboardCards.map(([key,name])=>
      `<label><input name="visible" type="checkbox" value="${key}" ${visible.includes(key) ? "checked" : ""}>${name}</label>`).join("")}</div>
      <label>Show first<select name="first"><option value="">Default order</option>${dashboardCards.map(([key,name])=>
        `<option value="${key}" ${first===key ? "selected" : ""}>${name}</option>`).join("")}</select></label>
      <div class="row"><button type="submit" class="primary">Save dashboard</button>${button("dashboard-reset","Restore defaults")}</div>
    </form></details>`;
}

function focusPanel(workout) {
  const indexed=workout.exercises.map((exercise,index)=>({exercise,index}));
  const available=indexed.filter(item=>!item.exercise.skipped && item.exercise.sets.some(s=>!s.done));
  const skipped=indexed.filter(item=>item.exercise.skipped);
  const undo=skipped.length ? `<section class="panel"><h2>Skipped exercises</h2>
    ${skipped.map(({exercise,index})=>`<div class="item row between"><span>${esc(exercise.name)}</span>
    ${button("unskip-exercise","Undo skip",`data-index="${index}" aria-label="Undo skip for ${esc(exercise.name)}"`)}</div>`).join("")}</section>` : "";
  const current=available.find(item=>item.index===workout.focusExercise) || available[0];
  if (!current) return `<section class="panel"><h2>No sets left in this workout</h2><p>Save the session below.</p></section>`+undo;
  const {exercise,index}=current;
  const row=exercise.sets.findIndex(s=>!s.done), set=exercise.sets[row];
  const last=latestExercise(state.history,exerciseKey(exercise));
  const ref=EXERCISE_CATALOG.find(item=>item.id===exercise.key);
  const previous=comparableSet(set,row,exercise.sets,last?.exercise.sets);
  return `<section class="panel feature" data-exercise="${index}">
    <div class="row">${exercisePicture(ref,true)}<div><h2>${esc(exercise.name)}</h2>
    <p class="muted">Set ${row+1} of ${exercise.sets.length} · ${setTypes[set.type]}${sideOf(set)==="both" ? "" : " · "+sideNames[sideOf(set)]}</p></div></div>
    ${exercise.settings ? `<p class="muted">Setup · ${esc(exercise.settings)}</p>` : ""}
    ${exercise.notes ? `<p class="muted">Exercise notes · ${esc(exercise.notes)}</p>` : ""}
    ${lastExerciseSetup(last,exercise)}
    ${workout.logDay ? "" : `<div data-target-preview>${targetPreview(exercise)}</div>`}
    <div data-set="${row}"><p class="muted">${previous?.done ? "Last time · "+loadLabel(previous) : "No matching set logged yet."}</p>
    <div class="fields">
      ${set.minutes===null ? massInput("Weight","weight",set.weight,0,1000)+numeric("Reps","reps",set.reps,1,200) :
        numeric("Cardio time (min)","minutes",set.minutes,0.1,1440,"any")}
      ${numeric("RIR","rir",set.rir,0,10)}${numeric("RPE","rpe",set.rpe,1,10,"any")}
      </div>${workout.logDay ? "" : `<p class="muted" data-rest-explanation>${restExplanation(exercise,set)}</p>`}
      <div class="row focus-actions">${button("tick","Log set",'class="primary focus-log"')}
      ${previousSetInExercise(exercise,row) ? button("repeat-set","Repeat last set") : ""}</div></div>
    ${select("Jump to exercise","focus-exercise",String(index),available.map(item=>[String(item.index),item.exercise.name]))}
    <p>${button("skip-exercise","Skip exercise")}</p></section>`+undo;
}

function shortRoutine(routine, minutes, restOverride) {
  const cost = (exercise,set) => (set.minutes===null ? 40 : set.minutes * 60) + (restOverride ?? set.rest ?? exercise.rest);
  const priority = routine.exercises.map((e,i)=>e.shortPriority==="keep" || (e.shortPriority!=="optional" && i<2));
  if (!priority.some(Boolean)) priority[0]=true;
  const picked=routine.exercises.map(()=>new Set());
  let seconds=0;
  function add(index,rows,force) {
    const exercise=routine.exercises[index], chosen=picked[index];
    const include=rows.filter(row=>!chosen.has(row));
    if (!chosen.size) {
      exercise.sets.forEach((set,row)=>{if (set.type==="warmup" && !include.includes(row)) include.push(row);});
    }
    if (!include.length) return;
    const total=(chosen.size ? 0 : 25)+include.reduce((sum,row)=>sum+cost(exercise,exercise.sets[row]),0);
    if (!force && seconds+total>minutes*60) return;
    for (const row of include) chosen.add(row);
    seconds+=total;
  }
  const groups=routine.exercises.map(exercise=>{
    const result=[];
    exercise.sets.forEach((set,row)=>{
      if (set.type==="warmup") return;
      const before=result[result.length-1];
      const earlier=before?.length===1 ? exercise.sets[before[0]] : null;
      if (earlier && before[0]===row-1 && earlier.type===set.type &&
          sideOf(earlier)!=="both" && sideOf(set)!=="both" && sideOf(set)!==sideOf(earlier)) before.push(row);
      else result.push([row]);
    });
    return result.length ? result : [[0]];
  });
  groups.forEach((rows,index)=>{if (priority[index]) add(index,rows[0],true);});
  // Give each priority exercise another set before filling optional exercises.
  const rounds=Math.max(...groups.map(rows=>rows.length));
  for (let round=1;round<rounds;round++) groups.forEach((rows,index)=>{
    if (priority[index] && rows[round]) add(index,rows[round],false);
  });
  groups.forEach((rows,index)=>{if (!priority[index]) for (const group of rows) add(index,group,false);});
  const exercises=routine.exercises.flatMap((e,index)=>picked[index].size ?
    [{...e,sets:e.sets.filter((_,row)=>picked[index].has(row))}] : []);
  return {exercises,minutes:Math.ceil(seconds/60),retained:totals(exercises).slots};
}
function shortWorkoutView() {
  const routine=findRoutine(shortDraft.id);
  if (!routine) {shortDraft=null;return workouts();}
  const reduced=shortRoutine(routine,shortDraft.minutes,state.timerPreferences.duration);
  return heading("Short workout",routine.name)+`<section class="panel">
    <div class="row">${[20,30,45].map(n=>button("short-time",n+" min",`data-minutes="${n}" aria-pressed="${shortDraft.minutes===n}"`)).join("")}</div>
    <p>Estimated ${reduced.minutes} min · ${reduced.retained} of ${totals(routine.exercises).slots} sets</p>
    <p class="muted">${reduced.minutes>shortDraft.minutes ? "The priority work alone exceeds the selected time. " : ""}
      The estimate includes sets and rest. You can adjust the session after starting.</p>
    <ul>${reduced.exercises.map(e=>`<li>${esc(e.name)} · ${e.sets.length} sets</li>`).join("")}</ul>
    <div class="row">${button("short-start","Start short workout",'class="primary"')}${button("short-cancel","Cancel")}</div></section>`;
}

const monthLabel = date => date.toLocaleDateString(undefined,{month:"long",year:"numeric"});
function dateAtNoon(day) { return new Date(day+"T12:00:00"); }
function moveCalendarMonth(delta) {
  const date=dateAtNoon((calendarMonth ?? localDay()).slice(0,7)+"-01");
  date.setMonth(date.getMonth()+delta);
  calendarMonth=localDay(date);
  calendarDay=null;
  render();
}
function weekFor(dayValue) {
  const monday=dateAtNoon(dayValue);
  monday.setDate(monday.getDate()-(monday.getDay()+6)%7);
  const sunday=new Date(monday);
  sunday.setDate(sunday.getDate()+6);
  return {from:localDay(monday),to:localDay(sunday)};
}
function missedTrainingDays(from,to,history) {
  const today=localDay(), plan=state.coach.program;
  const trainingDays=new Set();
  for (const session of history) {
    trainingDays.add(localDay(new Date(session.date)));
    if (session.programDay && session.programId===plan?.id) trainingDays.add(session.programDay);
  }
  const planned=new Set(state.plans.filter(item=>findRoutine(item.routineId)).map(item=>item.day));
  if (plan?.started && plan.rotation.some(findRoutine)) {
    for (const date=dateAtNoon(from);localDay(date)<=to;date.setDate(date.getDate()+1)) {
      const weekday=date.getDay();
      if (localDay(date)>=plan.started && (plan.schedule ?
        plan.schedule.some(([day,routine])=>day===weekday && findRoutine(routine)) : plan.weekdays.includes(weekday))) planned.add(localDay(date));
    }
  }
  return [...planned].filter(date=>date>=from && date<=to && date<today && !trainingDays.has(date)).sort();
}
function weeklyAdvice(missed,muscles,consistency,closed) {
  if (missed.length) return "Pick a realistic day for the next planned session. If time is short, use the Short workout option.";
  if (closed && consistency.thisWeek<consistency.goal) return "Try scheduling your remaining sessions at the start of the next week.";
  if (!muscles.size) return "Log a working set to start seeing which muscles you trained.";
  return "Review your weekly sets by muscle before adding sets to your next routine.";
}
function weeklyReview(dayValue, history) {
  const {from,to}=weekFor(dayValue);
  const days=history.filter(session=>localDay(new Date(session.date))>=from && localDay(new Date(session.date))<=to);
  const before=records(history.filter(session=>localDay(new Date(session.date))<from));
  const newRecords=[...records(days)].filter(([key,record])=>better(record.set,before.get(key)?.set));
  const muscleSets=new Map();
  for (const session of days) for (const exercise of session.exercises) {
    const count=exercise.sets.filter(strengthSet).length;
    if (count) for (const muscle of muscleRoles(exercise).primary) muscleSets.set(muscle,(muscleSets.get(muscle) || 0)+count);
  }
  const today=localDay();
  const consistency=weeklyConsistency(days.filter(session=>localDay(new Date(session.date))<=today),state.weeklyGoal,to);
  const missed=missedTrainingDays(from,to,history);
  const earlier=dateAtNoon(from);
  earlier.setDate(earlier.getDate()-1);
  const advice=weeklyAdvice(missed,muscleSets,consistency,to<today);
  return `<section class="panel" id="weekly-review" tabindex="-1"><h2>Weekly review</h2><p class="muted">${esc(when(dateAtNoon(from)))} – ${esc(when(dateAtNoon(to)))}</p>
    <p>${consistency.thisWeek}/${consistency.goal} qualifying workouts for your weekly goal</p>
    <div class="metrics">${metric(days.length,"Workouts")}${metric(days.reduce((n,s)=>n+totals(s.exercises).count,0),"Logged sets")}
    ${metric(massLabel(days.reduce((n,s)=>n+totals(s.exercises).volume,0)),"Volume")}</div>
    <h3>Direct sets by muscle</h3>${muscleSets.size ? `<p>${[...muscleSets].sort((a,b)=>b[1]-a[1]).map(([muscle,n])=>esc(muscle)+" "+n).join(" · ")}</p>` : empty("No strength sets logged this week.")}
    <h3>New records</h3>${newRecords.length ? recordList(new Map(newRecords)) : empty("No new load records for this week.")}
    <h3>Missed training days</h3>
    <p>${missed.length ? missed.map(date=>esc(when(dateAtNoon(date)))).join(" · ") : "No missed scheduled days recorded."}</p>
    <p class="muted">A missed day is a past planned date with no session logged.</p>
    <h3>Next session</h3><p>${esc(advice)}</p>
    <div class="row">${button("review-week","Previous week",idAttr(localDay(earlier)))}
    ${dayValue!==today ? button("review-week","This week",idAttr(today)) : ""}</div></section>`;
}
function calendarView() {
  const now=localDay(), month=(calendarMonth ?? now).slice(0,7)+"-01", first=dateAtNoon(month);
  const count=new Date(first.getFullYear(),first.getMonth()+1,0).getDate();
  const yearMonth=month.slice(0,7);
  const selected=calendarDay ?? (now.startsWith(yearMonth) ? now : month);
  const history=sortedHistory(), historyByDay=new Map(), planByDay=new Map();
  const next=nextProgram();
  for (const workout of history) {
    const day=localDay(new Date(workout.date));
    const values=historyByDay.get(day) ?? [];
    values.push(workout); historyByDay.set(day,values);
  }
  for (const plan of state.plans) {
    const values=planByDay.get(plan.day) ?? [];
    values.push(planName(plan)); planByDay.set(plan.day,values);
  }
  if (state.coach.program?.schedule) {
    for (let index=1;index<=count;index++) {
      const key=yearMonth+"-"+String(index).padStart(2,"0");
      const workout=fixedWorkoutOn(key);
      if (workout && !planByDay.has(key)) planByDay.set(key,[esc(workout.name)+" · Program"]);
    }
  } else if (next && !planByDay.has(next.date)) planByDay.set(next.date,[esc(next.routine.name)+" · Program"]);
  const completed=historyByDay.get(selected) ?? [], plans=planByDay.get(selected) ?? [];
  return heading("Calendar")+`<section class="panel"><div class="row between">
    ${button("calendar-prev","‹",'aria-label="Previous month"')}<h2>${esc(monthLabel(first))}</h2>${button("calendar-next","›",'aria-label="Next month"')}</div>
    <label>Go to date<input type="date" data-field="calendar-jump" value="${esc(selected)}"></label>
    <div class="calendar-grid">${[...weekdays.slice(1),weekdays[0]].map(d=>`<span class="muted">${d}</span>`).join("")}
      ${Array((first.getDay()+6)%7).fill("<span></span>").join("")}
      ${Array.from({length:count},(_,index)=>{
        const day=yearMonth+"-"+String(index+1).padStart(2,"0"), done=historyByDay.has(day), planned=planByDay.has(day);
        const status=done && planned ? "completed and planned" : done ? "completed" : planned ? "planned" : "no workouts";
        return button("calendar-day",`${index+1}<span aria-hidden="true" class="calendar-indicators">${done ? "<i class=done></i>" : ""}${planned ? "<i class=planned></i>" : ""}</span>`,
          `${idAttr(day)} aria-pressed="${day===selected}" aria-label="${esc(when(dateAtNoon(day)))} · ${status}"`);
      }).join("")}</div>
    <p class="muted calendar-legend"><span><i class="done"></i> Completed</span><span><i class="planned"></i> Planned</span></p>
    <p class="muted">${history.filter(h=>localDay(new Date(h.date)).startsWith(yearMonth)).length} workouts completed this month</p>
    </section><section class="panel"><h2>${esc(when(dateAtNoon(selected)))}</h2>
    ${completed.map(workout=>`<div class="item"><strong>${esc(workout.name)}</strong><p class="muted">${totals(workout.exercises).count} logged sets</p>
      <details><summary>View sets</summary>${workout.exercises.filter(e=>e.sets.some(s=>s.done)).map(e=>`<p>${esc(exerciseName(e))} · ${e.sets.filter(s=>s.done).map(loadLabel).join(", ")}</p>`).join("")}</details></div>`).join("")}
    ${plans.map(name=>`<p>Planned · ${name}</p>`).join("")}
    ${!completed.length && !plans.length ? empty("No workouts for this day.") : ""}
    ${selected<=now && state.routines.length ? `<form id="past-form"><input type="hidden" name="day" value="${selected}">
       <label>Routine to log<select name="routine">${state.routines.map(r=>`<option value="${esc(r.id)}">${esc(r.name)}</option>`).join("")}</select></label>
       <button>Log workout for this day</button></form>` : ""}</section>` +
    weeklyReview(selected,history) + scheduleWorkout(selected);
}

function repRecords(sets) {
  const records=new Map();
  for (const set of sets) {
    if (set.weight<=0) continue;
    const side=sideOf(set), key=side+":"+set.reps;
    if (set.weight>(records.get(key)?.weight ?? 0)) records.set(key,{...set,side});
  }
  const rows=[...records.values()].sort((a,b)=>a.reps-b.reps || a.side.localeCompare(b.side));
  return `<section class="panel"><h2>Records by rep count</h2>
    ${rows.length ? `<table class="stat-table"><thead><tr><th scope="col">Reps</th><th scope="col">Side</th><th scope="col">Best load</th></tr></thead><tbody>
      ${rows.map(row=>`<tr><th scope="row">${row.reps}</th><td>${sideNames[row.side]}</td><td>${massLabel(row.weight)}</td></tr>`).join("")}</tbody></table>` :
      empty("Log a weighted working set to see records for this range.")}</section>`;
}
