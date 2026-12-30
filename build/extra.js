/* What the Verse adds on top of the play-by-play: team ratings and schedule strength, closing betting lines,
   opponent-adjusted quarterback numbers, play charting, tracking numbers, missing players and film cues.
   Every loader returns null when its file is not there, and the site hides what is missing. */
const zlib = require('zlib'), E = require('./elo.js');
const r1 = x => Math.round(x * 10) / 10, r3 = x => Math.round(x * 1000) / 1000;

// ---- film cues: where to find a snap on the game film ----
const DOWN = ['', '1st', '2nd', '3rd', '4th'];
const clock = (qtr, gsr) => { const s = qtr >= 5 ? gsr : gsr - (4 - qtr) * 900; return (qtr >= 5 ? 'OT ' : 'Q' + qtr + ' ') + Math.floor(s / 60) + ':' + String(Math.round(s % 60)).padStart(2, '0'); };
const spot = y => y === null || y === undefined ? '' : y === 50 ? 'midfield' : y > 50 ? 'own ' + (100 - y) : 'opp ' + y;
const cue = (p, tail) => [clock(p.qtr, p.game_seconds_remaining), p.down ? DOWN[p.down] + ' & ' + p.ydstogo : '', spot(p.yardline_100), tail].filter(Boolean).join(' · ');

// ---- the schedule, with results and closing lines (nflverse games file) ----
async function schedule(season, h) {
  const b = await h.getBuf(`${h.REL}/schedules/games.csv`); if (!b) return null; const out = [];
  h.csv(b.toString('utf8'), get => { if (+get('season') !== season) return; const n = k => { const v = get(k); return v === undefined || v === '' || v === 'NA' ? null : +v; };
    out.push({ id: get('game_id'), type: get('game_type'), w: +get('week'), day: get('gameday') + ' ' + get('gametime'), home: h.A(get('home_team')), away: h.A(get('away_team')), hs: n('home_score'), as: n('away_score'), neutral: get('location') === 'Neutral', sp: n('spread_line'), tot: n('total_line'), hml: n('home_moneyline'), aml: n('away_moneyline') }); });
  return out.length ? out : null;
}

