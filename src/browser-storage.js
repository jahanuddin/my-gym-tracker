"use strict";

const initialBackup = () => ({lastExport:null,pendingSince:null,snoozedUntil:0});
const validBackup = backup => backup && nullable(backup.lastExport,n=>between(n,0,8640000000000000)) &&
  nullable(backup.pendingSince,n=>between(n,0,8640000000000000)) && between(backup.snoozedUntil,0,8640000000000000);
function migratedBackup(history) {
  let earliest=Infinity;
  for (const workout of history) earliest=Math.min(earliest,Date.parse(workout.date));
  return {...initialBackup(),pendingSince:Number.isFinite(earliest) ? Math.max(0,earliest) : null};
}
function noteWorkoutChange(now = Date.now()) {
  state.backup.pendingSince ??= now;
}
function backupReminder() {
  const backup=state.backup;
  const due=backup.pendingSince!==null && Date.now()>=backup.snoozedUntil &&
    Date.now()-(backup.lastExport ?? backup.pendingSince)>=7*86400000;
  return due ? `<section class="panel"><h2>Back up your workouts</h2><p class="muted">You have workouts to back up. Save a JSON copy from Settings.</p>
    <div class="row">${link("settings","Open backup settings")}${button("backup-snooze","Remind me in a week")}</div></section>` : "";
}
function storageProtectionPanel() {
  return `<section class="panel"><h2>Storage protection</h2>
    <p id="storage-protection" role="status" class="muted">Checking browser support…</p>
    ${typeof navigator.storage?.persist==="function" ? button("storage-persist","Request persistent storage") : ""}
    <p class="muted">Keep a JSON copy in case you clear website data or change devices.</p></section>`;
}
async function showStorageProtection(request=false) {
  const output=$("storage-protection");
  if (!output) return;
  const storage=navigator.storage;
  if (typeof storage?.persisted!=="function") {
    output.textContent="Persistent storage is unavailable in this browser.";
    return;
  }
  try {
    const granted=request && typeof storage.persist==="function" ? await storage.persist() : await storage.persisted();
    output.textContent=granted ? "Browser granted persistent storage." :
      request ? "Browser kept its usual storage policy." : "Browser-managed storage.";
    const control=output.parentElement?.querySelector('[data-action="storage-persist"]');
    if (control) control.disabled=granted;
  } catch {
    output.textContent="The browser could not check persistent storage.";
  }
}

let storageBlocked = false;
let storedSnapshot = null;
let storageReady = false;
function warn(message) {
  $("warning").textContent = message;
  $("warning").hidden = !message;
  $("storage").textContent = message ? "Check storage" : "On this device";
}
function load() {
  try {
    storedSnapshot = localStorage.getItem(KEY);
    storageReady = true;
    const saved = storedSnapshot ?? localStorage.getItem(LEGACY_KEY);
    if (saved !== null) state = readState(JSON.parse(saved));
  } catch {
    storageBlocked = storageReady;
    warn("Saved data could not be loaded. Existing storage is protected. You can restore a valid backup in Settings.");
  }
}
function persist({ restore = false } = {}) {
  if (storageBlocked && !restore) return false;
  try {
    if (storageReady && localStorage.getItem(KEY) !== storedSnapshot) {
      warn("Another tab changed the saved data. Export this tab’s work before reloading.");
      return false;
    }
    const next = JSON.stringify(state);
    localStorage.setItem(KEY, next);
    storedSnapshot = next;
    storageReady = true;
    storageBlocked = false;
    warn("");
    return true;
  } catch {
    warn("Changes could not be saved on this device. Keep this page open and export a backup in Settings.");
    return false;
  }
}

function exportBackup() {
  const coach={...state.coach};
  if (!$("include-private-backup")?.checked) {
    delete coach.recovery;
    delete coach.imports;
  }
  state.backup={...initialBackup(),lastExport:Date.now()};
  persist();
  downloadFile(JSON.stringify({...state,coach},null,2),"application/json","gym-tracker-backup-"+localDay()+".json");
  render();
}
async function restoreBackup(field) {
  const file=field.files[0];
  if (!file) return;
  try {
    if (file.size > 25 * 1024 * 1024) throw new Error("Backup is too large.");
    const raw=JSON.parse(await file.text());
    const next=readState(raw);
    const includesPrivate = raw.coach?.recovery !== undefined || raw.coach?.imports !== undefined;
    if (!confirm("Replace current routines, workouts and history with this backup?" +
      (includesPrivate ? " Apple workouts or recovery check-ins in the file replace that data on this device." : ""))) return;
    if (raw.coach?.recovery === undefined) next.coach.recovery=state.coach.recovery;
    if (raw.coach?.imports === undefined) next.coach.imports=state.coach.imports;
    const previous=state;
    state=next;
    if (!persist({restore:true})) { state=previous; return; }
    editor=null;
    gymEditor=null;
    removedSet=null;
    trashedItem=null;
    focusMode=Boolean(state.active?.focus);
    focusExercise=null;
    notify("Backup restored.");
    render();
  } catch {
    notify("Could not restore this file. Choose a valid My Gym Tracker JSON backup under 25 MB.");
  } finally { field.value=""; }
}
