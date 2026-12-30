/* NFL Verse build: nflverse play-by-play + weekly player stats -> team and player metrics (EPA, WPA, success, CPOE),
   weekly storylines, game breakdowns and franchise record books since 1999. Writes public/data/verse*.json. */
const fs = require('fs'), path = require('path'), zlib = require('zlib'), BR = require('./brady.js'), X = require('./extra.js');
const REL = 'https://github.com/nflverse/nflverse-data/releases/download';
const FIRST = 1999;
const FR = { LA: 'LAR', WAS: 'WSH', STL: 'LAR', SD: 'LAC', OAK: 'LV', LAR: 'LAR', WSH: 'WSH' };
const A = x => FR[x] || x;
const clean = d => { let s = String(d).replace(/\s+/g, ' ').replace(/\((?:Shotgun|No Huddle|No Huddle, Shotgun|Run formation|Pass formation|Punt formation|Field Goal formation|Kick formation)\)\s*/gi, '').replace(/\b\d{1,2}-(?=[A-Z][A-Za-z']*\.)/g, '').replace(/\s*Penalty on (?:(?!enforced|Penalty on).)*?declined\./gi, '').replace(/,\s*Center-.*$/, '.'); const cut = s.search(/\s(The Replay Official|Play Challenged|\*\* Injury Update)/); if (cut > 30) s = s.slice(0, cut); return s.length > 190 ? s.slice(0, 187).replace(/\s+\S*$/, '') + '\u2026' : s; };
const num = x => (x === undefined || x === '' || x === 'NA' ? null : +x);
const r3 = x => (x === null || x === undefined || !isFinite(x) ? null : Math.round(x * 1000) / 1000);
const r1 = x => Math.round(x * 10) / 10;

// NFLVERSE_CACHE=<dir> keeps downloads on disk between runs; handy when working on the history script
async function getBuf(url) {
  const dir = process.env.NFLVERSE_CACHE, file = dir && path.join(dir, url.split('/').pop());
  if (file && fs.existsSync(file)) return fs.readFileSync(file);
  for (let i = 0; i < 4; i++) {
    try { const r = await fetch(url, { headers: { 'user-agent': 'champcalc-build' } }); if (r.ok) { const b = Buffer.from(await r.arrayBuffer()); if (file) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, b); } return b; } if (r.status === 404) return null; }
    catch (e) { }
    await new Promise(r => setTimeout(r, 1500 * (i + 1)));
  }
  throw new Error('Could not fetch ' + url);
}
// streaming-ish CSV reader: calls cb(get) per row where get(name) returns the raw field
function csv(text, cb) {
  let i = 0, row = [], head = null, idx = null; const n = text.length, get = k => row[idx[k]];
  const emit = () => { if (!head) { head = row; idx = {}; head.forEach((h, j) => { idx[h] = j; }); } else if (row.length > 1) cb(get); row = []; };
  while (i < n) {
    if (text.charCodeAt(i) === 34) {
      let j = i + 1, s = '';
      for (;;) { const k = text.indexOf('"', j); if (k < 0) { s += text.slice(j); j = n; break; } if (text.charCodeAt(k + 1) === 34) { s += text.slice(j, k + 1); j = k + 2; } else { s += text.slice(j, k); j = k + 1; break; } }
      row.push(s); i = j;
      if (text.charCodeAt(i) === 44) i++; else { if (text.charCodeAt(i) === 13) i++; if (text.charCodeAt(i) === 10) i++; emit(); }
    } else {
      let j = i; while (j < n) { const d = text.charCodeAt(j); if (d === 44 || d === 10) break; j++; }
      let f = text.slice(i, j); if (f.charCodeAt(f.length - 1) === 13) f = f.slice(0, -1);
      row.push(f); if (j >= n || text.charCodeAt(j) === 10) emit(); i = j + 1;
    }
  }
  if (row.length) emit();
}
function rng32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* ---------- mock fixture for offline tests ---------- */
function mockData(season) {
  const rnd = rng32(7), T = ['BUF', 'MIA', 'NE', 'NYJ', 'BAL', 'CIN', 'CLE', 'PIT', 'HOU', 'IND', 'JAX', 'TEN', 'DEN', 'KC', 'LV', 'LAC', 'DAL', 'NYG', 'PHI', 'WAS', 'CHI', 'DET', 'GB', 'MIN', 'ATL', 'CAR', 'NO', 'TB', 'ARI', 'LA', 'SF', 'SEA'];
  const plays = [], box = [], hist = [];
  const ppl = {}; T.forEach((t, i) => { ppl[t] = { qb: ['00-Q' + i, 'Q.Back' + i, 'Quinn Back' + i], rb: ['00-R' + i, 'R.Runner' + i, 'Ray Runner' + i], wr: ['00-W' + i, 'W.Catch' + i, 'Will Catch' + i] }; });
  for (let wk = 1; wk <= 14; wk++) {
    const o = T.slice().sort(() => rnd() - 0.5);
    for (let g = 0; g < 32; g += 2) {
      const h = o[g], a = o[g + 1], gid = `${season}_${String(wk).padStart(2, '0')}_${a}_${h}`; let hs = 0, as = 0, wp = 0.5, secs = 3600; const st = {};
      [h, a].forEach(t => { st[t] = { py: 0, ptd: 0, int: 0, cmp: 0, att: 0, ry: 0, car: 0, rtd: 0, rec: 0, tgt: 0, recy: 0, rectd: 0 }; });
      for (let k = 0; k < 120; k++) {
        const pos = k % 2 ? h : a, def = pos === h ? a : h, pass = rnd() < 0.58, yards = Math.round(pass ? (rnd() < 0.62 ? rnd() * 22 : 0) : rnd() * 9 - 1), epa = (yards - 4.5) / 6 + (rnd() - 0.5), td = rnd() < 0.035, dwp = (pos === h ? 1 : -1) * epa * 0.03 * (1 + (3600 - secs) / 1800) * (wp > 0.95 || wp < 0.05 ? 0.1 : 1);
        if (td) { if (pos === h) hs += 7; else as += 7; }
        const wp0 = wp; wp = Math.min(0.995, Math.max(0.005, wp + dwp)); const s = st[pos], P = ppl[pos];
        if (pass) { s.att++; if (yards > 0) { s.cmp++; s.py += yards; s.rec++; s.recy += yards; if (td) { s.ptd++; s.rectd++; } } else if (rnd() < 0.04) s.int++; s.tgt++; } else { s.car++; s.ry += yards; if (td) s.rtd++; }
        plays.push({ yardline_100: 20 + Math.floor(rnd() * 60), qb_kneel: 0, qb_spike: 0, two_point_attempt: 0, pass_touchdown: pass && td ? 1 : 0, rush_touchdown: !pass && td ? 1 : 0, game_id: gid, week: wk, home_team: h, away_team: a, posteam: pos, defteam: def, qtr: Math.min(4, 1 + Math.floor(k / 30)), down: 1 + k % 4, ydstogo: 10, play_type: pass ? 'pass' : 'run', yards_gained: yards, epa, wpa: (pos === h ? 1 : -1) * (wp - wp0), wp: pos === h ? wp0 : 1 - wp0, home_wp: wp0, success: epa > 0 ? 1 : 0, pass: pass ? 1 : 0, rush: pass ? 0 : 1, qb_dropback: pass ? 1 : 0, cpoe: pass ? (yards > 0 ? 30 : -60) + rnd() * 20 : null,
          passer_id: pass ? P.qb[0] : null, passer: pass ? P.qb[1] : null, rusher_id: pass ? null : P.rb[0], rusher: pass ? null : P.rb[1], receiver_id: pass ? P.wr[0] : null, receiver: pass ? P.wr[1] : null, touchdown: td ? 1 : 0, interception: 0, fumble_lost: 0, sack: 0, desc: `(${15 - (k % 15)}:00) ${pass ? P.qb[1] + ' pass to ' + P.wr[1] : P.rb[1] + ' run'} for ${yards} yards${td ? ', TOUCHDOWN' : ''}.`, score_differential: pos === h ? hs - as : as - hs, game_seconds_remaining: secs, third_down_converted: 0, third_down_failed: 0, total_home_score: hs, total_away_score: as, season_type: 'REG' });
        secs -= 30;
      }
      if (hs === as) hs += 3;
      plays.filter(p => p.game_id === gid).forEach(p => { p.home_score = hs; p.away_score = as; });
      [h, a].forEach(t => { const s = st[t], P = ppl[t], opp = t === h ? a : h, b = { season, week: wk, season_type: 'REG', team: t, opponent_team: opp, headshot_url: '' };
        box.push(Object.assign({ player_id: P.qb[0], player_display_name: P.qb[2], position: 'QB', completions: s.cmp, attempts: s.att, passing_yards: s.py, passing_tds: s.ptd, passing_interceptions: s.int }, b));
        box.push(Object.assign({ player_id: P.rb[0], player_display_name: P.rb[2], position: 'RB', carries: s.car, rushing_yards: s.ry, rushing_tds: s.rtd }, b));
        box.push(Object.assign({ player_id: P.wr[0], player_display_name: P.wr[2], position: 'WR', receptions: s.rec, targets: s.tgt, receiving_yards: s.recy, receiving_tds: s.rectd }, b)); });
    }
  }
  for (let y = season - 4; y < season; y++) for (const t of T) for (let wk = 1; wk <= 17; wk++) { hist.push({ season: y, week: wk, season_type: 'REG', team: t, opponent_team: T[(T.indexOf(t) + wk) % 32], player_id: 'H' + t, player_display_name: 'Old ' + t + ' QB', position: 'QB', passing_yards: Math.round(180 + rnd() * 220), passing_tds: Math.round(rnd() * 4), rushing_yards: 0, receiving_yards: 0 }); hist.push({ season: y, week: wk, season_type: 'REG', team: t, opponent_team: 'X', player_id: 'HR' + t, player_display_name: 'Old ' + t + ' RB', position: 'RB', rushing_yards: Math.round(40 + rnd() * 120), rushing_tds: Math.round(rnd() * 2), carries: 18 }); }
  return { plays, box, hist };
}

const PBP_COLS = ['yardline_100', 'qb_kneel', 'qb_spike', 'two_point_attempt', 'pass_touchdown', 'rush_touchdown', 'game_id', 'week', 'season_type', 'home_team', 'away_team', 'posteam', 'defteam', 'qtr', 'down', 'ydstogo', 'play_type', 'yards_gained', 'epa', 'wpa', 'wp', 'home_wp', 'success', 'pass', 'rush', 'qb_dropback', 'cpoe', 'passer_id', 'passer', 'rusher_id', 'rusher', 'receiver_id', 'receiver', 'passer_player_id', 'passer_player_name', 'rusher_player_id', 'rusher_player_name', 'receiver_player_id', 'receiver_player_name', 'touchdown', 'interception', 'fumble_lost', 'sack', 'desc', 'score_differential', 'game_seconds_remaining', 'third_down_converted', 'third_down_failed', 'total_home_score', 'total_away_score', 'home_score', 'away_score', 'fixed_drive', 'fixed_drive_result', 'complete_pass', 'incomplete_pass', 'passing_yards', 'rushing_yards', 'play_id'];
const NUMS = new Set(['yardline_100', 'qb_kneel', 'qb_spike', 'two_point_attempt', 'pass_touchdown', 'rush_touchdown', 'week', 'qtr', 'down', 'ydstogo', 'yards_gained', 'epa', 'wpa', 'wp', 'home_wp', 'success', 'pass', 'rush', 'qb_dropback', 'cpoe', 'touchdown', 'interception', 'fumble_lost', 'sack', 'score_differential', 'game_seconds_remaining', 'third_down_converted', 'third_down_failed', 'total_home_score', 'total_away_score', 'home_score', 'away_score', 'fixed_drive', 'complete_pass', 'incomplete_pass', 'passing_yards', 'rushing_yards']);
const BOX_NUM = ['week', 'completions', 'attempts', 'passing_yards', 'passing_tds', 'passing_interceptions', 'sacks_suffered', 'passing_epa', 'carries', 'rushing_yards', 'rushing_tds', 'receptions', 'targets', 'receiving_yards', 'receiving_tds', 'def_sacks', 'def_interceptions'];
const low = s => s.toLowerCase().replace(' tds', ' touchdowns');
const HSTATS = { passing_yards: 'Passing yards', passing_tds: 'Passing TDs', rushing_yards: 'Rushing yards', rushing_tds: 'Rushing TDs', receiving_yards: 'Receiving yards', receptions: 'Receptions', receiving_tds: 'Receiving TDs', def_sacks: 'Sacks' };

// the owner's film calls on whose turnover a play was (build/film-grades.csv); the rule itself is in build/brady.js
const FILM = BR.film(__dirname);
async function loadReal(season) {
  const plays = [], box = [];
  const gz = await getBuf(`${REL}/pbp/play_by_play_${season}.csv.gz`); if (!gz) throw new Error('no play-by-play for ' + season);
  csv(zlib.gunzipSync(gz).toString('utf8'), get => { const p = {}; for (const c of PBP_COLS) { const v = get(c); p[c] = NUMS.has(c) ? num(v) : (v === 'NA' || v === undefined ? null : v); } p.passer_id = p.passer_id || p.passer_player_id; p.passer = p.passer || p.passer_player_name; p.rusher_id = p.rusher_id || p.rusher_player_id; p.rusher = p.rusher || p.rusher_player_name; p.receiver_id = p.receiver_id || p.receiver_player_id; p.receiver = p.receiver || p.receiver_player_name; BR.tdFloor(p, BR.scoredBy(p.touchdown, get('td_team'), p.posteam, p.defteam)); BR.turnover(p, get, FILM.marks); plays.push(p); });
  const readBox = (text, out, yr) => csv(text, get => { if (get('season_type') !== 'REG') return; const b = { season: yr, season_type: 'REG', team: get('team'), opponent_team: get('opponent_team'), player_id: get('player_id'), player_display_name: get('player_display_name'), position: get('position'), headshot_url: get('headshot_url') }; for (const c of BOX_NUM) b[c] = num(get(c)) || 0; out.push(b); });
  const cur = await getBuf(`${REL}/stats_player/stats_player_week_${season}.csv`); if (cur) readBox(cur.toString('utf8'), box, season);
  return { plays, box, history: async each => { for (let y = FIRST; y < season; y++) { const b = await getBuf(`${REL}/stats_player/stats_player_week_${y}.csv`); if (!b) continue; const rows = []; readBox(b.toString('utf8'), rows, y); each(rows, y); } } };
}

module.exports = async function (OUT, season, useMock) {
  const t0 = Date.now(); let plays, box, history;
  if (useMock) { const m = mockData(season); plays = m.plays; box = m.box; history = async each => { const by = {}; m.hist.forEach(r => (by[r.season] = by[r.season] || []).push(r)); Object.keys(by).forEach(y => each(by[y], +y)); }; }
  else ({ plays, box, history } = await loadReal(season));
  if (!box.length) throw new Error('weekly player stats missing for ' + season);
  const post = plays.filter(p => p.season_type === 'POST' && p.game_id);
  plays = plays.filter(p => p.season_type === 'REG' && p.game_id);
  if (plays.length < 500) throw new Error('play-by-play too small: ' + plays.length);
  post.concat(plays).forEach(p => { p.home_team = A(p.home_team); p.away_team = A(p.away_team); p.posteam = p.posteam ? A(p.posteam) : null; p.defteam = p.defteam ? A(p.defteam) : null; });
  box.forEach(b => { b.team = A(b.team); b.opponent_team = A(b.opponent_team); });
  // schedule and lines, play charting, tracking numbers and weekly rosters: all optional, the Verse builds without any of them
  const HX = { getBuf, REL, A, csv }, opt = async f => { try { return useMock ? null : await f(); } catch (e) { console.log('Verse extra skipped:', e.message); return null; } };
  const SC = await opt(() => X.schedule(season, HX)), FT = await opt(() => X.charting(season, HX)), NG = await opt(() => X.nextgen(season, HX)), OUTS = await opt(() => X.missing(season, box, HX));
  let PW = null; try { const CH = JSON.parse(fs.readFileSync(path.join(__dirname, 'history', 'careers.json'), 'utf8')); if (SC && CH.elo && CH.seasons[1] === season - 1) PW = X.power(SC, CH.elo); } catch (e) { console.log('Ratings skipped:', e.message); }
  const teams = Array.from(new Set(plays.map(p => p.home_team))).sort(), weeks = Array.from(new Set(plays.map(p => p.week))).sort((a, b) => a - b);
  // a week counts once every one of its games has a final score
  const games = {}; for (const p of plays) { const g = games[p.game_id] || (games[p.game_id] = { id: p.game_id, week: p.week, home: p.home_team, away: p.away_team, hs: p.home_score, as: p.away_score, plays: [] }); g.plays.push(p); if (p.home_score !== null) { g.hs = p.home_score; g.as = p.away_score; } }
  const G = Object.values(games).filter(g => g.hs !== null && g.as !== null && g.plays.length > 60);
  const doneWeeks = weeks.filter(w => G.some(g => g.week === w)), last = doneWeeks[doneWeeks.length - 1];
  // the default week is the latest one with most of its games in, so a lone Thursday game does not become the front page
  const W = doneWeeks.slice().reverse().find(w => G.filter(g => g.week === w).length >= 10) || last;
  const real = p => (p.pass === 1 || p.rush === 1) && p.epa !== null && p.posteam;
  const clutch = p => p.qtr >= 4 && p.score_differential !== null && Math.abs(p.score_differential) <= 8;
  const garbage = p => p.wp !== null && (p.wp < 0.05 || p.wp > 0.95);
  const boxKey = {}; box.forEach(b => { boxKey[b.player_id + '|' + b.week] = b; });
  const meta = {}; box.forEach(b => { const m = meta[b.player_id] || (meta[b.player_id] = { name: b.player_display_name, pos: b.position, head: b.headshot_url || '', team: b.team, wk: 0 }); if (b.week >= m.wk) { m.wk = b.week; m.team = b.team; if (b.headshot_url) m.head = b.headshot_url; } });

  /* ---- per team, per game ---- */
  const blank = () => ({ n: 0, epa: 0, suc: 0, pn: 0, pepa: 0, rn: 0, repa: 0, wpa: 0, expl: 0, cn: 0, cepa: 0, cwpa: 0, gepa: 0, to: 0, sk: 0, t3: 0, t3c: 0, yds: 0 });
  const add = (s, p) => { s.n++; s.epa += p.epa; s.suc += p.success || 0; s.wpa += p.wpa || 0; s.yds += p.yards_gained || 0; if (p.pass === 1) { s.pn++; s.pepa += p.epa; if ((p.yards_gained || 0) >= 20) s.expl++; } else { s.rn++; s.repa += p.epa; if ((p.yards_gained || 0) >= 10) s.expl++; } if (clutch(p)) { s.cn++; s.cepa += p.epa; s.cwpa += p.wpa || 0; } if (garbage(p)) s.gepa += p.epa; if (p.interception === 1 || p.fumble_lost === 1) s.to++; if (p.sack === 1) s.sk++; if (p.third_down_converted === 1) { s.t3++; s.t3c++; } else if (p.third_down_failed === 1) s.t3++; };
  const TG = {}; teams.forEach(t => { TG[t] = {}; });
  const PG = {}; // player-game from play-by-play
  const pg = (id, name, team, opp, g) => { const k = id + '|' + g.week; return PG[k] || (PG[k] = { id, name, team, opp, week: g.week, gid: g.id, db: 0, dbEpa: 0, dbWpa: 0, dbSuc: 0, cp: 0, cpN: 0, car: 0, rEpa: 0, rWpa: 0, tgt: 0, tEpa: 0, tWpa: 0, cWpa: 0, gEpa: 0, pEpa: 0, gPos: 0, out: 0, outWpa: 0 }); };
  for (const g of G) {
    const o = { [g.home]: { off: blank(), def: blank() }, [g.away]: { off: blank(), def: blank() } };
    let minH = 1, maxH = 0, minHq = 1, maxHq = 1, exc = 0; const wp = [], big = [];
    for (const p of g.plays) {
      if (p.home_wp !== null && p.game_seconds_remaining !== null) { const t = p.qtr >= 5 ? 3600 + Math.max(0, 600 - p.game_seconds_remaining) : 3600 - p.game_seconds_remaining; if (p.posteam && p.home_wp < minH) { minH = p.home_wp; minHq = p.qtr; } if (p.posteam && p.home_wp > maxH) { maxH = p.home_wp; maxHq = p.qtr; } wp.push([t, p.home_wp]); }
      if (p.wpa !== null && p.posteam) { exc += Math.abs(p.wpa); if (Math.abs(p.wpa) >= 0.08 && p.desc) big.push({ w: r3(p.wpa), team: p.posteam, q: p.qtr, d: clean(p.desc) }); }
      if (!real(p) || !o[p.posteam] || !o[p.defteam]) continue;
      add(o[p.posteam].off, p); add(o[p.defteam].def, p);
      // a turnover that was not the passer's or the runner's (a teammate lost the ball after the catch or a lateral, or film says so): the play is
      // left out of his WPA, EPA and every rate; what it would have cost him is kept beside the totals. The team and the player who lost it keep it.
      if (p.nq === 1 && (p.qb_dropback === 1 ? p.passer_id : p.rusher_id)) { const x = p.qb_dropback === 1 ? pg(p.passer_id, p.passer, p.posteam, p.defteam, g) : pg(p.rusher_id, p.rusher, p.posteam, p.defteam, g); x.out++; x.outWpa += p.wpa || 0; }
      else if (p.qb_dropback === 1 && p.passer_id) { const x = pg(p.passer_id, p.passer, p.posteam, p.defteam, g); x.db++; x.dbEpa += p.epa; x.dbWpa += p.wpa || 0; x.dbSuc += p.success || 0; if (p.cpoe !== null) { x.cp += p.cpoe; x.cpN++; } if (clutch(p)) x.cWpa += p.wpa || 0; if (garbage(p)) x.gEpa += p.epa; if (p.epa > 0) { x.pEpa += p.epa; if (garbage(p)) x.gPos += p.epa; } }
      else if (p.rush === 1 && p.rusher_id) { const x = pg(p.rusher_id, p.rusher, p.posteam, p.defteam, g); x.car++; x.rEpa += p.epa; x.rWpa += p.wpa || 0; if (clutch(p)) x.cWpa += p.wpa || 0; if (p.epa > 0) { x.pEpa += p.epa; if (garbage(p)) x.gPos += p.epa; } }
      if (p.pass === 1 && p.receiver_id) { const x = pg(p.receiver_id, p.receiver, p.posteam, p.defteam, g); x.tgt++; x.tEpa += p.epa; x.tWpa += p.wpa || 0; }
    }
    const hw = g.hs > g.as; g.winner = g.hs === g.as ? null : (hw ? g.home : g.away); g.minWin = g.winner ? (hw ? minH : 1 - maxH) : null; g.minWinQ = hw ? minHq : maxHq; g.exc = exc;
    const step = Math.max(1, Math.floor(wp.length / 60)); g.wp = wp.filter((_, i) => i % step === 0 || i === wp.length - 1).map(x => [Math.round(x[0]), Math.round(x[1] * 1000) / 1000]);
    g.big = big.sort((a, b) => Math.abs(b.w) - Math.abs(a.w)).slice(0, 5);
    TG[g.home][g.week] = Object.assign(o[g.home], { opp: g.away, home: true, pf: g.hs, pa: g.as, gid: g.id }); TG[g.away][g.week] = Object.assign(o[g.away], { opp: g.home, home: false, pf: g.as, pa: g.hs, gid: g.id });
  }
  /* ---- season team metrics + ranks ---- */
  const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);
  const TM = {}; for (const t of teams) {
    const gs = Object.keys(TG[t]).map(Number).sort((a, b) => a - b).map(w => TG[t][w]), o = blank(), d = blank();
    for (const k of Object.keys(o)) { o[k] = sum(gs, g => g.off[k]); d[k] = sum(gs, g => g.def[k]); }
    const w = gs.filter(g => g.pf > g.pa).length, l = gs.filter(g => g.pf < g.pa).length;
    TM[t] = { g: gs.length, w, l, ppg: sum(gs, g => g.pf) / gs.length, papg: sum(gs, g => g.pa) / gs.length, ypg: o.yds / gs.length, yapg: d.yds / gs.length,
      oEpa: o.epa / o.n, oSuc: o.suc / o.n, oPass: o.pepa / Math.max(1, o.pn), oRush: o.repa / Math.max(1, o.rn), oExpl: o.expl / o.n, o3: o.t3c / Math.max(1, o.t3), oTo: o.to, oWpa: o.wpa, oClutch: o.cepa / Math.max(1, o.cn), oClutchWpa: o.cwpa, oGarb: o.gepa, passRate: o.pn / o.n,
      dEpa: d.epa / d.n, dSuc: d.suc / d.n, dPass: d.pepa / Math.max(1, d.pn), dRush: d.repa / Math.max(1, d.rn), dExpl: d.expl / d.n, d3: d.t3c / Math.max(1, d.t3), dTo: d.to, dSk: d.sk, dWpa: -d.wpa, dClutch: d.cepa / Math.max(1, d.cn), net: o.epa / o.n - d.epa / d.n };
  }
  const HI = ['ppg', 'ypg', 'oEpa', 'oSuc', 'oPass', 'oRush', 'oExpl', 'o3', 'oWpa', 'oClutch', 'oClutchWpa', 'dTo', 'dSk', 'dWpa', 'net'], LO = ['papg', 'yapg', 'oTo', 'dEpa', 'dSuc', 'dPass', 'dRush', 'dExpl', 'd3', 'dClutch'];
  const RK = {}; for (const k of HI.concat(LO)) { const s = teams.slice().sort((a, b) => HI.includes(k) ? TM[b][k] - TM[a][k] : TM[a][k] - TM[b][k]); s.forEach((t, i) => { (RK[t] = RK[t] || {})[k] = i + 1; }); }
  /* ---- season player metrics ---- */
  const PS = {}; for (const k in PG) { const x = PG[k], s = PS[x.id] || (PS[x.id] = { id: x.id, name: x.name, g: 0, db: 0, dbEpa: 0, dbWpa: 0, dbSuc: 0, cp: 0, cpN: 0, car: 0, rEpa: 0, rWpa: 0, tgt: 0, tEpa: 0, tWpa: 0, cWpa: 0, gEpa: 0, pEpa: 0, gPos: 0, out: 0, outWpa: 0, py: 0, ptd: 0, int: 0, cmp: 0, att: 0, ry: 0, rtd: 0, rec: 0, recy: 0, rectd: 0 }); s.g++; for (const f of ['db', 'dbEpa', 'dbWpa', 'dbSuc', 'cp', 'cpN', 'car', 'rEpa', 'rWpa', 'tgt', 'tEpa', 'tWpa', 'cWpa', 'gEpa', 'pEpa', 'gPos', 'out', 'outWpa']) s[f] += x[f]; }
  box.forEach(b => { const s = PS[b.player_id]; if (!s) return; s.py += b.passing_yards || 0; s.ptd += b.passing_tds || 0; s.int += b.passing_interceptions || 0; s.cmp += b.completions || 0; s.att += b.attempts || 0; s.ry += b.rushing_yards || 0; s.rtd += b.rushing_tds || 0; s.rec += b.receptions || 0; s.recy += b.receiving_yards || 0; s.rectd += b.receiving_tds || 0; });
  const info = id => meta[id] || { name: (PS[id] || {}).name || id, pos: '', head: '', team: '' };
  const minDb = Math.max(60, 14 * doneWeeks.length);
  const qbs = Object.values(PS).filter(s => s.db >= minDb).map(s => { const m = info(s.id), tot = s.dbEpa + s.rEpa, plays2 = s.db + s.car; return { id: s.id, name: m.name, team: m.team, head: m.head, g: s.g, db: s.db, epa: r3(tot / plays2), wpa: r3(s.dbWpa + s.rWpa), wpaPer: r3(100 * (s.dbWpa + s.rWpa) / plays2), suc: r3(s.dbSuc / s.db), cpoe: s.cpN ? r1(s.cp / s.cpN) : null, clutchWpa: r3(s.cWpa), garb: r3(s.gEpa), garbShare: s.pEpa > 0 ? r3(s.gPos / s.pEpa) : null, cmp: s.cmp, att: s.att, yds: s.py, td: s.ptd, int: s.int, ry: s.ry, rtd: s.rtd, out: s.out ? [s.out, r3(s.outWpa)] : undefined }; });
  const z = (list, f) => { const m = sum(list, f) / list.length, sd = Math.sqrt(sum(list, x => (f(x) - m) ** 2) / list.length) || 1; return x => (f(x) - m) / sd; };
  if (qbs.length > 3) { const ze = z(qbs, q => q.epa), zw = z(qbs, q => q.wpaPer); qbs.forEach(q => { q.gap = r3(zw(q) - ze(q)); }); const e = qbs.slice().sort((a, b) => b.epa - a.epa), w = qbs.slice().sort((a, b) => b.wpa - a.wpa), c = qbs.slice().sort((a, b) => b.clutchWpa - a.clutchWpa); qbs.forEach(q => { q.epaRk = e.indexOf(q) + 1; q.wpaRk = w.indexOf(q) + 1; q.clutchRk = c.indexOf(q) + 1; }); }
  const rbs = Object.values(PS).filter(s => s.car >= Math.max(30, 6 * doneWeeks.length) && info(s.id).pos !== 'QB').map(s => { const m = info(s.id); return { id: s.id, name: m.name, team: m.team, head: m.head, pos: m.pos, g: s.g, car: s.car, yds: s.ry, td: s.rtd, epa: r3(s.rEpa / s.car), wpa: r3(s.rWpa), rec: s.rec, recy: s.recy }; });
  const wrs = Object.values(PS).filter(s => s.tgt >= Math.max(20, 4 * doneWeeks.length)).map(s => { const m = info(s.id); return { id: s.id, name: m.name, team: m.team, head: m.head, pos: m.pos, g: s.g, tgt: s.tgt, rec: s.rec, yds: s.recy, td: s.rectd, epa: r3(s.tEpa / s.tgt), wpa: r3(s.tWpa) }; });

  /* ---- Brady Drives and the hinge snaps inside them (the rules are in build/brady.js) ---- */
  const ADJ = X.oppAdjust(G.reduce((a, g) => a.concat(g.plays), []), qbs); if (NG) qbs.forEach(q => { if (NG[q.id]) q.ngs = NG[q.id]; });
  let brady = null;
  try {
    const dir = path.join(__dirname, 'history'), LV = JSON.parse(fs.readFileSync(path.join(dir, 'leverage.json'))), BH = JSON.parse(fs.readFileSync(path.join(dir, 'brady.json')));
    if (LV.v !== 3 || BH.v !== 3) throw new Error('history files predate this definition; run build/brady-history.js');
    const BK = BR.BLOCK, H0 = BR.DR, A0 = BR.DR + BK, BAR = LV.bar, HBAR = LV.hbar, rows = {}, bgame = {}, chart = {}, snaps = [], r10 = x => Math.round(x * 10) / 10, r100 = x => Math.round(x * 100) / 100;
    const when = (qtr, gsr) => { const s = qtr >= 5 ? gsr : gsr - (4 - qtr) * 900; return (qtr >= 5 ? 'OT ' : 'Q' + qtr + ' ') + Math.floor(s / 60) + ':' + String(Math.round(s % 60)).padStart(2, '0'); };
    const done = new Set(G.map(g => g.id)), feed = plays.filter(p => done.has(p.game_id)).map(p => [p, 0]).concat(post.filter(p => p.home_score !== null).map(p => [p, 1]));
    const tr = BR.tracker(); for (const [p] of feed) tr.push(p);
    const D = tr.end(); for (const d of D.values()) d.cost = BR.isLive(d.wp0) && d.gsr !== null && d.qtr !== null ? BR.costOf(d.wp0, LV.mf[BR.dCell(d.wp0, d.gsr, d.qtr)] / 1000) : -1;
    const row = (pid, stage) => rows[pid + '|' + stage] || (rows[pid + '|' + stage] = { pid, t: stage, n: 0, b: new Array(BR.ROW).fill(0), o: [0, 0] });   // o: drives and snaps left out of his record
    const game = (pid, p, stage) => bgame[pid + '|' + p.game_id] || (bgame[pid + '|' + p.game_id] = { pid, t: stage, gid: p.game_id, w: p.week, tm: p.posteam, opp: p.defteam, d: [0, 0, 0, 0], n: 0, won: 0, exp: 0, epa: 0, wpa: 0, s: new Array(BK).fill(0), cue: [] });
    // the quarterback's graded snaps: who took the most on each drive, and which came on a must-have drive
    for (const [p, stage] of feed) {
      if (!p.posteam || !BR.gradable(p)) continue;
      const pid = p.qb_dropback === 1 && p.passer_id ? p.passer_id : (p.rush === 1 && p.rusher_id && info(p.rusher_id).pos === 'QB' ? p.rusher_id : null); if (!pid) continue;
      const dv = D.get(p.game_id + '|' + (p.posteam === p.home_team ? 1 : 0) + '|' + p.fixed_drive);
      if (dv) { (dv.by = dv.by || {})[pid] = (dv.by[pid] || 0) + 1; if (!dv.p0) { dv.p0 = p; dv.stage = stage; } }
      if (!BR.isLive(p.wp)) continue; row(pid, stage).n++;
      if (!BR.mustHave(dv, BAR) || !BR.needs(p.score_differential)) continue;
      const c = BR.cellOf(p.wp, p.game_seconds_remaining, p.qtr, p.down, p.ydstogo, p.yardline_100), st = BR.stake(p.wp, LV.up[c] / 1000, LV.dn[c] / 1000);
      snaps.push({ p, pid, stage, dv, e: LV.exp[c] / 1000, ok: p.epa > 0 ? 1 : 0, hinge: st.share >= HBAR, share: st.share, out: p.nq === 1 });   // out: a teammate's turnover, in nobody's record
    }
    const mh = Array.from(D.values()).filter(d => BR.mustHave(d, BAR) && d.by); for (const d of mh) { d.pid = BR.credit(d.by); d.pts = BR.scored(d.res) ? 1 : 0; d.td = d.res === 'Touchdown' ? 1 : 0; d.x = LV.dexp[BR.sCell(d)] / 1000; d.out = BR.endedByOther(d, d.pid) ? 1 : 0; }
    // a drive that ended on a turnover its quarterback did not commit, and a snap a teammate turned over, are left out of the record and of the expectation
    const mhQ = mh.filter(d => !d.out), counted = snaps.filter(x => !x.out);
    // grade this season against this season: scale the all-era expectations by what the league has actually done
    const ratio = (a, b) => b > 0 ? Math.round(1000 * a / b) / 1000 : 1, sumOf = (a, f) => a.reduce((t, x) => t + f(x), 0), hs = counted.filter(x => x.hinge);
    const era = [ratio(sumOf(mhQ, d => d.pts), sumOf(mhQ, d => d.x)), ratio(sumOf(hs, x => x.ok), sumOf(hs, x => x.e)), ratio(sumOf(counted, x => x.ok), sumOf(counted, x => x.e))];
    for (const x of snaps) { const r = row(x.pid, x.stage), g = game(x.pid, x.p, x.stage), tag = (x.hinge ? 'hinge snap, ' : '') + (x.ok ? 'won' : 'lost'), cue = X.cue(x.p, tag);
      if (x.out) { r.o[1]++; (x.dv.log = x.dv.log || []).push([X.cue(x.p, ''), x.hinge ? 1 : 0, -1, Math.round(100 * x.share), x.p.toName || '']); continue; }   // listed on the drive, counted nowhere
      BR.tally(r.b, A0, x.p, x.ok, x.e * era[2]); g.cue.push(cue); (x.dv.log = x.dv.log || []).push([X.cue(x.p, ''), x.hinge ? 1 : 0, x.ok, Math.round(100 * x.share)]); x.dv.wpa = (x.dv.wpa || 0) + x.p.wpa;
      if (FT && !x.stage) { const c = FT.M.get(x.p.game_id + '|' + x.p.play_id); if (c !== undefined) X.chartTally(chart[x.pid] || (chart[x.pid] = new Array(X.CH_LEN).fill(0)), c, x.ok); }
      if (!x.hinge) continue; BR.tally(r.b, H0, x.p, x.ok, x.e * era[1]); g.n++; g.won += x.ok; g.exp += x.e * era[1]; g.epa += x.p.epa; g.wpa += x.p.wpa; BR.tally(g.s, 0, x.p, x.ok, x.e * era[1]); }
    for (const d of mh) { const r = row(d.pid, d.stage), g = game(d.pid, d.p0, d.stage), e = d.x * era[0]; if (d.out) { r.o[0]++; continue; } r.b[0]++; r.b[1] += d.pts; r.b[2] += e; r.b[3] += d.td; g.d[0]++; g.d[1] += d.pts; g.d[2] += e; g.d[3] += d.td; }
    // everything is rounded here the way it is written to the file, so a story and a table can never disagree by a decimal
    for (const k in bgame) { bgame[k].exp = r10(bgame[k].exp); bgame[k].d[2] = r10(bgame[k].d[2]); } for (const k in rows) rows[k].b = BR.round(rows[k].b);
    const blk = (b, o) => ({ n: b[o], won: b[o + 1], exp: b[o + 2], epa: b[o + 3], wpa: b[o + 4], cmp: b[o + 5], att: b[o + 6], yds: b[o + 7], td: b[o + 8], int: b[o + 9], sk: b[o + 10] });
    const at = r => ({ d: { n: r.b[0], won: r.b[1], exp: r.b[2], td: r.b[3] }, h: blk(r.b, H0), a: blk(r.b, A0) });
    const hg = BH.games.best.map(x => x[7] - x[8]);   // drives over expected in the best games since 1999, to place this season's
    const reg = {}; for (const k in rows) if (!rows[k].t) reg[rows[k].pid] = rows[k];
    const drives = mh.filter(d => !d.stage).map(d => { const L = d.log || []; return { tm: d.p0.posteam, qb: info(d.pid).name, w: d.p0.week, opp: d.p0.defteam, t: when(d.qtr, d.gsr), sd: d.sd, cost: Math.round(100 * d.cost), res: d.res, pts: d.pts, n: L.filter(x => x[2] >= 0).length, won: L.filter(x => x[2] === 1).length, h: L.filter(x => x[1] && x[2] >= 0).length, hw: L.filter(x => x[1] && x[2] === 1).length, wpa: r3(d.wpa || 0), s: L, out: d.out ? [d.to.name || '', d.to.kind, d.to.mark ? 1 : 0] : undefined }; });
    brady = { cues: Object.fromEntries(Object.values(bgame).filter(x => !x.t).map(x => [x.pid + '|' + x.w, x.cue])), rows: reg, games: Object.values(bgame).filter(x => !x.t), drives, at, bar: BAR, hbar: HBAR, hist: BH, gameRank: v => { let r = 1; for (const h of hg) if (h > v) r++; return r <= hg.length ? r : null; } };
    const names = Object.assign({}, BH.names);
    for (const k in rows) { const pid = rows[k].pid, m = info(pid); names[pid] = [m.name, m.head || (names[pid] || [])[1] || '']; }
    fs.writeFileSync(path.join(OUT, 'data', 'brady.json'), JSON.stringify(Object.assign({}, BH, { season, names, era: Object.assign({}, BH.era, { [season]: era }),
      rows: BH.rows.concat(Object.values(rows).map(r => [r.pid, season, r.t, info(r.pid).team, r.n].concat(r.b, r.o))),
      chart: FT ? { week: FT.week, labels: X.CHART, q: chart } : null,
      cur: Object.values(bgame).map(x => [x.pid, season, x.w, x.t, x.tm, x.opp, x.d[0], x.d[1], x.d[2], x.d[3], x.n, x.won, x.exp, r100(x.wpa)]) })));
    qbs.forEach(q => { const r = reg[q.id]; if (!r) return; const a = at(r); q.bd = [a.d.n, a.d.won, a.d.exp, a.d.td]; q.br = [a.h.n, a.h.won, a.h.exp, r3(a.h.epa), a.h.wpa]; q.bs = [a.h.cmp, a.h.att, a.h.yds, a.h.td, a.h.int, a.h.sk]; });
  } catch (e) { console.log('Brady Drives skipped:', e.message); }
  /* ---- franchise history since 1999 ---- */
  const top = {}, seasonTop = {}, leagueTop = {};
  const push = (arr, item, cap) => { if (arr.length < cap || item.v > arr[arr.length - 1].v) { arr.push(item); arr.sort((a, b) => b.v - a.v); if (arr.length > cap) arr.pop(); } };
  const eat = (rows, yr) => { const tot = {}, gp = {}; for (const b of rows) { const k = A(b.team) + '|' + b.player_id; gp[k] = (gp[k] || 0) + 1; }
    for (const b of rows) { const fr = A(b.team); if (!fr) continue; for (const st in HSTATS) { const v = b[st] || 0; if (v <= 0) continue; const item = { v, n: b.player_display_name, y: yr, w: b.week, o: A(b.opponent_team), t: fr }; push((top[fr + '|' + st] = top[fr + '|' + st] || []), item, 40); push((leagueTop[st] = leagueTop[st] || []), item, 60); const k = fr + '|' + st + '|' + b.player_id, x = tot[k] || (tot[k] = { v: 0, n: b.player_display_name, y: yr, t: fr, st, g: 0 }); x.v += v; x.g++; } }
    for (const k in tot) { const x = tot[k]; x.g = gp[x.t + '|' + k.split('|')[2]] || x.g; x.v = Math.round(x.v * 10) / 10; push((seasonTop[x.t + '|' + x.st] = seasonTop[x.t + '|' + x.st] || []), x, 12); } };
  let histYears = 0; try { await history((rows, yr) => { eat(rows, yr); histYears++; }); } catch (e) { console.log('history incomplete:', e.message); }
  eat(box, season);
  const histOk = useMock || histYears === season - FIRST; if (!histOk) console.log('Verse: record books incomplete,', histYears, 'of', season - FIRST, 'past seasons loaded');
  const rankIn = (arr, v) => { let r = 1; for (const x of arr || []) if (x.v > v) r++; return r; };

  /* ---- storylines ---- */
  const N_ = t => '{' + t + '}', NA_ = t => '{=' + t + '}'; // the front end swaps these for team names; {=X} is the form used as an adjective
  const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd', 'th', 'th', 'th', 'th', 'th', 'th'][n % 10]);
  const stories = [], S = (week, type, score, o) => stories.push(Object.assign({ week, type, score: Math.round(score) }, o));
  const epaRank = {}; qbs.slice().sort((a, b) => b.epa - a.epa).forEach((q, i) => { epaRank[q.id] = i + 1; });
  const fmtSign = v => (v > 0 ? '+' : '') + v;
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  const CATS = [['passing_yards', 'QB', 250, 'passing yards', 'threw for', 'thrown for more', 12], ['rushing_yards', null, 100, 'rushing yards', 'ran for', 'run for more', 5], ['receiving_yards', null, 100, 'receiving yards', 'had', 'had more receiving yards', 5]];
  const FLOOR = { passing_yards: 330, passing_tds: 4, rushing_yards: 150, rushing_tds: 3, receiving_yards: 150, receptions: 11, receiving_tds: 3, def_sacks: 3 };
  const tally = (arr, v) => { let g = 0, e = 0; for (const x of arr || []) { if (x.v > v) g++; else if (x.v === v) e++; } return [g, Math.max(0, e - 1)]; };
  const rankOf = (list, f, hiBest) => { const s = list.slice().sort((a, b) => hiBest ? f(b) - f(a) : f(a) - f(b)), r = {}; s.forEach((x, i) => { r[x.t] = i + 1; }); return r; };
  for (const wk of doneWeeks) {
    const upto = box.filter(b => b.week <= wk), wkBox = box.filter(b => b.week === wk), wkG = G.filter(g => g.week === wk);
    // 1. the most that defense has allowed all season, and who else tried
    for (const [st, pos, floor, label, verb, more, div] of CATS) for (const b of wkBox) {
      const v = b[st] || 0; if (v < floor || (pos && b.position !== pos)) continue;
      const vs = upto.filter(x => x.opponent_team === b.opponent_team && (x[st] || 0) > 0 && (!pos || x.position === pos)).sort((a, c) => c[st] - a[st]), gamesD = new Set(vs.map(x => x.week)).size;
      if (gamesD < 4 || vs[0].player_id !== b.player_id || vs[0].week !== wk || (vs[1] && vs[1][st] === v)) continue;
      const rest = vs.filter(x => !(x.player_id === b.player_id && x.week === wk)), others = rest.slice(0, 5);
      const stars = pos ? rest.filter(x => (epaRank[x.player_id] || 99) <= 10 && x.player_id !== b.player_id && (x.attempts || 0) >= 15 && !(others[0] && x.player_id === others[0].player_id)).sort((a, c) => epaRank[a.player_id] - epaRank[c.player_id]).filter((x, i, arr) => arr.findIndex(y => y.player_id === x.player_id) === i).slice(0, 2) : [];
      S(wk, 'allowed', 58 + v / div + gamesD + Math.min(12, others[0] ? (v - others[0][st]) / 4 : 0) + 7 * stars.length, { teams: [b.team, b.opponent_team], pid: b.player_id, player: b.player_display_name, head: b.headshot_url || '', big: String(v), bigLabel: label,
        headline: `${b.player_display_name} ${verb} ${v} ${st === 'passing_yards' ? 'yards' : label} on ${N_(b.opponent_team)}. Nobody has ${more} against them this season.`,
        deck: `${N_(b.opponent_team)} had played ${plural(gamesD - 1, 'other game')} through Week ${wk}.${others[0] ? ` The previous high was ${others[0][st]} by ${others[0].player_display_name} in Week ${others[0].week}.` : ''}${stars.length ? ` ${stars.map(x => `${x.player_display_name} (${x[st]} in Week ${x.week})`).join(' and ')} ${stars.length > 1 ? 'both ' : 'also '}faced that defense and finished below it.` : ''}`,
        bars: [{ l: b.player_display_name + ' (Wk ' + wk + ')', v, hi: true }].concat(others.map(x => ({ l: x.player_display_name + ' (Wk ' + x.week + ')', v: x[st] }))), barLabel: label + ' allowed by ' + N_(b.opponent_team) });
    }
    // 2. the biggest game anyone has had this season
    if (wk >= 3) for (const [st, pos, floor, label] of CATS) {
      const all = upto.filter(x => (x[st] || 0) > 0).sort((a, c) => c[st] - a[st]), b = all[0];
      if (!b || b.week !== wk || (all[1] && all[1][st] === b[st])) continue;
      S(wk, 'leaguehigh', 96 + wk, { teams: [b.team, b.opponent_team], pid: b.player_id, player: b.player_display_name, head: b.headshot_url || '', big: String(b[st]), bigLabel: label,
        headline: `${b.player_display_name}'s ${b[st]} ${label} against ${N_(b.opponent_team)} are the most by any player in a game this season.`,
        deck: all[1] ? `The previous high was ${all[1][st]} by ${all[1].player_display_name} in Week ${all[1].week}.` : '', bars: all.slice(0, 6).map(x => ({ l: `${x.player_display_name} (Wk ${x.week})`, v: x[st], hi: x === b })), barLabel: 'Most ' + label + ' in a game, ' + season });
    }
    // 3. franchise and league history
    if (histOk) for (const st in HSTATS) for (const b of wkBox) {
      const v = b[st] || 0; if (v < FLOOR[st]) continue;
      const [fg, ft] = tally(top[b.team + '|' + st], v), [lgG, lgT] = tally(leagueTop[st], v), frOk = fg + ft < 5, lgOk = lgG + lgT < 25; if (!frOk && !lgOk) continue;
      const list = (top[b.team + '|' + st] || []).slice(0, 5), nm = low(HSTATS[st]);
      S(wk, 'history', 74 + (frOk ? (5 - fg - ft) * 8 : 0) + (lgOk ? 14 : 0), { teams: [b.team, b.opponent_team], pid: b.player_id, player: b.player_display_name, head: b.headshot_url || '', big: String(v), bigLabel: nm,
        headline: !frOk ? `${b.player_display_name}'s ${v} ${nm} against ${N_(b.opponent_team)} rank ${lgT ? 'tied for ' : ''}${ord(lgG + 1)} among all games since ${FIRST}.` : fg === 0 && ft === 0 ? `${b.player_display_name} set the ${NA_(b.team)} single-game high for ${nm} since ${FIRST}: ${v}.` : fg === 0 ? `${b.player_display_name} tied the ${NA_(b.team)} single-game high for ${nm} since ${FIRST}: ${v}.` : `${b.player_display_name}'s ${v} ${nm} are ${ft ? 'tied for ' : ''}the ${ord(fg + 1)}-most in a game by a ${NA_(b.team)} player since ${FIRST}.`,
        deck: `It came against ${N_(b.opponent_team)} in Week ${wk}.${frOk && lgOk ? ` League-wide it ranks ${lgT ? 'tied for ' : ''}${ord(lgG + 1)} among all regular-season games since ${FIRST}.` : ''}`, bars: list.map(x => ({ l: `${x.n} (${x.y} Wk ${x.w})`, v: x.v, hi: x.y === season && x.w === wk && x.n === b.player_display_name })), barLabel: `${NA_(b.team)} single-game ${nm} since ${FIRST}` });
    }
    // 4. a good quarterback held to his season low
    for (const b of wkBox) {
      if (b.position !== 'QB' || (b.attempts || 0) < 20 || (epaRank[b.player_id] || 99) > 16) continue;
      const fullG = upto.filter(x => x.player_id === b.player_id && (x.attempts || 0) >= 20), prev = fullG.filter(x => x.week !== wk);
      if (prev.length < 4 || prev.some(x => x.passing_yards <= b.passing_yards)) continue;
      const avg = sum(prev, x => x.passing_yards) / prev.length, pgx = PG[b.player_id + '|' + wk];
      S(wk, 'held', 64 + (16 - epaRank[b.player_id]) + (avg - b.passing_yards) / 10, { teams: [b.opponent_team, b.team], big: String(b.passing_yards), bigLabel: 'passing yards allowed',
        headline: `${N_(b.opponent_team)} held ${b.player_display_name} to ${b.passing_yards} passing yards, his fewest in a full game this season.`,
        deck: `He had averaged ${avg.toFixed(0)} in his other ${prev.length} games with 20 or more attempts.${pgx && pgx.db ? ` His EPA per play in this one was ${fmtSign(((pgx.dbEpa + pgx.rEpa) / (pgx.db + pgx.car)).toFixed(2))}.` : ''} He ranks ${ord(epaRank[b.player_id])} among quarterbacks in EPA per play this season.`,
        bars: [{ l: `Week ${wk} vs ${b.opponent_team}`, v: b.passing_yards, hi: true }].concat(prev.sort((a, c) => a.passing_yards - c.passing_yards).slice(0, 4).map(x => ({ l: `Week ${x.week} vs ${x.opponent_team}`, v: x.passing_yards }))), barLabel: `${b.player_display_name}'s lowest passing games` });
    }
    // 5. comebacks and wild games
    for (const g of wkG) {
      if (g.winner && g.minWin !== null && g.minWin <= 0.12) { const loser = g.winner === g.home ? g.away : g.home, when = g.minWinQ >= 5 ? 'in overtime' : `in the ${ord(g.minWinQ || 1)} quarter`; S(wk, 'comeback', 75 + (0.12 - g.minWin) * 400, { teams: [g.winner, loser], big: (100 * g.minWin).toFixed(1) + '%', bigLabel: 'lowest win probability', gid: g.id, headline: `${N_(g.winner)} had a ${(100 * g.minWin).toFixed(1)}% chance to win ${when} and beat ${N_(loser)} ${Math.max(g.hs, g.as)}-${Math.min(g.hs, g.as)}.`, deck: g.big[0] ? `The swing play: ${g.big[0].d}` : '', wp: g.wp, wpHome: g.home }); }
    }
    const wild = wkG.slice().sort((a, b) => b.exc - a.exc)[0]; if (wild && wkG.length > 4) S(wk, 'game', 58, { teams: [wild.home, wild.away], big: wild.exc.toFixed(1), bigLabel: 'total win probability swung', gid: wild.id, headline: `${N_(wild.away)} at ${N_(wild.home)} was the most volatile game of Week ${wk}.`, deck: `Add up every swing and the win probability moved ${wild.exc.toFixed(1)} full games' worth. Final: ${NA_(wild.away)} ${wild.as}, ${NA_(wild.home)} ${wild.hs}.`, wp: wild.wp, wpHome: wild.home });
    // 6. WPA of the week, and production that did not move the scoreboard
    const wkQ = Object.values(PG).filter(x => x.week === wk && x.db >= 18).map(x => Object.assign({}, x, { wpaAll: x.dbWpa + x.rWpa, epaAll: x.dbEpa + x.rEpa }));
    if (wkQ.length > 6) {
      const byW = wkQ.slice().sort((a, b) => b.wpaAll - a.wpaAll), byE = wkQ.slice().sort((a, b) => b.epaAll - a.epaAll), h = byW[0], hb = boxKey[h.id + '|' + wk] || {}, m = info(h.id);
      S(wk, 'wpa', 72 + h.wpaAll * 40, { teams: [h.team, h.opp], pid: h.id, player: m.name, head: m.head, big: fmtSign(h.wpaAll.toFixed(2)), bigLabel: 'win probability added', headline: `${m.name} added more win probability than any quarterback in Week ${wk}: ${fmtSign(h.wpaAll.toFixed(2))} wins.`, deck: `He ranked ${ord(byE.findIndex(x => x.id === h.id) + 1)} of ${wkQ.length} in total EPA the same week.${hb.attempts ? ` Box score: ${hb.completions}-${hb.attempts}, ${hb.passing_yards} yards, ${hb.passing_tds} TD, ${hb.passing_interceptions} INT.` : ''}`, bars: byW.slice(0, 6).map(x => ({ l: info(x.id).name, v: Math.round(x.wpaAll * 100) / 100, hi: x.id === h.id })), barLabel: 'QB win probability added, Week ' + wk });
      const emp = wkQ.filter(x => x.epaAll >= 6 && x.pEpa > 0 && x.gPos / x.pEpa >= 0.45).sort((a, b) => b.gPos - a.gPos)[0];
      if (emp) { const me = info(emp.id), sh = emp.gPos / emp.pEpa, how = sh >= 0.995 ? 'all of the value of his positive plays' : Math.round(100 * sh) + '% of the value of his positive plays'; S(wk, 'empty', 55 + emp.gPos, { teams: [emp.team, emp.opp], pid: emp.id, player: me.name, head: me.head, big: Math.round(100 * sh) + '%', bigLabel: 'of his positive EPA came with the game decided', headline: `${me.name} piled up ${emp.epaAll.toFixed(1)} EPA against ${N_(emp.opp)}, but ${how} came when the game was already decided.`, deck: `Decided means one side had a win probability above 95%. His win probability added for the game was ${fmtSign(emp.wpaAll.toFixed(2))}, which is the part EPA cannot see.` }); }
      const cl = wkQ.filter(x => byW.findIndex(y => y.id === x.id) < 5 && byE.findIndex(y => y.id === x.id) - byW.findIndex(y => y.id === x.id) >= 8)[0];
      if (cl && cl.id !== h.id) { const mc = info(cl.id); S(wk, 'clutch', 62, { teams: [cl.team, cl.opp], pid: cl.id, player: mc.name, head: mc.head, big: fmtSign(cl.wpaAll.toFixed(2)), bigLabel: 'win probability added', headline: `${mc.name} was ${ord(byE.findIndex(y => y.id === cl.id) + 1)} in EPA and ${ord(byW.findIndex(y => y.id === cl.id) + 1)} in win probability added among Week ${wk} quarterbacks.`, deck: `The gap means his best plays came when the game was in the balance. ${fmtSign(cl.cWpa.toFixed(2))} wins of it came in the fourth quarter or overtime of a one-score game.` }); }
    }
    // 7. biggest single play
    const plays2 = []; for (const g of wkG) for (const b of g.big) plays2.push(Object.assign({ g }, b)); plays2.sort((a, b) => Math.abs(b.w) - Math.abs(a.w));
    if (plays2[0]) { const p = plays2[0], gain = p.w > 0, other = p.team === p.g.home ? p.g.away : p.g.home; S(wk, 'play', 64 + Math.abs(p.w) * 30, { teams: gain ? [p.team, other] : [other, p.team], big: Math.abs(Math.round(p.w * 100)) + ' pts', bigLabel: 'win probability on one play', gid: p.g.id, headline: `The biggest play of Week ${wk} swung ${Math.abs(Math.round(p.w * 100))} points of win probability ${gain ? 'toward' : 'away from'} ${N_(p.team)}.`, deck: `Q${p.q}: ${p.d}` }); }
    // 8. streaks
    for (const t of teams) { let k = 0, kind = null; for (let w2 = wk; w2 >= 1; w2--) { const g = TG[t][w2]; if (!g) continue; const res = g.pf > g.pa ? 'W' : g.pf < g.pa ? 'L' : 'T'; if (kind === null) kind = res; if (res !== kind) break; k++; }
      if (TG[t][wk] && k >= 4 && kind !== 'T') { const gs = Object.keys(TG[t]).map(Number).filter(w2 => w2 <= wk).sort((a, b) => b - a).slice(0, k).map(w2 => TG[t][w2]); S(wk, 'streak', 50 + k * 4, { teams: [t], big: String(k), bigLabel: kind === 'W' ? 'straight wins' : 'straight losses', headline: `${k} straight ${kind === 'W' ? 'wins' : 'losses'} for ${N_(t)}.`, deck: `Over the streak: ${fmtSign((sum(gs, g => g.off.epa) / sum(gs, g => g.off.n)).toFixed(3))} EPA per play on offense, ${fmtSign((sum(gs, g => g.def.epa) / sum(gs, g => g.def.n)).toFixed(3))} allowed on defense, average score ${(sum(gs, g => g.pf) / k).toFixed(1)}-${(sum(gs, g => g.pa) / k).toFixed(1)}.` }); } }
    // 9. best offensive and defensive days by EPA per play
    const days = teams.filter(t => TG[t][wk]).map(t => ({ t, g: TG[t][wk], e: TG[t][wk].off.epa / TG[t][wk].off.n })).sort((a, b) => b.e - a.e);
    if (days.length > 8) { const b = days[0], w2 = days[days.length - 1], all = []; for (const t of teams) for (const k in TG[t]) if (+k <= wk) all.push(TG[t][k].off.epa / TG[t][k].off.n); const rk = all.filter(x => x > b.e).length + 1, rkW = all.filter(x => x < w2.e).length + 1;
      S(wk, 'offense', 52 + (rk <= 5 ? 14 : 0), { teams: [b.t, b.g.opp], big: fmtSign(b.e.toFixed(2)), bigLabel: 'EPA per play', headline: `${N_(b.t)} had the best offensive day of Week ${wk}: ${fmtSign(b.e.toFixed(2))} EPA per play against ${N_(b.g.opp)}.`, deck: `That is the ${ord(rk)}-best single game by any offense this season. ${N_(b.t)} scored ${b.g.pf} and gained ${b.g.off.yds} yards on ${b.g.off.n} plays.`, bars: days.slice(0, 6).map(x => ({ l: x.t + ' vs ' + x.g.opp, v: Math.round(x.e * 100) / 100, hi: x.t === b.t })), barLabel: 'Offensive EPA per play, Week ' + wk });
      S(wk, 'defense', 50 + (rkW <= 5 ? 14 : 0), { teams: [w2.g.opp, w2.t], big: fmtSign(w2.e.toFixed(2)), bigLabel: 'EPA per play allowed', headline: `${N_(w2.g.opp)} held ${N_(w2.t)} to ${fmtSign(w2.e.toFixed(2))} EPA per play, the best defensive day of Week ${wk}.`, deck: `It is the ${ord(rkW)}-stingiest game by any defense this season. ${N_(w2.t)} managed ${w2.g.pf} points and ${w2.g.off.yds} yards.` }); }
    // 10. who is trending: the last four weeks against everything before
    if (wk >= 8) {
      const split = (t, side) => { let a = 0, an = 0, b = 0, bn = 0; for (const k in TG[t]) { const w2 = +k; if (w2 > wk) continue; const s = TG[t][k][side]; if (w2 > wk - 4) { a += s.epa; an += s.n; } else { b += s.epa; bn += s.n; } } return an > 100 && bn > 150 ? { t, now: a / an, was: b / bn } : null; };
      for (const [side, hiBest, word] of [['off', true, 'offense'], ['def', false, 'defense']]) {
        const rows = teams.map(t => split(t, side)).filter(Boolean); if (rows.length < 20) continue;
        const rNow = rankOf(rows, x => x.now, hiBest), rWas = rankOf(rows, x => x.was, hiBest), mv = rows.map(x => ({ t: x.t, now: x.now, was: x.was, a: rNow[x.t], b: rWas[x.t], d: rWas[x.t] - rNow[x.t] })).sort((a, b) => b.d - a.d), up = mv[0], dn = mv[mv.length - 1];
        if (up.d >= 10) S(wk, 'trend', 54 + up.d, { teams: [up.t], big: '#' + up.a, bigLabel: word + ' over the last four weeks', headline: `${N_(up.t)}'s ${word} ranks ${ord(up.a)} in EPA per play over the last four weeks. Before that it ranked ${ord(up.b)}.`, deck: `EPA per play ${side === 'off' ? '' : 'allowed '}went from ${fmtSign(up.was.toFixed(3))} through Week ${wk - 4} to ${fmtSign(up.now.toFixed(3))} since.`, bars: mv.slice(0, 5).map(x => ({ l: `${x.t}: ${ord(x.b)} to ${ord(x.a)}`, v: x.d, hi: x.t === up.t })), barLabel: 'Biggest climbs in ' + word + ' rank, last four weeks' });
        if (dn.d <= -10) S(wk, 'trend', 52 - dn.d, { teams: [dn.t], big: '#' + dn.a, bigLabel: word + ' over the last four weeks', headline: `${N_(dn.t)}'s ${word} has fallen to ${ord(dn.a)} in EPA per play over the last four weeks. Before that it ranked ${ord(dn.b)}.`, deck: `EPA per play ${side === 'off' ? '' : 'allowed '}went from ${fmtSign(dn.was.toFixed(3))} through Week ${wk - 4} to ${fmtSign(dn.now.toFixed(3))} since.` });
      }
    }
    // 12. Brady Drives: the best and worst days on the drives a team had to have
    if (brady) { const gs = brady.games.filter(x => x.w === wk && x.d[0] >= 3).map(x => Object.assign({ net: x.d[1] - x.d[2] }, x)).sort((a, b) => b.net - a.net || (b.won - b.exp) - (a.won - a.exp));
      const line = x => `${x.s[5]} of ${x.s[6]} for ${x.s[7]} yards${x.s[8] ? `, ${x.s[8]} touchdown${x.s[8] > 1 ? 's' : ''}` : ''}${x.s[9] ? `, ${x.s[9]} interception${x.s[9] > 1 ? 's' : ''}` : ''}`, how = x => x.d[1] === x.d[0] ? `all ${x.d[0]}` : x.d[1] === 0 ? 'none' : String(x.d[1]);
      const card = (x, good) => { const m = info(x.pid), rk = good ? brady.gameRank(x.net) : null; S(wk, 'brady', (good ? 60 + 9 * x.net : 54 + 8 * -x.net) + x.d[0], { teams: [x.tm, x.opp], pid: x.pid, player: m.name, head: m.head, big: x.d[1] + '/' + x.d[0], bigLabel: 'must-have drives ended in points',
        headline: `${m.name} led ${x.d[0]} must-have drives against ${N_(x.opp)} and ${good ? how(x) : x.d[1] ? 'only ' + how(x) : 'none'} ended in points.`,
        deck: `A must-have drive starts tied or behind, with an empty possession costing at least ${Math.round(100 * brady.bar)}% of the team's chance to win. From the same spots quarterbacks get points on ${x.d[2].toFixed(1)} of ${x.d[0]}.${x.n ? ` On the ${x.n} hinge snap${x.n === 1 ? '' : 's'} inside them, the plays carrying at least ${Math.round(100 * brady.hbar)}% of that chance, he won ${x.won}${x.s[6] ? `, going ${line(x)}` : ''}, worth ${fmtSign(x.wpa.toFixed(2))} wins.` : ''}${rk ? ` By drives over expected it is the ${ord(rk)}-best game since ${brady.hist.seasons[0]}.` : ''}`,
        bars: (good ? gs.slice(0, 6) : gs.slice(-6).reverse()).map(y => ({ l: `${info(y.pid).name} ${y.d[1]}/${y.d[0]}`, v: Math.round(y.net * 10) / 10, hi: y.pid === x.pid })), barLabel: 'Must-have drives ending in points, over expected, Week ' + wk }); };
      if (gs[0] && gs[0].net >= 1.2) card(gs[0], true); const low = gs[gs.length - 1]; if (low && low.net <= -1.2 && low !== gs[0]) card(low, false); }
    // 11. records in one-score games
    if (wk >= 8) for (const t of teams) {
      if (!TG[t][wk]) continue; let cw = 0, cl2 = 0, ow = 0, ol = 0;
      for (const k in TG[t]) { if (+k > wk) continue; const g = TG[t][k], close = Math.abs(g.pf - g.pa) <= 8; if (g.pf > g.pa) { if (close) cw++; else ow++; } else if (g.pf < g.pa) { if (close) cl2++; else ol++; } }
      const n = cw + cl2; if (n < 5 || (cw / n < 0.8 && cw / n > 0.2) || Math.abs(TG[t][wk].pf - TG[t][wk].pa) > 8) continue;
      S(wk, 'close', 56 + n + Math.abs(cw - cl2) * 2, { teams: [t], big: cw + '-' + cl2, bigLabel: 'in one-score games', headline: `${N_(t)}'s record in games decided by eight points or fewer: ${cw}-${cl2}.`, deck: (() => { const q = wk === W ? qbs.filter(x => x.team === t).sort((a, b) => b.db - a.db)[0] : null; return `The record in every other game: ${ow}-${ol}.${q ? ` ${q.name} has added ${fmtSign(q.clutchWpa.toFixed(2))} wins of WPA in the fourth quarter and overtime of one-score games, ${ord(q.clutchRk)} of ${qbs.length} quarterbacks.` : ''}`; })() });
    }
  }
  // season-level: who WPA likes more than EPA does
  if (qbs.length > 8) { const g = qbs.slice().sort((a, b) => b.gap - a.gap)[0], l = qbs.slice().sort((a, b) => a.gap - b.gap)[0];
    S(W, 'clutch', 68, { season: 1, teams: [g.team], pid: g.id, player: g.name, head: g.head, big: '#' + g.wpaRk, bigLabel: 'in win probability added', headline: `${g.name} ranks ${ord(g.epaRk)} among quarterbacks in EPA per play and ${ord(g.wpaRk)} in win probability added.`, deck: `No starter gets a bigger lift from WPA. ${fmtSign(g.clutchWpa.toFixed(2))} wins of it came in the fourth quarter or overtime of one-score games, which ranks ${ord(g.clutchRk)}.`, bars: qbs.slice().sort((a, b) => b.gap - a.gap).slice(0, 6).map(x => ({ l: `${x.name}: EPA #${x.epaRk}, WPA #${x.wpaRk}`, v: x.gap, hi: x.id === g.id })), barLabel: 'WPA lift over EPA (standard deviations)' });
    S(W, 'empty', 56, { season: 1, teams: [l.team], pid: l.id, player: l.name, head: l.head, big: '#' + l.epaRk, bigLabel: 'in EPA per play', headline: `${l.name} is ${ord(l.epaRk)} in EPA per play but ${ord(l.wpaRk)} in win probability added.`, deck: `That is the widest gap in the other direction.${l.garbShare !== null ? ` ${Math.round(100 * l.garbShare)}% of his positive EPA has come with the game already decided, against ${Math.round(100 * sum(qbs, q => q.garbShare || 0) / qbs.length)}% for the average starter.` : ''}` }); }
  if (brady) { const all = Object.values(brady.rows).map(r => Object.assign({ pid: r.pid }, brady.at(r))).filter(x => x.d.n >= 12).map(x => Object.assign(x, { net: x.d.won - x.d.exp })).sort((a, b) => b.net - a.net), x = all[0];
    if (x && x.net >= 2.5) { const m = info(x.pid), h = x.h; S(W, 'brady', 70, { season: 1, teams: [m.team], pid: x.pid, player: m.name, head: m.head, big: x.d.won + '/' + x.d.n, bigLabel: 'must-have drives ended in points', headline: `${m.name} has led ${x.d.n} must-have drives this season and ${x.d.won} ended in points, ${x.net.toFixed(1)} more than expected and the best mark in the league.`,
      deck: `A must-have drive starts tied or behind, with an empty possession costing at least ${Math.round(100 * brady.bar)}% of the team's chance to win. ${x.d.td} of his ended in touchdowns. On the ${h.n} hinge snaps inside them he has won ${h.won} and is ${h.cmp} of ${h.att} for ${h.yds} yards, ${h.td} touchdown${h.td === 1 ? '' : 's'} and ${h.int} interception${h.int === 1 ? '' : 's'}. The league gets points on ${Math.round(100 * sum(all, y => y.d.won) / sum(all, y => y.d.n))}% of these drives.`,
      bars: all.slice(0, 6).map(y => ({ l: `${info(y.pid).name} ${y.d.won}/${y.d.n}`, v: Math.round(y.net * 10) / 10, hi: y.pid === x.pid })), barLabel: 'Must-have drives ending in points, over expected, ' + season }); } }
  // one card per player-game: the strongest angle leads and the others ride along as extra notes
  { const by = {}; for (const s of stories) { if (!s.pid || s.season) continue; (by[s.pid + '|' + s.week] = by[s.pid + '|' + s.week] || []).push(s); }
    const drop = new Set(); for (const k in by) { const g = by[k].sort((a, b) => b.score - a.score); if (g.length < 2) continue; g[0].also = g.slice(1).map(x => x.headline); g[0].score += 4 * (g.length - 1); g.slice(1).forEach(x => drop.add(x)); }
    for (let i = stories.length - 1; i >= 0; i--) if (drop.has(stories[i])) stories.splice(i, 1); }
  X.stories({ S, N_, NA_, ord, W, PW, qbs, ADJ });
  { const by = {}; for (const s of stories) { if (!s.gid || s.pid) continue; (by[s.gid] = by[s.gid] || []).push(s); }
    const drop = new Set(); for (const k in by) { const g = by[k].sort((a, b) => b.score - a.score); if (g.length < 2) continue; g[0].also = (g[0].also || []).concat(g.slice(1).map(x => x.headline)); g[0].score += 4 * (g.length - 1); g.slice(1).forEach(x => drop.add(x)); }
    for (let i = stories.length - 1; i >= 0; i--) if (drop.has(stories[i])) stories.splice(i, 1); }
  { // rank inside each week. A second story of the same angle is worth less than the first, so the top of the list has variety.
    const byWk = {}; stories.forEach(s => (byWk[s.week] = byWk[s.week] || []).push(s)); const keep = [];
    for (const wk of Object.keys(byWk).map(Number).sort((a, b) => b - a)) { const pool = byWk[wk].slice(), used = {}, out = [];
      while (pool.length && out.length < 26) { let bi = 0, bv = -1; pool.forEach((s, i) => { const v = s.score * Math.pow(0.82, used[s.type] || 0); if (v > bv) { bv = v; bi = i; } }); const s = pool.splice(bi, 1)[0]; used[s.type] = (used[s.type] || 0) + 1; s.rank = Math.round(bv); out.push(s); }
      out.forEach(s => keep.push(s)); }
    stories.length = 0; keep.forEach(s => stories.push(s)); }
  { const byId = {}; G.forEach(g => { byId[g.id] = g; });   // film cues: where each story's snaps are on the game film
    for (const s of stories) { const bc = s.type === 'brady' && s.pid && !s.season && brady && brady.cues[s.pid + '|' + s.week];
      if (bc) s.cues = bc; else if (s.gid && byId[s.gid]) s.cues = byId[s.gid].plays.filter(p => p.wpa !== null && p.posteam && p.desc && p.qtr).sort((a, b) => Math.abs(b.wpa) - Math.abs(a.wpa)).slice(0, 6).sort((a, b) => a.qtr - b.qtr || b.game_seconds_remaining - a.game_seconds_remaining).map(p => X.cue(p, p.posteam + ' ball, ' + (p.wpa > 0 ? '+' : '') + Math.round(100 * p.wpa) + '% win probability')); } }
  stories.forEach((s, i) => { s.id = i; });

  /* ---- write ---- */
  const round = o => { const x = {}; for (const k in o) x[k] = typeof o[k] === 'number' ? r3(o[k]) : o[k]; return x; };
  const gameCard = g => { const qb = t => { const c = Object.values(PG).filter(x => x.gid === g.id && x.team === t && x.db >= 8).sort((a, b) => b.db - a.db)[0]; if (!c) return null; const b = boxKey[c.id + '|' + g.week] || {}; const bx = brady && brady.games.find(x => x.pid === c.id && x.gid === g.id); return { bd: bx && bx.d[0] ? [bx.d[1], bx.d[0]] : null, br: bx && bx.n ? [bx.won, bx.n] : null, name: info(c.id).name, line: b.attempts ? `${b.completions}-${b.attempts}, ${b.passing_yards} yds, ${b.passing_tds} TD, ${b.passing_interceptions} INT` : '', epa: r3((c.dbEpa + c.rEpa) / (c.db + c.car)), wpa: r3(c.dbWpa + c.rWpa) }; }; const h = TG[g.home][g.week], a = TG[g.away][g.week];
    return { id: g.id, week: g.week, home: g.home, away: g.away, hs: g.hs, as: g.as, wp: g.wp, big: g.big.slice(0, 3), exc: r3(g.exc), minWin: r3(g.minWin), hEpa: r3(h.off.epa / h.off.n), aEpa: r3(a.off.epa / a.off.n), hSuc: r3(h.off.suc / h.off.n), aSuc: r3(a.off.suc / a.off.n), hYds: h.off.yds, aYds: a.off.yds, hQb: qb(g.home), aQb: qb(g.away) }; };
  const byWeek = {}; G.forEach(g => (byWeek[g.week] = byWeek[g.week] || []).push(gameCard(g)));
  for (const w in byWeek) fs.writeFileSync(path.join(OUT, 'data', `verse-wk${w}.json`), JSON.stringify(byWeek[w].sort((a, b) => b.exc - a.exc)));
  for (const t of teams) {
    const log = Object.keys(TG[t]).map(Number).sort((a, b) => a - b).map(w => { const g = TG[t][w], q = Object.values(PG).filter(x => x.gid === g.gid && x.team === t && x.db >= 8).sort((a, b) => b.db - a.db)[0]; const pl = (PW && PW.log[t + '|' + w]) || {}; return { w, ln: pl.ln, cov: pl.cov, xp: pl.xp, out: (OUTS && OUTS[t + '|' + w]) || undefined, opp: g.opp, home: g.home, pf: g.pf, pa: g.pa, oEpa: r3(g.off.epa / g.off.n), dEpa: r3(g.def.epa / g.def.n), oSuc: r3(g.off.suc / g.off.n), yds: g.off.yds, qb: q ? info(q.id).name : '', qbWpa: q ? r3(q.dbWpa + q.rWpa) : null, qbEpa: q ? r3((q.dbEpa + q.rEpa) / (q.db + q.car)) : null }; });
    const bigs = []; G.filter(g => g.home === t || g.away === t).forEach(g => g.plays.forEach(p => { if (p.wpa !== null && p.posteam && Math.abs(p.wpa) >= 0.1 && p.desc) bigs.push({ w: g.week, opp: g.home === t ? g.away : g.home, v: r3(p.posteam === t ? p.wpa : -p.wpa), q: p.qtr, d: clean(p.desc) }); }));
    const rec = {}, srec = {}; for (const st in HSTATS) { rec[st] = (top[t + '|' + st] || []).slice(0, 10); srec[st] = (seasonTop[t + '|' + st] || []).slice(0, 10).map(x => ({ v: x.v, n: x.n, y: x.y, g: x.g })); }
    const ld = arr => arr.filter(x => x.team === t);
    fs.writeFileSync(path.join(OUT, 'data', `verse-${t}.json`), JSON.stringify({ team: t, drives: brady ? brady.drives.filter(x => x.tm === t).sort((a, b) => a.w - b.w) : [], log, best: bigs.filter(b => b.v > 0).sort((a, b) => b.v - a.v).slice(0, 8), worst: bigs.filter(b => b.v < 0).sort((a, b) => a.v - b.v).slice(0, 5), rec, srec, qbs: ld(qbs), rbs: ld(rbs).sort((a, b) => b.yds - a.yds), wrs: ld(wrs).sort((a, b) => b.yds - a.yds) }));
  }
  // per-week building blocks so the front end can recompute any window of weeks
  const TF = ['n', 'epa', 'suc', 'pn', 'pepa', 'rn', 'repa', 'wpa', 'expl', 'cn', 'cepa', 'cwpa', 'gepa', 'to', 'sk', 't3', 't3c', 'yds'], wkT = {}, wkQ = {};
  for (const t of teams) { wkT[t] = {}; for (const w in TG[t]) { const g = TG[t][w]; wkT[t][w] = [g.pf, g.pa].concat(TF.map(k => r3(g.off[k])), TF.map(k => r3(g.def[k]))); } }
  const qset = new Set(Object.values(PS).filter(s => s.db >= 30).map(s => s.id));
  for (const k in PG) { const x = PG[k]; if (!qset.has(x.id) || x.db < 1) continue; const b = boxKey[x.id + '|' + x.week] || {}, m = info(x.id), q = wkQ[x.id] || (wkQ[x.id] = { name: m.name, team: m.team, head: m.head, w: {} }); q.w[x.week] = [x.db + x.car, r3(x.dbEpa + x.rEpa), r3(x.dbWpa + x.rWpa), x.db, x.dbSuc, r3(x.cp), x.cpN, r3(x.cWpa), r3(x.gEpa), b.passing_yards || 0, b.passing_tds || 0, b.passing_interceptions || 0, b.completions || 0, b.attempts || 0, r3(x.pEpa), r3(x.gPos)]; }
  fs.writeFileSync(path.join(OUT, 'data', 'verse-weeks.json'), JSON.stringify({ weeks: doneWeeks, tf: TF, t: wkT, q: wkQ }));
  const lg = {}; for (const st in HSTATS) lg[st] = (leagueTop[st] || []).slice(0, 15);
  // play cards for every must-have drive: one file per team and season, loaded when a drive is opened
  const cardSeasons = [];
  // last season too: per-play time to throw, pressure, route and coverage are published once a season ends
  if (!useMock) for (const y of [season, season - 1]) { try { const CD = await require('./cards.js').seasonCards(y, { getBuf, REL, A, csv }); for (const t in CD.teams) fs.writeFileSync(path.join(OUT, 'data', `cards-${y}-${t}.json`), JSON.stringify(CD.teams[t])); cardSeasons.push({ y, timed: CD.timed, charted: CD.charted }); console.log('Play cards ' + y + ':', CD.cards, 'snaps for', Object.keys(CD.teams).length, 'teams · per-play timing', CD.timed ? 'yes' : 'not published yet', '· film grades', CD.films); } catch (e) { console.log('Play cards skipped for ' + y + ':', e.message); } }
  fs.writeFileSync(path.join(OUT, 'data', 'verse.json'), JSON.stringify({ season, week: W, last, weeks: doneWeeks, brady: !!brady, cards: cardSeasons, power: PW ? { teams: PW.teams, next: PW.next, avg: PW.avg, hfa: PW.hfa, upsets: PW.upsets.slice(0, 8) } : null, adj: ADJ, games: G.length, since: FIRST, histYears, histOk, labels: HSTATS, teams: teams.map(t => Object.assign({ ab: t }, round(TM[t]), { rk: RK[t] })), qbs, rbs: rbs.sort((a, b) => b.yds - a.yds).slice(0, 60), wrs: wrs.sort((a, b) => b.yds - a.yds).slice(0, 90), stories: stories.map(s => { const x = Object.assign({}, s); delete x.wp; delete x.wpHome; return x; }), league: lg }));
  console.log('Verse: plays', plays.length, 'games', G.length, 'through week', W, 'qbs', qbs.length, 'stories', stories.length, 'history seasons', histYears, ((Date.now() - t0) / 1000).toFixed(1) + 's');
  if (PW) console.log('Ratings:', Object.keys(PW.teams).sort((a, b) => PW.teams[a].rk.elo - PW.teams[b].rk.elo).slice(0, 5).map(t => t + ' ' + PW.teams[t].elo).join(', '), '| charting through week', FT ? FT.week : '-', '| tracking lines', NG ? Object.keys(NG).length : 0, '| team-weeks with a key player missing', OUTS ? Object.keys(OUTS).length : 0);
  console.log('Verse top stories:', stories.filter(s => s.week === W).slice(0, 5).map(s => '[' + s.type + ' ' + s.score + '] ' + s.headline).join(' || '));
  if (qbs.length) console.log('Verse QB WPA top:', qbs.slice().sort((a, b) => b.wpa - a.wpa).slice(0, 8).map(q => `${q.name} wpa ${q.wpa} (EPA #${q.epaRk})`).join(', '));
  return { week: W, last };
};
module.exports.csv = csv; module.exports.getBuf = getBuf; module.exports.REL = REL; module.exports.A = A; module.exports.clean = clean;
