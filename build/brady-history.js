/* Estimates the Brady Drives tables and the all-time record from nflverse play-by-play.
     node build/brady-history.js     writes build/history/leverage.json (the tables) and build/history/brady.json (the record)
   Completed seasons only: the tables do not move during a season. Re-run once a season is over. */
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const { csv, getBuf, REL, A } = require('./verse.js'), B = require('./brady.js');
const NOW = new Date(), SEASON = NOW.getUTCMonth() >= 6 ? NOW.getUTCFullYear() : NOW.getUTCFullYear() - 1;
const FIRST = +process.env.FIRST || 1999, LAST = +process.env.LAST || SEASON - 1, K = 20;
const num = x => (x === undefined || x === '' || x === 'NA' ? null : +x);
const COLS = ['week', 'qtr', 'down', 'ydstogo', 'yardline_100', 'game_seconds_remaining', 'score_differential', 'wp', 'wpa', 'epa', 'home_wp', 'fixed_drive', 'home_score', 'away_score', 'pass', 'rush', 'qb_dropback', 'qb_kneel', 'qb_spike', 'two_point_attempt', 'complete_pass', 'incomplete_pass', 'interception', 'passing_yards', 'pass_touchdown', 'sack', 'rushing_yards', 'rush_touchdown', 'fumble_lost'];
const BLOCK = B.BLOCK, FILM = B.film(__dirname);

