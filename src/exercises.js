"use strict";
const PLAN = [
  {
    "id": "press",
    "name": "Leg press",
    "muscles": "Quadriceps · glutes",
    "rest": 120,
    "sets": [
      [
        70,
        15
      ],
      [
        90,
        12
      ],
      [
        110,
        12
      ],
      [
        120,
        10
      ]
    ],
    "warm": "50 kg × 15 reps",
    "cue": "Keep your back supported; lower only as far as you can without your pelvis rolling up.",
    "photo": "assets/leg-day-press.jpg"
  },
  {
    "id": "extension",
    "name": "Leg extension",
    "muscles": "Quadriceps",
    "rest": 90,
    "sets": [
      [
        30,
        15
      ],
      [
        35,
        12
      ],
      [
        40,
        12
      ]
    ],
    "cue": "Align your knee with the machine pivot and lower slowly.",
    "photo": "assets/leg-day-extension.jpg"
  },
  {
    "id": "curl",
    "name": "Seated leg curl",
    "muscles": "Hamstrings",
    "rest": 90,
    "sets": [
      [
        30,
        15
      ],
      [
        35,
        12
      ],
      [
        40,
        12
      ]
    ],
    "cue": "Keep hips against the seat and control the return.",
    "photo": "assets/leg-day-curl.jpg"
  },
  {
    "id": "adduction",
    "name": "Hip adduction",
    "muscles": "Inner thighs",
    "rest": 60,
    "sets": [
      [
        20,
        20
      ],
      [
        25,
        15
      ],
      [
        30,
        15
      ]
    ],
    "cue": "Use a comfortable range; avoid bouncing.",
    "photo": "assets/leg-day-adduction.jpg"
  },
  {
    "id": "abduction",
    "name": "Hip abduction",
    "muscles": "Side glutes · outer hips",
    "rest": 60,
    "sets": [
      [
        20,
        20
      ],
      [
        30,
        15
      ],
      [
        35,
        15
      ]
    ],
    "cue": "Keep your torso steady and return slowly.",
    "photo": "assets/leg-day-abduction.jpg"
  },
  {
    "id": "calf",
    "name": "Calf raises – leg press",
    "muscles": "Calves",
    "rest": 60,
    "sets": [
      [
        50,
        20
      ],
      [
        60,
        15
      ],
      [
        70,
        15
      ],
      [
        80,
        12
      ]
    ],
    "cue": "Use the machine only if approved for calf raises; keep feet secure and knees slightly soft.",
    "photo": "assets/leg-day-calf.jpg"
  }
];

const PUSH_MACHINES = [
  {
    id: "chest-press-selection", name: "Chest press · Chest Press Sel", equipment: "Selectorized machine",
    muscles: "Chest, Shoulders, Triceps", rest: 120, sets: [[20, 15], [25, 15], [30, 12], [40, 12]],
    targets: "4 sets · 12–15 reps · 20–40 kg", illustration: 1,
    cue: "Set the seat so the handles line up with mid-chest. Keep your back supported and return the handles slowly."
  },
  {
    id: "pec-deck-chest-fly", name: "Chest fly · Pectoral/Reverse Fly", equipment: "Selectorized machine",
    muscles: "Chest, Shoulders", rest: 90, sets: [[15, 12], [15, 12], [20, 10]],
    targets: "3 sets · 10–12 reps · 15–20 kg", illustration: 2,
    cue: "Use the chest fly setting. Keep a soft bend in your elbows and stop the return before your shoulders feel pulled back."
  },
  {
    id: "chest-press-pure", name: "Chest press · Chest Press Pure", equipment: "Plate-loaded machine",
    muscles: "Chest, Shoulders, Triceps", rest: 120, sets: [[20, 12], [30, 12], [40, 12]],
    targets: "3 sets · 12 reps · 20–40 kg", illustration: 3,
    cue: "Keep both sides evenly loaded, feet planted and back supported. Log total added plate weight across both sides consistently."
  },
  {
    id: "cable-stations-4-pushdown", name: "Triceps pushdown · Cable Stations 4", equipment: "Cable station",
    muscles: "Triceps", rest: 75, sets: [[15, 15], [20, 15], [25, 15], [30, 15]],
    targets: "4 sets · 15 reps · 15–30 kg", illustration: 4,
    cue: "Use the high pulley, keep your elbows by your sides and straighten your arms without leaning onto the bar."
  },
  {
    id: "unica-reverse-grip-overhead-extension", name: "Reverse-grip overhead triceps extension · Unica", equipment: "Cable multigym",
    muscles: "Triceps", rest: 75, sets: [[15, 12], [20, 12], [25, 12]],
    targets: "3 sets · 12 reps · 15–25 kg", illustration: 5,
    cue: "Use a comfortable overhead position and a secure, palms-up grip. Keep your upper arms steady and extend smoothly."
  },
  {
    id: "shoulder-press-selection", name: "Shoulder press · Shoulder Press Sel", equipment: "Selectorized machine",
    muscles: "Shoulders, Triceps", rest: 120, sets: [[20, 15], [20, 12], [20, 12]],
    targets: "3 sets · 12–15 reps · 20 kg", illustration: 6,
    cue: "Set the handles near shoulder height. Keep your back against the pad and press upward without arching."
  }
];

