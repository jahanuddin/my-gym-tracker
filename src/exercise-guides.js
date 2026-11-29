"use strict";

const exerciseGuideCredits = {
  everkinetic:["Everkinetic","by-sa/4.0"],
  wger3:["Everkinetic · wger","by-sa/3.0"],
  philip:["philip · wger","by-sa/4.0"],
  franpol:["Franpol · wger","by-sa/4.0"],
  alucard:["AlucardEvil40 · wger","by-sa/4.0"],
  erikocobra:["erikocobra · wger","by-sa/4.0"],
  nenad:["Nenad Stojkovic","by/2.0"],
  danielflefil:["Danielflefil","by-sa/4.0"]
};

const exerciseGuideSources = "https://github.com/everkinetic/data/blob/446bb9a3d0c3beb6b84f7c9d77dfc8af707a2ab6/src/images-web/";
const exerciseGuides = {
  "barbell-bench":{credit:"everkinetic", source:exerciseGuideSources+"bench-press-2.png"},
  "barbell-deadlift":{credit:"everkinetic", source:exerciseGuideSources+"barbell-dead-lifts-2.png"},
  "barbell-press":{credit:"nenad", source:"https://commons.wikimedia.org/wiki/File:Attractive_sporty_woman_doing_overhead_press_in_gym_with_barbell.jpg", description:"Standing overhead press with the barbell overhead and arms nearly straight."},
  "barbell-row":{credit:"wger3", source:"https://wger.de/api/v2/exerciseimage/84/", description:"Hinge at the hips and row the bar toward the lower ribs."},
  "barbell-squat":{credit:"everkinetic", source:exerciseGuideSources+"barbell-squat-1.png", description:"The bar rests on the upper back as the hips descend into a squat."},
  "bodyweight-row":{credit:"everkinetic", source:exerciseGuideSources+"body-row-2.png"},
  "bodyweight-squat":{credit:"danielflefil", source:"https://commons.wikimedia.org/wiki/File:Bodyweight_Squats.gif", description:"Stand tall, then lower into a squat while keeping the feet planted."},
  "cable-rope-overhead-triceps-extension":{credit:"franpol", source:"https://wger.de/api/v2/exerciseimage/395/", description:"With your back to the cable, extend your forearms overhead while your upper arms stay steady."},
  "cable-rope-triceps-pushdown":{credit:"everkinetic", source:exerciseGuideSources+"triceps-pushdown-with-rope-and-cable-1.png", description:"Elbows stay at the sides while the rope moves from chest height down toward the thighs."},
  "cable-station-4-biceps-curl":{credit:"everkinetic", source:exerciseGuideSources+"standing-biceps-curl-with-cable-1.png"},
  "cable-station-4-lat-pulldown":{credit:"everkinetic", source:exerciseGuideSources+"wide-grip-lat-pull-down-2.png", description:"Arms start overhead before the bar is pulled down toward the upper chest."},
  "cable-station-4-seated-row":{credit:"everkinetic", source:exerciseGuideSources+"seated-cable-rows-2.png"},
  "close-grip-push-up":{description:"Side view of a close-grip push-up. Keep hands close under the shoulders and elbows alongside the torso."},
  "dumbbell-bench-press":{credit:"everkinetic", source:exerciseGuideSources+"bench-press-dumbbell-2.png"},
  "dumbbell-hammer-curl":{credit:"everkinetic", source:exerciseGuideSources+"bicep-hammer-curl-with-dumbbell-1.png", description:"The dumbbells hang by the hips and then rise toward the shoulders. Palms face inward throughout."},
  "dumbbell-overhead-triceps-extension":{credit:"everkinetic", source:exerciseGuideSources+"seated-triceps-press-with-dumbbell-2.png", note:"The seated version shows the same two-handed movement."},
  "dumbbell-press":{credit:"everkinetic", source:exerciseGuideSources+"dumbbell-shoulder-press-1.png", note:"The seated version shows the dumbbells moving from shoulder height to overhead."},
  "dumbbell-rdl":{credit:"alucard", source:"https://wger.de/api/v2/exerciseimage/590/", description:"The hips move backward as the dumbbells travel down near the legs."},
  "dumbbell-row":{credit:"franpol", source:"https://wger.de/api/v2/exerciseimage/410/", description:"Support yourself with one hand and knee on a flat bench, then row the dumbbell toward your hip."},
  "ez-bar-biceps-curl":{credit:"everkinetic", source:exerciseGuideSources+"ez-bar-curl-with-barbell-1.png"},
  "glute-bridge":{description:"With knees bent and feet planted, lift the hips until the shoulders, hips and knees line up."},
  "goblet-squat":{credit:"philip", source:"https://wger.de/api/v2/exerciseimage/328/", description:"Hold one dumbbell vertically in front of your chest while you squat.", note:"The heels-elevated variation is pictured."},
  "pec-deck-reverse-fly":{description:"Top view of the reverse pec deck. Face the chest pad, reach forward for the handles, then open your arms to the sides.", note:"Top-down guide. Face the chest pad."},
  "pike-push-up":{credit:"danielflefil", source:"https://commons.wikimedia.org/wiki/File:Pike_Push_Ups.gif", description:"With the hips raised, bend the elbows to lower the head toward the floor."},
  "push-up":{credit:"everkinetic", source:exerciseGuideSources+"push-ups-1.png"},
  "standing-calf-raise":{credit:"erikocobra", source:"https://wger.de/api/v2/exerciseimage/453/", description:"Stand on the balls of your feet and raise your heels."},
};

const exerciseGuidePath = key => "assets/exercise-guides/"+key+".webp";
