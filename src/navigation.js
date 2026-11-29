"use strict";

const workoutSections = [["workouts","Routines"],["program","Program"],["library","Exercise library"],["gyms","Gym profiles"]];
const progressSections = [["stats","Stats"],["calendar","Calendar"],["analytics","History"],["recovery","Recovery"],["ai","AI review"]];
const sectionAliases = {deleted:"workouts",setup:"program",muscles:"stats",apple:"recovery",weight:"recovery",photos:"recovery",csv:"analytics"};
const sectionFor = route => sectionAliases[route] ?? route;
function mainSection(route) {
  const section=sectionFor(route);
  if (workoutSections.some(([key])=>key===section)) return "workouts";
  if (progressSections.some(([key])=>key===section)) return "stats";
  return section;
}
function sectionNavigation(route) {
  const parent=mainSection(route);
  if (parent!=="workouts" && parent!=="stats") return "";
  const links=parent==="stats" ? progressSections : workoutSections;
  const linksView=`<nav class="section-nav" aria-label="${parent==="stats" ? "Progress sections" : "Workout sections"}">${
    links.map(([key,title])=>`<a href="#${key}" ${key===sectionFor(route) ? 'aria-current="page"' : ""}>${title}</a>`).join("")
  }</nav>`;
  return route==="workouts" && (state.active || editor || shortDraft) ?
    `<details class="workouts-menu"><summary>Workout sections</summary>${linksView}</details>` : linksView;
}
