/* Builds build/history/careers.json: every quarterback start in a completed season, in order.
     node build/careers-history.js
   1950-1998: starting quarterbacks and final scores from FiveThirtyEight's NFL Elo file (CC BY 4.0), which nfelo keeps current.
   1999 on:   nflverse play-by-play, so comebacks and game-winning drives are known as well.
   Completed seasons only; the site build adds the season in progress. */
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const { csv, getBuf, REL, A } = require('./verse.js'), C = require('./careers.js');
const NOW = new Date(), SEASON = NOW.getUTCMonth() >= 6 ? NOW.getUTCFullYear() : NOW.getUTCFullYear() - 1, LAST = +process.env.LAST || SEASON - 1, FIRST = 1950;
const ELO = 'https://raw.githubusercontent.com/greerreNFL/nfeloqb/main/qb_elos.csv';
const FR = { WAS: 'WSH', OAK: 'LV' }, gid = id => { const p = String(id).split('_'); return p.length === 4 ? `${p[0]}_${p[1]}_${A(p[2])}_${A(p[3])}` : String(id); }, norm = s => String(s).toLowerCase().replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, '').replace(/[^a-z]/g, '');

(async () => {
  const t0 = Date.now(), pos = {}, who = {}, byName = {};
  csv((await getBuf(`${REL}/players/players.csv`)).toString('utf8'), get => { const id = get('gsis_id'); if (!id) return; pos[id] = get('position'); who[id] = { n: get('display_name'), h: get('headshot') === 'NA' ? '' : (get('headshot') || ''), rk: +get('rookie_season') || 0 }; if (pos[id] === 'QB') (byName[norm(who[id].n)] || (byName[norm(who[id].n)] = [])).push(id); });
  // play-by-play era
  const logs = [], seen = new Set();
  for (let y = C.PBP_FROM; y <= LAST; y++) { const gz = await getBuf(`${REL}/pbp/play_by_play_${y}.csv.gz`); if (!gz) throw new Error('no play-by-play for ' + y); const log = C.seasonLog(zlib.gunzipSync(gz).toString('utf8'), y, pos), sbWeek = Math.max.apply(null, log.filter(s => s.t === 1).map(s => s.w)); for (const s of log) { s.sb = s.t === 1 && s.w === sbWeek; s.known = true; s.ord = s.w; logs.push(s); seen.add(gid(s.g)); } }
  // the starter file: everything before play-by-play, the few games play-by-play is missing, and a name for every id
  const elo = []; csv((await getBuf(ELO)).toString('utf8'), get => { const y = +get('season'); if (y < FIRST || y > LAST || !get('qb1') || get('score1') === '') return; elo.push({ y, date: get('date'), po: get('playoff'), id: get('game_id'), t: [get('team2'), get('team1')], qb: [get('qb2'), get('qb1')], sc: [+get('score2'), +get('score1')] }); });
  const pair = {}; { const bg = {}; for (const s of logs) (bg[gid(s.g)] || (bg[gid(s.g)] = [])).push(s); for (const e of elo) if (e.id && bg[gid(e.id)]) for (const s of bg[gid(e.id)]) { const side = A(e.id.split('_')[3]) === s.tm ? 1 : 0, nm = norm(e.qb[side]), m = pair[nm] || (pair[nm] = {}); m[s.qb] = (m[s.qb] || 0) + 1; } }
  const idOf = (name, year) => { const nm = norm(name), m = pair[nm]; if (m) { const best = Object.keys(m).sort((a, b) => m[b] - m[a])[0]; if (m[best] >= 2 || norm((who[best] || {}).n || '') === nm) return best; } const c = byName[nm]; if (!c) return null; return c.slice().sort((a, b) => Math.abs((who[a].rk || year) - year) - Math.abs((who[b].rk || year) - year))[0]; };
  const seq = {}; let patched = 0;
  for (const e of elo) {
    const inPbp = e.y >= C.PBP_FROM; if (inPbp && (!e.id || seen.has(gid(e.id)))) continue;      // play-by-play has this game
    if (inPbp) patched++;
    const ord = inPbp ? +e.id.split('_')[1] : (seq[e.y] = (seq[e.y] || 0) + 1);            // file order is date order
    for (const side of [0, 1]) { const mine = e.sc[side], theirs = e.sc[1 - side];
      logs.push({ y: e.y, t: e.po ? 1 : 0, w: 0, sb: e.po === 's', tm: FR[e.t[side]] || e.t[side], pf: mine, pa: theirs, res: mine > theirs ? 1 : mine < theirs ? 0 : 0.5, name: e.qb[side], fqc: 0, gwd: 0, cb: 0, known: inPbp, ord }); }
  }
  logs.sort((a, b) => a.y - b.y || a.t - b.t || a.ord - b.ord);
  const Q = {}; let named = 0;
  for (const s of logs) { let id = s.qb || idOf(s.name, s.y), name = id && who[id] ? who[id].n : s.name; if (!id) { id = 'n' + norm(s.name); named++; } const k = C.key(id), q = Q[k] || (Q[k] = C.blank(k, s.qb || (who[id] ? id : ''), name, who[id] ? who[id].h : '')); C.addStart(q, s, s.known); }
  const dir = path.join(__dirname, 'history'); fs.mkdirSync(dir, { recursive: true });
  const keys = Object.keys(Q).sort(), qbs = {}; for (const k of keys) qbs[k] = Q[k];
  fs.writeFileSync(path.join(dir, 'careers.json'), JSON.stringify({ v: 1, seasons: [FIRST, LAST], pbpFrom: C.PBP_FROM, qbs }));
  const big = keys.filter(k => Q[k].r.length >= 32);
  console.log('wrote', path.join(dir, 'careers.json'), fs.statSync(path.join(dir, 'careers.json')).size, 'bytes;', keys.length, 'quarterbacks,', big.length, 'with 32+ starts,', big.filter(k => !Q[k].h).length, 'of those without a headshot;', patched, 'games patched from the starter file;', named, 'starts with no player id;', ((Date.now() - t0) / 1000).toFixed(0) + 's');
})().catch(e => { console.error(e); process.exit(1); });
