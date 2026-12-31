# Contour for Hevy

A contour map of your strength. For each lift, Contour draws the most weight you have moved at every rep count and colours it by when you got there.

**Try it: [contour-hevy.vercel.app](https://contour-hevy.vercel.app)**. It opens on a sample, no account needed.

![Squat map with sample data: orange at 9 to 13 reps, faded green at 2 to 8](docs/contour-map.png)

A record list tells you your best set of five. It doesn't show that your sets of ten are up 20 kg while you haven't gone under seven reps in two months. On this map you see it: orange is new in the last 3 months, older ground fades, and the bars underneath show where you've been training.

Entry for Hevy Labs, Best Data Visualization. Contour is an independent companion app. Hevy doesn't make, run or endorse it.

## What you can do with it

- Read the finding for a lift in one sentence, then check it against the map.
- Touch, point at or arrow through any rep count to see its record, date and recent sets. Everything is also in a table.
- Press Play history to watch the map grow from your first workout.
- See all your lifts side by side, grouped by which end of the rep range is still growing.
- Save or share a map as an image with its finding. It is drawn in your browser.
- Look around without an account. The first screen is a working map with sample data.

## Every line is something you lifted

| On the map | What it is |
| --- | --- |
| Edge | The heaviest set logged for that many reps or more. |
| Colour | How long ago that record was set. Orange is under 3 months. |
| Dashed line | The same edge, using only the last 8 weeks, where it is below the record. |
| Bars | Working sets at each rep count in the last 8 weeks. |

There is no score and no estimated one-rep max on the map. Warm-ups are left out.

**The sentence can't disagree with the picture.** It is read off the same record line, one rep count at a time. The tests write sentences for 300 randomly generated training histories on up to six dates each, read the rep counts, weights and dates back out of them, and compare those with the raw sets.

**"No new record" is split in two.** Either you trained that rep range without beating it, or you haven't gone there in 8 weeks. Contour says which.

**Typos don't redraw your history.** A record line only goes up, so one mistyped set would spoil it. Once a lift has 7 workouts, a session more than 30% and 10 kg beyond every other one is held back and shown to you with a button to put it back. Sets of different lengths are compared with an estimate that is used only for this check.

**What's left out:** assisted lifts, where a bigger number means an easier set, along with timed, distance and unweighted bodyweight work. The map shows the rep counts that are part of your training. Rarer ones are in the table or counted in the last column.

The rules are in [`src/lib/frontier.ts`](src/lib/frontier.ts), [`src/lib/finding.ts`](src/lib/finding.ts) and [`src/lib/quality.ts`](src/lib/quality.ts), with tests in [`src/lib/core.test.ts`](src/lib/core.test.ts).

## Hevy data

- **Scopes:** `read-workout` and `read-exercise`. Contour can't change anything in Hevy. Kilograms or pounds is worked out from the plates you use, so it doesn't ask to read your profile.
- **Storage:** no database. Tokens sit in an encrypted, http-only cookie. Workouts are stored in the lifter's own browser.
- **Trimmed on the server:** notes, descriptions and media are dropped before anything is sent to the browser.
- **Sync:** the first load reads every page and can resume if it is interrupted. After that Contour reads `/v1/workouts/events`, plus the exercise list when something changed.
- **Disconnecting:** removes the cookie and all stored workouts. If access is ended from Hevy's side, or the cookie runs out, the stored workouts are deleted the next time Contour opens.

## Run it

Needs Node 22.13 or later.

```bash
npm install
cp .env.example .env.local
npm run dev
```

The sample map works with no settings. To connect accounts, create an OAuth app at [developers.hevy.com/apps](https://developers.hevy.com/apps) with the redirect URI `http://localhost:3000/api/auth/callback`, and put its client ID and secret in `.env.local`. On Vercel, set the same two values as environment variables and register the production address.

To work on the connected parts without an OAuth app, run the stand-in for Hevy and point `HEVY_WEB_URL` and `HEVY_API_URL` at it:

```bash
node scripts/mock-hevy.mjs
```

```bash
npm test
```

Built with Next.js and hand-drawn SVG, with no charting library.
