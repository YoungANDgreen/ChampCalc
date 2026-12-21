# ChampCalc

NFL Verse (weekly storylines, EPA and WPA stats, team pages, record books, matchup previews and shareable graphics), NFL playoff seeding with the league's full tiebreakers, College Football Playoff odds, and every mathematically possible path to every FBS conference championship game. Live at https://champcalc.vercel.app.

## How it works

- `build/build.js` runs on Vercel at deploy time. It pulls results, schedules, FPI ratings, CFP rankings, colors and logos from ESPN's public API, then writes the static site to `public/`.
- `site/engine.js` is the tiebreak engine. `RULES` encodes each conference's published procedure (steps, order, and how multi-team ties restart). Steps that rely on non-public data (SportSource ratings, computer composites, future CFP rankings) are estimated with ESPN FPI and the current CFP ranking, and flagged in the UI. The build and the browser's scenario builder share it.
- Conferences with 22 or fewer conference games left are enumerated exactly. Larger ones are simulated until the field narrows.
- The CFP tab simulates every remaining game and conference title game, ranks teams with a committee model refit to the latest CFP ranking, and fills the 12-team bracket under the 2026 rules.
- `.github/workflows/rebuild.yml` pushes a timestamp commit on a schedule so Vercel rebuilds with fresh data.

- `build/nfl.js` and `site/nfl.js` do the same for the NFL: every remaining game is simulated, then division winners, seeds 1 to 7 and wild cards are set with the NFL tiebreakers through strength of schedule.

- `build/verse.js` builds the NFL Verse from [nflverse](https://github.com/nflverse/nflverse-data) release files: this season's play-by-play (EPA, WPA, win probability, success, CPOE) and weekly player stats, plus weekly player stats back to 1999 for the record books. It writes `verse.json` (team and player metrics, storylines, league records), `verse-weeks.json` (per-week building blocks so the browser can recompute any window of weeks), `verse-wk<N>.json` (game cards with win probability series) and `verse-<TEAM>.json` (game log, biggest plays, franchise records).
  - Storylines are rule-based detectors, scored and ranked per week: the most a defense has allowed all season, league season highs, franchise history, a good quarterback held to his low, comebacks, the WPA leader, production with the game already decided, the biggest single play, streaks, best offensive and defensive days, four-week trends and one-score records. Several angles on one player-game are merged into one card.
  - "Clutch" means the fourth quarter or overtime with the score within eight points. "Decided" means the team with the ball had a win probability above 95% or below 5%.
  - If nflverse cannot be reached the build skips the Verse and the rest of the site still ships.
- **Brady Reps** (`build/brady.js`, `build/brady-history.js`, `build/history/`). A Brady Rep is a live quarterback snap where succeeding instead of failing has at least doubled the offense's odds of winning.
  - *Live*: both teams hold at least a 5% win probability before the snap.
  - *Stakes*: for each situation (win probability, clock, down, distance, field position: 10,800 cells) the table holds exp(mean log-odds change after a success minus mean log-odds change after a failure), from every quarterback play since 1999, shrunk toward coarser cells where a cell is thin. Success is EPA above zero. 2x is the 95th percentile of live snaps.
  - *Grade*: reps won against the share won from the same cells, scaled by each season's league-wide rate so eras are comparable.
  - `node build/brady-history.js` rebuilds `build/history/leverage.json` (the table) and `build/history/brady.json` (quarterback seasons, best games, and the audit shown on the site) from completed seasons. `EXPLORE=1` prints the evidence behind the cutoff instead of writing. The `Brady Reps history` workflow runs it when the method changes and each July.
  - The site build grades the current season against the committed table, so history does not move during a season.
- `site/verse.js` is the Verse front end, including the canvas graphics (4:5, 16:9, 1:1 and 9:16 PNG) and the story text in four formats.

## Local test

`MOCK=1 node build/build.js` builds with a fake offline fixture (`build/mock.js` and the mock generators inside `build/nfl.js` and `build/verse.js`), then serve `public/`.

`node build/peek.js [week]` prints the Verse storylines and leaderboards from the last build as text.

`node test/smoke.js` opens every section at phone width in headless Chromium and reports page errors, sideways overflow, broken images and whether graphics export. It needs `npm i --no-save playwright && npx playwright install chromium`.