const PULL_MACHINES = [
  {
    id: "cable-station-4-lat-pulldown", name: "Lat pulldown · Cable Station 4", equipment: "Cable station",
    muscles: "Back, Biceps", rest: 120, sets: [[0, 12], [0, 12], [0, 12]],
    targets: "3 sets · 10–12 reps", cue: "Keep your chest lifted and pull the bar toward your upper chest without swinging. Return under control."
  },
  {
    id: "cable-station-4-seated-row", name: "Seated row · Cable Station 4", equipment: "Cable station",
    muscles: "Back, Biceps", rest: 120, sets: [[0, 12], [0, 12], [0, 12]],
    targets: "3 sets · 10–12 reps", cue: "Sit tall, pull the handles toward your lower ribs and keep your torso still."
  },
  {
    id: "pec-deck-reverse-fly", name: "Reverse fly · Pectoral/Reverse Fly", equipment: "Selectorized machine",
    muscles: "Shoulders, Back", rest: 90, sets: [[0, 15], [0, 15], [0, 15]],
    targets: "3 sets · 12–15 reps", cue: "Face the pad, set the handles around shoulder height and open your arms with a soft bend at the elbows."
  },
  {
    id: "cable-station-4-biceps-curl", name: "Cable biceps curl · Cable Station 4", equipment: "Cable station",
    muscles: "Biceps", rest: 75, sets: [[0, 12], [0, 12], [0, 12]],
    targets: "3 sets · 10–12 reps", cue: "Use the low pulley. Keep your elbows near your sides and lower the bar slowly without rocking back."
  }
];

