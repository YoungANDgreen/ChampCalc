/* Brady Reps: decide, before the snap and from the situation alone, whether a quarterback play is high-leverage.
   Leverage is measured in odds of winning, not points of win probability, so a must-have third down while trailing
   by two scores counts for what it is and a snap in a decided game counts for nothing.
   Shared by the site build (build/verse.js) and by build/brady-history.js, which estimates the table from every
   season since 1999. Nothing in here looks at what happened on the play. */
const LIVE = [0.05, 0.95];             // both teams hold at least a 1-in-20 chance
const DIMS = [9, 15, 4, 4, 5];         // win probability, clock, down, distance, field position
const SIZE = DIMS.reduce((a, b) => a * b, 1);
const clip = (x, a, b) => x < a ? a : x > b ? b : x, logit = p => Math.log(p / (1 - p));
const wBin = wp => Math.min(8, Math.max(0, Math.floor((wp - 0.05) / 0.1 + 1e-9)));
// clock: quarters 1 and 3 in halves, the second quarter split at 7:30 and the two-minute warning, the fourth in seven steps, overtime on its own
const tBin = (gsr, qtr) => qtr >= 5 ? 14 : gsr > 3150 ? 0 : gsr > 2700 ? 1 : gsr > 2250 ? 2 : gsr > 1920 ? 3 : gsr > 1800 ? 4 : gsr > 1350 ? 5 : gsr > 900 ? 6 : gsr > 600 ? 7 : gsr > 420 ? 8 : gsr > 300 ? 9 : gsr > 180 ? 10 : gsr > 120 ? 11 : gsr > 60 ? 12 : 13;
const dBin = y => y <= 2 ? 0 : y <= 6 ? 1 : y <= 10 ? 2 : 3;
const fBin = y => y >= 80 ? 0 : y >= 60 ? 1 : y >= 40 ? 2 : y > 20 ? 3 : 4;
const TLAB = ['Q1 15:00-7:30', 'Q1 7:30-0:00', 'Q2 15:00-7:30', 'Q2 7:30-2:00', 'Q2 last 2:00', 'Q3 15:00-7:30', 'Q3 7:30-0:00', 'Q4 15:00-10:00', 'Q4 10:00-7:00', 'Q4 7:00-5:00', 'Q4 5:00-3:00', 'Q4 3:00-2:00', 'Q4 2:00-1:00', 'Q4 last 1:00', 'Overtime'];
const isLive = wp => wp !== null && wp !== undefined && wp >= LIVE[0] && wp <= LIVE[1];
const cellOf = (wp, gsr, qtr, down, togo, yl) => (((wBin(wp) * 15 + tBin(gsr, qtr)) * 4 + (down - 1)) * 4 + dBin(togo)) * 5 + fBin(yl);
const parentOf = c => Math.floor(c / 20);     // win probability x clock x down
// how far the play moved the odds of winning, in log-odds, from the offense's side
const swing = (wp, wpa) => logit(clip(wp + wpa, 0.01, 0.99)) - logit(clip(wp, 0.01, 0.99));
// a snap that can be graded as the quarterback's: a real down, not wiped out by a penalty, not a kneel, spike or two-point try
const gradable = p => p.down >= 1 && p.down <= 4 && p.play_type !== 'no_play' && p.qb_kneel !== 1 && p.qb_spike !== 1 && p.two_point_attempt !== 1 && p.wp !== null && p.wpa !== null && p.epa !== null && p.yardline_100 !== null && p.game_seconds_remaining !== null && p.ydstogo !== null;
module.exports = { LIVE, DIMS, SIZE, TLAB, clip, logit, wBin, tBin, dBin, fBin, isLive, cellOf, parentOf, swing, gradable };
