/* Estimates the Brady Reps leverage table and the all-time record from nflverse play-by-play.
     node build/brady-history.js            writes build/history/leverage.json and build/history/brady.json
     EXPLORE=1 node build/brady-history.js  prints the evidence behind the cutoff and writes nothing
   Completed seasons only: the table does not move during a season. Re-run it once a season is over. */
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const { csv, getBuf, REL } = require('./verse.js'), B = require('./brady.js');
const NOW = new Date(), SEASON = NOW.getUTCMonth() >= 6 ? NOW.getUTCFullYear() : NOW.getUTCFullYear() - 1;
const FIRST = +process.env.FIRST || 1999, LAST = +process.env.LAST || SEASON - 1, EXPLORE = !!process.env.EXPLORE, K = 20;
const CUT = +process.env.CUT || 2;   // a Brady Rep: succeeding instead of failing has at least doubled the odds of winning
const num = x => (x === undefined || x === '' || x === 'NA' ? null : +x);
const COLS = ['week', 'qtr', 'down', 'ydstogo', 'yardline_100', 'game_seconds_remaining', 'score_differential', 'wp', 'wpa', 'epa', 'success', 'pass', 'rush', 'qb_dropback', 'qb_kneel', 'qb_spike', 'two_point_attempt', 'pass_touchdown', 'rush_touchdown', 'interception', 'fumble_lost', 'sack', 'result'];

async function season(yr, pos, each) {
  const gz = await getBuf(`${REL}/pbp/play_by_play_${yr}.csv.gz`); if (!gz) throw new Error('no play-by-play for ' + yr);
  let n = 0;
  csv(zlib.gunzipSync(gz).toString('utf8'), get => {
    const st = get('season_type'); if (st !== 'REG' && st !== 'POST') return;
    const p = { season: yr, type: st === 'POST' ? 1 : 0, game_id: get('game_id'), play_type: get('play_type'), posteam: get('posteam'), defteam: get('defteam'), home: get('home_team') };
    for (const c of COLS) p[c] = num(get(c));
    if (EXPLORE) p.pts = /^(Touchdown|Field goal)$/.test(get('fixed_drive_result') || '') ? 1 : 0;
    if (!B.gradable(p) || !p.posteam) return;
    const passer = get('passer_id') || get('passer_player_id'), rusher = get('rusher_id') || get('rusher_player_id');
    if (p.qb_dropback === 1 && passer && passer !== 'NA') p.pid = passer;
    else if (p.rush === 1 && rusher && pos[rusher] === 'QB') p.pid = rusher;   // the quarterback's own designed runs and sneaks
    else return;
    p.won = p.result === null || p.result === 0 ? 0.5 : ((p.posteam === p.home) === (p.result > 0) ? 1 : 0);
    n++; each(p);
  });
  return n;
}

