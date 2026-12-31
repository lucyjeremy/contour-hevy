# Contour for Hevy

A contour map of your strength. For each lift, Contour draws the most weight you have moved at every rep count and colours it by when you got there, so you can see which side of a lift is still growing and which has stalled.

![Bench press map with sample data](docs/contour-map.png)

A personal-record list tells you your best set of five. It doesn't show that your fives rose 15 kg while your eights haven't moved since June. On this map that is visible at a glance: fresh records form a rim of strong colour along the edge, and a side with no rim has stalled.

Entry for Hevy Labs, Best Data Visualization. Contour is an independent companion app. Hevy doesn't make, run or endorse it.

## What you can do with it

- Read one lift in detail: records, recent form, and the sets behind them, by pointer, touch or arrow keys, or as a table.
- Drag the date, or press Play history, to watch every map grow.
- Scan all your lifts side by side and sort by the longest without a record.
- Save a map as an image. It is drawn in your browser.
- Look around without an account. The first screen is a working map with sample data.

## How the numbers work

| On the map | What it is |
| --- | --- |
| Edge | The heaviest set logged for that many reps or more. No formula. Warm-ups are left out. |
| Colour | How long ago that record was set. |
| Orange line | The same edge, using only the last 8 weeks. |
| Open circles | An estimate: Epley formula on your best recent set, less 5%, within 4 reps of that set, never singles or doubles. |

One mistyped set would redraw a map built on records, so a session more than 30% beyond every other one is held back and shown to you with a button to put it back. Assisted lifts are left out, because there a bigger number means an easier set. Kilograms or pounds is worked out from the plates you use, so Contour doesn't need permission to read your profile.

The rules are in [`src/lib/frontier.ts`](src/lib/frontier.ts), [`src/lib/quality.ts`](src/lib/quality.ts) and [`src/lib/notes.ts`](src/lib/notes.ts), with tests in [`src/lib/core.test.ts`](src/lib/core.test.ts).

## Hevy data

- **Scopes:** `read-workout` and `read-exercise`. Contour can't change anything in Hevy.
- **Storage:** no database. Tokens sit in an encrypted, http-only cookie. Workouts are stored in the lifter's own browser.
- **Trimmed on the server:** notes, descriptions and media are dropped before anything is sent to the browser.
- **Sync:** the first load reads every page. After that only `/v1/workouts/events` is read. If Hevy's rate limit is hit, the load resumes from where it stopped.
- **Disconnecting:** removes the cookie and all stored workouts. If access is ended from Hevy's side, the stored workouts are deleted the next time Contour opens.

## Run it

Needs Node 22.13 or later.

```bash
npm install
cp .env.example .env.local
npm run dev
```

The sample map works with no settings. To connect accounts, create an OAuth app at [developers.hevy.com/apps](https://developers.hevy.com/apps) and fill in `.env.local`.

To work on the connected parts without an OAuth app, run the stand-in for Hevy and point `HEVY_WEB_URL` and `HEVY_API_URL` at it:

```bash
node scripts/mock-hevy.mjs
```

```bash
npm test
```

Built with Next.js and hand-drawn SVG, with no charting library.
