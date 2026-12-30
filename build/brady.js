/* Brady Drives, and the hinge snaps inside them.
   A must-have drive: the offense is tied or behind by up to two scores, the game is in doubt, and an empty drive would cost
   at least what 95% of real fourth-quarter comeback chances cost (the share of the team's chance to win that is gone, on
   average, when a drive from that win probability and clock ends without points). The drive is the rep: it is won when it
   ends in points, and it belongs to the quarterback who took the most snaps on it.
   A hinge snap: a quarterback snap on a must-have drive with at least as much of the team's remaining chance to win riding
   on that one play as 95% of third and fourth downs on fourth-quarter comeback drives carry. What rides on a snap is the gap
   between the win probability after winning it and after losing it, as a share of the win probability before it.
   Shared by the site build (build/verse.js) and by build/brady-history.js, which estimates the tables from every completed
   season since 1999. Nothing that decides what counts looks at what happened on the play. */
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
// No touchdown costs the team that scored it win probability. The model's number for first and goal at the one sits a
// shade above its own number for the kickoff that follows the score, so about 7 touchdowns in 100 come out of it as a small
// loss (2,372 of 34,785 since 1999, the worst 10.8 points). Wherever a play is read, those are set to no movement.
// scored: 1 the team with the ball, -1 the defense, 0 no touchdown. The model's own number is kept in wpa0.
const scoredBy = (touchdown, tdTeam, posteam, defteam) => touchdown !== 1 || !tdTeam || tdTeam === 'NA' ? 0 : tdTeam === posteam ? 1 : tdTeam === defteam ? -1 : 0;
const tdFloor = (p, scored) => { if (scored && p.wpa !== null && p.wpa !== undefined && ((scored > 0 && p.wpa < 0) || (scored < 0 && p.wpa > 0))) { p.wpa0 = p.wpa; p.wpa = 0; } return p; };
/* Turnovers that are not the quarterback's.
   The play-by-play names who gave the ball away: an interception belongs to the passer, a lost fumble to the first player
   who fumbled. When that player is not the quarterback (a receiver stripped after the catch, a back who fumbles a handoff),
   the turnover is left out of the quarterback's record: the play is out of his WPA, his EPA, his hinge snaps and his grades,
   and a must-have drive that ended on it is out of his drive record, neither won nor lost. There is no corrected WPA for
   such a play, so it is omitted, never re-scored. Team numbers and the numbers of the player who lost the ball keep it.
   Whether an interception or a quarterback's own fumble was really his fault is not in the play-by-play. That is a call
   from film: build/film-grades.csv can overrule the play-by-play on any turnover, either way (not_his or his). */
// film(dir): the owner's film file. grades: the read grade and note for a snap. marks: whose turnover a play was.
const film = dir => { const grades = {}, marks = new Map(), f = require('path').join(dir, 'film-grades.csv'), fs = require('fs'); if (!fs.existsSync(f)) return { grades, marks };
  for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) { if (!line.trim() || line[0] === '#') continue; const m = line.match(/^([^,]+),([^,]+),\s*(\d{0,3})\s*,\s*(not_his|his|)\s*(?:,(.*))?$/); if (!m || m[1].trim() === 'game_id') continue;
    const k = m[1].trim() + '|' + m[2].trim(), note = (m[5] || '').replace(/^"|"$/g, '').trim(); if (m[3] !== '') grades[k] = { g: Math.max(0, Math.min(100, +m[3])), n: note }; if (m[4]) marks.set(k, m[4]); }
  return { grades, marks }; };
// turnover(p, get, marks): call where a play is read, with the raw play-by-play row. Sets, when the offense gave the ball away:
//   p.to      who did it: a player id, or '?' when the play-by-play names nobody
//   p.toName  his name, p.toKind 'interception' or 'fumble', p.toMark the film call if there is one
//   p.nq      1 when the turnover is not the passer's (on a dropback) or the runner's (on a run): on a quarterback's play, not his
const turnover = (p, get, marks) => { const v = k => { const x = get(k); return x === undefined || x === null || x === 'NA' ? '' : String(x); };
  const passer = v('passer_id') || v('passer_player_id'), runner = v('rusher_id') || v('rusher_player_id');
  if (+v('interception') === 1) { p.to = passer || '?'; p.toName = v('passer_player_name') || v('passer'); p.toKind = 'interception'; }
  else if (+v('fumble_lost') === 1 && v('fumbled_1_team') && v('fumbled_1_team') === v('posteam')) { p.to = v('fumbled_1_player_id') || '?'; p.toName = v('fumbled_1_player_name'); p.toKind = 'fumble'; }
  else return p;
  const qb = +v('qb_dropback') === 1 ? passer : runner, m = marks ? marks.get(v('game_id') + '|' + v('play_id')) : undefined; if (m) p.toMark = m;
  p.nq = (m ? m === 'not_his' : p.to !== '?' && !!qb && p.to !== qb) ? 1 : 0; return p; };
