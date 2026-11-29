"use strict";

const templateExercises = {
  machines:{
    squat:"press", hinge:"curl", chest:"chest-press-selection", row:"cable-station-4-seated-row",
    pull:"cable-station-4-lat-pulldown", shoulder:"shoulder-press-selection", calves:"calf",
    curl:"cable-station-4-biceps-curl", triceps:"cable-rope-triceps-pushdown"
  },
  dumbbells:{
    squat:"goblet-squat", hinge:"dumbbell-rdl", chest:"dumbbell-bench-press", row:"dumbbell-row",
    pull:"dumbbell-row", shoulder:"dumbbell-press", calves:"standing-calf-raise",
    curl:"dumbbell-hammer-curl", triceps:"dumbbell-overhead-triceps-extension"
  },
  bodyweight:{
    squat:"bodyweight-squat", hinge:"glute-bridge", chest:"push-up", row:"bodyweight-row",
    pull:"bodyweight-row", shoulder:"pike-push-up", calves:"standing-calf-raise", curl:"bodyweight-row", triceps:"close-grip-push-up"
  },
  barbell:{
    squat:"barbell-squat", hinge:"barbell-deadlift", chest:"barbell-bench", row:"barbell-row",
    pull:"barbell-row", shoulder:"barbell-press", calves:"standing-calf-raise",
    curl:"ez-bar-biceps-curl", triceps:"close-grip-push-up"
  }
};
const programTemplates = {
  full:{name:"Full body", description:"Repeat the same full-body routine two or three days a week.", routines:[
    ["Full body","Full body",["squat","chest","row","hinge"]]
  ]},
  upper:{name:"Upper / lower", description:"Alternate upper- and lower-body days. Works well across two or four days.", routines:[
    ["Upper body","Upper body",["chest","row","shoulder","curl"]],
    ["Lower body","Lower body",["squat","hinge","calves"]]
  ]},
  push:{name:"Push / pull / legs", description:"Rotate push, pull and lower-body sessions across three or more training days.", routines:[
    ["Push","Upper body",["chest","shoulder","triceps"]],
    ["Pull","Upper body",["row","pull","curl"]],
    ["Legs","Lower body",["squat","hinge","calves"]]
  ]},
  strength:{name:"5×5 strength", description:"Alternate two barbell routines. Use light technique loads when you start.", routines:[
    ["5×5 A","Full body",["squat","chest","row"]],
    ["5×5 B","Full body",["squat","shoulder","hinge"]]
  ]}
};
const setupDays = {2:[1,4],3:[1,3,5],4:[1,2,4,6],5:[1,2,3,5,6]};
const setupGoals=[["general","Build a consistent routine"],["muscle","Build muscle"],["strength","Get stronger"]];
const setupEquipment=[["machines","Machines and cables"],["dumbbells","Dumbbells and a bench"],
  ["barbell","Barbell, rack and bench"],["bodyweight","Bodyweight with a stable low bar for rows"]];
const trainingSetup={step:1,goal:"general",days:3,equipment:"machines",template:"",activate:null};
function templateChoices(equipment, days) {
  return Object.entries(programTemplates).filter(([id])=>(id!=="strength" || (equipment==="barbell" && days<=3)) &&
    (id!=="push" || days>=3));
}
function suggestedTemplate(setup) {
  if (setup.goal==="strength" && setup.equipment==="barbell" && setup.days<=3) return "strength";
  if (setup.goal==="muscle" && setup.days>=3) return "push";
  return setup.days>3 ? "upper" : "full";
}
function setupTraining() {
  const {step,goal,days,equipment}=trainingSetup;
  const choices=templateChoices(equipment,days);
  const selection=choices.some(([id])=>id===trainingSetup.template) ? trainingSetup.template : suggestedTemplate(trainingSetup);
  const selected=(options,value)=>options.map(([id,name])=>`<option value="${esc(id)}" ${String(value)===String(id) ? "selected" : ""}>${esc(name)}</option>`).join("");
  return heading("Set up a programme","Choose a goal, training days and the equipment you have.")+
    `<form id="training-setup" class="panel">
      ${step===1 ? `<h2>1 of 3 · Goal</h2><label>Training goal<select name="goal">${selected(setupGoals,goal)}</select></label>
        <button class="primary">Choose days</button>` :
        step===2 ? `<h2>2 of 3 · Schedule</h2><label>Days per week<select name="days">${selected(Object.keys(setupDays).map(key=>[key,key]),days)}</select></label>
        <div class="row">${button("setup-back","Back")}<button class="primary">Choose equipment</button></div>` :
        `<h2>3 of 3 · Equipment and template</h2><label>Equipment<select name="equipment" aria-label="Equipment" data-field="setup-equipment">${selected(setupEquipment,equipment)}</select></label>
        <label>Programme template<select name="template" data-field="setup-template">${selected(choices.map(([key,item])=>[key,item.name]),selection)}</select></label>
        <p class="muted">${esc(programTemplates[selection].description)}</p>
        <p>${setupDays[days].map(index=>fullWeekdays[index]).join(" · ")} · ${programTemplates[selection].routines.map(([name])=>esc(name)).join(" → ")}</p>
        <label class="backup-option"><input type="checkbox" name="activate" data-field="setup-activate" ${(trainingSetup.activate ?? !state.coach.program) ? "checked" : ""}>Use as my active programme</label>
        ${state.coach.program ? empty("Leave unchecked to add the routines and keep your current programme.") : ""}
        <div class="row">${button("setup-back","Back")}<button class="primary">Add editable routines</button></div>`}</form>`;
}
function saveTrainingSetup(form) {
  const data=new FormData(form);
  if (trainingSetup.step===1) {
    if (!setupGoals.some(([key])=>key===data.get("goal"))) return;
    trainingSetup.goal=data.get("goal");
  } else if (trainingSetup.step===2) {
    const days=Number(data.get("days"));
    if (!setupDays[days]) return;
    trainingSetup.days=days;
  } else {
    const equipment=data.get("equipment"), choice=data.get("template");
    if (!setupEquipment.some(([key])=>key===equipment) || !templateChoices(equipment,trainingSetup.days).some(([key])=>key===choice)) return;
    return addTemplate(choice,equipment,trainingSetup.days,data.has("activate"));
  }
  trainingSetup.step++;
  render();
  $("training-setup").querySelector("select")?.focus();
}
function addTemplate(choice,equipment,days,activate) {
  const template=programTemplates[choice], gear=templateExercises[equipment];
  const routines=template.routines.map(([name,kind,movements])=>({
    id:uid(),name,kind,exercises:[...new Set(movements.map(move=>gear[move]))].map(key=>{
      const exercise=chosenExercise(key);
      const five=choice==="strength";
      const reps=five ? 5 : 10;
      const count=five ? key==="barbell-deadlift" ? 1 : 5 : 3;
      return {...exercise,repRange:five ? "5–5" : "8–12",sets:Array.from({length:count},()=>setRow(0,reps))};
    })
  }));
  if (routines.some(routine=>!validRoutine(routine)) || state.routines.length+routines.length>500)
    return notify("Remove a routine before adding this template.");
  state.routines.push(...routines);
  if (activate) state.coach.program={id:uid(),rotation:routines.map(routine=>routine.id),weekdays:setupDays[days],
    completed:0,lastDay:null,started:localDay()};
  trainingSetup.step=1;
  trainingSetup.template="";
  trainingSetup.activate=null;
  notify(persist() ? template.name+" routines added." : template.name+" routines added for this tab.");
  go(activate ? "program" : "workouts");
}
