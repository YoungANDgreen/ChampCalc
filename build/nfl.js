/* NFL build: pulls schedule, results, divisions and FPI from ESPN, simulates the rest of the season
   through the NFL tiebreakers, and writes public/data/nfl.json. */
const fs = require('fs'), path = require('path');
const NFL = require('../site/nfl.js');
const HFA = 1.8, SD = 13.2, N = +process.env.NFL_N || 150000;
const B = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl';
function Phi(x) { const t = 1 / (1 + 0.2316419 * Math.abs(x)), d = 0.3989423 * Math.exp(-x * x / 2); const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - p : p; }
function rng32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const r4 = x => +(+x).toPrecision(4);
async function get(url) {
  for (let i = 0; i < 4; i++) { try { const r = await fetch(url, { headers: { 'user-agent': 'champcalc-build' } }); if (r.ok) return await r.json(); } catch (e) { } await new Promise(r => setTimeout(r, 1500 * (i + 1))); }
  throw new Error('Could not fetch ' + url);
}
async function load(season) {
  const teams = {}, games = [];
  for (let wk = 1; wk <= 18; wk++) {
    const s = await get(`${B}/scoreboard?seasontype=2&week=${wk}&dates=${season}&limit=50`);
    for (const e of s.events || []) {
      const c = e.competitions[0], h = c.competitors.find(x => x.homeAway === 'home'), a = c.competitors.find(x => x.homeAway === 'away'), st = e.status.type;
      if (!h || !a || (!st.completed && st.name !== 'STATUS_SCHEDULED')) continue;
      for (const x of [h, a]) { const t = x.team; teams[t.id] = teams[t.id] || { id: t.id, ab: t.abbreviation, loc: t.location, nick: t.name, color: t.color || '333333', alt: t.alternateColor || 'cccccc', logo: `https://a.espncdn.com/i/teamlogos/nfl/500/${String(t.abbreviation).toLowerCase()}.png` }; }
      games.push({ date: e.date, wk, h: h.team.id, a: a.team.id, hs: +h.score, as: +a.score, done: !!st.completed, neutral: !!c.neutralSite });
    }
  }
  const st = await get(`https://site.api.espn.com/apis/v2/sports/football/nfl/standings?season=${season}&level=3`), divs = [];
  for (const cf of st.children || []) for (const d of cf.children || []) divs.push({ cf: cf.abbreviation, name: cf.abbreviation + ' ' + d.name.replace(/^.*(East|North|South|West)$/, '$1'), ids: d.standings.entries.map(e => e.team.id) });
  const f = await get('https://site.web.api.espn.com/apis/fitt/v3/sports/football/nfl/powerindex?region=us&lang=en&limit=40'), fpi = {};
  for (const t of f.teams) { const c = t.categories.find(x => x.name === 'fpi'); if (c) fpi[t.team.id] = +c.values[0]; }
  return { teams, games, divs, fpi };
}
function mock() {
  const rnd = rng32(99), teams = {}, games = [], divs = [], fpi = {};
  const L = [['BUF', 'Buffalo', 'Bills', '00338d', 'c60c30'], ['MIA', 'Miami', 'Dolphins', '008e97', 'fc4c02'], ['NE', 'New England', 'Patriots', '002244', 'c60c30'], ['NYJ', 'New York', 'Jets', '125740', 'ffffff'],
    ['BAL', 'Baltimore', 'Ravens', '241773', '9e7c0c'], ['CIN', 'Cincinnati', 'Bengals', 'fb4f14', '000000'], ['CLE', 'Cleveland', 'Browns', '311d00', 'ff3c00'], ['PIT', 'Pittsburgh', 'Steelers', '000000', 'ffb612'],
    ['HOU', 'Houston', 'Texans', '03202f', 'a71930'], ['IND', 'Indianapolis', 'Colts', '002c5f', 'a2aaad'], ['JAX', 'Jacksonville', 'Jaguars', '006778', 'd7a22a'], ['TEN', 'Tennessee', 'Titans', '0c2340', '4b92db'],
    ['DEN', 'Denver', 'Broncos', 'fb4f14', '002244'], ['KC', 'Kansas City', 'Chiefs', 'e31837', 'ffb81c'], ['LV', 'Las Vegas', 'Raiders', '000000', 'a5acaf'], ['LAC', 'Los Angeles', 'Chargers', '0080c6', 'ffc20e'],
    ['DAL', 'Dallas', 'Cowboys', '003594', '869397'], ['NYG', 'New York', 'Giants', '0b2265', 'a71930'], ['PHI', 'Philadelphia', 'Eagles', '004c54', 'a5acaf'], ['WSH', 'Washington', 'Commanders', '5a1414', 'ffb612'],
    ['CHI', 'Chicago', 'Bears', '0b162a', 'c83803'], ['DET', 'Detroit', 'Lions', '0076b6', 'b0b7bc'], ['GB', 'Green Bay', 'Packers', '203731', 'ffb612'], ['MIN', 'Minnesota', 'Vikings', '4f2683', 'ffc62f'],
    ['ATL', 'Atlanta', 'Falcons', 'a71930', '000000'], ['CAR', 'Carolina', 'Panthers', '0085ca', '101820'], ['NO', 'New Orleans', 'Saints', 'd3bc8d', '101820'], ['TB', 'Tampa Bay', 'Buccaneers', 'd50a0a', '34302b'],
    ['ARI', 'Arizona', 'Cardinals', '97233f', 'ffb612'], ['LAR', 'Los Angeles', 'Rams', '003594', 'ffa300'], ['SF', 'San Francisco', '49ers', 'aa0000', 'b3995d'], ['SEA', 'Seattle', 'Seahawks', '002244', '69be28']];
  for (let d = 0; d < 8; d++) { const ids = []; for (let k = 0; k < 4; k++) { const x = L[d * 4 + k], id = String(d * 4 + k + 1); ids.push(id); teams[id] = { id, ab: x[0], loc: x[1], nick: x[2], color: x[3], alt: x[4], logo: 'x' }; fpi[id] = +(rnd() * 14 - 7).toFixed(2); } divs.push({ cf: d < 4 ? 'AFC' : 'NFC', name: (d < 4 ? 'AFC ' : 'NFC ') + ['East', 'North', 'South', 'West'][d % 4], ids }); }
  const ids = Object.keys(teams);
  for (let wk = 1; wk <= 18; wk++) { const o = ids.slice().sort(() => rnd() - 0.5); for (let i = 0; i < 32; i += 2) { let h = o[i], aw = o[i + 1]; if (wk % 3 === 0) { const d = divs.find(x => x.ids.includes(h)); aw = d.ids[(d.ids.indexOf(h) + 1 + (wk % 2)) % 4]; if (games.some(g => g.wk === wk && (g.h === aw || g.a === aw || g.h === h || g.a === h))) continue; } const done = wk <= 13, hw = fpi[h] - fpi[aw] + 2 + (rnd() - 0.5) * 30 > 0; games.push({ date: `2026-${wk <= 4 ? '09' : wk <= 8 ? '10' : wk <= 12 ? '11' : wk <= 17 ? '12' : '01'}-${String(1 + (wk * 7) % 27).padStart(2, '0')}T18:00Z`, wk, h, a: aw, hs: done ? (hw ? 27 : 17) : 0, as: done ? (hw ? 17 : 27) : 0, done, neutral: false }); } }
  return { teams, games, divs, fpi };
}

