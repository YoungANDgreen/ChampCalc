/* Estimates the Brady Reps tables and the all-time record from nflverse play-by-play.
     node build/brady-history.js     writes build/history/leverage.json (the tables) and build/history/brady.json (the record)
   Completed seasons only: the tables do not move during a season. Re-run once a season is over. */
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const { csv, getBuf, REL, A } = require('./verse.js'), B = require('./brady.js');
const NOW = new Date(), SEASON = NOW.getUTCMonth() >= 6 ? NOW.getUTCFullYear() : NOW.getUTCFullYear() - 1;
const FIRST = +process.env.FIRST || 1999, LAST = +process.env.LAST || SEASON - 1, K = 20;
const num = x => (x === undefined || x === '' || x === 'NA' ? null : +x);
const COLS = ['week', 'qtr', 'down', 'ydstogo', 'yardline_100', 'game_seconds_remaining', 'score_differential', 'wp', 'wpa', 'epa', 'home_wp', 'fixed_drive', 'home_score', 'away_score', 'pass', 'rush', 'qb_dropback', 'qb_kneel', 'qb_spike', 'two_point_attempt', 'complete_pass', 'incomplete_pass', 'interception', 'passing_yards', 'pass_touchdown', 'sack', 'rushing_yards', 'rush_touchdown', 'fumble_lost'];
const BLOCK = B.BLOCK;

