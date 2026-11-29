"use strict";

const weekdayOrder = [1,2,3,4,5,6,0];
const fullWeekdays = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
const weeklyPlans = {
  three: { name:"3 lifting days", days:[[1,PUSH_ROUTINE_ID],[3,LEG_ROUTINE_ID],[5,PULL_ROUTINE_ID]] },
  four: { name:"4 lifting days", days:[[1,PUSH_ROUTINE_ID],[3,LEG_ROUTINE_ID],[4,PULL_ROUTINE_ID],[6,ARMS_ROUTINE_ID]] }
};
function validWeekSchedule(schedule, program) {
  return list(schedule,item=>Array.isArray(item) && item.length===2 && whole(item[0],0,6) && id(item[1]),7) &&
    schedule.length===program.rotation.length && schedule.length===program.weekdays.length &&
    new Set(schedule.map(([weekday])=>weekday)).size===schedule.length &&
    schedule.every(([weekday,routine],i)=>program.weekdays[i]===weekday && program.rotation[i]===routine);
}
function weeklyRecommendation() {
  return `<details class="panel weekly-schedule"><summary>Suggested weekly schedules</summary>
    <p>Start with three days if you want more days between gym sessions. For an arm day, move the pull workout to Thursday and train arms Saturday.</p>
    <div class="grid">${Object.entries(weeklyPlans).map(([key,plan])=>{
      const available=plan.days.every(([,id])=>findRoutine(id));
      return `<section><h3>${plan.name}${key==="three" ? " · start here" : ""}</h3><dl>${plan.days.map(([weekday,id])=>
        `<div><dt>${fullWeekdays[weekday]}</dt><dd>${esc(findRoutine(id)?.name ?? "Restore the missing routine")}</dd></div>`).join("")}</dl>
        ${button("apply-weekly",key==="three" ? "Use 3-day schedule" : "Use 4-day schedule",idAttr(key)+(available ? "" : " disabled"))}</section>`;
    }).join("")}</div>
    <p class="muted">The four-day plan leaves Friday and Sunday between overlapping upper-body sessions. If your arms are still sore or performance drops, move or skip the optional arm day.</p>
    </details>`;
}
function saveWeeklyRecommendation(key) {
  const choice=Object.prototype.hasOwnProperty.call(weeklyPlans,key) ? weeklyPlans[key] : null;
  if (!choice || !choice.days.every(([,id])=>findRoutine(id))) return;
  const previous=state.coach.program;
  if (JSON.stringify(previous?.schedule)===JSON.stringify(choice.days)) return notify("This schedule is already active.");
  state.coach.program={
    id:uid(), weekdays:choice.days.map(([weekday])=>weekday), rotation:choice.days.map(([,id])=>id),
    schedule:copy(choice.days),completed:0,lastDay:null,started:localDay()
  };
  notify(persist() ? choice.name+" scheduled." : "Schedule kept for this tab.");
  go("program");
}
function orderedRoutines() {
  const plan=state.coach.program;
  const order=(plan?.rotation ?? weeklyPlans.three.days.map(([,id])=>id)).concat(ARMS_ROUTINE_ID);
  return [...state.routines].sort((a,b)=>{
    const position=id=>order.includes(id) ? order.indexOf(id) : Infinity;
    const first=position(a.id), second=position(b.id);
    return first===second ? 0 : first-second;
  });
}
function routineWeekdays(routine) {
  const plan=state.coach.program;
  const schedule=plan?.schedule ?? (!plan ? weeklyPlans.three.days : []);
  const days=schedule.filter(([,id])=>id===routine.id).map(([weekday])=>fullWeekdays[weekday]);
  if (days.length) return (plan?.schedule ? "" : "Suggested ") + days.join(" · ");
  if (plan?.rotation.includes(routine.id)) return "In your rotation";
  return routine.id===ARMS_ROUTINE_ID ? "Optional · Saturday in the 4-day schedule" : "";
}
function fixedWorkoutOn(dayValue) {
  const plan=state.coach.program;
  if (!plan?.schedule || dayValue<localDay() || (plan.lastDay && dayValue<=plan.lastDay)) return null;
  const match=plan.schedule.find(([weekday])=>weekday===dateAtNoon(dayValue).getDay());
  return match ? findRoutine(match[1]) : null;
}
