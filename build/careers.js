/* Quarterback careers for the QB cards: one entry per start, in order.
   Wins and losses go back to 1950 (starting quarterbacks from FiveThirtyEight's NFL Elo file, kept current by nfelo).
   Fourth-quarter comebacks, game-winning drives and comeback wins are worked out from nflverse play-by-play, which starts in 1999.
     seasonLog()   one season of play-by-play -> one record per team per game
     module()      site build: history file + the current season -> public/data/careers.json */
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const { csv, getBuf, REL, A } = require('./verse.js'), E = require('./elo.js');
const num = x => (x === undefined || x === '' || x === 'NA' ? null : +x);
const PBP_FROM = 1999, KEEP = 16;                 // quarterbacks with fewer starts than KEEP are left out unless they started this season
const key = id => String(id).replace(/[^A-Za-z0-9]/g, '');
const pts = n => String.fromCharCode(48 + Math.max(0, Math.min(78, n | 0)));   // one character per score

/* A fourth-quarter comeback: the offense scores in the 4th quarter or overtime while down one score (1-8), the score ties the game
   or takes the lead, and the team wins or ties. A game-winning drive: the offensive score in the 4th quarter or overtime that puts
   the winner ahead for the last time. Each goes to the quarterback with the most dropbacks on that drive.
   Checked against the published career totals for Tom Brady (46 and 58, plus 9 and 14 in the playoffs) and Ben Roethlisberger (41 and 53). */
function seasonLog(text, year, pos) {
  const out = []; let g = null;
  const finish = () => {
    if (!g) return;
    const ev = [];
    for (const e of g.ev) { const last = ev[ev.length - 1]; if (e.pat && last && last.team === e.team && !last.patDone) { last.pts += e.pts; last.patDone = true; } else ev.push(e); }
    for (const side of [0, 1]) {
      const T = g.t[side], mine = side ? g.hs : g.as, theirs = side ? g.as : g.hs; if (mine === null || theirs === null || !T.first) continue;
      const res = mine > theirs ? 1 : mine < theirs ? 0 : 0.5; let gwd = null, fqc = null, low = 0, d = 0;
      for (const e of ev) {
        const own = e.team === side, before = d, after = before + (own ? e.pts : -e.pts); d = after; if (after < low) low = after;
        if (res === 1 && before <= 0 && after > 0) gwd = own && e.off && e.qtr >= 4 ? e : null;
        if (res >= 0.5 && own && e.off && e.qtr >= 4 && before >= -8 && before <= -1 && after >= 0) fqc = e;
      }
      const credit = e => { if (!e) return null; const dq = T.drive[e.drive]; let best = null; if (dq) for (const k in dq) if (!best || dq[k] > dq[best]) best = k; return best || e.lastQb || T.first; };
      out.push({ g: g.id, y: year, t: g.type, w: g.w, home: side, tm: A(side ? g.home : g.away), opp: A(side ? g.away : g.home), pf: mine, pa: theirs, res, qb: T.first, fqc: credit(fqc) === T.first ? 1 : 0, gwd: credit(gwd) === T.first ? 1 : 0, cb: res === 1 && low <= -10 ? 1 : 0 });
    }
    g = null;
  };
  csv(text, get => {
    const st = get('season_type'); if (st !== 'REG' && st !== 'POST') return;
    const id = get('game_id');
    if (!g || g.id !== id) { finish(); g = { id, type: st === 'POST' ? 1 : 0, w: num(get('week')), home: get('home_team'), away: get('away_team'), hs: num(get('home_score')), as: num(get('away_score')), ev: [], t: [{ first: null, last: null, drive: {} }, { first: null, last: null, drive: {} }] }; }
    const posteam = get('posteam'); if (!posteam || posteam === 'NA') return;
    const side = posteam === g.home ? 1 : 0, T = g.t[side], type = get('play_type'), two = num(get('two_point_attempt')) === 1, drive = num(get('fixed_drive'));
    const passer = get('passer_id') || get('passer_player_id');
    if (num(get('qb_dropback')) === 1 && passer && passer !== 'NA' && type !== 'no_play' && !two) {
      if (!T.first && (pos[passer] === 'QB' || !pos[passer])) T.first = passer;
      T.last = passer; const dr = T.drive[drive] || (T.drive[drive] = {}); dr[passer] = (dr[passer] || 0) + 1;
    }
    const a = num(get('posteam_score')), b = num(get('posteam_score_post')), c = num(get('defteam_score')), d = num(get('defteam_score_post'));
    if (a === null || b === null || c === null || d === null || (a === b && c === d)) return;
    const pat = type === 'extra_point' || two, qtr = num(get('qtr'));
    if (b > a) g.ev.push({ team: side, pts: b - a, qtr, pat, drive, lastQb: T.last, off: pat || type === 'field_goal' || (num(get('touchdown')) === 1 && (num(get('pass_touchdown')) === 1 || num(get('rush_touchdown')) === 1)) });
    if (d > c) g.ev.push({ team: 1 - side, pts: d - c, qtr, pat: false, drive: -1, lastQb: null, off: false });
  });
  finish();
  return out;
}

