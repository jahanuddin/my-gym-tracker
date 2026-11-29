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
    <div><strong>${esc(record.name)}</strong><p class="muted">${record.type==="reps" ? record.reps+"-rep record" : recordTypes[record.type]} · ${esc(when(record.date))}</p></div>
    <strong>${fmt(record.value)} kg${record.type==="weight" ? " × "+record.reps : ""}</strong></div>`).join("") :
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
