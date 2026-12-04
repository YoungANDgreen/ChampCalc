# ChampCalc

Every mathematically possible path to every FBS conference championship game, College Football Playoff odds, and NFL playoff seeding with the league's full tiebreakers. Live at https://champcalc.vercel.app.

## How it works

- `build/build.js` runs on Vercel at deploy time. It pulls results, schedules, FPI ratings, CFP rankings, colors and logos from ESPN's public API, then writes the static site to `public/`.
- `site/engine.js` is the tiebreak engine. `RULES` encodes each conference's published procedure (steps, order, and how multi-team ties restart). Steps that rely on non-public data (SportSource ratings, computer composites, future CFP rankings) are estimated with ESPN FPI and the current CFP ranking, and flagged in the UI. The build and the browser's scenario builder share it.
- Conferences with 22 or fewer conference games left are enumerated exactly. Larger ones are simulated until the field narrows.
- The CFP tab simulates every remaining game and conference title game, ranks teams with a committee model refit to the latest CFP ranking, and fills the 12-team bracket under the 2026 rules.
- `.github/workflows/rebuild.yml` pushes a timestamp commit on a schedule so Vercel rebuilds with fresh data.

- `build/nfl.js` and `site/nfl.js` do the same for the NFL: every remaining game is simulated, then division winners, seeds 1 to 7 and wild cards are set with the NFL tiebreakers through strength of schedule.

## Local test

`MOCK=1 node build/build.js` builds with a fake offline fixture (`build/mock.js`), then serve `public/`.