// add one start to a quarterback's record; known = the game is inside the play-by-play era
function addStart(q, s, known) {
  if (s.t === 1) { q.p += s.res === 1 ? 'W' : s.res === 0 ? 'L' : 'T'; if (known) { q.pq += s.fqc; q.pg += s.gwd; } if (s.sb) q.sb[s.res === 1 ? 0 : 1]++; return; }
  const last = q.s[q.s.length - 1]; if (last && last[0] === s.y) last[1]++; else q.s.push([s.y, 1]);
  q.r += s.res === 1 ? 'W' : s.res === 0 ? 'L' : 'T'; q.o += Math.abs(s.pf - s.pa) <= 8 ? '1' : '0';
  q.f += known ? String(s.fqc) : '-'; q.g += known ? String(s.gwd) : '-'; q.c += known ? String(s.cb) : '-';
  q.pf += pts(s.pf); q.pa += pts(s.pa); q.tm[s.tm] = (q.tm[s.tm] || 0) + 1;
  q.x += pts(Math.round((s.xp === undefined ? 0.5 : s.xp) * 75)); q.e += pts(Math.round(((s.oe || E.MEAN) - 1100) / 10));   // expected to win, and how good the opponent was
}
const blank = (k, id, n, h) => ({ k, id, n, h: h || '', s: [], r: '', o: '', f: '', g: '', c: '', pf: '', pa: '', x: '', e: '', tm: {}, p: '', pq: 0, pg: 0, sb: [0, 0] });

module.exports = async function (OUT, season, useMock) {
  const file = path.join(__dirname, 'history', 'careers.json'); if (!fs.existsSync(file)) throw new Error('no careers history');
  const H = JSON.parse(fs.readFileSync(file, 'utf8')), Q = H.qbs, active = {}; let elo = H.elo || {};
  if (!useMock && season > H.seasons[1]) {
    const pos = {}, who = {};
    csv((await getBuf(`${REL}/players/players.csv`)).toString('utf8'), get => { const id = get('gsis_id'); if (id) { pos[id] = get('position'); who[id] = [get('display_name'), get('headshot') === 'NA' ? '' : (get('headshot') || '')]; } });
    for (let y = H.seasons[1] + 1; y <= season; y++) {
      const gz = await getBuf(`${REL}/pbp/play_by_play_${y}.csv.gz`); if (!gz) continue;
      const log = seasonLog(zlib.gunzipSync(gz).toString('utf8'), y, pos).sort((a, b) => a.t - b.t || a.w - b.w), sbWeek = y >= 2021 ? 22 : 21;
      const gm = {}; for (const s of log) { const g = gm[s.g] || (gm[s.g] = { id: s.g, neutral: s.t === 1 && s.w === sbWeek }); if (s.home) { g.home = s.tm; g.hs = s.pf; g.as = s.pa; g.away = s.opp; } else if (!g.home) { g.home = s.opp; g.away = s.tm; g.hs = s.pa; g.as = s.pf; } }
      const R = E.run(elo, Object.values(gm)); elo = R.now; for (const s of log) { const p = R.pre[s.g]; s.xp = s.home ? p[2] : 1 - p[2]; s.oe = s.home ? p[1] : p[0]; }
      for (const s of log) { const k = key(s.qb), q = Q[k] || (Q[k] = blank(k, s.qb, (who[s.qb] || [s.qb])[0], (who[s.qb] || [])[1])); if (!q.h && who[s.qb]) q.h = who[s.qb][1]; s.sb = s.t === 1 && s.w === sbWeek; addStart(q, s, true); if (y === season) active[k] = s.tm; }
    }
  }
  const out = [];
  for (const k in Q) { const q = Q[k]; if (q.r.length < KEEP && !active[k]) continue; const tm = Object.entries(q.tm).sort((a, b) => b[1] - a[1]); out.push({ k: q.k, n: q.n, h: q.h, s: q.s, r: q.r, o: q.o, f: q.f, g: q.g, c: q.c, pf: q.pf, pa: q.pa, x: q.x, e: q.e, tm: tm.slice(0, 3).map(x => x[0]), now: active[k] || '', p: q.p, pq: q.pq, pg: q.pg, sb: q.sb }); }
  out.sort((a, b) => b.r.length - a.r.length);
  fs.writeFileSync(path.join(OUT, 'data', 'careers.json'), JSON.stringify({ v: 1, season, from: H.seasons[0], pbpFrom: H.pbpFrom, min: 32, qbs: out }));
  return { qbs: out.length, active: Object.keys(active).length };
};
Object.assign(module.exports, { seasonLog, addStart, blank, key, PBP_FROM });
