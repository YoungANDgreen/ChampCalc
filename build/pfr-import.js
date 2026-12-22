/* Turns a file of scoring plays into fourth-quarter comebacks and game-winning drives for the seasons before play-by-play.
     node build/pfr-import.js path/to/nfl_scoring_plays_1950_2000.csv
   The input is one row per scoring play, in order within a game, with these columns (others are ignored):
     game_id (YYYYMMDD0xxx, the home team's three-letter code last), season, quarter (1-4, OT), description,
     away_score_after, home_score_after
   It is read, never copied into the repository. What is written is build/history/comebacks-pre1999.csv: one line per game
   that had a comeback or a game-winning drive, and one line per team-season in which every game was found.
   The rules are the ones the site uses from 1999 on (build/careers.js), applied to scoring plays instead of drives:
     comeback      an offensive score in the 4th quarter or overtime, made while down 1 to 8, that ties the game or takes
                   the lead, in a game the team goes on to win or tie
     winning drive the offensive score in the 4th quarter or overtime that put the winner ahead for the last time
     down 10       the team won after trailing by 10 or more
   Seasons from 1999 on that are in the file are not written; they are used to check the method against play-by-play. */
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const { csv, getBuf, REL, A } = require('./verse.js'), C = require('./careers.js');
const ELO = 'https://raw.githubusercontent.com/greerreNFL/nfeloqb/main/qb_elos.csv';
// the scoring file's home-team codes -> the starter file's codes -> the site's codes
const HOME = { crd: 'ARI', atl: 'ATL', rav: 'BAL', bcl: 'BCL', buf: 'BUF', car: 'CAR', chi: 'CHI', cin: 'CIN', cle: 'CLE', dal: 'DAL', den: 'DEN', det: 'DET', dtx: 'DTX', gnb: 'GB', htx: 'HOU', clt: 'IND', jax: 'JAX', kan: 'KC', sdg: 'LAC', ram: 'LAR', mia: 'MIA', min: 'MIN', nwe: 'NE', nor: 'NO', nyg: 'NYG', nyj: 'NYJ', nyy: 'NYY', rai: 'OAK', phi: 'PHI', pit: 'PIT', sea: 'SEA', sfo: 'SF', tam: 'TB', oti: 'TEN', was: 'WAS' };
const SITE = { WAS: 'WSH', OAK: 'LV' }, site = t => SITE[t] || t;
// an offensive score: a field goal, or a touchdown by pass or run. Returns, recoveries, blocked kicks and safeties are not.
const kind = d => { const s = String(d).toLowerCase().replace(/\(.*$/, ''); if (/safety/.test(s)) return 'other'; if (/return|recover|blocked|lateral|interception|fumble/.test(s)) return 'other'; if (/field goal/.test(s)) return 'off'; if (/pass from|\brush\b|\brun\b/.test(s)) return 'off'; return 'unknown'; };
// events: [{ q (1-5), home (1 if the home team scored), off (1 if an offensive score), a, h (score after) }] -> flags for [away, home]
function flags(events) {
  const out = [{ fqc: 0, gwd: 0, d10: 0 }, { fqc: 0, gwd: 0, d10: 0 }]; let a = 0, h = 0, last = null; const worst = [0, 0];
  for (const e of events) { const side = e.home, before = side ? h - a : a - h, after = side ? e.h - e.a : e.a - e.h;
    if (e.q >= 4 && e.off && before < 0 && before >= -8 && after >= 0) out[side].try4 = 1;
    if (before <= 0 && after > 0) last = { side, q: e.q, off: e.off };          // the lead changed hands, or a tie was broken
    a = e.a; h = e.h; worst[0] = Math.min(worst[0], a - h); worst[1] = Math.min(worst[1], h - a); }
  const win = h > a ? 1 : a > h ? 0 : -1;
  for (const s of [0, 1]) { const ok = win === s || win === -1; out[s].fqc = out[s].try4 && ok ? 1 : 0; delete out[s].try4; out[s].d10 = win === s && worst[s] <= -10 ? 1 : 0; }
  if (win >= 0 && last && last.side === win && last.q >= 4 && last.off) out[win].gwd = 1;
  return { flags: out, final: [a, h] };
}
async function main(file) {
  if (!file || !fs.existsSync(file)) throw new Error('give the path of the scoring-plays file');
  const G = new Map(); let rows = 0, unknown = 0; const unk = {};
  csv(fs.readFileSync(file, 'utf8'), get => { const id = get('game_id'); if (!id || !/^\d{8}0[a-z]{3}$/.test(id)) return; const a = parseInt(get('away_score_after'), 10), h = parseInt(get('home_score_after'), 10); if (!isFinite(a) || !isFinite(h)) return;
    let g = G.get(id); if (!g) G.set(id, g = { id, season: +get('season'), date: `${id.slice(0, 4)}-${id.slice(4, 6)}-${id.slice(6, 8)}`, home: HOME[id.slice(9)] || id.slice(9).toUpperCase(), ev: [], a: 0, h: 0 });
    const q = /^ot/i.test(get('quarter')) ? 5 : parseInt(get('quarter'), 10) || 0, k = kind(get('description')); rows++;
    if (h === g.h && a === g.a) return; const home = h > g.h ? 1 : 0; if (k === 'unknown') { unknown++; const w = String(get('description')).replace(/[A-Z][\w.'-]+/g, '').replace(/\d+/g, '#').trim().slice(0, 40); unk[w] = (unk[w] || 0) + 1; }
    g.ev.push({ q, home, off: k === 'off' ? 1 : 0, a, h }); g.a = a; g.h = h; });
  // the spine: every game in the starter file, with both teams
  const sched = []; csv((await getBuf(ELO)).toString('utf8'), get => { const y = +get('season'); if (y < 1950 || get('score1') === '') return; sched.push({ y, date: get('date'), po: get('playoff') ? 1 : 0, home: get('team1'), away: get('team2'), hs: +get('score1'), as: +get('score2'), nid: get('game_id') }); });
  const byKey = {}; for (const g of G.values()) byKey[g.date + '|' + g.home] = g;
  const seasons = Array.from(new Set(Array.from(G.values()).map(g => g.season))).sort(), lines = [], full = {}, miss = {}, bad = [], checks = { n: 0, fqc: [0, 0], gwd: [0, 0], d10: [0, 0], diff: [] };
  const pos = {}; if (seasons.some(y => y >= C.PBP_FROM)) csv((await getBuf(`${REL}/players/players.csv`)).toString('utf8'), get => { const id = get('gsis_id'); if (id) pos[id] = get('position'); });
  const truth = {}; for (const y of seasons.filter(y => y >= C.PBP_FROM)) { const gz = await getBuf(`${REL}/pbp/play_by_play_${y}.csv.gz`); if (!gz) continue; for (const s of C.seasonLog(zlib.gunzipSync(gz).toString('utf8'), y, pos)) truth[`${y}|${s.t}|${s.home ? s.tm : s.opp}|${s.home ? s.opp : s.tm}|${s.home ? 1 : 0}`] = s; }
  let found = 0, wanted = 0;
  for (const s of sched) { if (!seasons.includes(s.y)) continue; wanted++; let g = byKey[s.date + '|' + s.home], flip = false; if (!g && byKey[s.date + '|' + s.away]) { g = byKey[s.date + '|' + s.away]; flip = true; }
    for (const t of [s.home, s.away]) { const k = s.y + '|' + site(t); full[k] = (full[k] || 0) + 1; if (!g) miss[k] = (miss[k] || 0) + 1; }
    if (!g) continue; found++; const r = flags(g.ev), fin = flip ? [r.final[1], r.final[0]] : r.final; if (fin[0] !== s.as || fin[1] !== s.hs) { bad.push(`${s.date} ${s.away}@${s.home}: scoring plays add to ${fin[0]}-${fin[1]}, final was ${s.as}-${s.hs}`); for (const t of [s.home, s.away]) miss[s.y + '|' + site(t)] = (miss[s.y + '|' + site(t)] || 0) + 1; continue; }
    const fl = flip ? [r.flags[1], r.flags[0]] : r.flags;   // [away, home] in the starter file's terms
    [[s.away, fl[0], 0], [s.home, fl[1], 1]].forEach(([t, f, isHome]) => {
      if (s.y >= C.PBP_FROM) { const tr = truth[`${s.y}|${s.po}|${A(site(s.home))}|${A(site(s.away))}|${isHome}`]; if (!tr) return; checks.n++; for (const [k, v] of [['fqc', tr.fqc], ['gwd', tr.gwd], ['d10', tr.cb]]) { checks[k][0] += f[k] === (v ? 1 : 0) ? 1 : 0; checks[k][1]++; if (f[k] !== (v ? 1 : 0) && checks.diff.length < 12) checks.diff.push(`${s.date} ${site(t)} ${k}: scoring plays ${f[k]}, play-by-play ${v ? 1 : 0}`); } return; }
      if (f.fqc || f.gwd || f.d10) lines.push([s.y, site(t), s.date, f.fqc, f.gwd, f.d10]); }); }
  const done = Object.keys(full).filter(k => +k.split('|')[0] < C.PBP_FROM && !miss[k]).sort(), partial = Object.keys(miss).filter(k => +k.split('|')[0] < C.PBP_FROM).length;
  const out = path.join(__dirname, 'history', 'comebacks-pre1999.csv'), head = fs.existsSync(out) ? fs.readFileSync(out, 'utf8').split(/\r?\n/).filter(l => l[0] === '#').join('\n') + '\n' : '';
  if (process.env.DRY !== '1') fs.writeFileSync(out, head + 'season,team,date,fqc,gwd,down10\n' + done.map(k => k.replace('|', ',') + ',,,,').join('\n') + '\n' + lines.filter(l => done.includes(l[0] + '|' + l[1])).sort((a, b) => a[0] - b[0] || (a[2] < b[2] ? -1 : 1)).map(l => l.join(',')).join('\n') + '\n');
  console.log(`${rows} scoring plays in ${G.size} games, seasons ${seasons[0]}-${seasons[seasons.length - 1]} · ${found} of ${wanted} scheduled games found · ${unknown} scores of unknown kind (treated as not offensive)`);
  if (unknown) console.log('  unknown kinds:', Object.keys(unk).sort((a, b) => unk[b] - unk[a]).slice(0, 8).map(k => `${unk[k]}x "${k}"`).join(' | '));
  console.log(`${done.length} team-seasons complete before ${C.PBP_FROM}, ${partial} with a game missing or not adding up · ${lines.length} team-games with a comeback, a winning drive or a win from 10 down`);
  if (bad.length) console.log('  not adding up:', bad.slice(0, 6).join(' | '), bad.length > 6 ? `… ${bad.length} in all` : '');
  if (checks.n) console.log(`checked against play-by-play on ${checks.n} team-games: comebacks agree ${(100 * checks.fqc[0] / checks.fqc[1]).toFixed(1)}%, winning drives ${(100 * checks.gwd[0] / checks.gwd[1]).toFixed(1)}%, wins from 10 down ${(100 * checks.d10[0] / checks.d10[1]).toFixed(1)}%`, checks.diff.length ? '\n  ' + checks.diff.join('\n  ') : '');
  console.log(process.env.DRY === '1' ? 'dry run: nothing written' : 'wrote ' + out + ' · now run: node build/careers-history.js');
}
module.exports = { flags, kind, HOME };
if (require.main === module) main(process.argv[2]).catch(e => { console.error(e.message); process.exit(1); });