(async () => {
  const t0 = Date.now(), pos = {}, who = {};
  csv((await getBuf(`${REL}/players/players.csv`)).toString('utf8'), get => { const id = get('gsis_id'); if (id) { pos[id] = get('position'); who[id] = [get('display_name'), get('headshot') === 'NA' ? '' : (get('headshot') || '')]; } });
  const plays = [];
  for (let y = FIRST; y <= LAST + (EXPLORE ? 1 : 0); y++) { const n = await season(y, pos, p => { p.cur = y > LAST; plays.push(p); }); if (EXPLORE || y === FIRST || y === LAST) console.log(y, n, 'quarterback plays', ((Date.now() - t0) / 1000).toFixed(0) + 's'); }
  // ---- the table: per situation, how far apart success and failure have left the odds of winning ----
  const mk = n => ({ n: new Float64Array(n), nS: new Float64Array(n), sS: new Float64Array(n), sF: new Float64Array(n) });
  const C = mk(B.SIZE), P = mk(B.SIZE / 20), G = mk(B.SIZE / 80), T = { n: 0, nS: 0, sS: 0, sF: 0 };
  for (const p of plays) {
    p.live = B.isLive(p.wp); if (!p.live) continue;
    p.cell = B.cellOf(p.wp, p.game_seconds_remaining, p.qtr, p.down, p.ydstogo, p.yardline_100); p.d = B.swing(p.wp, p.wpa); p.ok = p.epa > 0 ? 1 : 0;
    if (p.cur) continue;
    for (const [S, i] of [[C, p.cell], [P, Math.floor(p.cell / 20)], [G, Math.floor(p.cell / 80)]]) { S.n[i]++; if (p.ok) { S.nS[i]++; S.sS[i] += p.d; } else S.sF[i] += p.d; }
    T.n++; if (p.ok) { T.nS++; T.sS += p.d; } else T.sF += p.d;
  }
  const est = (S, i, up) => { const nS = S.nS[i], nF = S.n[i] - nS; return { mS: (S.sS[i] + K * up.mS) / (nS + K), mF: (S.sF[i] + K * up.mF) / (nF + K), suc: (nS + K * up.suc) / (S.n[i] + K) }; };
  const top = { mS: T.sS / T.nS, mF: T.sF / (T.n - T.nS), suc: T.nS / T.n };
  const lev = new Float64Array(B.SIZE), exp = new Float64Array(B.SIZE), cnt = new Int32Array(B.SIZE);
  for (let c = 0; c < B.SIZE; c++) { const g = est(G, Math.floor(c / 80), top), pa = est(P, Math.floor(c / 20), g), e = est(C, c, pa); lev[c] = Math.exp(e.mS - e.mF); exp[c] = e.suc; cnt[c] = C.n[c]; }
  const livePlays = plays.filter(p => p.live), base = livePlays.filter(p => !p.cur);
  for (const p of livePlays) { p.L = lev[p.cell]; p.rep = p.L >= CUT; }

  if (EXPLORE) {
    const pct = (a, b) => (100 * a / b).toFixed(1) + '%', hist = plays.filter(p => !p.cur);
    console.log(`\nTOTAL ${FIRST}-${LAST}: ${hist.length} gradable QB plays, ${pct(base.length, hist.length)} with the game live; league success rate ${pct(T.nS, T.n)}; cells with 20+ plays ${pct(cnt.filter(x => x >= 20).length, B.SIZE)}`);
    console.log('CALIBRATION (model win probability -> share of those teams that won): ' + [[0.03, 0.05], [0.05, 0.07], [0.09, 0.11], [0.19, 0.21], [0.48, 0.52], [0.93, 0.95]].map(([a, b]) => { const s = hist.filter(p => p.wp >= a && p.wp < b); return `${a}-${b}: ${pct(s.reduce((x, p) => x + p.won, 0), s.length)}`; }).join(' | '));
    const Ls = base.map(p => p.L).sort((a, b) => a - b), q = f => Ls[Math.floor(f * (Ls.length - 1))];
    console.log('ODDS RATIO PERCENTILES (live QB plays): ' + [0.25, 0.5, 0.6, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 0.99].map(f => `p${Math.round(f * 100)} ${q(f).toFixed(2)}`).join(' | '));
    const rankOf = v => { let lo = 0, hi = Ls.length; while (lo < hi) { const m = (lo + hi) >> 1; if (Ls[m] < v) lo = m + 1; else hi = m; } return 100 * lo / Ls.length; };
    const scen = [['Down 14, Q2 6:00-4:00, 3rd down, own 20-35', p => p.score_differential === -14 && p.qtr === 2 && p.game_seconds_remaining <= 2160 && p.game_seconds_remaining >= 2040 && p.down === 3 && p.yardline_100 >= 65 && p.yardline_100 <= 80],
      ['Down 14, Q2 6:00-4:00, 1st down, own 20-35', p => p.score_differential === -14 && p.qtr === 2 && p.game_seconds_remaining <= 2160 && p.game_seconds_remaining >= 2040 && p.down === 1 && p.yardline_100 >= 65 && p.yardline_100 <= 80],
      ['Down 14, Q2, any 3rd/4th down', p => p.score_differential === -14 && p.qtr === 2 && p.down >= 3], ['Down 9-16, Q3, 3rd/4th down', p => p.score_differential <= -9 && p.score_differential >= -16 && p.qtr === 3 && p.down >= 3],
      ['Tied, Q4 6:00-4:00, 3rd down', p => p.score_differential === 0 && p.qtr === 4 && p.game_seconds_remaining <= 360 && p.game_seconds_remaining >= 240 && p.down === 3],
      ['Down 1-3, Q4 last 2:00', p => p.score_differential <= -1 && p.score_differential >= -3 && p.qtr === 4 && p.game_seconds_remaining <= 120], ['Down 4-8, Q4 last 5:00', p => p.score_differential <= -4 && p.score_differential >= -8 && p.qtr === 4 && p.game_seconds_remaining <= 300],
      ['Up 1-8, Q4 last 4:00, 3rd down', p => p.score_differential >= 1 && p.score_differential <= 8 && p.qtr === 4 && p.game_seconds_remaining <= 240 && p.down === 3],
      ['Tied, Q1, 1st down', p => p.score_differential === 0 && p.qtr === 1 && p.down === 1], ['Any score, Q1-Q3, 1st down', p => p.qtr <= 3 && p.down === 1], ['Any score, Q1-Q3, 3rd/4th down', p => p.qtr <= 3 && p.down >= 3], ['Down 17+, Q4', p => p.score_differential <= -17 && p.qtr === 4], ['Overtime', p => p.qtr >= 5]];
    console.log('SCENARIOS  n | live | mean WP | median odds ratio (percentile) | share that are Brady Reps at 1.5 / 2 / 3');
    for (const [name, f] of scen) { const s = hist.filter(f), l = s.filter(p => p.live), med = l.map(p => p.L).sort((a, b) => a - b)[l.length >> 1] || 0; console.log(`  ${name}: ${s.length} | ${pct(l.length, s.length || 1)} | ${(s.reduce((x, p) => x + p.wp, 0) / (s.length || 1)).toFixed(3)} | ${med.toFixed(2)} (p${rankOf(med).toFixed(0)}) | ${[1.5, 2, 3].map(c => pct(l.filter(p => p.L >= c).length, s.length || 1)).join(' / ')}`); }
    console.log('CUTOFFS  share of live QB plays | of ALL QB plays | Q1/Q2/Q3/Q4+OT mix | one-score share | 3rd-4th down share | catches of Q4-OT one-score snaps | teams won after success vs failure: tagged, untagged');
    for (const c of [1.5, 1.75, 2, 2.5, 3, 4]) { const t = base.filter(p => p.L >= c), u = base.filter(p => p.L < c), w = (s, ok) => { const x = s.filter(p => p.ok === ok); return pct(x.reduce((a, p) => a + p.won, 0), x.length); }, cl = base.filter(p => p.qtr >= 4 && Math.abs(p.score_differential) <= 8);
      console.log(`  >=${c}: ${pct(t.length, base.length)} | ${pct(t.length, hist.length)} | ${[1, 2, 3].map(k => pct(t.filter(p => p.qtr === k).length, t.length)).join('/')}/${pct(t.filter(p => p.qtr >= 4).length, t.length)} | ${pct(t.filter(p => Math.abs(p.score_differential) <= 8).length, t.length)} | ${pct(t.filter(p => p.down >= 3).length, t.length)} | ${pct(cl.filter(p => p.L >= c).length, cl.length)} | ${w(t, 1)} vs ${w(t, 0)}, ${w(u, 1)} vs ${w(u, 0)}`); }
    // drive stakes from actual results: how much better were the odds of winning when the drive ended in points
    { const D = {}; for (const p of base) { const k = Math.floor(p.cell / 80), d = D[k] || (D[k] = [0, 0, 0, 0]); if (p.pts) { d[0]++; d[1] += p.won; } else { d[2]++; d[3] += p.won; } }
      const R = k => { const d = D[k]; if (!d) return 1; const a = (d[1] + 2.5) / (d[0] + 5), b = (d[3] + 2.5) / (d[2] + 5); return (a / (1 - a)) / (b / (1 - b)); };
      for (const p of base) p.R = R(Math.floor(p.cell / 80));
      const Rs = base.map(p => p.R).sort((a, b) => a - b), rq = f => Rs[Math.floor(f * (Rs.length - 1))];
      console.log('\nDRIVE STAKES (odds of winning when the drive scored vs not, actual results) percentiles: ' + [0.25, 0.5, 0.75, 0.9, 0.95, 0.99].map(f => `p${Math.round(f * 100)} ${rq(f).toFixed(2)}`).join(' | '));
      console.log('  by win probability band (all clocks): ' + [0, 1, 2, 4, 6, 7, 8].map(w => { const x = base.filter(p => Math.floor(p.cell / 1200) === w); return `${(5 + 10 * w)}-${15 + 10 * w}%: ${x.map(p => p.R).sort((a, b) => a - b)[x.length >> 1].toFixed(2)}`; }).join(' | '));
      for (const [name, f] of scen.slice(0, 5).concat([scen[8], scen[10]])) { const l = hist.filter(f).filter(p => p.live), med = l.map(p => p.R).sort((a, b) => a - b)[l.length >> 1] || 0; console.log(`  ${name}: drive stakes ${med.toFixed(2)}`); }
      const ex = hist.filter(scen[0][1]).filter(p => p.live);
      console.log('RULE: snap doubles the odds, OR a 3rd/4th down on a drive whose stakes are at least D  ->  share of live QB plays | Q1/Q2/Q3/Q4+OT | one-score | your 14-0 example counted | won after success vs failure');
      for (const Dv of [2.5, 3, 3.5, 4, 5]) { const is = p => p.L >= 2 || (p.down >= 3 && p.R >= Dv), t = base.filter(is), w = ok => { const x = t.filter(p => p.ok === ok); return pct(x.reduce((a, p) => a + p.won, 0), x.length); };
        console.log(`  D=${Dv}: ${pct(t.length, base.length)} | ${[1, 2, 3].map(k => pct(t.filter(p => p.qtr === k).length, t.length)).join('/')}/${pct(t.filter(p => p.qtr >= 4).length, t.length)} | ${pct(t.filter(p => Math.abs(p.score_differential) <= 8).length, t.length)} | ${pct(ex.filter(is).length, ex.length)} | ${w(1)} vs ${w(0)}`); } }
    // leaderboards at the chosen cutoff
    const agg = (rows, key) => { const m = {}; for (const p of rows) { if (!p.rep) continue; const k = key(p), a = m[k] || (m[k] = { k, pid: p.pid, reps: 0, won: 0, exp: 0, epa: 0, wpa: 0 }); a.reps++; a.won += p.ok; a.exp += exp[p.cell]; a.epa += p.epa; a.wpa += p.wpa; } return Object.values(m); };
    const line = a => `${(who[a.pid] || [a.pid])[0]} ${a.reps} reps, won ${pct(a.won, a.reps)} (exp ${pct(a.exp, a.reps)}), ${(a.won - a.exp >= 0 ? '+' : '') + (a.won - a.exp).toFixed(1)}, EPA/rep ${(a.epa / a.reps).toFixed(3)}`;
    const career = agg(base, p => p.pid).filter(a => a.reps >= (CUT >= 1.9 ? 150 : 600)).sort((a, b) => (b.won - b.exp) / b.reps - (a.won - a.exp) / a.reps);
    console.log(`\nCAREER ${FIRST}-${LAST}, regular season + playoffs, cutoff ${CUT}, min ${CUT >= 1.9 ? 150 : 600} reps (${career.length} QBs), by wins over expected per rep:`); career.slice(0, 12).forEach((a, i) => console.log(`  ${i + 1}. ${line(a)}`)); console.log('  ...'); career.slice(-3).forEach((a, i) => console.log(`  ${career.length - 2 + i}. ${line(a)}`));
    const tb = career.findIndex(a => (who[a.pid] || [''])[0] === 'Tom Brady'); if (tb >= 0) console.log(`  Tom Brady: ${tb + 1} of ${career.length}. ${line(career[tb])}`);
    const byTotal = agg(base, p => p.pid).sort((a, b) => (b.won - b.exp) - (a.won - a.exp)).slice(0, 6); console.log('CAREER by total wins over expected: ' + byTotal.map(a => `${(who[a.pid] || [a.pid])[0]} ${(a.won - a.exp).toFixed(1)} (${a.reps})`).join(' | '));
    const po = agg(base.filter(p => p.type === 1), p => p.pid).filter(a => a.reps >= (CUT >= 1.9 ? 25 : 100)).sort((a, b) => (b.won - b.exp) / b.reps - (a.won - a.exp) / a.reps); console.log('PLAYOFFS only: ' + po.slice(0, 6).map(line).join(' | '));
    const cur = agg(livePlays.filter(p => p.cur && p.type === 0), p => p.pid).filter(a => a.reps >= (CUT >= 1.9 ? 12 : 60)).sort((a, b) => (b.won - b.exp) / b.reps - (a.won - a.exp) / a.reps);
    console.log(`\n${LAST + 1} regular season, min ${CUT >= 1.9 ? 12 : 60} reps (${cur.length} QBs):`); cur.forEach((a, i) => { if (i < 6 || i >= cur.length - 3 || /Nix|Mayfield/.test((who[a.pid] || [''])[0])) console.log(`  ${i + 1}. ${line(a)}`); });
    const games = agg(livePlays.filter(p => p.cur), p => p.pid + '|' + p.game_id).filter(a => a.reps >= 8).sort((a, b) => (b.won - b.exp) - (a.won - a.exp));
    console.log('BEST GAMES this season: ' + games.slice(0, 5).map(a => a.k.split('|')[1] + ' ' + line(a)).join(' | '));
    const bm = games.filter(a => /Mayfield/.test((who[a.pid] || [''])[0]) && /_14_/.test(a.k)); if (bm[0]) console.log('MAYFIELD WEEK 14: ' + line(bm[0]) + `, WPA on reps ${bm[0].wpa.toFixed(2)}`);
    const share = agg(livePlays.filter(p => p.cur && p.type === 0), p => p.pid).filter(a => a.reps >= (CUT >= 1.9 ? 12 : 60)).map(a => { const all = plays.filter(p => p.cur && p.type === 0 && p.pid === a.pid).length; return [(who[a.pid] || [a.pid])[0], a.reps / all]; }).sort((a, b) => b[1] - a[1]); console.log('SHARE OF A QB\'S PLAYS THAT ARE BRADY REPS, most and least: ' + share.slice(0, 3).concat(share.slice(-3)).map(x => `${x[0]} ${(100 * x[1]).toFixed(0)}%`).join(' | '));
    console.log('done', ((Date.now() - t0) / 1000).toFixed(0) + 's'); return;
  }
  // ---- write the table and the record ----
  const { A } = require('./verse.js'), band = L => L < 1.5 ? 0 : L < 2 ? 1 : L < 3 ? 2 : 3, r1 = x => Math.round(x * 10) / 10, pc = (a, b) => Math.round(1000 * a / b) / 10;
  const hist = plays, Ls = base.map(p => p.L).sort((a, b) => a - b), q = f => Math.round(100 * Ls[Math.floor(f * (Ls.length - 1))]) / 100;
  const rankOf = v => { let lo = 0, hi = Ls.length; while (lo < hi) { const m = (lo + hi) >> 1; if (Ls[m] < v) lo = m + 1; else hi = m; } return Math.round(100 * lo / Ls.length); };
  const wonAfter = (s, ok) => { const x = s.filter(p => p.ok === ok); return pc(x.reduce((a, p) => a + p.won, 0), x.length); }, classic = base.filter(p => p.qtr >= 4 && Math.abs(p.score_differential) <= 8);
  const cuts = [1.5, 2, 3].map(c => { const t = base.filter(p => p.L >= c), u = base.filter(p => p.L < c); return { c, share: pc(t.length, base.length), ofAll: pc(t.length, hist.length), q: [1, 2, 3].map(k => pc(t.filter(p => p.qtr === k).length, t.length)).concat(pc(t.filter(p => p.qtr >= 4).length, t.length)), one: pc(t.filter(p => Math.abs(p.score_differential) <= 8).length, t.length), late: pc(classic.filter(p => p.L >= c).length, classic.length), money: pc(t.filter(p => p.down >= 3).length, t.length), won: [wonAfter(t, 1), wonAfter(t, 0)], wonRest: [wonAfter(u, 1), wonAfter(u, 0)] }; });
  const sd = (p, a, b) => p.score_differential >= a && p.score_differential <= b, clock = (p, qt, hi, lo) => p.qtr === qt && p.game_seconds_remaining - (4 - qt) * 900 <= hi && p.game_seconds_remaining - (4 - qt) * 900 >= lo;
  const scen = [['Down 14 in the 2nd quarter, 4:00 to 6:00 left, 3rd down at your own 20 to 35', p => sd(p, -14, -14) && clock(p, 2, 360, 240) && p.down === 3 && p.yardline_100 >= 65 && p.yardline_100 <= 80],
    ['Down 9 to 16 in the 3rd quarter, 3rd or 4th down', p => sd(p, -16, -9) && p.qtr === 3 && p.down >= 3], ['Tied in the 4th quarter, 4:00 to 6:00 left, 3rd down', p => sd(p, 0, 0) && clock(p, 4, 360, 240) && p.down === 3],
    ['Down 1 to 3, last 2:00 of the 4th quarter', p => sd(p, -3, -1) && clock(p, 4, 120, 0)], ['Down 4 to 8, last 5:00 of the 4th quarter', p => sd(p, -8, -4) && clock(p, 4, 300, 0)], ['Up 1 to 8, last 4:00 of the 4th quarter, 3rd down', p => sd(p, 1, 8) && clock(p, 4, 240, 0) && p.down === 3],
    ['Overtime', p => p.qtr >= 5], ['Any 3rd or 4th down in the first three quarters', p => p.qtr <= 3 && p.down >= 3], ['1st down in a tied 1st quarter', p => sd(p, 0, 0) && p.qtr === 1 && p.down === 1], ['Down 17 or more in the 4th quarter', p => p.score_differential <= -17 && p.qtr === 4]]
    .map(([name, f]) => { const x = hist.filter(f), l = x.filter(p => p.live), med = l.length ? l.map(p => p.L).sort((a, b) => a - b)[l.length >> 1] : 0; return { name, n: x.length, live: pc(l.length, x.length || 1), wp: Math.round(1000 * x.reduce((a, p) => a + p.wp, 0) / (x.length || 1)) / 10, x: Math.round(med * 100) / 100, pct: l.length ? rankOf(med) : 0, reps: pc(l.filter(p => p.L >= 2).length, x.length || 1) }; });
  const calib = [[0.03, 0.05], [0.05, 0.07], [0.09, 0.11], [0.48, 0.52], [0.93, 0.95], [0.95, 0.97]].map(([a, b]) => { const x = hist.filter(p => p.wp >= a && p.wp < b); return [a, b, pc(x.reduce((y, p) => y + p.won, 0), x.length)]; });
  const dir = path.join(__dirname, 'history'); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'leverage.json'), JSON.stringify({ v: 1, seasons: [FIRST, LAST], live: B.LIVE, dims: B.DIMS, k: K, lev: Array.from(lev, x => Math.round(x * 100)), exp: Array.from(exp, x => Math.round(x * 1000)) }));
  // the league converts more of these snaps now than in 1999, so each season is graded against itself:
  // era[season] = [snaps under 1.5x, snaps at 1.5x and up], reps won across the league over the all-era expectation
  const eraSum = {}; for (const p of base) { const e = eraSum[p.season] || (eraSum[p.season] = [0, 0, 0, 0]), i = p.L >= 1.5 ? 2 : 0; e[i] += p.ok; e[i + 1] += exp[p.cell]; }
  const era = {}; for (const y in eraSum) era[y] = [Math.round(1000 * eraSum[y][0] / eraSum[y][1]) / 1000, Math.round(1000 * eraSum[y][2] / eraSum[y][3]) / 1000];
  // one row per quarterback, season and stage, split by how much the snap was worth
  const rows = {}, games = {};
  for (const p of base) { const k = p.pid + '|' + p.season + '|' + p.type, r = rows[k] || (rows[k] = { pid: p.pid, y: p.season, t: p.type, tm: '', n: 0, b: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] }), b = band(p.L) * 4; r.tm = A(p.posteam); r.n++; r.b[b]++; r.b[b + 1] += p.ok; r.b[b + 2] += exp[p.cell]; r.b[b + 3] += p.epa;
    if (p.L >= 2) { const g = games[p.pid + '|' + p.game_id] || (games[p.pid + '|' + p.game_id] = { pid: p.pid, y: p.season, w: p.week, t: p.type, tm: A(p.posteam), opp: A(p.defteam), n: 0, won: 0, exp: 0, epa: 0, wpa: 0 }); g.n++; g.won += p.ok; g.exp += exp[p.cell] * era[p.season][1]; g.epa += p.epa; g.wpa += p.wpa; } }
  const career = {}; for (const k in rows) career[rows[k].pid] = (career[rows[k].pid] || 0) + rows[k].n;
  const keep = Object.values(rows).filter(r => career[r.pid] >= 200), names = {}; keep.forEach(r => { names[r.pid] = who[r.pid] || [r.pid, '']; });
  const gl = Object.values(games).filter(g => career[g.pid] >= 200), gRow = g => [g.pid, g.y, g.w, g.t, g.tm, g.opp, g.n, g.won, r1(g.exp), r1(g.epa), Math.round(g.wpa * 100) / 100];
  const best = gl.filter(g => g.n >= 8).sort((a, b) => (b.won - b.exp) - (a.won - a.exp));
  fs.writeFileSync(path.join(dir, 'brady.json'), JSON.stringify({ v: 1, seasons: [FIRST, LAST], bands: [1.5, 2, 3], plays: hist.length, live: base.length, pct: { 50: q(0.5), 75: q(0.75), 90: q(0.9), 95: q(0.95), 99: q(0.99) }, cuts, scen, calib, era, names,
    rows: keep.sort((a, b) => a.y - b.y || a.t - b.t).map(r => [r.pid, r.y, r.t, r.tm, r.n].concat(r.b.map((v, i) => i % 4 >= 2 ? r1(v) : v))),
    games: { best: best.slice(0, 40).map(gRow), worst: best.slice(-15).reverse().map(gRow), most: gl.slice().sort((a, b) => b.n - a.n).slice(0, 25).map(gRow), wins: gl.slice().sort((a, b) => b.won - a.won || a.n - b.n).slice(0, 25).map(gRow) } }));
  console.log('wrote', dir, fs.statSync(path.join(dir, 'leverage.json')).size, fs.statSync(path.join(dir, 'brady.json')).size, 'bytes;', keep.length, 'quarterback seasons;', Object.keys(names).length, 'quarterbacks;', ((Date.now() - t0) / 1000).toFixed(0) + 's');
  console.log('cutoffs', JSON.stringify(cuts)); console.log('percentiles', JSON.stringify({ 50: q(0.5), 75: q(0.75), 90: q(0.9), 95: q(0.95), 99: q(0.99) }));
})().catch(e => { console.error(e); process.exit(1); });