// ---- ratings, schedule strength, wins over expectation and records against the line ----
// start: team ratings at the end of last season. A spread is from the home side: +3.5 means the home team was favored by 3.5.
function power(sched, start) {
  const ORDER = { REG: 0, WC: 1, DIV: 2, CON: 3, SB: 4 };
  const all = sched.slice().sort((a, b) => (a.hs === null) - (b.hs === null) || ORDER[a.type] - ORDER[b.type] || a.w - b.w || (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  const R = E.run(start, all), T = {}, log = {}, ups = [], lined = [], next = [];
  const team = t => T[t] || (T[t] = { w: 0, l: 0, t: 0, xw: 0, xl: 0, opp: [], left: [], ats: [0, 0, 0], ou: [0, 0, 0], fav: [0, 0, 0], dog: [0, 0, 0], seq: [] });
  const nextWeek = Math.min.apply(null, all.filter(g => g.type === 'REG' && g.hs === null).map(g => g.w));
  for (const g of all) {
    if (g.type !== 'REG') continue; const pre = R.pre[g.id], H = team(g.home), V = team(g.away);
    if (g.hs === null) { H.left.push(g.away); V.left.push(g.home); H.xl += pre[2]; V.xl += 1 - pre[2]; if (g.w <= nextWeek + 1) next.push({ w: g.w, home: g.home, away: g.away, p: r3(pre[2]), sp: g.sp, tot: g.tot, n: g.neutral ? 1 : 0 }); continue; }
    const m = g.hs - g.as; H.opp.push(g.away); V.opp.push(g.home); H.xw += pre[2]; V.xw += 1 - pre[2];
    if (m > 0) { H.w++; V.l++; } else if (m < 0) { V.w++; H.l++; } else { H.t++; V.t++; }
    const c = g.sp === null ? null : m > g.sp ? 1 : m < g.sp ? -1 : 0;
    log[g.home + '|' + g.w] = { ln: g.sp === null ? null : -g.sp || 0, cov: c, xp: Math.round(100 * pre[2]) }; log[g.away + '|' + g.w] = { ln: g.sp, cov: c === null ? null : -c || 0, xp: Math.round(100 * (1 - pre[2])) };
    if (c !== null) { H.ats[c > 0 ? 0 : c < 0 ? 1 : 2]++; V.ats[c < 0 ? 0 : c > 0 ? 1 : 2]++; H.seq.push(c); V.seq.push(-c || 0);
      if (g.sp !== 0) { const hf = g.sp > 0, fav = hf ? H : V, dog = hf ? V : H, k = m === 0 ? 2 : (m > 0) === hf ? 0 : 1; fav.fav[k]++; dog.dog[k === 2 ? 2 : 1 - k]++; lined.push([Math.abs(g.sp), k]);
        if (k === 1) ups.push({ id: g.id, w: g.w, win: hf ? g.away : g.home, lose: hf ? g.home : g.away, by: Math.abs(g.sp), ml: hf ? g.aml : g.hml, ws: Math.max(g.hs, g.as), ls: Math.min(g.hs, g.as) }); } }
    if (g.tot !== null) { const s = g.hs + g.as, k = s > g.tot ? 0 : s < g.tot ? 1 : 2; H.ou[k]++; V.ou[k]++; }
  }
  const now = R.now, out = {}, avg = a => a.length ? a.reduce((s, t) => s + now[t], 0) / a.length : null, raw = {};
  for (const t in T) { const x = T[t]; let st = 0; for (let i = x.seq.length - 1; i >= 0; i--) { const c = x.seq[i]; if (!c || (st && (st > 0) !== (c > 0))) break; st += c; }
    const xw = r1(x.xw), sp = avg(x.opp), sr = avg(x.left); raw[t] = { elo: now[t], sosP: sp, sosR: sr, woe: x.w + x.t / 2 - x.xw };
    out[t] = { elo: Math.round(now[t]), w: x.w, l: x.l, t: x.t, xw, woe: r1(x.w + x.t / 2 - xw), sosP: sp === null ? null : Math.round(sp), sosR: sr === null ? null : Math.round(sr), nR: x.left.length, proj: r1(x.w + x.t / 2 + x.xl), ats: x.ats, ou: x.ou, fav: x.fav, dog: x.dog, cov: st, rk: {} }; }
  for (const k of ['elo', 'sosP', 'sosR', 'woe']) Object.keys(raw).filter(t => raw[t][k] !== null).sort((a, b) => raw[b][k] - raw[a][k]).forEach((t, i) => { out[t].rk[k] = i + 1; });   // rank 1: best rating, hardest schedule, most wins over expected
  const ts = Object.keys(out), n0 = next.filter(g => g.w === nextWeek).length; if (n0 >= 8) next.splice(0, next.length, ...next.filter(g => g.w === nextWeek));   // a nearly finished week brings the next one with it
  return { teams: out, log, next, lined, upsets: ups.sort((a, b) => b.by - a.by || b.w - a.w), avg: Math.round(ts.reduce((s, t) => s + now[t], 0) / (ts.length || 1)), hfa: E.HFA };
}

// ---- opponent-adjusted passing: each defense is measured by what it allowed every other quarterback ----
function oppAdjust(plays, qbs) {
  const D = {}, DQ = {}; let n = 0, e = 0;
  for (const p of plays) { if (p.qb_dropback !== 1 || !p.passer_id || p.epa === null || !p.defteam || p.nq === 1) continue;   // nq: a teammate's turnover, left out of the quarterback's numbers (brady.js)
    const d = D[p.defteam] || (D[p.defteam] = [0, 0]); d[0]++; d[1] += p.epa; const k = p.defteam + '|' + p.passer_id, x = DQ[k] || (DQ[k] = [0, 0]); x[0]++; x[1] += p.epa; n++; e += p.epa; }
  if (!n) return null; const lg = e / n, rows = [];
  for (const q of qbs) { let w = 0, s = 0, tot = 0; for (const t in D) { const x = DQ[t + '|' + q.id]; if (!x) continue; const on = D[t][0] - x[0]; w += x[0]; tot += x[1]; if (on >= 60) s += x[0] * ((D[t][1] - x[1]) / on - lg); }
    if (w < 1) continue; rows.push({ q, raw: tot / w, opp: s / w }); }
  rows.sort((a, b) => b.raw - a.raw).forEach((r, i) => { r.rawRk = i + 1; }); rows.sort((a, b) => (b.raw - b.opp) - (a.raw - a.opp)).forEach((r, i) => { r.adjRk = i + 1; });
  rows.slice().sort((a, b) => a.opp - b.opp).forEach((r, i) => { r.oppRk = i + 1; });   // 1: the hardest set of defenses
  // raw EPA per dropback, what his opponents allowed everyone else relative to the league (+ is softer), adjusted EPA per dropback, and the ranks
  for (const r of rows) r.q.adj = [r3(r.raw), r3(r.opp), r3(r3(r.raw) - r3(r.opp)), r.rawRk, r.adjRk, r.oppRk];
  return { lg: r3(lg), n: rows.length };
}

// ---- play charting (FTN Data via nflverse, 2022 on): one bit set per snap ----
const CHART = ['Play action', 'Blitzed', 'Out of the pocket', 'No huddle'];
async function charting(season, h) {
  const b = await h.getBuf(`${h.REL}/ftn_charting/ftn_charting_${season}.csv`); if (!b) return null; const M = new Map(); let week = 0;
  h.csv(b.toString('utf8'), get => { const f = k => get(k) === 'TRUE' ? 1 : 0; M.set(get('nflverse_game_id') + '|' + get('nflverse_play_id'), f('is_play_action') | ((+get('n_blitzers') || 0) > 0 ? 2 : 0) | (f('is_qb_out_of_pocket') << 2) | (f('is_no_huddle') << 3) | (f('is_drop') << 4) | (f('is_throw_away') << 5)); week = Math.max(week, +get('week') || 0); });
  return M.size ? { M, week } : null;
}
// per quarterback: charted reps, won, then reps and won for each of CHART, then drops by his receivers and throwaways.
// The charters' "interception-worthy" call is left out: it is a judgement about what might have happened, not a record of what did.
const CH_LEN = 2 + 2 * CHART.length + 2;
const chartTally = (a, bits, ok) => { a[0]++; a[1] += ok; for (let i = 0; i < CHART.length; i++) if (bits & (1 << i)) { a[2 + 2 * i]++; a[3 + 2 * i] += ok; } const o = 2 + 2 * CHART.length; if (bits & 16) a[o]++; if (bits & 32) a[o + 1]++; };

// ---- Next Gen Stats season lines for passers: time to throw, intended air yards, tight-window rate, air yards to the sticks ----
async function nextgen(season, h) {
  const gz = await h.getBuf(`${h.REL}/nextgen_stats/ngs_passing.csv.gz`); if (!gz) return null; const out = {};
  h.csv(zlib.gunzipSync(gz).toString('utf8'), get => { if (+get('season') !== season || get('season_type') !== 'REG' || get('week') !== '0') return; const f = k => { const v = +get(k); return get(k) !== '' && get(k) !== 'NA' && isFinite(v) ? Math.round(v * 100) / 100 : null; };
    out[get('player_gsis_id')] = [f('avg_time_to_throw'), f('avg_intended_air_yards'), f('aggressiveness'), f('avg_air_yards_to_sticks')]; });
  return Object.keys(out).length ? out : null;
}

// ---- who was missing: a team's main quarterback, top two rushers and top three receivers (per game, to date) who were inactive or on reserve that week ----
async function missing(season, box, h) {
  const b = await h.getBuf(`${h.REL}/weekly_rosters/roster_weekly_${season}.csv`); if (!b) return null; const st = {};
  h.csv(b.toString('utf8'), get => { if (get('game_type') !== 'REG') return; const s = get('status'); if (s === 'INA' || s === 'RES') st[get('gsis_id') + '|' + h.A(get('team')) + '|' + get('week')] = s === 'INA' ? 'inactive' : 'on reserve'; });
  const by = {}; for (const r of box) (by[r.team] = by[r.team] || []).push(r); const out = {};
  for (const t in by) { const weeks = Array.from(new Set(by[t].map(r => r.week))).sort((a, b) => a - b);
    for (const w of weeks) { const tot = {}; for (const r of by[t]) { if (r.week >= w) continue; const x = tot[r.player_id] || (tot[r.player_id] = { id: r.player_id, name: r.player_display_name, g: 0, att: 0, ru: 0, re: 0 }); x.g++; x.att += r.attempts; x.ru += r.rushing_yards; x.re += r.receiving_yards; }
      // leaders per game played, so a player stays on the list for as long as he is out
      const all = Object.values(tot).filter(x => x.g >= 3), top = (k, n, min) => all.filter(x => x[k] / x.g >= min).sort((a, b) => b[k] / b.g - a[k] / a.g).slice(0, n), key = top('att', 1, 20).concat(top('ru', 2, 40), top('re', 3, 40)), seen = new Set(), miss = [];
      for (const x of key) { if (seen.has(x.id)) continue; seen.add(x.id); const s = st[x.id + '|' + t + '|' + w]; if (s) miss.push(x.name + ' (' + s + ')'); }
      if (miss.length) out[t + '|' + w] = miss; } }
  return out;
}

// ---- storylines from ratings, schedules, lines and opponent-adjusted numbers ----
function stories(c) {
  const { S, N_, NA_, ord, W, PW, qbs } = c, sg = v => (v > 0 ? '+' : '') + v.toFixed(1), rec = a => a[0] + '-' + a[1] + (a[2] ? '-' + a[2] : '');
  if (PW) {
    const P = PW.teams, ts = Object.keys(P), byWeek = {}; PW.upsets.forEach(u => (byWeek[u.w] = byWeek[u.w] || []).push(u));
    for (const w in byWeek) { const u = byWeek[w][0]; if (u.by < 5.5) continue; const bigger = PW.upsets.filter(x => x.by > u.by).length, same = PW.lined.filter(x => x[0] >= u.by), dw = same.filter(x => x[1] === 1).length;
      S(+w, 'upset', 56 + 2.4 * u.by, { teams: [u.win, u.lose], gid: u.id, big: '+' + u.by, bigLabel: 'point underdogs, won outright', headline: `${N_(u.win)} beat ${N_(u.lose)} ${u.ws}-${u.ls} as ${u.by}-point underdogs, the biggest upset of Week ${w}.`,
        deck: `The closing line favored ${N_(u.lose)} by ${u.by} points${u.ml ? ` and priced a win by ${N_(u.win)} at ${u.ml > 0 ? '+' : ''}${u.ml}` : ''}. ${bigger ? `Only ${bigger} upset${bigger === 1 ? '' : 's'} this season ${bigger === 1 ? 'was' : 'were'} bigger by the line` : 'By the line it is the biggest upset of the season'}; underdogs of ${u.by} or more points have won ${dw} of ${same.length} games.` }); }
    const strk = ts.filter(t => Math.abs(P[t].cov) >= 4).sort((a, b) => Math.abs(P[b].cov) - Math.abs(P[a].cov)).slice(0, 2);
    for (const t of strk) { const x = P[t], n = Math.abs(x.cov); S(W, 'line', 48 + 4 * n, { season: 1, teams: [t], big: String(n), bigLabel: x.cov > 0 ? 'straight games covering the spread' : 'straight games failing to cover', headline: x.cov > 0 ? `${N_(t)} covered the spread for the ${ord(n)} straight game.` : `${N_(t)} failed to cover the spread for the ${ord(n)} straight game.`,
      deck: `Record against the closing line this season: ${rec(x.ats)}. Straight up: ${rec([x.w, x.l, x.t])}. As a favorite ${rec(x.fav)}, as an underdog ${rec(x.dog)}.` }); }
    const hard = ts.filter(t => P[t].rk.sosP === 1)[0], left = ts.filter(t => P[t].nR > 0).sort((a, b) => P[a].rk.sosR - P[b].rk.sosR);
    if (hard) { const x = P[hard]; S(W, 'sched', 57, { season: 1, teams: [hard], big: String(x.sosP), bigLabel: `average opponent rating (league average ${PW.avg})`, headline: `No team has played a harder schedule than ${N_(hard)}.`,
      deck: `Its opponents so far rate ${x.sosP} on average today, ${x.sosP - PW.avg} points above the league. The record against them: ${rec([x.w, x.l, x.t])}${x.nR ? `, and what is left ranks ${ord(x.rk.sosR)} hardest` : ''}.`,
      barLabel: 'Hardest schedules played, by average opponent rating', bars: ts.slice().sort((a, b) => P[a].rk.sosP - P[b].rk.sosP).slice(0, 5).map(t => ({ l: t, v: P[t].sosP - 1300, show: String(P[t].sosP), hi: t === hard })) }); }
    if (left.length > 4) { const e = left[left.length - 1], h = left[0], xe = P[e], xh = P[h]; S(W, 'sched', 55, { season: 1, teams: [e, h], big: String(xe.sosR), bigLabel: `average rating of the ${xe.nR} opponent${xe.nR === 1 ? '' : 's'} left`, headline: `The easiest road left belongs to ${N_(e)}; the hardest to ${N_(h)}.`,
      deck: `${N_(e)}'s remaining opponents rate ${xe.sosR} on average and ${N_(h)}'s rate ${xh.sosR}, with the league at ${PW.avg}. Final wins the ratings project: ${xe.proj.toFixed(1)} for ${N_(e)}, ${xh.proj.toFixed(1)} for ${N_(h)}.` }); }
    const ov = ts.slice().sort((a, b) => P[a].rk.woe - P[b].rk.woe), top = ov[0], bot = ov[ov.length - 1];
    if (top && P[top].woe >= 1.5) { const x = P[top]; S(W, 'expect', 58 + 2 * x.woe, { season: 1, teams: [top, bot], big: sg(x.woe), bigLabel: 'wins over expectation', headline: `${N_(top)} won ${x.woe.toFixed(1)} more games than the ratings expected, the widest gap in the league.`,
      deck: `Game by game, the ratings gave ${N_(top)} ${x.xw.toFixed(1)} wins against this schedule; the record is ${rec([x.w, x.l, x.t])}. The widest miss the other way: ${N_(bot)}, ${Math.abs(P[bot].woe).toFixed(1)} wins short.`,
      barLabel: 'Wins over expectation', bars: ov.slice(0, 3).concat(ov.slice(-3)).map(t => ({ l: t, v: P[t].woe, show: sg(P[t].woe), hi: t === top })) }); }
  }
  const mv = qbs.filter(q => q.adj).sort((a, b) => a.adj[5] - b.adj[5]);
  if (mv.length > 8 && c.ADJ) { const q = mv[0], e = mv[mv.length - 1], f = v => (v > 0 ? '+' : '') + v.toFixed(3), lg = c.ADJ.lg;
    if (q.adj[1] <= -0.02) S(W, 'adjust', 55 + Math.min(10, -200 * q.adj[1]), { season: 1, teams: [q.team], pid: q.id, player: q.name, head: q.head, big: f(q.adj[1]), bigLabel: 'EPA per dropback his opponents allow everyone else, against the league',
      headline: `No quarterback has faced tougher pass defenses than ${q.name}${/\.$/.test(q.name) ? '' : '.'}`,
      deck: `His opponents have held every other quarterback to ${f(lg + q.adj[1])} EPA per dropback; the league average is ${f(lg)}. Adjust for that and he goes from ${ord(q.adj[3])} to ${ord(q.adj[4])} of ${mv.length} (${f(q.adj[0])} raw, ${f(q.adj[2])} adjusted). The softest slate belongs to ${e.name}, ${ord(e.adj[3])} raw and ${ord(e.adj[4])} adjusted.`,
      barLabel: 'Defenses faced: EPA per dropback allowed to everyone else, against the league', bars: mv.slice(0, 3).concat(mv.slice(-3)).map(x => ({ l: x.name, v: x.adj[1], show: f(x.adj[1]), hi: x === q })) }); }
}

module.exports = { schedule, power, oppAdjust, charting, chartTally, CHART, CH_LEN, nextgen, missing, stories, cue, clock };
