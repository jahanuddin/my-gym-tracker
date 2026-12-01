"use strict";

const poundsPerKilogram = 2.2046226218487757;
const massUnit = () => state.unit;
const roundMass = n => Math.round(n * 1e8) / 1e8;
function displayMass(kg,precision=4) {
  if (kg == null || massUnit() === "kg") return kg;
  return Number((kg * poundsPerKilogram).toFixed(precision));
}
function storedMass(value, previous, min, max) {
  if (massUnit() === "kg" || !Number.isFinite(value)) return value;
  if (value === displayMass(previous) || value === displayMass(previous,8)) return previous;
  if (value === displayMass(min,8)) return min;
  if (value === displayMass(max,8)) return max;
  return roundMass(value / poundsPerKilogram);
}
function massNumber(value) {
  return displayMass(value).toLocaleString(undefined,{maximumFractionDigits:2});
}
const massLabel = kg => massNumber(kg) + " " + massUnit();
function massFieldValue(value,min,max) {
  return displayMass(value,value===min || value===max ? 8 : 4);
}
function massInput(label, field, value, min, max, hint) {
  return numeric(label+" ("+massUnit()+")",field,massFieldValue(value,min,max),displayMass(min,8),displayMass(max,8),"any",hint);
}
