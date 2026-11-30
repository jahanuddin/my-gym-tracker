"use strict";

const strengthSet = set => set.done && set.type !== "warmup" && set.minutes === null;
function estimatedOneRepMax(set) {
  if (set.weight<=0 || set.reps>12) return null;
  return set.reps===1 ? set.weight : set.weight*(1+set.reps/30);
}
function exerciseSessions(history, key) {
  return history.flatMap(session => {
    const sets = session.exercises.filter(item => exerciseKey(item) === key).flatMap(item => item.sets);
    return sets.some(set => set.done) ? [{ ...session, sets }] : [];
  }).sort((a,b) => Date.parse(b.date) - Date.parse(a.date));
}
function comparableSet(set, index, current, previous) {
  const matches = row => row.type===set.type && sideOf(row)===sideOf(set) &&
    (row.minutes===null)===(set.minutes===null);
  const position = current.slice(0,index).filter(matches).length;
  return previous?.filter(matches)[position];
}
function nextTarget(exercise, history) {
  const previous = exerciseSessions(history, exerciseKey(exercise)).slice(0,2);
  if (previous.length < 2) return null;
  if (exercise.repRange) return rangeTarget(exercise,previous);
  const index = exercise.sets.findIndex(set => set.type === "working" && set.minutes === null && set.weight > 0 && !set.done);
  if (index < 0) return null;
  const target = exercise.sets[index];
  const sameLoad = previous.map(session => comparableSet(target,index,exercise.sets,session.sets)).filter(set =>
    set && strengthSet(set) && set.type === "working" && set.weight === target.weight && sideOf(set) === sideOf(target));
  if (sameLoad.length < 2) return null;
  const manageable = sameLoad.every(s => s.reps >= target.reps &&
    (s.rir !== null || s.rpe !== null) && (s.rir === null || s.rir >= 2) && (s.rpe === null || s.rpe <= 8));
  if (!manageable) return { index, label: "Keep the target load and reps until both recent sets meet the target with effort to spare." };
  const increment = exercise.increment;
  if (increment && increment <= Math.min(target.weight * 0.05, 2.5) && target.weight + increment <= 1000) {
    return { index, weight: roundMass(target.weight + increment), reps: target.reps,
      label: "Both recent sets met the target with at least two reps to spare. Try one machine increment." };
  }
  return target.reps < 200 ? {
    index, weight: target.weight, reps: target.reps + 1,
    label: "Both recent sets met the target with effort to spare. Try one extra rep."
  } : null;
}
function parseRepRange(value) {
  if (typeof value !== "string") return null;
  const match = /^(\d{1,3})\s*[-–]\s*(\d{1,3})$/.exec(value.trim());
  if (!match) return null;
  const min = Number(match[1]), max = Number(match[2]);
  return whole(min,1,200) && whole(max,min,200) ? [min,max] : null;
}
function rangeTarget(exercise, previous) {
  const range = parseRepRange(exercise.repRange);
  if (!range || exercise.sets.some(s=>s.done && s.type==="working")) return null;
  const [min,max] = range;
  const work = exercise.sets.map((set,index)=>({set,index})).filter(({set})=>set.type==="working" && set.minutes===null && set.weight>0);
  if (!work.length) return null;
  // Match working sets in order so adding warm-ups does not affect progression.
  const past = previous.map(row=>row.sets.filter(set=>set.type==="working" && set.minutes===null && set.weight>0));
  const allMatched = work.every(({set},i)=>past.every(sets=>{
    const before = sets[i];
    return before?.done && before.weight===set.weight && sideOf(before)===sideOf(set);
  }));
  if (!allMatched) return null;
  const comfortable = set => (set.rir !== null || set.rpe !== null) &&
    (set.rir === null || set.rir >= 2) && (set.rpe === null || set.rpe <= 8);
  const ready = past.every(sets=>work.every((_,i)=>sets[i].reps>=max && comfortable(sets[i])));
  const struggled=work.some((_,i)=>past.every(sets=>sets[i].reps<min));
  const repeatedlyHard=work.some((_,i)=>past.every(sets=>{
    const set=sets[i];
    return set.reps<=min && (set.rir===0 || (set.rpe!==null && set.rpe>=9.5));
  }));
  const increment = exercise.increment;
  if (ready && increment && work.every(({set})=>increment<=Math.min(set.weight*0.05,2.5) && set.weight+increment<=1000)) {
    return {label:"Both sessions reached the top of the range with effort to spare. Try one machine increment and restart at the low end.",
      action:"Apply increase",updates:work.map(({set,index})=>({index,weight:roundMass(set.weight+increment),reps:min}))};
  }
  if ((struggled || repeatedlyHard) && increment && work.every(({set})=>increment<=set.weight*0.1 && set.weight>increment)) {
    return {label:repeatedlyHard ? "A matched set was close to your limit at the low end of the range in both sessions. Try one lighter increment." :
      "A matched set fell below the range in both sessions. Try one lighter machine increment.",action:"Apply lighter load",
      updates:work.map(({set,index})=>({index,weight:roundMass(set.weight-increment),reps:min}))};
  }
  return {label:ready ? "You reached the top of the range. Keep this load until you can confirm a suitably small machine increment." :
    "Keep the load and work toward the top of your rep range. Log RIR or RPE for more specific guidance."};
}
const statRanges = [["7","7 days"],["30","30 days"],["90","90 days"],["365","1 year"],["all","All time"]];
const statMeasures = {
  volume: { name:"Training volume", unit:"kg", value: sets => sets.reduce((sum,s) => sum + s.weight*s.reps,0) },
  reps: { name:"Repetitions", unit:"reps", value: sets => sets.reduce((sum,s) => sum+s.reps,0) },
  sets: { name:"Strength sets", unit:"sets", value: sets => sets.length },
  weight: { name:"Heaviest set", unit:"kg", exerciseOnly:true, value: sets => Math.max(0,...sets.map(s=>s.weight)) },
  estimated: { name:"Estimated 1RM", unit:"kg", exerciseOnly:true,
    eligible: set => estimatedOneRepMax(set)!==null,
    value: sets => sets.reduce((best,set)=>Math.max(best,estimatedOneRepMax(set) ?? 0),0) },
  duration: { name:"Workout duration", unit:"min", totalOnly:true },
  workouts: { name:"Workout frequency", unit:"sessions", totalOnly:true }
};
function statSeries(history, days, key, side) {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - Number(days) + 1);
  const rows = days === "all" ? history : history.filter(h => localDay(new Date(h.date)) >= localDay(cutoff));
  if (!key) return rows;
  const sessions=exerciseSessions(rows,key);
  if (side === "all") return sessions;
  return sessions.map(row=>({...row,sets:row.sets.filter(set=>sideOf(set)===side)})).filter(row=>row.sets.some(set=>set.done));
}
function statValues(rows, measure, key) {
  const definition = statMeasures[measure];
  if (measure === "workouts") {
    const counts = new Map();
    for (const row of rows) {
      const day = localDay(new Date(row.date));
      counts.set(day,(counts.get(day) ?? 0) + 1);
    }
    return [...counts].sort(([a],[b])=>a.localeCompare(b)).map(([day,value])=>({date:new Date(day+"T12:00:00"),value}));
  }
  return [...rows].reverse().flatMap(row => {
    if (measure === "duration") return row.duration === null ? [] : [{date:new Date(row.date),value:row.duration/60000}];
    const sets = (key ? row.sets : row.exercises.flatMap(e=>e.sets)).filter(set=>strengthSet(set) && (!definition.eligible || definition.eligible(set)));
    return sets.length ? [{date:new Date(row.date),value:definition.value(sets)}] : [];
  });
}
