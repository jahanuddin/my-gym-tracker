"use strict";

const strengthSet = set => set.done && set.type !== "warmup" && set.minutes === null;
function exerciseSessions(history, key) {
  return history.flatMap(session => {
    const sets = session.exercises.filter(item => item.key === key).flatMap(item => item.sets);
    return sets.some(set => set.done) ? [{ ...session, sets }] : [];
  }).sort((a,b) => Date.parse(b.date) - Date.parse(a.date));
}
function nextTarget(exercise, history) {
  const previous = exerciseSessions(history, exercise.key).slice(0,2);
  if (previous.length < 2) return null;
  const index = exercise.sets.findIndex(set => set.type === "working" && set.minutes === null && set.weight > 0 && !set.done);
  if (index < 0) return null;
  const target = exercise.sets[index];
  const sameLoad = previous.map(session => session.sets[index]).filter(set =>
    set && strengthSet(set) && set.type === "working" && set.weight === target.weight);
  if (sameLoad.length < 2) return null;
  const manageable = sameLoad.every(s => s.reps >= target.reps &&
    (s.rir !== null || s.rpe !== null) && (s.rir === null || s.rir >= 2) && (s.rpe === null || s.rpe <= 8));
  if (!manageable) return { index, label: "Keep the target load and reps until both recent sets meet the target with effort to spare." };
  const increment = exercise.increment;
  if (increment && increment <= Math.min(target.weight * 0.05, 2.5) && target.weight + increment <= 1000) {
    return { index, weight: Math.round((target.weight + increment) * 100) / 100, reps: target.reps,
      label: "Both recent sets met the target with at least two reps to spare. Try one machine increment." };
  }
  return target.reps < 200 ? {
    index, weight: target.weight, reps: target.reps + 1,
    label: "Both recent sets met the target with effort to spare. Try one extra rep."
  } : null;
}
const statRanges = [["7","7 days"],["30","30 days"],["90","90 days"],["365","1 year"],["all","All time"]];
const statMeasures = {
  volume: { name:"Training volume", unit:"kg", value: sets => sets.reduce((sum,s) => sum + s.weight*s.reps,0) },
  reps: { name:"Repetitions", unit:"reps", value: sets => sets.reduce((sum,s) => sum+s.reps,0) },
  sets: { name:"Strength sets", unit:"sets", value: sets => sets.length },
  weight: { name:"Heaviest set", unit:"kg", exerciseOnly:true, value: sets => Math.max(0,...sets.map(s=>s.weight)) },
  duration: { name:"Workout duration", unit:"min", totalOnly:true },
  workouts: { name:"Workout frequency", unit:"sessions", totalOnly:true }
};
function statSeries(history, days, key) {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - Number(days) + 1);
  const rows = days === "all" ? history : history.filter(h => localDay(new Date(h.date)) >= localDay(cutoff));
  return key ? exerciseSessions(rows,key) : rows;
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
    const sets = (key ? row.sets : row.exercises.flatMap(e=>e.sets)).filter(strengthSet);
    return sets.length ? [{date:new Date(row.date),value:definition.value(sets)}] : [];
  });
}