const ARM_EXERCISES = [
  {
    id: "ez-bar-biceps-curl", name: "EZ-bar curl", equipment: "EZ bar", brand: "", muscles: "Biceps", rest: 75,
    sets: [[0,10],[0,10]], targets: "2 sets · 8–12 reps",
    cue: "Keep the elbows near your sides and lower the bar under control. Log the total weight, including the bar."
  },
  {
    id: "cable-rope-triceps-pushdown", name: "Rope triceps pushdown · Cable Station 4", equipment: "Cable station",
    muscles: "Triceps", rest: 75, sets: [[0,12],[0,12]], targets: "2 sets · 10–15 reps",
    cue: "Clip the rope to the high pulley. Keep your elbows near your sides and straighten your arms without leaning onto the rope."
  },
  {
    id: "dumbbell-hammer-curl", name: "Dumbbell hammer curl", equipment: "Dumbbells", brand: "", muscles: "Biceps", rest: 75,
    sets: [[0,12],[0,12]], targets: "2 sets · 10–12 reps",
    cue: "Keep your palms facing each other and avoid swinging. Log the weight of one dumbbell."
  },
  {
    id: "dumbbell-overhead-triceps-extension", name: "Overhead dumbbell triceps extension", equipment: "Dumbbell", brand: "",
    muscles: "Triceps", rest: 75, sets: [[0,12],[0,12]], targets: "2 sets · 10–12 reps",
    cue: "Hold one dumbbell securely with both hands, keep your ribs down and bend your elbows through a comfortable range."
  },
  {
    id: "cable-rope-overhead-triceps-extension", name: "Overhead rope triceps extension · Cable Station 4",
    equipment: "Cable station", muscles: "Triceps", rest: 75, sets: [[0,12],[0,12]], targets: "2 sets · 10–15 reps",
    cue: "Use a staggered stance with a rope. Keep your upper arms steady and extend the elbows without arching your back."
  }
];
const ARM_ROUTINE_EXERCISES = [
  ARM_EXERCISES[0], ARM_EXERCISES[1], ARM_EXERCISES[2], ARM_EXERCISES[3],
  {...PULL_MACHINES[3],sets:[[0,12],[0,12]]}, ARM_EXERCISES[4]
];
const TEMPLATE_EXERCISES = [
  ["barbell-squat","Barbell back squat","Barbell","Quadriceps, Glutes, Core","Brace before descending. Keep your feet planted and use an appropriate rack and safeties."],
  ["barbell-deadlift","Barbell deadlift","Barbell","Hamstrings, Glutes, Back","Set your brace before lifting. Keep the bar close and set it down with control."],
  ["barbell-bench","Barbell bench press","Barbell","Chest, Triceps, Shoulders","Use safeties or a spotter. Plant your feet and lower the bar under control."],
  ["barbell-row","Barbell row","Barbell","Back, Biceps","Hinge at your hips, brace, and draw the bar toward your lower ribs."],
  ["barbell-press","Standing barbell overhead press","Barbell","Shoulders, Triceps, Core","Brace and press overhead without leaning back."],
  ["goblet-squat","Goblet squat","Dumbbell","Quadriceps, Glutes","Hold the dumbbell near your chest and keep your heels down."],
  ["dumbbell-rdl","Dumbbell Romanian deadlift","Dumbbells","Hamstrings, Glutes","Push your hips back with soft knees and stop before your lower back rounds."],
  ["dumbbell-bench-press","Dumbbell bench press","Dumbbells","Chest, Triceps, Shoulders","Plant your feet and move both dumbbells through a controlled range."],
  ["dumbbell-row","One-arm dumbbell row","Dumbbell","Back, Biceps","Support yourself on a bench, brace and draw your elbow back without twisting."],
  ["dumbbell-press","Dumbbell overhead press","Dumbbells","Shoulders, Triceps","Keep your ribs down and press with control."],
  ["standing-calf-raise","Standing calf raise","Bodyweight","Calves","Use a stable support and rise onto the balls of your feet without bouncing."],
  ["bodyweight-squat","Bodyweight squat","Bodyweight","Quadriceps, Glutes","Sit down between your hips, keeping your feet planted."],
  ["glute-bridge","Glute bridge","Bodyweight","Glutes, Hamstrings","Press through your feet and stop the lift when your hips line up with your torso."],
  ["push-up","Push-up","Bodyweight","Chest, Triceps, Shoulders","Keep your body straight and use an incline if needed."],
  ["bodyweight-row","Inverted row","Bodyweight · low bar","Back, Biceps","Use a secure fixed bar. Keep your body straight and move closer to upright to reduce difficulty."],
  ["pike-push-up","Pike push-up","Bodyweight","Shoulders, Triceps","Keep your hips high and work through a comfortable range."],
  ["close-grip-push-up","Close-grip push-up","Bodyweight","Triceps, Chest","Keep your elbows close to your body and use an incline if needed."]
].map(([id,name,equipment,muscles,cue])=>({id,name,equipment,muscles,cue,brand:"",
  rest:120,sets:[[0,10],[0,10],[0,10]],targets:"3 sets · 8–12 reps"}));
const EXERCISE_CATALOG = [...PLAN, ...PUSH_MACHINES, ...PULL_MACHINES, ...ARM_EXERCISES, ...TEMPLATE_EXERCISES];
