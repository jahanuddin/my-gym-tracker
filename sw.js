"use strict";

// Bump this revision whenever a precached file changes.
const cachePrefix = "gym-tracker:" + self.registration.scope + ":";
const cacheName = cachePrefix + "streamlined-workouts-1";
const shell = [
  "./", "index.html", "theme.css", "exercises.js", "coach.js", "data.js", "weekly.js", "training.js", "recovery.js", "planner.js", "exchange.js", "polish.js", "tracker.js",
  "push-machines.webp", "manifest.webmanifest", "icon-192.png", "icon-512.png", "apple-touch-icon.png"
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
