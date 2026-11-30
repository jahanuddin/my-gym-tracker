# My Gym Tracker

A local-first workout tracker for iPhone Safari and the web. Log sets and rest times, plan training days, and review your progress. The app works offline after its first online load and requires no account.

[Open My Gym Tracker](https://jahanuddin.github.io/my-gym-tracker/)

<img src="assets/dashboard.png" width="390" alt="My Gym Tracker dashboard with example workouts, a weekly goal and recent records">

The screenshot uses sample training data.

## Add to Home Screen on iPhone

1. Open the tracker in Safari while connected to the internet.
2. Tap **Share**, choose **Add to Home Screen**, then tap **Add**.
3. Open the tracker from its new icon while online so it can prepare for offline use.

After an update is deployed, close any open tracker tabs and reopen the Home Screen app online. If your data is missing after installing, restore a JSON backup from the browser you previously used.

## Your data and backups

Workouts, routines, settings and optional recovery records are stored in the browser or Home Screen app on this device. The service worker caches app files for offline use. There is no account or automatic cloud sync.

Go to **Settings → Backup and restore** to export or restore a JSON backup or to open the workout CSV tools. JSON preserves routines and app settings. Recovery check-ins and imported Apple workouts are included only when you select them. Keep private backups in your Files app or another location you control. Clearing website data can remove your local history.

## Repository layout

- `src/` has the JavaScript and styles.
- `assets/` has the exercise images, icons and README screenshot.
- `index.html`, `manifest.webmanifest` and `sw.js` are served at the site root.

No build step is required. Run `python3 -m http.server 8000 --bind 127.0.0.1` from the repository, then open [localhost:8000](http://127.0.0.1:8000/). Run `node scripts/check-precache.mjs` and `node scripts/check-regressions.mjs` before publishing. Bump the cache revision in `sw.js` for changes to precached files.

## Training tools

- Open **Workouts → Program → Programme templates and setup** to add editable routines. Pick a goal, weekly schedule and available equipment. Existing programmes can stay active while you add routines.
- Give exercises the same circuit group in **Exercise details**, then select **Circuit** for each station’s sets. The rest timer starts after the last station of each round.
- Open **Progress → Recovery** for body measurements, quick body-weight logging and private progress photos. Download separate copies of any photos you want to keep as backups.
- Import workout summaries under **Progress → Recovery → Apple workouts**. Use `export.xml` or a Shortcut JSON or CSV file. Heart rate and active energy are shown when present in the file.
- Open **Progress → AI review** to ask about a logged lift in plain language. The app calculates answers locally and can prepare an optional summary for you to review and share.
- To move workouts to another device, export a JSON backup, save it in Files, and restore it in Settings on the other device. You can use a folder you already sync through iCloud Drive or Google Drive. See the [optional Supabase schema](supabase/README.md) for future cloud sync setup.

## Exercise pictures

Tap a new exercise thumbnail during a workout to open the form guide. The exercise library also shows the guide when you open an exercise. The pictures work offline after the app updates. [See image credits and licences](assets/exercise-guides/README.md).