(async () => {
  const t0 = Date.now(), pos = {}, who = {};
  csv((await getBuf(`${REL}/players/players.csv`)).toString('utf8'), get => { const id = get('gsis_id'); if (id) { pos[id] = get('position'); who[id] = [get('display_name'), get('headshot') === 'NA' ? '' : (get('headshot') || '')]; } });
  const plays = [], drives = [];
  for (let y = FIRST; y <= LAST; y++) {
    const gz = await getBuf(`${REL}/pbp/play_by_play_${y}.csv.gz`); if (!gz) throw new Error('no play-by-play for ' + y);
    const tr = B.tracker(), mine = [];
    csv(zlib.gunzipSync(gz).toString('utf8'), get => {
      const st = get('season_type'); if (st !== 'REG' && st !== 'POST') return;
      const p = { season: y, type: st === 'POST' ? 1 : 0, game_id: get('game_id'), play_type: get('play_type'), posteam: get('posteam'), defteam: get('defteam'), home_team: get('home_team'), fixed_drive_result: get('fixed_drive_result') };
      for (const c of COLS) p[c] = num(get(c));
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
  // ---- the snap table: how often quarterbacks win a snap from each spot (down, distance, field position, clock, win probability) ----
  const mk = n => ({ n: new Float64Array(n), nS: new Float64Array(n) });
  const C = mk(B.SIZE), P = mk(B.SIZE / 20), G = mk(B.SIZE / 80); let tn = 0, ts = 0;
  for (const p of plays) { p.live = B.isLive(p.wp); if (!p.live) continue; p.cell = B.cellOf(p.wp, p.game_seconds_remaining, p.qtr, p.down, p.ydstogo, p.yardline_100); p.ok = p.epa > 0 ? 1 : 0;
    for (const [S, i] of [[C, p.cell], [P, Math.floor(p.cell / 20)], [G, Math.floor(p.cell / 80)]]) { S.n[i]++; S.nS[i] += p.ok; } tn++; ts += p.ok; }
  const exp = new Float64Array(B.SIZE);
  for (let c = 0; c < B.SIZE; c++) { const g = (G.nS[Math.floor(c / 80)] + K * ts / tn) / (G.n[Math.floor(c / 80)] + K), pa = (P.nS[Math.floor(c / 20)] + K * g) / (P.n[Math.floor(c / 20)] + K); exp[c] = Math.round(1000 * (C.nS[c] + K * pa) / (C.n[c] + K)) / 1000; }
  // ---- the drive table: what an empty drive does to the odds, by where the drive started ----
  const lg = x => B.logit(B.clip(x, 0.01, 0.99)), DC = { n: new Float64Array(B.DSIZE), sF: new Float64Array(B.DSIZE) }, DP = { n: new Float64Array(15), sF: new Float64Array(15) };
  const live = drives.filter(d => B.isLive(d.wp0) && d.gsr !== null && d.qtr !== null && d.wp1 !== null);
  for (const d of live) { d.cell = B.dCell(d.wp0, d.gsr, d.qtr); if (B.scored(d.res)) continue; const dl = lg(d.wp1) - lg(d.wp0); DC.n[d.cell]++; DC.sF[d.cell] += dl; DP.n[d.cell % 15]++; DP.sF[d.cell % 15] += dl; }
  const mf = new Float64Array(B.DSIZE); for (let c = 0; c < B.DSIZE; c++) mf[c] = Math.round(1000 * (DC.sF[c] + K * DP.sF[c % 15] / DP.n[c % 15]) / (DC.n[c] + K)) / 1000;
  for (const d of live) d.cost = B.costOf(d.wp0, mf[d.cell]);
  // the bar: what 95% of real fourth-quarter comeback chances carry (a drive that starts in the 4th quarter or overtime, down one score)
  const q = (a, f) => a[Math.floor(f * (a.length - 1))], r3 = x => Math.round(x * 1000) / 1000, r1 = x => Math.round(x * 10) / 10, pc = (a, b) => Math.round(1000 * a / (b || 1)) / 10;
  const chances = live.filter(d => d.qtr >= 4 && d.sd !== null && d.sd <= -1 && d.sd >= -8).map(d => d.cost).sort((a, b) => a - b), BAR = r3(q(chances, 0.05));
  const anchor = { n: chances.length, p1: r3(q(chances, 0.01)), p5: BAR, p10: r3(q(chances, 0.1)), p25: r3(q(chances, 0.25)), p50: r3(q(chances, 0.5)) };
  // ---- reps: every quarterback snap on a drive that clears the bar, offense tied or down one or two scores, game in doubt ----
  const isRep = p => p.live && B.needs(p.score_differential) && p.dv && p.dv.cost !== undefined && p.dv.cost >= BAR;
  const reps = plays.filter(isRep), eraSum = {};
  for (const p of reps) { p.e = exp[p.cell]; const e = eraSum[p.season] || (eraSum[p.season] = [0, 0]); e[0] += p.ok; e[1] += p.e; }
  const era = {}; for (const y in eraSum) era[y] = r3(eraSum[y][0] / eraSum[y][1]);
  const rows = {}, games = {};
  for (const p of plays) { if (!p.live) continue; const k = p.pid + '|' + p.season + '|' + p.type, r = rows[k] || (rows[k] = { pid: p.pid, y: p.season, t: p.type, tm: '', n: 0, b: new Array(B.ROW).fill(0) }); r.tm = A(p.posteam); r.n++;
    if (!isRep(p)) continue;
    B.tally(r.b, p.qtr >= 4 ? BLOCK : 0, p, p.ok, p.e); const o = 2 * BLOCK + 3 * B.bandOf(p.dv.cost); r.b[o]++; r.b[o + 1] += p.ok; r.b[o + 2] += p.e;
    const g = games[p.pid + '|' + p.game_id] || (games[p.pid + '|' + p.game_id] = { pid: p.pid, y: p.season, w: p.week, t: p.type, tm: A(p.posteam), opp: A(p.defteam), n: 0, won: 0, exp: 0, epa: 0, wpa: 0 }); g.n++; g.won += p.ok; g.exp += p.e * era[p.season]; g.epa += p.epa; g.wpa += p.wpa; }
  const career = {}; for (const k in rows) career[rows[k].pid] = (career[rows[k].pid] || 0) + rows[k].n;
  const keep = Object.values(rows).filter(r => career[r.pid] >= 200), names = {}; keep.forEach(r => { names[r.pid] = who[r.pid] || [r.pid, '']; });
  const gl = Object.values(games).filter(g => career[g.pid] >= 200), gRow = g => [g.pid, g.y, g.w, g.t, g.tm, g.opp, g.n, g.won, r1(g.exp), r1(g.epa), Math.round(g.wpa * 100) / 100], best = gl.filter(g => g.n >= 15).sort((a, b) => (b.won - b.exp) - (a.won - a.exp));
  // ---- the audit, from what happened ----
  const livePlays = plays.filter(p => p.live), rest = livePlays.filter(p => !isRep(p)), wonAfter = (s, ok) => { const x = s.filter(p => p.ok === ok); return pc(x.reduce((a, p) => a + p.won, 0), x.length); }, teamGames = new Set(plays.map(p => p.game_id + p.side)).size;
  const audit = { share: pc(reps.length, plays.length), perGame: r1(reps.length / teamGames), q: [1, 2, 3].map(k => pc(reps.filter(p => p.qtr === k).length, reps.length)).concat(pc(reps.filter(p => p.qtr >= 4).length, reps.length)), score: [pc(reps.filter(p => p.score_differential === 0).length, reps.length), pc(reps.filter(p => p.score_differential < 0 && p.score_differential >= -8).length, reps.length), pc(reps.filter(p => p.score_differential < -8).length, reps.length)], money: pc(reps.filter(p => p.down >= 3).length, reps.length), outside: pc(reps.filter(p => !(p.qtr >= 4 && p.score_differential >= -8)).length, reps.length), won: [wonAfter(reps, 1), wonAfter(reps, 0)], rest: [wonAfter(rest, 1), wonAfter(rest, 0)], rate: pc(reps.reduce((a, p) => a + p.ok, 0), reps.length) };
  const stages = [['1st quarter', d => d.qtr === 1], ['2nd quarter', d => d.qtr === 2 && d.gsr > 1920], ['Last 2:00 of the half', d => d.qtr === 2 && d.gsr <= 1920], ['3rd, first 7:30', d => d.qtr === 3 && d.gsr > 1350], ['3rd, last 7:30', d => d.qtr === 3 && d.gsr <= 1350], ['4th, 15:00 to 10:00', d => d.qtr === 4 && d.gsr > 600], ['4th, 10:00 to 5:00', d => d.qtr === 4 && d.gsr <= 600 && d.gsr > 300], ['4th, last 5:00', d => d.qtr === 4 && d.gsr <= 300], ['Overtime', d => d.qtr >= 5]];
  const states = [['Tied', d => d.sd === 0], ['Down 1 to 3', d => d.sd <= -1 && d.sd >= -3], ['Down 4 to 8', d => d.sd <= -4 && d.sd >= -8], ['Down 9 to 16', d => d.sd <= -9 && d.sd >= -16]];
  const grid = { stages: stages.map(s => s[0]), rows: states.map(([sl, sf]) => [sl, stages.map(([, tf]) => { const x = live.filter(d => sf(d) && tf(d)); if (x.length < 100) return null; const c = x.map(d => d.cost).sort((a, b) => a - b); return [Math.round(100 * q(c, 0.5)), Math.round(100 * x.filter(d => d.cost >= BAR).length / x.length)]; })]) };
  const calib = [[0.03, 0.05], [0.05, 0.07], [0.09, 0.11], [0.48, 0.52], [0.93, 0.95], [0.95, 0.97]].map(([a, b]) => { const x = plays.filter(p => p.wp >= a && p.wp < b); return [a, b, pc(x.reduce((s, p) => s + p.won, 0), x.length)]; });
  const ex = live.filter(d => d.sd === -14 && d.qtr === 2), exc = ex.map(d => d.cost).sort((a, b) => a - b), example = { n: ex.length, cost: Math.round(100 * q(exc, 0.5)), counted: pc(ex.filter(d => d.cost >= BAR).length, ex.length) };
  const dir = path.join(__dirname, 'history'); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'leverage.json'), JSON.stringify({ v: 2, seasons: [FIRST, LAST], live: B.LIVE, need: B.NEED, dims: B.DIMS, k: K, bar: BAR, exp: Array.from(exp, x => Math.round(x * 1000)), mf: Array.from(mf, x => Math.round(x * 1000)) }));
  fs.writeFileSync(path.join(dir, 'brady.json'), JSON.stringify({ v: 2, seasons: [FIRST, LAST], block: BLOCK, bar: BAR, need: B.NEED, plays: plays.length, live: livePlays.length, reps: reps.length, drives: live.length, anchor, audit, grid, example, calib, era, names,
    rows: keep.sort((a, b) => a.y - b.y || a.t - b.t || (a.pid < b.pid ? -1 : 1)).map(r => [r.pid, r.y, r.t, r.tm, r.n].concat(B.round(r.b))),
    games: { best: best.slice(0, 40).map(gRow), worst: best.slice(-15).reverse().map(gRow), most: gl.slice().sort((a, b) => b.n - a.n).slice(0, 25).map(gRow) } }));
  console.log('wrote', dir, fs.statSync(path.join(dir, 'leverage.json')).size, fs.statSync(path.join(dir, 'brady.json')).size, 'bytes;', keep.length, 'quarterback seasons;', Object.keys(names).length, 'quarterbacks;', ((Date.now() - t0) / 1000).toFixed(0) + 's');
  console.log('bar', BAR, 'anchor', JSON.stringify(anchor), 'audit', JSON.stringify(audit), 'example', JSON.stringify(example));
})().catch(e => { console.error(e); process.exit(1); });
