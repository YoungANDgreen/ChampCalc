/* Brady Reps: quarterback snaps on drives the offense has to have.
   The lens: the offense is tied or behind by up to two scores, so a score wins the game, takes the lead or gets back within one score.
   The bar: what an empty drive costs. For the spot where a drive starts (win probability and clock), how much of the team's chance to
   win is gone, on average, when the drive ends without points. A drive counts when that cost is at least what 95% of real
   fourth-quarter comeback chances carry. Every quarterback snap on a drive that counts is a rep.
   Shared by the site build (build/verse.js) and by build/brady-history.js, which estimates the tables from every completed season
   since 1999. Nothing in here looks at what happened on the snap. */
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
// ---- drives ----
const NEED = [-16, 0];                 // tied or behind by one or two scores
const DSIZE = 9 * 15;                  // win probability at the start of the drive x clock at the start of the drive
const dCell = (wp0, gsr, qtr) => wBin(wp0) * 15 + tBin(gsr, qtr);
const needs = sd => sd !== null && sd >= NEED[0] && sd <= NEED[1];
const scored = res => res === 'Touchdown' || res === 'Field goal';
// share of the team's chance to win that an empty drive takes away; mf is the average move in log-odds on drives without points
const costOf = (wp0, mf) => 1 - 1 / (1 + Math.exp(-(logit(clip(wp0, 0.01, 0.99)) + mf))) / wp0;
/* Feed every play of a season in order; get back one entry per drive, keyed game|side|drive (side 1 = home):
   where it started (the offense's win probability, clock, score), how it ended, and the offense's win probability
   when the next drive began (the final result if the game ended). */
function tracker() {
  const out = new Map(); let gid = null, home = null, fin = 0.5, cur = null, pend = null;
  const settle = (d, homeWp) => { d.wp1 = d.side ? homeWp : 1 - homeWp; };
  return {
    push(p) {
      if (p.game_id !== gid) { for (const d of [pend, cur]) if (d) settle(d, fin); pend = cur = null; gid = p.game_id; home = p.home_team; fin = p.home_score === null || p.away_score === null || p.home_score === p.away_score ? 0.5 : p.home_score > p.away_score ? 1 : 0; }
      if (!p.posteam || p.fixed_drive === null || p.fixed_drive === undefined) return;
      const side = p.posteam === home ? 1 : 0;
      if (cur && cur.drive === p.fixed_drive && cur.side === side) return;
      if (cur) { if (pend) settle(pend, fin); pend = cur; cur = null; }           // the drive is over; it settles when the next one has a win probability
      if (p.home_wp === null || p.home_wp === undefined) return;
      if (pend) { settle(pend, p.home_wp); pend = null; }
      cur = { game: gid, side, drive: p.fixed_drive, wp0: side ? p.home_wp : 1 - p.home_wp, gsr: p.game_seconds_remaining, qtr: p.qtr, sd: p.score_differential, res: p.fixed_drive_result || '', wp1: null };
      out.set(gid + '|' + side + '|' + p.fixed_drive, cur);
    },
    end() { for (const d of [pend, cur]) if (d) settle(d, fin); pend = cur = null; return out; }
  };
}
// ---- what is kept for each quarterback: two blocks (before the 4th quarter, then the 4th quarter and overtime) and three bands by cost ----
const BLOCK = 14;   // reps, won, expected, EPA, WPA, completions, attempts, passing yards, passing TD, interceptions, sacks, rushing yards, rushing TD, fumbles lost
const tally = (b, o, p, ok, e) => { b[o]++; b[o + 1] += ok; b[o + 2] += e; b[o + 3] += p.epa; b[o + 4] += p.wpa;
  const thrown = p.complete_pass === 1 || p.incomplete_pass === 1 || p.interception === 1;
  if (p.complete_pass === 1) { b[o + 5]++; b[o + 7] += p.passing_yards || 0; } if (thrown) b[o + 6]++;
  b[o + 8] += p.pass_touchdown === 1 ? 1 : 0; b[o + 9] += p.interception === 1 ? 1 : 0; b[o + 10] += p.sack === 1 ? 1 : 0;
  if (!thrown && p.sack !== 1 && p.rushing_yards !== null && p.rushing_yards !== undefined) { b[o + 11] += p.rushing_yards; b[o + 12] += p.rush_touchdown === 1 ? 1 : 0; }
  b[o + 13] += p.fumble_lost === 1 ? 1 : 0; };
const bandOf = cost => cost < 0.3 ? 0 : cost < 0.5 ? 1 : 2;
const ROW = 2 * BLOCK + 9, r1 = x => Math.round(x * 10) / 10;
// stored rounding: expected and EPA to a tenth, WPA to a hundredth, counts as they are
const round = b => b.map((v, i) => i === 4 || i === BLOCK + 4 ? Math.round(v * 100) / 100 : i === 2 || i === 3 || i === BLOCK + 2 || i === BLOCK + 3 || (i >= 2 * BLOCK && (i - 2 * BLOCK) % 3 === 2) ? r1(v) : v);
module.exports = { LIVE, DIMS, SIZE, TLAB, clip, logit, wBin, tBin, dBin, fBin, isLive, cellOf, parentOf, swing, gradable, NEED, DSIZE, dCell, needs, scored, costOf, tracker, BLOCK, ROW, tally, bandOf, round };
