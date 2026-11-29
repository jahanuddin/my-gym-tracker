"use strict";

// Bump this revision whenever a precached file changes.
const cachePrefix = "gym-tracker:" + self.registration.scope + ":";
const cacheName = cachePrefix + "training-tools-1";
const shell = [
  "./", "index.html", "manifest.webmanifest", "src/theme.css",
  "src/exercises.js", "src/coach.js", "src/data.js", "src/weekly.js",
  "src/training.js", "src/recovery.js", "src/progress-photos.js", "src/planner.js", "src/workout-files.js",
  "src/ai-review.js", "src/training-questions.js", "src/navigation.js", "src/browser-storage.js", "src/workout-controls.js",
  "src/training-records.js", "src/program-templates.js", "src/units.js", "src/tracker.js",
  "assets/push-machines.webp", "assets/icon-192.png", "assets/icon-512.png", "assets/apple-touch-icon.png",
  "assets/leg-day-press.jpg", "assets/leg-day-extension.jpg", "assets/leg-day-curl.jpg",
  "assets/leg-day-adduction.jpg", "assets/leg-day-abduction.jpg", "assets/leg-day-calf.jpg"
];
const shellURLs = new Set(shell.map(file => new URL(file,self.registration.scope).href));
self.addEventListener("install",event => {
  event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll(shell.map(file => new Request(new URL(file,self.registration.scope),{cache:"reload"})))));
});
self.addEventListener("activate",event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(cachePrefix) && name !== cacheName).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});
self.addEventListener("fetch",event => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (event.request.mode === "navigate") {
    url.search = "";
    url.hash = "";
  }
  if (!shellURLs.has(url.href)) return;
  event.respondWith(caches.open(cacheName).then(async cache => (await cache.match(url.href)) || fetch(event.request)));
});
