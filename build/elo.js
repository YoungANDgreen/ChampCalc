/* Team ratings in the FiveThirtyEight style, used for opponent strength and for what a team was expected to win.
   History (1950 on) comes from the FiveThirtyEight NFL Elo file that nfelo keeps current; the season in progress is carried
   forward here with the same published rule so the build needs nothing but the scores. */
const HFA = 48, K = 20, MEAN = 1505;
const prob = (rh, ra, neutral) => 1 / (1 + Math.pow(10, -(rh - ra + (neutral ? 0 : HFA)) / 400));
// start: ratings at the end of last season. games: [{ id, home, away, hs, as, neutral }] in the order they were played (unplayed last).
// Returns the ratings and home win probability before each game, and the ratings now.
function run(start, games) {
  const r = {}; for (const t in start) r[t] = start[t] * 2 / 3 + MEAN / 3; const pre = {};
  for (const g of games) {
    const rh = r[g.home] === undefined ? MEAN : r[g.home], ra = r[g.away] === undefined ? MEAN : r[g.away], ph = prob(rh, ra, g.neutral); pre[g.id] = [rh, ra, ph];
    if (g.hs === null || g.as === null || g.hs === undefined) continue;
    const pd = g.hs - g.as, res = pd > 0 ? 1 : pd < 0 ? 0 : 0.5, edge = (rh - ra + (g.neutral ? 0 : HFA)) * (pd >= 0 ? 1 : -1), shift = K * Math.log(Math.abs(pd) + 1) * 2.2 / (edge * 0.001 + 2.2) * (res - ph);
    r[g.home] = rh + shift; r[g.away] = ra - shift;
  }
  return { pre, now: r };
}
// win probability a point spread implies (positive = favored by that many); the margin of an NFL game has a standard deviation near 13.5
const fromSpread = s => { const z = s / 13.5 / Math.SQRT2, t = 1 / (1 + 0.3275911 * Math.abs(z)), e = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z); return 0.5 * (1 + (z >= 0 ? e : -e)); };
module.exports = { HFA, K, MEAN, prob, run, fromSpread };