(async () => {
  const t0 = Date.now(), pos = {}, who = {};
  csv((await getBuf(`${REL}/players/players.csv`)).toString('utf8'), get => { const id = get('gsis_id'); if (id) { pos[id] = get('position'); who[id] = [get('display_name'), get('headshot') === 'NA' ? '' : (get('headshot') || '')]; } });
  const plays = [], drives = [];
  for (let y = FIRST; y <= LAST; y++) {
    const gz = await getBuf(`${REL}/pbp/play_by_play_${y}.csv.gz`); if (!gz) throw new Error('no play-by-play for ' + y);
    const tr = B.tracker(), mine = [];
    csv(zlib.gunzipSync(gz).toString('utf8'), get => {
      const st = get('season_type'); if (st !== 'REG' && st !== 'POST') return;
      const p = { season: y, type: st === 'POST' ? 1 : 0, game_id: get('game_id'), play_id: get('play_id'), play_type: get('play_type'), posteam: get('posteam'), defteam: get('defteam'), home_team: get('home_team'), fixed_drive_result: get('fixed_drive_result') };
      for (const c of COLS) p[c] = num(get(c));
      B.tdFloor(p, B.scoredBy(num(get('touchdown')), get('td_team'), p.posteam, p.defteam));
      B.turnover(p, get, FILM.marks);   // who gave the ball away, and whether that was the quarterback (p.nq = 1: it was not)
      if (p.posteam === 'NA' || p.posteam === '') p.posteam = null;
      tr.push(p);
      if (!p.posteam || !B.gradable(p)) return;
      const passer = get('passer_id') || get('passer_player_id'), rusher = get('rusher_id') || get('rusher_player_id');
      if (p.qb_dropback === 1 && passer && passer !== 'NA') p.pid = passer;
      else if (p.rush === 1 && rusher && pos[rusher] === 'QB') p.pid = rusher;   // the quarterback's own designed runs and sneaks
      else return;
      const hw = p.home_score === null || p.home_score === p.away_score ? 0.5 : p.home_score > p.away_score ? 1 : 0; p.side = p.posteam === p.home_team ? 1 : 0; p.won = p.side ? hw : 1 - hw;
      mine.push(p);
    });
    const D = tr.end(); for (const d of D.values()) { d.y = y; drives.push(d); }
    for (const p of mine) { p.dv = D.get(p.game_id + '|' + p.side + '|' + p.fixed_drive) || null; plays.push(p); }
    if (y === FIRST || y === LAST) console.log(y, mine.length, 'quarterback plays,', D.size, 'drives', ((Date.now() - t0) / 1000).toFixed(0) + 's');
  }
  const q = (a, f) => a[Math.floor(f * (a.length - 1))], r3 = x => Math.round(x * 1000) / 1000, r2 = x => Math.round(x * 100) / 100, r1 = x => Math.round(x * 10) / 10, pc = (a, b) => Math.round(1000 * a / (b || 1)) / 10;
  // ---- the snap tables, by spot (down, distance, field position, clock, win probability) ----
  // exp: how often quarterbacks win a snap. up and dn: how far win probability moves, in log-odds, after a snap is won and after it is lost.
  const mk = n => ({ n: new Float64Array(n), nS: new Float64Array(n) }), sm = n => ({ n: new Float64Array(n), s: new Float64Array(n) });
  const C = mk(B.SIZE), P = mk(B.SIZE / 20), G = mk(B.SIZE / 80), U = sm(B.SIZE), UP = sm(B.SIZE / 20), W = sm(B.SIZE), WP = sm(B.SIZE / 20); let tn = 0, ts = 0;
  for (const p of plays) { p.live = B.isLive(p.wp); if (!p.live) continue; p.cell = B.cellOf(p.wp, p.game_seconds_remaining, p.qtr, p.down, p.ydstogo, p.yardline_100); p.ok = p.epa > 0 ? 1 : 0;
    // how often quarterbacks win a snap is estimated without the plays that ended in a teammate's turnover (they are in nobody's record);
    // how far the odds move after a snap is won or lost keeps every play, so what rides on a snap, and both bars, do not change
    if (!p.nq) { for (const [S, i] of [[C, p.cell], [P, Math.floor(p.cell / 20)], [G, Math.floor(p.cell / 80)]]) { S.n[i]++; S.nS[i] += p.ok; } tn++; ts += p.ok; }
    const sw = B.swing(p.wp, p.wpa), pq = B.parentOf(p.cell), a = p.ok ? U : W, b = p.ok ? UP : WP; a.n[p.cell]++; a.s[p.cell] += sw; b.n[pq]++; b.s[pq] += sw; }
  const exp = new Float64Array(B.SIZE), up = new Float64Array(B.SIZE), dn = new Float64Array(B.SIZE);
  for (let c = 0; c < B.SIZE; c++) { const g = (G.nS[Math.floor(c / 80)] + K * ts / tn) / (G.n[Math.floor(c / 80)] + K), pa = (P.nS[Math.floor(c / 20)] + K * g) / (P.n[Math.floor(c / 20)] + K); exp[c] = r3((C.nS[c] + K * pa) / (C.n[c] + K));
    const pq = B.parentOf(c); up[c] = r3((U.s[c] + K * (UP.n[pq] ? UP.s[pq] / UP.n[pq] : 0.2)) / (U.n[c] + K)); dn[c] = r3((W.s[c] + K * (WP.n[pq] ? WP.s[pq] / WP.n[pq] : -0.2)) / (W.n[c] + K)); }
  for (const p of plays) if (p.live) { const st = B.stake(p.wp, up[p.cell], dn[p.cell]); p.share = st.share; p.gap = st.gap; }
  // ---- the drive table: what an empty drive does to the odds, by where the drive started ----
  const lg = x => B.logit(B.clip(x, 0.01, 0.99)), DC = { n: new Float64Array(B.DSIZE), sF: new Float64Array(B.DSIZE) }, DP = { n: new Float64Array(15), sF: new Float64Array(15) };
  const live = drives.filter(d => B.isLive(d.wp0) && d.gsr !== null && d.qtr !== null && d.wp1 !== null);
  for (const d of live) { d.cell = B.dCell(d.wp0, d.gsr, d.qtr); if (B.scored(d.res)) continue; const dl = lg(d.wp1) - lg(d.wp0); DC.n[d.cell]++; DC.sF[d.cell] += dl; DP.n[d.cell % 15]++; DP.sF[d.cell % 15] += dl; }
  const mf = new Float64Array(B.DSIZE); for (let c = 0; c < B.DSIZE; c++) mf[c] = r3((DC.sF[c] + K * DP.sF[c % 15] / DP.n[c % 15]) / (DC.n[c] + K));
  for (const d of live) d.cost = B.costOf(d.wp0, mf[d.cell]);
  // the drive bar: what 95% of real fourth-quarter comeback chances cost (a drive that starts in the 4th quarter or overtime, down one score)
  const chances = live.filter(d => d.qtr >= 4 && d.sd !== null && d.sd <= -1 && d.sd >= -8).map(d => d.cost).sort((a, b) => a - b), BAR = r3(q(chances, 0.05));
  const anchor = { n: chances.length, p1: r3(q(chances, 0.01)), p5: BAR, p10: r3(q(chances, 0.1)), p25: r3(q(chances, 0.25)), p50: r3(q(chances, 0.5)) };
  // ---- must-have drives: each one is a rep, won when it ends in points, credited to the quarterback with the most snaps on it ----
  const onDrive = new Map(); for (const p of plays) { if (!p.dv) continue; let m = onDrive.get(p.dv); if (!m) onDrive.set(p.dv, m = { by: {}, plays: [] }); m.by[p.pid] = (m.by[p.pid] || 0) + 1; m.plays.push(p); }
  const mh = live.filter(d => B.mustHave(d, BAR) && onDrive.has(d)), DE = sm(B.DEXP); let dN = 0, dS = 0;
  // a drive that ended on a turnover its quarterback did not commit is in nobody's record, so it is not in the expectation either
  for (const d of mh) { const m = onDrive.get(d); d.pid = B.credit(m.by); d.snaps = m.plays; d.pts = B.scored(d.res) ? 1 : 0; d.td = d.res === 'Touchdown' ? 1 : 0; d.sc = B.sCell(d); d.out = B.endedByOther(d, d.pid) ? 1 : 0; if (d.out) continue; DE.n[d.sc]++; DE.s[d.sc] += d.pts; dN++; dS += d.pts; }
  const mhQ = mh.filter(d => !d.out);
  const dexp = Array.from({ length: B.DEXP }, (_, c) => r3((DE.s[c] + K * dS / dN) / (DE.n[c] + K)));
  // ---- hinge snaps: on a must-have drive, with at least as much of the team's chance riding on the snap as 95% of third and fourth downs on fourth-quarter comeback drives ----
  const lateChance = d => d && d.qtr >= 4 && d.sd !== null && d.sd <= 0 && d.sd >= -8 && B.isLive(d.wp0);
  const hs = plays.filter(p => p.live && p.down >= 3 && lateChance(p.dv)).map(p => p.share).sort((a, b) => a - b), HBAR = r3(q(hs, 0.05));
  const hanchor = { n: hs.length, p1: r3(q(hs, 0.01)), p5: HBAR, p10: r3(q(hs, 0.1)), p25: r3(q(hs, 0.25)), p50: r3(q(hs, 0.5)) };
  const isMust = p => p.live && B.needs(p.score_differential) && B.mustHave(p.dv, BAR), isHinge = p => isMust(p) && p.share >= HBAR;
  const mustAll = plays.filter(isMust), must = mustAll.filter(p => !p.nq), hinge = must.filter(p => p.share >= HBAR), left = mustAll.filter(p => p.nq);
  // grade each season against itself: scale the all-era expectations by what the league actually did that season
  const es = {}; const eOf = y => es[y] || (es[y] = [0, 0, 0, 0, 0, 0]);
  for (const d of mhQ) { const e = eOf(d.y); e[0] += d.pts; e[1] += dexp[d.sc]; } for (const p of must) { const e = eOf(p.season); e[4] += p.ok; e[5] += exp[p.cell]; if (p.share >= HBAR) { e[2] += p.ok; e[3] += exp[p.cell]; } }
  const era = {}; for (const y in es) era[y] = [r3(es[y][0] / es[y][1]), r3(es[y][2] / es[y][3]), r3(es[y][4] / es[y][5])];
  const rows = {}, games = {}, H0 = B.DR, A0 = B.DR + BLOCK;
  const row = (pid, y, t, tm) => { const k = pid + '|' + y + '|' + t, r = rows[k] || (rows[k] = { pid, y, t, tm: '', n: 0, b: new Array(B.ROW).fill(0), o: [0, 0] }); if (tm) r.tm = A(tm); return r; };   // o: drives and snaps left out of his record
  const game = (pid, p) => games[pid + '|' + p.game_id] || (games[pid + '|' + p.game_id] = { pid, y: p.season, w: p.week, t: p.type, tm: A(p.posteam), opp: A(p.defteam), d: [0, 0, 0, 0], hn: 0, hw: 0, he: 0, hwpa: 0 });
  for (const p of plays) { if (!p.live) continue; const r = row(p.pid, p.season, p.type, p.posteam); r.n++; if (!isMust(p)) continue; if (p.nq) { r.o[1]++; continue; } const f = era[p.season], e = exp[p.cell];
    B.tally(r.b, A0, p, p.ok, e * f[2]); if (p.share < HBAR) continue; B.tally(r.b, H0, p, p.ok, e * f[1]); const g = game(p.pid, p); g.hn++; g.hw += p.ok; g.he += e * f[1]; g.hwpa += p.wpa; }
  for (const d of mh) { const p0 = d.snaps[0], r = row(d.pid, d.y, p0.type, r_tm(p0)); if (d.out) { r.o[0]++; continue; } const e = dexp[d.sc] * era[d.y][0], g = game(d.pid, p0); r.b[0]++; r.b[1] += d.pts; r.b[2] += e; r.b[3] += d.td; g.d[0]++; g.d[1] += d.pts; g.d[2] += e; g.d[3] += d.td; }
  function r_tm(p) { return rows[p.pid + '|' + p.season + '|' + p.type] && rows[p.pid + '|' + p.season + '|' + p.type].tm ? '' : p.posteam; }
  const career = {}; for (const k in rows) career[rows[k].pid] = (career[rows[k].pid] || 0) + rows[k].n;
  const keep = Object.values(rows).filter(r => career[r.pid] >= 200), names = {}; keep.forEach(r => { names[r.pid] = who[r.pid] || [r.pid, '']; });
  const gl = Object.values(games).filter(g => career[g.pid] >= 200), gRow = g => [g.pid, g.y, g.w, g.t, g.tm, g.opp, g.d[0], g.d[1], r1(g.d[2]), g.d[3], g.hn, g.hw, r1(g.he), r2(g.hwpa)];
  const net = g => g.d[1] - g.d[2] + (g.hw - g.he) / 100, best = gl.filter(g => g.d[0] >= 3).sort((a, b) => net(b) - net(a));
  // ---- the audit, from what happened ----
  const teamGames = new Set(plays.map(p => p.game_id + p.side)).size, rate = a => pc(a.reduce((s, d) => s + d.pts, 0), a.length), mix = (a, fs) => fs.map(f => pc(a.filter(f).length, a.length));
  const big = d => d.snaps.some(p => (p.passing_yards || 0) + (p.rushing_yards || 0) >= 20), sacked = d => d.snaps.some(p => p.sack === 1), wonAfter = (s, ok) => { const x = s.filter(p => p.ok === ok); return pc(x.reduce((a, p) => a + p.won, 0), x.length); };
  const audit = { drives: { n: mh.length, perGame: r2(mh.length / teamGames), pts: rate(mh), td: pc(mh.reduce((s, d) => s + d.td, 0), mh.length), snaps: r1(mh.reduce((s, d) => s + d.snaps.length, 0) / mh.length),
      q: mix(mh, [d => d.qtr === 1, d => d.qtr === 2, d => d.qtr === 3, d => d.qtr >= 4]), score: mix(mh, [d => d.sd === 0, d => d.sd < 0 && d.sd >= -8, d => d.sd < -8]),
      big: [rate(mh.filter(big)), rate(mh.filter(d => !big(d))), pc(mh.filter(big).length, mh.length)], sack: [rate(mh.filter(sacked)), rate(mh.filter(d => !sacked(d))), pc(mh.filter(sacked).length, mh.length)] },
    hinge: { n: hinge.length, share: pc(hinge.length, plays.length), ofMust: pc(hinge.length, must.length), perGame: r1(hinge.length / teamGames), rate: pc(hinge.reduce((a, p) => a + p.ok, 0), hinge.length), won: [wonAfter(hinge, 1), wonAfter(hinge, 0)],
      q: mix(hinge, [p => p.qtr === 1, p => p.qtr === 2, p => p.qtr === 3, p => p.qtr >= 4]), score: mix(hinge, [p => p.score_differential === 0, p => p.score_differential < 0 && p.score_differential >= -8, p => p.score_differential < -8]), downs: mix(hinge, [1, 2, 3, 4].map(k => p => p.down === k)) },
    must: { n: must.length, perGame: r1(must.length / teamGames), downs: mix(must, [1, 2, 3, 4].map(k => p => p.down === k)) } };
  const stages = [['1st quarter', d => d.qtr === 1], ['2nd quarter', d => d.qtr === 2 && d.gsr > 1920], ['Last 2:00 of the half', d => d.qtr === 2 && d.gsr <= 1920], ['3rd, first 7:30', d => d.qtr === 3 && d.gsr > 1350], ['3rd, last 7:30', d => d.qtr === 3 && d.gsr <= 1350], ['4th, 15:00 to 10:00', d => d.qtr === 4 && d.gsr > 600], ['4th, 10:00 to 5:00', d => d.qtr === 4 && d.gsr <= 600 && d.gsr > 300], ['4th, last 5:00', d => d.qtr === 4 && d.gsr <= 300], ['Overtime', d => d.qtr >= 5]];
  const states = [['Tied', d => d.sd === 0], ['Down 1 to 3', d => d.sd <= -1 && d.sd >= -3], ['Down 4 to 8', d => d.sd <= -4 && d.sd >= -8], ['Down 9 to 16', d => d.sd <= -9 && d.sd >= -16]];
  const grid = { stages: stages.map(s => s[0]), rows: states.map(([sl, sf]) => [sl, stages.map(([, tf]) => { const x = live.filter(d => sf(d) && tf(d)); if (x.length < 100) return null; const c = x.map(d => d.cost).sort((a, b) => a - b); return [Math.round(100 * q(c, 0.5)), Math.round(100 * x.filter(d => d.cost >= BAR).length / x.length)]; })]) };
  const calib = [[0.03, 0.05], [0.05, 0.07], [0.09, 0.11], [0.48, 0.52], [0.93, 0.95], [0.95, 0.97]].map(([a, b]) => { const x = plays.filter(p => p.wp >= a && p.wp < b); return [a, b, pc(x.reduce((s, p) => s + p.won, 0), x.length)]; });
  const ex = live.filter(d => d.sd === -14 && d.qtr === 2), exc = ex.map(d => d.cost).sort((a, b) => a - b), example = { n: ex.length, cost: Math.round(100 * q(exc, 0.5)), counted: pc(ex.filter(d => d.cost >= BAR).length, ex.length) };
  // what the turnover rule left out of quarterbacks' records: drives by who lost the ball, and snaps on must-have drives
  const outD = mh.filter(d => d.out), kindOf = d => d.to.mark ? 'film' : d.to.kind === 'interception' ? 'pass' : d.snaps.some(p => p.play_id === d.to.play) ? 'catch' : 'run';
  const out = { drives: outD.length, catch: outD.filter(d => kindOf(d) === 'catch').length, run: outD.filter(d => kindOf(d) === 'run').length, pass: outD.filter(d => kindOf(d) === 'pass').length, film: outD.filter(d => kindOf(d) === 'film').length + left.filter(p => p.toMark).length, snaps: left.length, hinge: left.filter(p => p.share >= HBAR).length, wpa: r2(left.reduce((a, p) => a + p.wpa, 0)), all: plays.filter(p => p.nq).length, allWpa: r2(plays.filter(p => p.nq).reduce((a, p) => a + p.wpa, 0)) };
  const dir = path.join(__dirname, 'history'); fs.mkdirSync(dir, { recursive: true }); const k3 = a => Array.from(a, x => Math.round(x * 1000));
  fs.writeFileSync(path.join(dir, 'leverage.json'), JSON.stringify({ v: 3, seasons: [FIRST, LAST], live: B.LIVE, need: B.NEED, dims: B.DIMS, k: K, bar: BAR, hbar: HBAR, exp: k3(exp), mf: k3(mf), up: k3(up), dn: k3(dn), dexp: k3(dexp) }));
  fs.writeFileSync(path.join(dir, 'brady.json'), JSON.stringify({ v: 3, seasons: [FIRST, LAST], block: BLOCK, dr: B.DR, bar: BAR, hbar: HBAR, need: B.NEED, plays: plays.length, live: plays.filter(p => p.live).length, drives: mh.length, hinge: hinge.length, anchor, hanchor, audit, grid, example, calib, era, names,
    out,
    rows: keep.sort((a, b) => a.y - b.y || a.t - b.t || (a.pid < b.pid ? -1 : 1)).map(r => [r.pid, r.y, r.t, r.tm, r.n].concat(B.round(r.b), r.o)),
    games: { best: best.slice(0, 40).map(gRow), worst: best.slice(-15).reverse().map(gRow), most: gl.slice().sort((a, b) => b.d[0] - a.d[0] || net(b) - net(a)).slice(0, 25).map(gRow) } }));
  console.log('wrote', dir, fs.statSync(path.join(dir, 'leverage.json')).size, fs.statSync(path.join(dir, 'brady.json')).size, 'bytes;', keep.length, 'quarterback seasons;', Object.keys(names).length, 'quarterbacks;', ((Date.now() - t0) / 1000).toFixed(0) + 's');
  console.log('left out of quarterback records', JSON.stringify(out));
  console.log('drive bar', BAR, 'hinge bar', HBAR, JSON.stringify(hanchor), '\naudit', JSON.stringify(audit), '\ndrive expectation', dexp.join(' '));
  const car = {}; for (const r of keep) { if (r.t) continue; const c = car[r.pid] || (car[r.pid] = [0, 0, 0, 0, 0, 0]); c[0] += r.b[0]; c[1] += r.b[1]; c[2] += r.b[2]; c[3] += r.b[H0]; c[4] += r.b[H0 + 1]; c[5] += r.b[H0 + 2]; }
  console.log('careers by drives over expected:', Object.keys(car).sort((a, b) => (car[b][1] - car[b][2]) - (car[a][1] - car[a][2])).slice(0, 10).map(k => `${names[k][0]} ${car[k][1]}/${car[k][0]} +${(car[k][1] - car[k][2]).toFixed(1)}`).join(', '));
})().catch(e => { console.error(e); process.exit(1); });