module.exports = async function (OUT, season, useMock) {
  const t0 = Date.now(), D = useMock ? mock() : await load(season), { teams, games, divs, fpi } = D;
  if (divs.length !== 8 || Object.keys(fpi).length < 32 || games.length < 200) throw new Error('NFL data incomplete: divs ' + divs.length + ' fpi ' + Object.keys(fpi).length + ' games ' + games.length);
  const ids = []; divs.forEach(d => d.ids.forEach(id => ids.push(id))); const ix = new Map(ids.map((id, i) => [id, i])), n = ids.length;
  const div = ids.map(id => divs.findIndex(d => d.ids.includes(id))), cf = div.map(d => divs[d].cf === 'AFC' ? 0 : 1);
  const day = d => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' });
  games.sort((a, b) => a.date.localeCompare(b.date));
  const played = games.filter(g => g.done).map(g => [ix.get(g.a), ix.get(g.h), g.hs === g.as ? 2 : (g.hs > g.as ? 1 : 0)]);
  const remG = games.filter(g => !g.done), rem = remG.map(g => [ix.get(g.a), ix.get(g.h)]), R = rem.length;
  const rate = ids.map(id => fpi[id] || 0), prob = (h, a, neutral) => Math.min(0.97, Math.max(0.03, Phi((rate[h] - rate[a] + (neutral ? 0 : HFA)) / SD)));
  const ph = remG.map((g, i) => prob(rem[i][1], rem[i][0], g.neutral));
  const C = { n, div, cf, played, rem, rate, ab: ids.map(id => teams[id].ab), divName: divs.map(d => d.name), cfName: ['AFC', 'NFC'] };
  const E = NFL.make(C), p = new Uint8Array(R);
  E.apply(p.fill(0)); // records so far are read before any simulated result is added
  const base = NFL.make(Object.assign({}, C, { rem: [] })); base.apply(new Uint8Array(0)); const cur = base.seeds().order, curDiv = base.divOrder.map(o => o.slice());
  const rec = ids.map((_, t) => ({ w: base.W[t], l: base.L[t], t: base.T[t], dw: base.dW[t], dl: base.dL[t], dt: base.dT[t], cw: base.cW[t], cl: base.cL[t], ct: base.cT[t] }));
  // simulate
  const S = ids.map(() => ({ make: 0, divw: 0, seed: new Array(7).fill(0), conf: 0, sb: 0, byW: {}, lev: new Float64Array(R * 2), sig: new Map() }));
  const rnd = rng32(31337); let estSims = 0;
  const gm = (a, b, home) => (rnd() < Phi((rate[a] - rate[b] + (home ? HFA : 0)) / SD) ? a : b);
  for (let s = 0; s < N; s++) {
    for (let i = 0; i < R; i++) p[i] = rnd() < ph[i] ? 1 : 0;
    E.apply(p); const r = E.seeds(); if (r.est) estSims++;
    const champs = [];
    for (let c = 0; c < 2; c++) {
      const o = r.order[c];
      for (let k = 0; k < o.length; k++) {
        const t = o[k], x = S[t], w = E.W[t], b = x.byW[w] || (x.byW[w] = [0, 0, 0]); b[0]++;
        if (k < 7) {
          x.make++; x.seed[k]++; if (k < 4) { x.divw++; b[1]++; } else b[2]++;
          for (let g = 0; g < R; g++) x.lev[g * 2 + p[g]]++;
          const key = w * 8 + k; let sg = x.sig.get(key); if (!sg) { sg = { n: 0, hw: new Float64Array(R) }; x.sig.set(key, sg); } sg.n++; for (let g = 0; g < R; g++) if (p[g]) sg.hw[g]++;
        }
      }
      let alive = [o[0], gm(o[1], o[6], true), gm(o[2], o[5], true), gm(o[3], o[4], true)].sort((a, b2) => o.indexOf(a) - o.indexOf(b2));
      const d1 = gm(alive[0], alive[3], true), d2 = gm(alive[1], alive[2], true), cc = o.indexOf(d1) < o.indexOf(d2) ? gm(d1, d2, true) : gm(d2, d1, true);
      S[cc].conf++; champs.push(cc);
    }
    S[gm(champs[0], champs[1], false)].sb++;
  }
  // targeted checks so "eliminated" and "clinched" are not just sampling artifacts
  const flags = ids.map(() => ({ dead: false, clinched: false, rare: false }));
  for (let t = 0; t < n; t++) {
    const mk = S[t].make; if (mk > 0 && mk < N) continue;
    const want = mk === 0, r2 = rng32(555 + t); let found = false;
    for (let it = 0; it < 60000 && !found; it++) {
      const bias = [0.5, 0.7, 0.85][it % 3];
      for (let i = 0; i < R; i++) {
        const a = rem[i][0], h = rem[i][1];
        if (h === t) p[i] = want ? 1 : 0; else if (a === t) p[i] = want ? 0 : 1;
        else { const hc = cf[h] === cf[t], ac = cf[a] === cf[t]; let helpHome = 0.5; if (hc && !ac) helpHome = want ? 1 - bias : bias; else if (ac && !hc) helpHome = want ? bias : 1 - bias; else if (hc && ac) { const hb = rec[h].w - rec[h].l >= rec[a].w - rec[a].l; helpHome = want ? (hb ? 1 - bias : bias) : (hb ? bias : 1 - bias); } p[i] = r2() < helpHome ? 1 : 0; }
      }
      E.apply(p); const o = E.seeds().order[cf[t]], inn = o.indexOf(t) < 7; if (inn === want) found = true;
    }
    if (want) { if (found) flags[t].rare = true; else flags[t].dead = true; } else if (!found) flags[t].clinched = true;
  }
  const out = {
    season, n: N, hfa: HFA, sd: SD, est: r4(estSims / N), divName: C.divName, cfName: C.cfName, div, cf, rate: rate.map(r4), played, cur, curDiv,
    rem: remG.map((g, i) => [rem[i][0], rem[i][1], day(g.date), r4(ph[i]), g.wk]),
    teams: ids.map((id, t) => Object.assign({}, teams[id], rec[t], { fpi: r4(rate[t]) })),
    stats: S.map((x, t) => {
      const paths = [...x.sig.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 5).map(([key, sg]) => {
        const all = []; for (let g = 0; g < R; g++) { const sh = sg.hw[g] / sg.n, pick = sh >= 0.5 ? 1 : 0, share = pick ? sh : 1 - sh, baseP = pick ? ph[g] : 1 - ph[g], mine = rem[g][0] === t || rem[g][1] === t; all.push([g, pick, +share.toFixed(3), share - baseP, mine]); }
        const keep = all.filter(a => a[4]).concat(all.filter(a => !a[4]).sort((a, b) => b[3] - a[3]).slice(0, 10).filter(a => a[3] > 0.04));
        return { w: Math.floor(key / 8), seed: key % 8 + 1, prob: r4(sg.n / N), g: keep.map(a => [a[0], a[1], a[2]]) };
      });
      const byW = {}; for (const k in x.byW) byW[k] = x.byW[k];
      return Object.assign({ make: r4(x.make / N), divw: r4(x.divw / N), seed: x.seed.map(v => r4(v / N)), conf: r4(x.conf / N), sb: r4(x.sb / N), byW, paths, lev: Array.from({ length: R }, (_, g) => [r4(x.lev[g * 2] / (N * (1 - ph[g]))), r4(x.lev[g * 2 + 1] / (N * ph[g]))]) }, flags[t]);
    })
  };
  fs.writeFileSync(path.join(OUT, 'data', 'nfl.json'), JSON.stringify(out));
  console.log('NFL teams', n, 'played', played.length, 'left', R, 'sims', N, 'est share', out.est, ((Date.now() - t0) / 1000).toFixed(1) + 's');
  for (let c = 0; c < 2; c++) console.log(C.cfName[c], 'now:', cur[c].slice(0, 7).map((t, i) => (i + 1) + '.' + C.ab[t] + ' ' + rec[t].w + '-' + rec[t].l + ' ' + (100 * out.stats[t].make).toFixed(0) + '%').join(' '), '| dead:', ids.filter((_, t) => cf[t] === c && flags[t].dead).map(id => teams[id].ab).join(','), '| clinched:', ids.filter((_, t) => cf[t] === c && flags[t].clinched).map(id => teams[id].ab).join(','));
  return { left: R, through: games.filter(g => g.done).map(g => g.date).sort().pop() };
};