// a must-have drive that ended on a turnover its quarterback did not commit is left out of his drive record
const endedByOther = (d, pid) => !!d && !!d.to && (d.res === 'Turnover' || d.res === 'Opp touchdown') && (d.to.mark ? d.to.mark === 'not_his' : d.to.by !== '?' && d.to.by !== pid);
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
   where it started (the offense's win probability, clock, score, and yardline of the first snap), how it ended, the offense's win probability
   when the next drive began (the final result if the game ended), and the last turnover by the offense on it (to), if any. */
function tracker() {
  const out = new Map(); let gid = null, home = null, fin = 0.5, cur = null, pend = null;
  const settle = (d, homeWp) => { d.wp1 = d.side ? homeWp : 1 - homeWp; };
  // the last time the offense gave the ball away on the drive: who, how, and the film call on that play if there is one
  const note = (d, p) => { if (p.to) d.to = { by: p.to, name: p.toName || '', kind: p.toKind, mark: p.toMark || '', play: p.play_id }; };
  return {
    push(p) {
      if (p.game_id !== gid) { for (const d of [pend, cur]) if (d) settle(d, fin); pend = cur = null; gid = p.game_id; home = p.home_team; fin = p.home_score === null || p.away_score === null || p.home_score === p.away_score ? 0.5 : p.home_score > p.away_score ? 1 : 0; }
      if (!p.posteam || p.fixed_drive === null || p.fixed_drive === undefined) return;
      const side = p.posteam === home ? 1 : 0;
      if (cur && cur.drive === p.fixed_drive && cur.side === side) { if (cur.yl === null && p.down >= 1 && p.yardline_100 !== null && p.yardline_100 !== undefined) cur.yl = p.yardline_100; note(cur, p); return; }
      if (cur) { if (pend) settle(pend, fin); pend = cur; cur = null; }           // the drive is over; it settles when the next one has a win probability
      if (p.home_wp === null || p.home_wp === undefined) return;
      if (pend) { settle(pend, p.home_wp); pend = null; }
      cur = { game: gid, side, drive: p.fixed_drive, wp0: side ? p.home_wp : 1 - p.home_wp, gsr: p.game_seconds_remaining, qtr: p.qtr, sd: p.score_differential, res: p.fixed_drive_result || '', wp1: null, yl: p.down >= 1 && p.yardline_100 !== null && p.yardline_100 !== undefined ? p.yardline_100 : null };
      out.set(gid + '|' + side + '|' + p.fixed_drive, cur); note(cur, p);
    },
    end() { for (const d of [pend, cur]) if (d) settle(d, fin); pend = cur = null; return out; }
  };
}
// ---- drives as reps ----
const mustHave = (d, bar) => !!d && d.cost !== undefined && d.cost >= bar && needs(d.sd) && isLive(d.wp0);
// what a must-have drive is expected to do, by where its first snap was and how much clock was left: before the 4th quarter,
// the 4th quarter with more than 5:00 left, the last 5:00 and overtime
const DEXP = 15, sCell = d => fBin(d.yl === null || d.yl === undefined ? 75 : d.yl) * 3 + (d.qtr >= 5 || (d.qtr === 4 && d.gsr <= 300) ? 2 : d.qtr === 4 ? 1 : 0);
// the quarterback a drive belongs to: the one with the most snaps on it
const credit = by => { let best = null; for (const k in by) if (best === null || by[k] > by[best]) best = k; return best; };
// ---- snaps ----
// what rides on a snap: win probability after winning it minus after losing it (up and dn are the average moves in log-odds)
const stake = (wp, up, dn) => { const l = logit(clip(wp, 0.01, 0.99)), ws = 1 / (1 + Math.exp(-(l + up))), wf = 1 / (1 + Math.exp(-(l + dn))); return { gap: ws - wf, share: (ws - wf) / wp }; };
// ---- what is kept for each quarterback season: the drive record, then one block for hinge snaps and one for every snap on a must-have drive ----
const BLOCK = 14;   // reps, won, expected, EPA, WPA, completions, attempts, passing yards, passing TD, interceptions, sacks, rushing yards, rushing TD, fumbles lost
const tally = (b, o, p, ok, e) => { b[o]++; b[o + 1] += ok; b[o + 2] += e; b[o + 3] += p.epa; b[o + 4] += p.wpa;
  const thrown = p.complete_pass === 1 || p.incomplete_pass === 1 || p.interception === 1;
  if (p.complete_pass === 1) { b[o + 5]++; b[o + 7] += p.passing_yards || 0; } if (thrown) b[o + 6]++;
  b[o + 8] += p.pass_touchdown === 1 ? 1 : 0; b[o + 9] += p.interception === 1 ? 1 : 0; b[o + 10] += p.sack === 1 ? 1 : 0;
  if (!thrown && p.sack !== 1 && p.rushing_yards !== null && p.rushing_yards !== undefined) { b[o + 11] += p.rushing_yards; b[o + 12] += p.rush_touchdown === 1 ? 1 : 0; }
  b[o + 13] += p.fumble_lost === 1 && p.toKind === 'fumble' ? 1 : 0; };   // a fumble his offense lost; plays where a teammate lost it never reach a tally
const DR = 4, ROW = DR + 2 * BLOCK, r1 = x => Math.round(x * 10) / 10;   // drives, drives ending in points, expected, touchdowns; then the two blocks
// stored rounding: expected and EPA to a tenth, WPA to a hundredth, counts as they are
const round = b => b.map((v, i) => { if (i < DR) return i === 2 ? r1(v) : v; const j = (i - DR) % BLOCK; return j === 4 ? Math.round(v * 100) / 100 : j === 2 || j === 3 ? r1(v) : v; });
module.exports = { LIVE, DIMS, SIZE, TLAB, clip, logit, wBin, tBin, dBin, fBin, isLive, cellOf, parentOf, swing, scoredBy, tdFloor, film, turnover, endedByOther, gradable, NEED, DSIZE, dCell, needs, scored, costOf, tracker, mustHave, DEXP, sCell, credit, stake, BLOCK, DR, ROW, tally, round };
