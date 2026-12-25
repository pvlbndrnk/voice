# Голос: ежедневная тренировка голоса (PWA)

Personal app for daily work on timbre, articulation and diction. It runs entirely on the device: no server, no sign-up; all history lives in IndexedDB. After the first load it works offline and can be installed on a phone.

## Running

```bash
npm install
npm run dev        # development
npm test           # unit tests (schedule, progress, IndexedDB, backup)
npm run build      # type-check + production build into dist/
npm run preview    # serve the build (service worker and offline mode only work here)
```

To install on a phone, `dist/` has to be served over HTTPS (any static hosting works). The PWA icons are generated with `npm run icons`.

## Publishing to GitHub Pages

[.github/workflows/deploy.yml](.github/workflows/deploy.yml) runs on every push to `main`: it runs the tests, builds the app and publishes `dist/` to Pages. The base path is set automatically: `/<repo>/` for a project repository, `/` for a `<user>.github.io` repository.

One-time setup:
1. Create a repository on GitHub and push the code to it.
2. In the repository, open **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.

A couple of minutes after a push the app is available at `https://<user>.github.io/<repo>/`. On the free plan Pages works only for public repositories, so the code and the exercise program are visible to everyone. Workout history is not published: it stays in each browser.

To build locally with the same path:

```bash
BASE_PATH=/voice/ npm run build && BASE_PATH=/voice/ npm run preview
```

## Exercise program

The source of data is [public/program.json](public/program.json). To update the program, replace this file and deploy. The number of blocks and exercises is not fixed in code anywhere.

- `id`: stable exercise identifier; it must not change between versions, because history is tied to it.
- `number`: determines which days non-daily exercises fall on, `order`: display order only.
- Exactly one of `duration_seconds` / `repetitions` must be set.
- `frequency.type`: `daily` | `every_other_day` | `every_five_days`.
- `audio`: `{ "src": "audio/<file>.mp3", "mime_type": "audio/mpeg" }`, files go in `public/audio/`.

The file is validated on load. An invalid exercise is skipped (the others keep working), and any issues are listed under "Настройки → Замечания к файлу программы". If the file is unavailable, the last saved copy is used.

## Architecture

```
src/
  domain/          pure logic, no browser or React
    date.ts        calendar arithmetic on integer day numbers (immune to time zones and DST)
    schedule.ts    isScheduled / planForDate / revisionForDate
    progress.ts    status rules, timer math, day and block summaries
    history.ts     overall result of a day for the statistics
    program.ts     JSON validation, schema migrations, content hash
  db/              IndexedDB (idb): db.ts (schema and migrations), repo.ts, backup.ts
  state/           AppContext (program + today), hash router, PWA registration
  screens/         Today, Exercise, Finish, Library (read-only list of all exercises), Stats, Settings
  components/      Countdown, AudioPlayer, UI elements
```

### Schedule

`daysSinceStart` is the difference between local calendar dates, computed as integer day numbers (no millisecond difference). `daily` runs every day from the start date; `every_other_day` runs when `(daysSinceStart + number) % 2 === 1`; `every_five_days` runs when `daysSinceStart % 5 === (number - 1) % 5`, so consecutive numbers spread evenly over a five-day cycle. Days before the start date and days when an exercise isn't scheduled never count as missed. Skipping doesn't shift anything.

### IndexedDB stores

| Store | Key | Contents |
|---|---|---|
| `settings` | `'app'` | program start date, program/schema version, preferences |
| `dailyProgress` | `[date, exerciseId]` | status and timer state of today's exercises; deleted once the day is over |
| `dayStats` | `date` | overall result of a past day: `all-done`, `partial`, `none-done` or `no-plan` |
| `sessions` | `date` | today's workout state, current exercise, last save time; deleted once the day is over |
| `programRevisions` | auto | copies of the program with the date they took effect |

**Program updates.** When the content of `program.json` changes (detected by hash, even without a version bump), a new revision is saved with `effectiveFrom = today`. The plan for past days is built from the revision that was in effect then. That's why frequency changes and removals only affect the future, and the statistics for past days don't change.

**Daily status.** The first successful completion wins. A skip after completion doesn't downgrade the status. A completion after a skip turns the status into `completed`. Repeats are not saved.

**Statistics.** On launch and when the statistics open, every past day is reduced to one overall result in `dayStats`, and its exercise data is deleted. A saved result never changes. Blocks listed in `STATS_EXCLUDED_BLOCKS` (`src/config.ts`), currently Dutch, are not counted; a day with only such exercises has no plan. The Today screen still counts them.

**Timer.** It stores `remainingMs` and `runningSince`, and the remaining time is always computed from the timestamp (the interval only redraws the screen). While running, the state is saved every 0.5 s and when the page is hidden. On restart, a timer that was running comes back paused with the saved remainder. While the timer runs, the app asks the screen not to sleep (Wake Lock).

### PWA

`vite-plugin-pwa` (Workbox): precache of the shell, `program.json` uses NetworkFirst, `/audio/*` uses CacheFirst with Range support. Right after the program loads, all audio files are downloaded into the cache ahead of time. When a new version is out, a banner with an "Обновить" button appears, so a reload can't interrupt a workout.

### Backup

"Настройки → Экспорт в JSON" saves all stores (start date, day results, today's progress, sessions, program revisions). Import from such a file replaces the local data after confirmation.

## Issues in the source data

The texts are kept as they are; these are the things worth checking with the program's author:

1. **diction-02**, row for "И": `ИЭОУЫИ` and `ИУИЯЕЁ` break the scheme the other rows follow (a sliding window over the vowels without the leading letter). By that scheme it should be `ИЭОУЫЯ` and `ИУЫЯЕЁ`.
2. **diction-06**: `Параллелограмм` vs `паралеллограммил` (different spelling of the double letters in the same tongue twister).
3. **articulation-01**: the first time it says a smile "с зубами", the second time "без зубов". This may be intentional, but it's worth confirming.
4. **articulation-05**: "укалывай … по 3 раза" plus `repetitions: 15`; it's unclear whether the 15 counts single jabs or series.
5. **timbre-04**: "Аквалангистом" with a capital letter in the middle of a line.
6. Exercise numbering restarts at 1 in every block, so parity is computed within a block (as the spec requires).
