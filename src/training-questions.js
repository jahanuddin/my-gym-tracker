"use strict";

function questionRange(question) {
  const words={one:1,two:2,three:3,six:6,twelve:12};
  const match=question.match(/\b(\d{1,3}|one|two|three|six|twelve)\s+(day|week|month|year)s?\b/);
  const days=match ? Math.min(3650,Math.max(1,(words[match[1]] ?? Number(match[1])) * {day:1,week:7,month:30,year:365}[match[2]])) : 90;
  return /\ball[ -]time\b/.test(question) ? "all" : String(days);
}
function progressQuestions() {
  return `<section class="panel"><h2>Ask about your progress</h2>
    <p class="muted">Ask about a lift, a plateau, your workout frequency or total volume. Answers use the workouts on this device.</p>
    <form id="training-question">
      <label>Your question<input name="question" maxlength="180" placeholder="How has my bench changed over 3 months?" required></label>
      <button class="primary">Answer on this device</button>
    </form>
    <div id="training-answer" role="status"></div>
    </section>`;
}
function matchedLifts(question, history) {
  const words=new Set(question.toLowerCase().match(/[a-z0-9]+/g) ?? []);
  const stop=new Set(["press","machine","cable","station","selection","barbell","dumbbell","dumbbells","one","arm","strength","workout"]);
  const entries=new Map();
  for (const session of history) for (const exercise of session.exercises) {
    if (!exercise.sets.some(set=>strengthSet(set) && set.weight>0)) continue;
    const label=exercise.name.toLowerCase();
    const keys=[...new Set(label.match(/[a-z]+/g))].filter(word=>!stop.has(word));
    const hits=keys.filter(word=>words.has(word)).length;
    const score=hits ? hits+(question.includes(label) ? 10 : 0) : 0;
    if (score) entries.set(exerciseKey(exercise),{exercise,score});
  }
  const best=[...entries.values()].reduce((score,item)=>Math.max(score,item.score),0);
  return [...entries].filter(([,item])=>item.score===best).slice(0,8);
}
function comparableTrends(rows) {
  const bySide=new Map();
  for (const session of [...rows].reverse()) {
    const dayValue=localDay(new Date(session.date));
    for (const set of session.sets.filter(set=>strengthSet(set) && set.weight>0)) {
      const side=sideOf(set);
      if (!bySide.has(side)) bySide.set(side,new Map());
      const days=bySide.get(side);
      if (!days.has(dayValue)) days.set(dayValue,new Map());
      const weights=days.get(dayValue), current=weights.get(set.reps);
      if (!current || current.weight<set.weight) weights.set(set.reps,set);
    }
  }
  return [...bySide].flatMap(([side,days])=>{
    const entries=[...days];
    if (entries.length<2) return [];
    const [latestDay,latest]=entries.at(-1);
    const candidates=[...latest].flatMap(([reps,set])=>{
      const comparisons=entries.filter(([,sets])=>sets.has(reps)).map(([date,sets])=>({date,set:sets.get(reps)}));
      return comparisons.length>=2 ? [{reps,set,comparisons}] : [];
    });
    candidates.sort((a,b)=>a.comparisons[0].date.localeCompare(b.comparisons[0].date) || b.comparisons.length-a.comparisons.length || b.set.weight-a.set.weight);
    const chosen=candidates[0];
    if (!chosen) return [];
    const start=chosen.comparisons[0];
    const recent=chosen.comparisons.slice(-3);
    const unchanged=recent.length===3 && recent.every(item=>item.set.weight===chosen.set.weight);
    const elapsed=recent.length===3 ? Math.round((dateAtNoon(latestDay)-dateAtNoon(recent[0].date))/86400000) : 0;
    const span=unchanged ? entries.filter(([date])=>date>=recent[0].date) : [];
    const improved=span.slice(1).some(([,sets])=>[...sets.values()].some(set=>
      set.weight>=chosen.set.weight && set.reps>=chosen.reps &&
      ![...span[0][1].values()].some(base=>base.weight>=set.weight && base.reps>=set.reps)));
    return [{side,latestDay,start,...chosen,plateau:elapsed>=21 && unchanged && !improved}];
  });
}
function plateauGuidance(set) {
  if ((set.rir!==null && set.rir<=1) || (set.rpe!==null && set.rpe>=9)) {
    return "Your latest set was close to your limit. Try one easier week with one fewer working set, then reassess at your usual load.";
  }
  if (set.rir>=2 || (set.rpe!==null && set.rpe<=8)) {
    return "Try adding one rep at the same load. If you’re at the top of your target range, use the smallest available increment.";
  }
  return "Log reps in reserve on your next set. If the same load still feels hard, try an easier week before increasing it.";
}
function answerTrainingQuestion(form) {
  const question=String(new FormData(form).get("question") ?? "").trim().toLowerCase();
  const output=$("training-answer");
  const range=questionRange(question);
  const today=localDay();
  let cutoff="";
  if (range!=="all") {
    const start=dateAtNoon(today);
    start.setDate(start.getDate()-Number(range)+1);
    cutoff=localDay(start);
  }
  const history=sortedHistory().filter(session=>{
    const dayValue=localDay(new Date(session.date));
    return dayValue>=cutoff && dayValue<=today;
  });
  const lifts=matchedLifts(question,history);
  const period=range==="all" ? "all time" : range==="1" ? "today" : "the last "+range+" days";
  if (lifts.length) {
    output.innerHTML=lifts.map(([key,{exercise}])=>{
      const trends=comparableTrends(exerciseSessions(history,key));
      return `<div class="item"><strong>${esc(exerciseName(exercise))}</strong>${
        trends.length ? trends.map(trend=>{
          const gain=(trend.set.weight-trend.start.set.weight)/trend.start.set.weight*100;
          return `<p>${trend.side==="both" ? "" : sideNames[trend.side]+" · "}${esc(trend.start.date)} to ${esc(trend.latestDay)} ·
            ${massLabel(trend.start.set.weight)} → ${massLabel(trend.set.weight)} at ${trend.reps} reps
            (${gain>0 ? "+" : ""}${fmt(gain)}%).</p>
            ${trend.plateau ? `<p class="muted">Possible plateau. At least three comparable dates over three or more weeks at the same weight and rep count. ${esc(plateauGuidance(trend.set))}</p>` : ""}`;
        }).join("") : empty("Log comparable working sets on at least two dates to see a change at the same rep count.")
      }</div>`;
    }).join("");
  } else if (/\b(volume|sets|reps|frequency|workouts|sessions|consisten[a-z]*)\b/.test(question) && !/\b(my|for)\s+(bench|squat|deadlift|row)\b/.test(question)) {
    const exercises=history.flatMap(session=>session.exercises);
    const trained=new Set(history.map(session=>localDay(new Date(session.date)))).size;
    output.textContent=`${range==="1" ? "Today" : "Across "+period}, you logged ${history.length} workouts on ${trained} days, with ${exercises.flatMap(exercise=>exercise.sets).filter(strengthSet).length} strength sets and ${massLabel(totals(exercises).volume)} of working volume.`;
  } else {
    output.textContent="No matching lift with logged weights in "+period+". Try its name from workout history, or ask how many workouts you logged in the last 30 days.";
  }
}
