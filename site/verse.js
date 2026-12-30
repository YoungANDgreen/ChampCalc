/* NFL Verse front end: show prep, matchups, stats hub, WPA vs EPA, record book, team pages and graphic export.
   Data: /data/verse*.json, built from nflverse play-by-play and weekly player stats. */
(function () {
  'use strict';
  const CC = window.CC, $ = id => document.getElementById(id);
  let V = null, TEAM = {}, sub = 'prep', week = null, fTeam = '', fType = '', sortKey = {}, statSel = 'passing_yards', tview = 'off', pview = 'qb', wFrom = null, wTo = null, WK = null, showAll = false, EXTRA = {};
  const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const T = ab => TEAM[ab] || { ab, loc: ab, nick: '', color: '333333', alt: 'cccccc', logo: '' };
  // two teams share New York and two share Los Angeles, so those four go by nickname in sentences
  const SHARED = { NYJ: 1, NYG: 1, LAR: 1, LAC: 1 };
  const tn = s => String(s || '').replace(/\{(=?)([A-Z]{2,3})\}('s)?/g, (m, attr, ab, pos, off, str) => {
    const t = T(ab); let n = SHARED[ab] && t.nick ? (attr ? t.nick : 'the ' + t.nick) : t.loc;
    if (!attr && (off === 0 || /[.!?:]\s+$/.test(str.slice(0, off)))) n = n.charAt(0).toUpperCase() + n.slice(1);
    return n + (pos ? (/s$/.test(n) ? '\u2019' : '\u2019s') : '');
  });
  const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd', 'th', 'th', 'th', 'th', 'th', 'th'][n % 10]);
  const sg = (v, d) => v === null || v === undefined ? '–' : (v > 0 ? '+' : '') + v.toFixed(d === undefined ? 3 : d);
  const pct = v => v === null || v === undefined ? '–' : (100 * v).toFixed(1) + '%';
  const TYPE = { allowed: 'Season high allowed', leaguehigh: 'League season high', history: 'Franchise history', held: 'Shut down', comeback: 'Comeback', game: 'Game of the week', wpa: 'WPA leader', empty: 'Empty production', clutch: 'Clutch', play: 'Play of the week', streak: 'Streak', offense: 'Offense', defense: 'Defense', trend: 'Trending', close: 'One-score games', matchup: 'Matchup', brady: 'Brady Drives', cards: 'QB card', upset: 'Upset', line: 'Against the spread', sched: 'Schedule', expect: 'Expectation', adjust: 'Opponent adjusted' };
  const rankColor = (r, a) => { const t = (r - 1) / 31, g = [86, 194, 131], m = [60, 56, 56], b = [240, 100, 100], mix = (x, c, k) => x.map((v, i) => Math.round(v + (c[i] - v) * k)), c = t < 0.5 ? mix(g, m, t * 2) : mix(m, b, (t - 0.5) * 2); return `rgba(${c[0]},${c[1]},${c[2]},${a || (0.2 + 0.5 * Math.abs(t - 0.5) * 2)})`; };
  const head = (url, sz) => url ? `<img class="v-head" src="${esc(url)}" alt="" loading="lazy" style="width:${sz}px;height:${sz}px" onerror="this.remove()">` : '';
  const motif = ab => (ab.charCodeAt(0) * 7 + ab.charCodeAt(ab.length - 1) * 3 + ab.length) % 5;
  const grad = ab => { const p = CC.palette(T(ab)); return `background:linear-gradient(135deg,${p.brand} 0%,color-mix(in srgb,${p.brand} 55%,#000) 62%,#0c0a0a 100%);--vb:${p.brand};--va:${p.accent};--vo:${p.on}`; };
  const nflIdx = ab => { const N = CC.cache('nfl'); return N ? N.teams.findIndex(x => x.ab === ab) : -1; };
  // Opening a team from the Brady Drives page lands on that team's must-have drives, which is what the reader was looking at.
  let wantSec = '';
  const open = ab => { wantSec = sub === 'brady' ? 'must-have drives' : ''; sub = ab; draw(); window.scrollTo(0, 0); };

  let wantCard = '';   // a drive (and snap) named in the address, opened once its team page is up
  function init(arg, extra) { wantCard = extra || '';
    V = CC.cache('verse'); const N = CC.cache('nfl'); TEAM = {}; if (N) N.teams.forEach(t => { TEAM[t.ab] = t; });
    if (V.last === undefined) V.last = V.week;
    if (week === null) week = V.week;
    if (wFrom === null) { wFrom = V.weeks[0]; wTo = V.last; }
    if (arg && V.teams.some(t => t.ab === arg.toUpperCase())) sub = arg.toUpperCase(); else if (arg && /^qb[A-Za-z0-9]+$/.test(arg)) { sub = 'cards'; cSel = arg.slice(2); } else if (arg && VIEWS[arg]) sub = arg; else sub = 'prep';
    draw();
  }
  // the pages of the Verse, in the order of the second row: key, name, and what is there (the index lists them)
  const PAGES = [['prep', 'Show prep', 'The week\'s storylines, ranked'], ['clubs', 'Teams', 'All 32 team pages'], ['brady', 'Brady Drives', 'Must-have drives and hinge snaps'], ['cards', 'QB cards', 'Careers compared by winning'], ['matchups', 'Matchups', 'The games coming up'], ['power', 'Ratings', 'Team ratings and schedules'], ['teams', 'Team stats', 'Every team, sortable'], ['players', 'Players', 'Leaderboards'], ['wpa', 'WPA vs EPA', 'Where the two measures disagree'], ['records', 'Record book', 'League records since 1999']];
  function draw() {
    const isTeam = V.teams.some(t => t.ab === sub), page = PAGES.find(x => x[0] === sub), name = isTeam ? T(sub).nick || T(sub).loc : page ? page[1] : 'Show prep';
    CC.setHash('verse' + (sub === 'prep' ? '' : '-' + (sub === 'cards' && cSel ? 'qb' + cSel : sub)));
    if (!isTeam) { CC.theme({ brand: '#1d2b4f', hi: '#6f93e8', accent: '#f2c14e', on: '#ffffff' }); document.title = (sub === 'prep' ? '' : name + ' · ') + 'NFL Verse · ChampCalc'; }
    CC.crumb('NFL Verse', name);
    // a team page belongs to Teams in the second row
    CC.subnav(PAGES.filter(x => (x[0] !== 'brady' || V.brady) && (x[0] !== 'power' || V.power)).map(x => [x[0], x[1]]), isTeam ? 'clubs' : sub, k => { sub = k; if (k === 'cards') cSel = ''; draw(); });
    CC.view.innerHTML = '<div id="vbody"></div>';
    $('vbody').addEventListener('click', e => { const s = e.target.closest('[data-save]'); if (s) { const id = s.dataset.save; return gfx(EXTRA[id] || V.stories.find(x => String(x.id) === id)); } const t = e.target.closest('.v-act [data-team]'); if (t && t.dataset.team) open(t.dataset.team); });
    (VIEWS[sub] || team)();
  }

  /* ---------- story cards ---------- */
  function bars(s) {
    if (!s.bars || !s.bars.length) return '';
    const mx = Math.max.apply(null, s.bars.map(b => Math.abs(b.v))) || 1;
    return `<div class="v-bars"><div class="v-cap">${esc(tn(s.barLabel || ''))}</div>${s.bars.map(b => `<div class="v-bar${b.hi ? ' hi' : ''}"><span>${esc(b.l)}</span><em><b style="width:${Math.max(2, 100 * Math.abs(b.v) / mx)}%"></b></em><i class="num">${esc(b.show || b.v)}</i></div>`).join('')}</div>`;
  }
  function wpChart(wp, home, away, h) {
    if (!wp || wp.length < 3) return ''; const W = 600, H = h || 120, mx = Math.max(3600, wp[wp.length - 1][0]), x = t => (t / mx * W).toFixed(1), y = v => ((1 - v) * H).toFixed(1);
    const d = wp.map((p, i) => (i ? 'L' : 'M') + x(p[0]) + ' ' + y(p[1])).join(' '), ph = CC.palette(T(home)), pa = CC.palette(T(away));
    return `<svg class="v-wp" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Win probability by game time. Up is ${esc(T(home).loc)}, down is ${esc(T(away).loc)}."><rect width="${W}" height="${H / 2}" fill="${ph.hi}" opacity=".10"/><rect y="${H / 2}" width="${W}" height="${H / 2}" fill="${pa.hi}" opacity=".10"/>
      ${[900, 1800, 2700, 3600].filter(t => t < mx).map(t => `<line x1="${x(t)}" x2="${x(t)}" y1="0" y2="${H}" stroke="rgba(255,255,255,.12)"/>`).join('')}<line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" stroke="rgba(255,255,255,.3)" stroke-dasharray="4 4"/>
      <path d="${d}" fill="none" stroke="#f4ecd9" stroke-width="2.5" vector-effect="non-scaling-stroke"/></svg><div class="v-wpl"><span>${T(home).ab} win ↑</span><span>${T(away).ab} win ↓</span></div>`;
  }
  function card(s, lead) {
    const t0 = s.teams[0], t = T(t0);
    return `<article class="v-card pt${motif(t0)}${lead ? ' lead' : ''}" style="${grad(t0)}" data-id="${s.id}">
      <div class="v-ghost" aria-hidden="true">${esc(t.ab)}</div>
      <div class="v-top"><span class="v-tag">${TYPE[s.type] || s.type} · ${s.season ? 'Season' : 'Week ' + s.week}</span><span class="v-logos">${s.teams.map(a => CC.logo(T(a))).join('')}</span></div>
      <div class="v-main">${head(s.head, lead ? 96 : 72)}<div><div class="v-big num">${esc(s.big)}</div><div class="v-bigl">${esc(s.bigLabel)}</div></div></div>
      <h3>${esc(tn(s.headline))}</h3>${s.deck ? `<p>${esc(tn(s.deck))}</p>` : ''}
      ${s.also && s.also.length ? `<div class="v-also"><div class="v-cap">Same game, more angles</div><ul>${s.also.map(a => `<li>${esc(tn(a))}</li>`).join('')}</ul></div>` : ''}
      ${bars(s)}${s.wp ? wpChart(s.wp, s.wpHome, s.teams.find(a => a !== s.wpHome) || s.teams[1]) : ''}
      <div class="v-act"><button class="btn" data-save="${s.id}">Make graphic</button>${s.teams.map(a => `<button class="btn" data-team="${a}">${T(a).ab} page</button>`).join('')}</div></article>`;
  }
  const pickTop = (pool, n, decay) => { const used = {}, out = [], p2 = pool.slice(); while (p2.length && out.length < n) { let bi = 0, bv = -1; p2.forEach((s, i) => { const v = s.score * Math.pow(decay, used[s.type] || 0); if (v > bv) { bv = v; bi = i; } }); const s = p2.splice(bi, 1)[0]; used[s.type] = (used[s.type] || 0) + 1; out.push(s); } return out; };

  /* ---------- show prep ---------- */
  function prep() {
    const inWk = V.stories.filter(s => week === 0 || s.week === week), types = Array.from(new Set(inWk.map(s => s.type)));
    let st = inWk.filter(s => (!fTeam || s.teams.includes(fTeam)) && (!fType || s.type === fType)); if (week === 0) st = pickTop(st, 30, 0.9);
    const shown = showAll ? st : st.slice(0, 12), blocks = [0, 1, 2, 3].map(i => st.slice(i * 3, i * 3 + 3)).filter(x => x.length);
    $('vbody').innerHTML = `<header class="top"><div class="eyebrow">NFL Verse · ${V.season} season · ${V.games ? V.games + ' games of ' : ''}nflverse play-by-play</div>
      <h1>${week === 0 ? 'Season' : 'Week ' + week} <span>${week === 0 ? 'top storylines' : 'show prep'}</span></h1>
      <p class="lede">Every game and every player line${week === 0 ? ' this season' : ' from the week'}, checked against the rest of the season and against each franchise's history since ${V.since}. The engine ranks what it finds, so the top of this page is what to lead with.</p>
      <div class="v-filters three"><label>Window <select id="vwk" class="v-sel"><option value="0" ${week === 0 ? 'selected' : ''}>Whole season</option>${V.weeks.slice().reverse().map(w => `<option value="${w}" ${w === week ? 'selected' : ''}>Week ${w}</option>`).join('')}</select></label>
      <label>Team <select id="vft" class="v-sel"><option value="">All teams</option>${V.teams.map(t => `<option value="${t.ab}" ${fTeam === t.ab ? 'selected' : ''}>${esc(T(t.ab).loc + ' ' + T(t.ab).nick)}</option>`).join('')}</select></label>
      <label>Angle <select id="vfy" class="v-sel"><option value="">All angles</option>${types.map(t => `<option value="${t}" ${fType === t ? 'selected' : ''}>${TYPE[t] || t}</option>`).join('')}</select></label></div><div class="yard" aria-hidden="true"></div></header>
      ${st.length ? `<section><h2>Run of show <small>${st.length} storylines, strongest first</small></h2><div class="v-run">${blocks.map((b, i) => `<div><h4>Block ${'ABCD'[i]}</h4><ol start="${i * 3 + 1}">${b.map(s => `<li><a href="#" data-jump="${s.id}">${esc(tn(s.headline))}</a></li>`).join('')}</ol></div>`).join('')}</div></section>
      <section><h2>Storylines</h2><div class="v-grid" id="vstories">${shown.map((s, i) => card(s, i === 0)).join('')}</div>${st.length > shown.length ? `<p style="margin-top:14px"><button class="btn" id="vmore">Show ${st.length - shown.length} more</button></p>` : ''}</section>` : '<section><div class="empty">No storylines match those filters.</div></section>'}
      ${week === 0 ? '' : '<section><h2>Game by game <small>Most volatile first</small></h2><div id="vgames" class="v-games"><p class="loading">Loading games…</p></div></section>'}`;
    $('vwk').onchange = e => { week = +e.target.value; fType = ''; showAll = false; prep(); }; $('vft').onchange = e => { fTeam = e.target.value; prep(); }; $('vfy').onchange = e => { fType = e.target.value; prep(); };
    if ($('vmore')) $('vmore').onclick = () => { showAll = true; prep(); };
    $('vbody').querySelectorAll('[data-jump]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); const el = document.querySelector(`.v-card[data-id="${a.dataset.jump}"]`); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }));
    if (week === 0) return;
    const wk = week; CC.load('verse-wk' + wk).then(all => { if (wk !== week || sub !== 'prep') return;
      // win probability charts ride in the week file, so attach them to the cards that want one
      st.forEach(s => { if (!s.gid || s.wp) return; const g = all.find(x => x.id === s.gid); if (!g) return; s.wp = g.wp; s.wpHome = g.home; });
      $('vbody').querySelectorAll('.v-card').forEach(el => { const s = st.find(x => String(x.id) === el.dataset.id); if (s && s.wp && !el.querySelector('.v-wp')) el.outerHTML = card(s, el.classList.contains('lead')); });
      const gs = all.filter(g => !fTeam || g.home === fTeam || g.away === fTeam);
      $('vgames').innerHTML = gs.map(g => { const qb = (q, t) => q ? `<div class="v-qb"><b>${esc(q.name)}</b> <span>${T(t).ab}</span><br>${esc(q.line)}<br><span class="num">EPA/play ${sg(q.epa, 2)} · WPA ${sg(q.wpa, 2)}${q.bd ? ` · must-have drives ${q.bd[0]}/${q.bd[1]}` : ''}</span></div>` : '<div></div>';
        return `<article class="v-game"><div class="v-score"><span>${CC.logo(T(g.away))}<b>${esc(T(g.away).loc)}</b><i class="num">${g.as}</i></span><span>${CC.logo(T(g.home))}<b>${esc(T(g.home).loc)}</b><i class="num">${g.hs}</i></span></div>
          ${wpChart(g.wp, g.home, g.away, 90)}<div class="v-qbs">${qb(g.aQb, g.away)}${qb(g.hQb, g.home)}</div>
          <div class="kv" style="margin-top:8px"><span>Offensive EPA per play</span><span class="num">${T(g.away).ab} ${sg(g.aEpa, 2)} · ${T(g.home).ab} ${sg(g.hEpa, 2)}</span><span>Success rate</span><span class="num">${pct(g.aSuc)} · ${pct(g.hSuc)}</span><span>Winner's lowest win probability</span><span class="num">${g.minWin === null ? '–' : pct(g.minWin)}</span></div>
          ${g.big.length ? `<details class="more"><summary>Biggest swings</summary>${g.big.map(b => `<p><b class="num" style="color:var(--accent)">${sg(100 * b.w, 0)} pts ${T(b.team).ab}</b> · Q${b.q} · ${esc(b.d)}</p>`).join('')}</details>` : ''}</article>`; }).join('') || '<div class="empty">No games.</div>'; }).catch(() => { if ($('vgames')) $('vgames').innerHTML = '<div class="empty">Game detail is not available for this week.</div>'; });
  }

  /* ---------- matchups: next week's games, tale of the tape ---------- */
  const PAIRS = [['oPass', 'dPass', 'Passing'], ['oRush', 'dRush', 'Rushing'], ['oExpl', 'dExpl', 'Explosive plays'], ['o3', 'd3', 'Third down'], ['oTo', 'dTo', 'Turnovers']];
  const NAMES = { oPass: 'pass offense', oRush: 'run game', oExpl: 'explosive-play offense', o3: 'third-down offense', oTo: 'ball security', dPass: 'pass defense', dRush: 'run defense', dExpl: 'explosive-play defense', d3: 'third-down defense', dTo: 'takeaway count' };
  const teamQb = ab => V.qbs.filter(q => q.team === ab).sort((a, b) => b.db - a.db)[0];
  function matchupStory(k) {
    const N = CC.cache('nfl'), g = N.rem[k], a = N.teams[g[0]], h = N.teams[g[1]], ma = V.teams.find(t => t.ab === a.ab), mh = V.teams.find(t => t.ab === h.ab); if (!ma || !mh) return null;
    const edges = []; PAIRS.forEach(p => { edges.push({ t: a.ab, o: h.ab, off: p[0], def: p[1], d: mh.rk[p[1]] - ma.rk[p[0]], ro: ma.rk[p[0]], rd: mh.rk[p[1]] }); edges.push({ t: h.ab, o: a.ab, off: p[0], def: p[1], d: ma.rk[p[1]] - mh.rk[p[0]], ro: mh.rk[p[0]], rd: ma.rk[p[1]] }); });
    const e = edges.sort((x, y) => y.d - x.d)[0], fav = g[3] >= 0.5 ? h : a, pf = Math.max(g[3], 1 - g[3]);
    const odds = (i, win, lose) => { const s = N.stats[i], x = N.teams[i]; return s.clinched ? `{${x.ab}}: playoff spot clinched.` : s.dead ? `{${x.ab}}: out of the playoff race.` : s.make < 0.0005 && win < 0.0005 ? `{${x.ab}}'s playoff odds: under 0.1% either way.` : `{${x.ab}}'s playoff odds: ${CC.pc(s.make)} now, ${CC.pc(win)} with a win, ${CC.pc(lose)} with a loss.`; };
    return { id: 'm' + k, type: 'matchup', week: g[4], score: 0, teams: [a.ab, h.ab], split: true, big: Math.round(100 * pf) + '%', bigLabel: `${fav.ab} to win, ChampCalc model`,
      headline: `{${a.ab}} at {${h.ab}}: the biggest edge is {${e.t}}'s ${NAMES[e.off]} (${ord(e.ro)}) against {${e.o}}'s ${NAMES[e.def]} (${ord(e.rd)}).`,
      deck: odds(g[0], N.stats[g[0]].lev[k][0], N.stats[g[0]].lev[k][1]) + ' ' + odds(g[1], N.stats[g[1]].lev[k][1], N.stats[g[1]].lev[k][0]),
      bars: [{ l: `${a.ab} net EPA per play`, v: 33 - ma.rk.net, hi: ma.rk.net <= mh.rk.net, show: '#' + ma.rk.net }, { l: `${h.ab} net EPA per play`, v: 33 - mh.rk.net, hi: mh.rk.net < ma.rk.net, show: '#' + mh.rk.net }, { l: `${a.ab} offense`, v: 33 - ma.rk.oEpa, show: '#' + ma.rk.oEpa }, { l: `${h.ab} defense`, v: 33 - mh.rk.dEpa, show: '#' + mh.rk.dEpa }, { l: `${h.ab} offense`, v: 33 - mh.rk.oEpa, show: '#' + mh.rk.oEpa }, { l: `${a.ab} defense`, v: 33 - ma.rk.dEpa, show: '#' + ma.rk.dEpa }], barLabel: 'League rank, EPA per play', a, h, ma, mh, date: g[2], ph: g[3] };
  }
  function matchups() {
    const N = CC.cache('nfl'), rem = N ? N.rem : [];
    if (!rem.length) { $('vbody').innerHTML = `<header class="top"><div class="eyebrow">NFL Verse</div><h1>Matchup <span>previews</span></h1></header><section><div class="empty">No regular-season games are left to preview.</div></section>`; return; }
    const wkN = Math.min.apply(null, rem.map(g => g[4])), list = rem.map((g, k) => k).filter(k => rem[k][4] === wkN).map(matchupStory).filter(Boolean), byId = {}; list.forEach(s => { byId[s.id] = s; });
    const chip = r => `<i class="v-rk num" style="background:${rankColor(r, 0.55)}">${r}</i>`;
    const tape = (o, d, mo, md) => `<div class="v-tape"><h5>When ${esc(o.loc)} ${SHARED[o.ab] ? esc(o.nick) + ' have' : 'has'} the ball</h5>${PAIRS.map(p => `<div>${chip(mo.rk[p[0]])}<b>${p[2]}</b>${chip(md.rk[p[1]])}</div>`).join('')}<div class="v-tapel"><span>${o.ab} offense rank</span><span>${d.ab} defense rank</span></div></div>`;
    const qbl = ab => { const q = teamQb(ab); return q ? `<div class="v-qb"><b>${esc(q.name)}</b> <span>${ab}</span><br><span class="num">EPA #${q.epaRk} · WPA #${q.wpaRk} · clutch #${q.clutchRk}</span></div>` : `<div class="v-qb">${ab}: no quarterback with enough dropbacks to rank</div>`; };
    $('vbody').innerHTML = `<header class="top"><div class="eyebrow">NFL Verse · Week ${wkN} preview</div><h1>Matchup <span>previews</span></h1>
      <p class="lede">Every game on the next slate: how each offense ranks against the defense it faces, where the quarterbacks rank by EPA and WPA, and what a win or a loss does to each team's playoff odds. Ranks are season to date, 1 is best.</p><div class="yard" aria-hidden="true"></div></header>
      <section><div class="v-games">${list.map(s => { const pa = CC.palette(s.a), ph = CC.palette(s.h); return `<article class="v-game v-mu">
        <div class="v-score"><span>${CC.logo(s.a)}<b>${esc(s.a.loc)} <small>${s.ma.w}-${s.ma.l}</small></b><i class="num">${Math.round(100 * (1 - s.ph))}%</i></span><span>${CC.logo(s.h)}<b>${esc(s.h.loc)} <small>${s.mh.w}-${s.mh.l}</small></b><i class="num">${Math.round(100 * s.ph)}%</i></span></div>
        <div class="v-split" role="img" aria-label="Model win probability: ${esc(s.a.loc)} ${Math.round(100 * (1 - s.ph))}%, ${esc(s.h.loc)} ${Math.round(100 * s.ph)}%"><b style="width:${100 * (1 - s.ph)}%;background:${pa.hi}"></b><b style="width:${100 * s.ph}%;background:${ph.hi}"></b></div><div class="v-wpl"><span>${esc(s.date)} · model win probability</span><span>net EPA #${s.ma.rk.net} vs #${s.mh.rk.net}</span></div>
        ${tape(s.a, s.h, s.ma, s.mh)}${tape(s.h, s.a, s.mh, s.ma)}<div class="v-qbs">${qbl(s.a.ab)}${qbl(s.h.ab)}</div>
        <p class="v-edge">${esc(tn(s.headline))}</p><p class="v-stake">${esc(tn(s.deck))}</p>
        <div class="v-act"><button class="btn" data-save="${s.id}">Make graphic</button><button class="btn" data-team="${s.a.ab}">${s.a.ab} page</button><button class="btn" data-team="${s.h.ab}">${s.h.ab} page</button></div></article>`; }).join('')}</div></section>`;
    EXTRA = byId;
  }

  /* ---------- Brady Drives, and the hinge snaps inside them ---------- */
  let BD = null, bStage = 2, bTab = 'career', bMore = false;
  // One row of data/brady.json: [pid, season, stage (0 regular season, 1 playoffs), team, live snaps, then the drive record
  // (drives, ended in points, expected, touchdowns), a block for hinge snaps and a block for every snap on a must-have drive].
  // A block: reps, won, expected, EPA, WPA, completions, attempts, yards, TD, INT, sacks, rush yards, rush TD, fumbles lost.
  // Expected values arrive already scaled to the league of their season.
  const B_KEYS = ['dn', 'dw', 'dx', 'dtd', 'hn', 'hw', 'hx', 'wpa', 'cmp', 'att', 'yds', 'td', 'int', 'sk', 'an', 'aw'];
  const bSum = r => { const h = 5 + BD.dr, a = h + BD.block; return { dn: r[5], dw: r[6], dx: r[7], dtd: r[8], hn: r[h], hw: r[h + 1], hx: r[h + 2], wpa: r[h + 4], cmp: r[h + 5], att: r[h + 6], yds: r[h + 7], td: r[h + 8], int: r[h + 9], sk: r[h + 10], an: r[a], aw: r[a + 1] }; };
  const rating = a => { if (!a.att) return null; const c = v => Math.max(0, Math.min(2.375, v)); return (c((a.cmp / a.att - 0.3) * 5) + c((a.yds / a.att - 3) * 0.25) + c(a.td / a.att * 20) + c(2.375 - a.int / a.att * 25)) / 6 * 100; };
  const bName = pid => (BD.names[pid] || [pid])[0], bHead = pid => (BD.names[pid] || [])[1] || '', net = v => v === null || v === undefined ? '–' : (v >= 0 ? '+' : '') + v.toFixed(1);
  const bCell = (pid, small) => `<span class="tm">${head(bHead(pid), 30)}<span>${esc(bName(pid))} <small>${esc(small)}</small></span></span>`;
  // one must-have drive on a team page: how it ended, then every quarterback snap on it with the hinge snaps marked
  // A drive that ended on a turnover the quarterback did not commit (d.out: who, how, film call) is listed and marked, and counts in nobody's record;
  // a snap a teammate turned over (c[2] is -1, c[4] is who) is listed the same way.
  const lostHow = o => `${esc(String(o[0] || '').replace(/^[A-Za-z]{1,3}\./, '') || 'a teammate')} ${o[1] === 'interception' ? 'threw an interception' : 'lost a fumble'}${o[2] ? ' (film call)' : ''}`;
  const drvLine = d => `<details class="v-drv${d.out ? ' v-out' : ''}"><summary><span><b class="num" style="color:var(--${d.out ? 'muted' : d.pts ? 'ok' : 'bad'})">${esc(d.res || 'No score')}</b> · Week ${d.w} v ${T(d.opp).ab} · ${esc(d.t)}, ${d.sd === 0 ? 'tied' : 'down ' + -d.sd}<br><span class="num">An empty drive costs ${d.cost}% of the win chance · ${esc(d.qb)}${d.h ? ` won ${d.hw} of ${d.h} hinge snap${d.h === 1 ? '' : 's'}` : ', no hinge snaps'} · WPA ${sg(d.wpa, 2)}</span>${d.out ? `<br><span class="v-left">Left out of his record: ${lostHow(d.out)}</span>` : ''}</span></summary>${V.cards && V.cards.some(x => x.y === V.season) && (d.s || []).length ? `<p style="margin:10px 0 4px"><button class="btn pc-go" data-pc="${d.w}|${esc(d.t)}">▶ Play the drive</button></p>` : ''}${(d.s || []).map(c => c[2] < 0 ? `<p class="num v-gone"><i>out</i> ${esc(c[0])} <small>${esc(String(c[4] || '').replace(/^[A-Za-z]{1,3}\./, '') || 'a teammate')} lost the ball: not his turnover</small></p>` : `<p class="num${c[1] ? ' v-hinge' : ''}"><i style="color:var(--${c[2] ? 'ok' : 'bad'})">${c[2] ? 'won' : 'lost'}</i> ${esc(c[0])}${c[1] ? ` <b>hinge · ${c[3]}% of the chance</b>` : ` <small>${c[3]}%</small>`}</p>`).join('')}</details>`;
  function brady() {
    if (!BD) { $('vbody').innerHTML = '<p class="loading">Loading Brady Drives…</p>'; CC.load('brady').then(j => { BD = j; if (sub === 'brady') brady(); }).catch(() => { $('vbody').innerHTML = '<section><div class="empty">Brady Drives are not in this build.</div></section>'; }); return; }
    if (BD.v !== 3) { $('vbody').innerHTML = '<section><div class="empty">Brady Drives are being rebuilt on a new definition. Check back after the next refresh.</div></section>'; return; }
    const y0 = BD.seasons[0], bar = Math.round(100 * BD.bar), hbar = Math.round(100 * BD.hbar), po = bStage === 1, minS = Math.min(8, Math.max(2, V.last)), minC = po ? 10 : 60, minY = po ? 4 : 14;
    const mk = (a, extra) => Object.assign(a, extra, { dnet: a.dw - a.dx, drate: a.dn ? a.dw / a.dn : null, hnet: a.hw - a.hx, hrate: a.hn ? a.hw / a.hn : null, rtg: rating(a) });
    const cur = BD.rows.filter(r => r[1] === BD.season && r[2] === 0).map(r => mk(bSum(r), { pid: r[0], team: r[3] })).filter(x => x.dn >= minS);
    const stageOk = r => bStage === 2 || r[2] === bStage, car = {}, sea = {}, zero = () => { const o = {}; B_KEYS.forEach(k => { o[k] = 0; }); return o; };
    for (const r of BD.rows) { if (!stageOk(r)) continue; const a = bSum(r), c = car[r[0]] || (car[r[0]] = Object.assign(zero(), { pid: r[0], a: r[1], b: r[1] })), k = r[0] + '|' + r[1], x = sea[k] || (sea[k] = Object.assign(zero(), { pid: r[0], y: r[1], team: r[3] })); for (const o of [c, x]) for (const f of B_KEYS) o[f] += a[f]; c.b = Math.max(c.b, r[1]); c.a = Math.min(c.a, r[1]); }
    const careers = Object.values(car).filter(x => x.dn >= minC).map(x => mk(x, {})), seasons = Object.values(sea).filter(x => x.dn >= minY).map(x => mk(x, {}));
    const gRow = g => mk({ dn: g[6], dw: g[7], dx: g[8], dtd: g[9], hn: g[10], hw: g[11], hx: g[12], wpa: g[13], att: 0 }, { pid: g[0], y: g[1], w: g[2], t: g[3], team: g[4], opp: g[5] });
    const games = BD.games.best.concat((BD.cur || []).filter(g => g[6] >= 3)).filter(g => bStage === 2 || g[3] === bStage).map(gRow).sort((a, b) => b.dnet - a.dnet || b.hnet - a.hnet), most = BD.games.most.concat(BD.cur || []).filter(g => bStage === 2 || g[3] === bStage).map(gRow).sort((a, b) => b.dn - a.dn).slice(0, 15);
    const N = (k, l, f, tip) => ({ k, l, num: true, tip, get: r => r[k], fmt: f || (v => v) });
    const drive = [N('dn', 'Drives', null, 'Must-have drives on which he took the most snaps'), N('dw', 'Points', null, 'Drives that ended in a touchdown or field goal'), N('dnet', 'Over exp.', net, 'Drives ending in points, minus what quarterbacks of that season get from the same field position and clock'), N('dtd', 'TD', null, 'Drives that ended in a touchdown')];
    const hingeC = [{ k: 'hr', l: 'Hinge snaps', num: true, tip: `Won / taken: the snaps on those drives with at least ${hbar}% of the team's chance riding on them`, get: r => r.hrate, fmt: (v, r) => r.hn ? `${r.hw}/${r.hn}` : '–' }, N('hnet', 'Snaps +/-', net, 'Hinge snaps won, minus what quarterbacks of that season win from the same spots')];
    const stat = [{ k: 'ca', l: 'Cmp-Att', num: true, tip: 'On hinge snaps', get: r => r.att ? r.cmp / r.att : null, fmt: (v, r) => r.cmp + '-' + r.att }, N('yds', 'Yds'), N('td', 'Pass TD'), N('int', 'INT'), N('sk', 'Sacks'), N('rtg', 'Rating', v => v === null ? '–' : v.toFixed(1), 'Passer rating on hinge snaps'), N('wpa', 'WPA', v => sg(v, 2), 'Win probability added on hinge snaps, in wins')], cols = drive.concat(hingeC, stat);
    const lead = cur.slice().sort((a, b) => b.dnet - a.dnet || b.hnet - a.hnet), top = lead[0], total = cur.reduce((a, x) => a + x.dn, 0), totalWon = cur.reduce((a, x) => a + x.dw, 0);
    EXTRA = {}; if (top) EXTRA.bl = { id: 'bl', type: 'brady', season: 1, week: V.week, teams: [top.team], head: bHead(top.pid), big: top.dw + '/' + top.dn, bigLabel: 'must-have drives ended in points', headline: `${bName(top.pid)} has led ${top.dn} must-have drives this season and ${top.dw} ended in points, ${Math.abs(top.dnet).toFixed(1)} ${top.dnet >= 0 ? 'more' : 'fewer'} than expected.`, deck: `${top.dtd} of them ended in touchdowns. On the ${top.hn} hinge snaps inside those drives he has won ${top.hw} and is ${top.cmp} of ${top.att} for ${top.yds} yards, ${top.td} touchdown${top.td === 1 ? '' : 's'} and ${top.int} interception${top.int === 1 ? '' : 's'}, worth ${sg(top.wpa, 2)} wins.`, bars: lead.slice(0, 6).map(x => ({ l: `${bName(x.pid)} ${x.dw}/${x.dn}`, v: Math.round(x.dnet * 10) / 10, hi: x === top })), barLabel: 'Must-have drives ending in points, over expected, ' + BD.season };
    const tab = (k, l) => `<button class="tab" data-bt="${k}" aria-pressed="${bTab === k}">${l}</button>`, lim = bMore ? 0 : 25, who = (f) => ({ k: 'name', l: 'Quarterback', get: r => bName(r.pid), fmt: (v, r) => bCell(r.pid, f(r)) });
    const allTime = bTab === 'career' ? table('bc', [who(r => r.a === r.b ? r.a : r.a + '–' + String(r.b).slice(2))].concat(cols), careers, { k: 'dnet', d: 1 }, null, lim)
      : bTab === 'season' ? table('bs', [who(r => r.y + ' ' + T(r.team).ab + (r.y === BD.season ? ', so far' : ''))].concat(cols), seasons, { k: 'dnet', d: 1 }, null, lim)
      : table('bg', [who(r => `${r.y} ${r.t ? 'playoffs' : 'Wk ' + r.w} ${T(r.team).ab} v ${T(r.opp).ab}`)].concat(drive, hingeC, [N('wpa', 'WPA', v => sg(v, 2), 'Win probability added on hinge snaps, in wins')]), games, { k: 'dnet', d: 1 }, null, lim) + `<details class="more"><summary>Most must-have drives in one game</summary>${most.map(g => `<p><b class="num">${g.dn}</b> · ${esc(bName(g.pid))}, ${g.y} ${g.t ? 'playoffs' : 'Week ' + g.w}, ${T(g.team).ab} v ${T(g.opp).ab} · ${g.dw} ended in points</p>`).join('')}</details>`;
    const count = bTab === 'career' ? careers.length : bTab === 'season' ? seasons.length : games.length;
    const CHQ = BD.chart ? BD.chart.q : {}, chCol = (i, l) => ({ k: 'c' + i, l, num: true, tip: 'Snaps won of snaps taken', get: r => { const a = CHQ[r.pid], n = a && a[2 + 2 * i]; return n >= 5 ? a[3 + 2 * i] / n : null; }, fmt: (v, r) => { const a = CHQ[r.pid]; return a && a[2 + 2 * i] ? `${a[3 + 2 * i]}/${a[2 + 2 * i]}${v === null ? '' : ` <small>${Math.round(100 * v)}%</small>`}` : '–'; } });
    const chN = (j, l, tip) => ({ k: 'n' + j, l, num: true, tip, get: r => { const a = CHQ[r.pid]; return a ? a[2 + 2 * BD.chart.labels.length + j] : null; } });
    const A = BD.audit, AD = A.drives, AH = A.hinge, G = BD.grid, an = BD.anchor, ha = BD.hanchor, oAt = 5 + BD.dr + 2 * BD.block, leftNow = BD.rows.filter(r => r[1] === BD.season).reduce((a, r) => [a[0] + (r[oAt] || 0), a[1] + (r[oAt + 1] || 0)], [0, 0]);
    $('vbody').innerHTML = `<header class="top"><div class="eyebrow">NFL Verse · ${BD.season} season and every season since ${y0}</div><h1>Brady <span>Drives</span></h1>
      <p class="lede">A Brady Drive is a possession a team has to have: tied or behind by up to two scores, the game still in doubt, and coming up empty would cost at least ${bar}% of its chance to win. The drive is the rep. It is won when it ends in points, and it goes on the record of the quarterback who took the most snaps. Inside each drive the hinge snaps are marked: the plays with at least ${hbar}% of the team's remaining chance riding on them.</p><div class="yard" aria-hidden="true"></div></header>
      ${top ? `<section><div class="v-grid">${card(EXTRA.bl, true)}</div></section>` : ''}
      <section><h2>This season <small>${cur.length} quarterbacks with ${minS}+ must-have drives · the league gets points on ${pct(total ? totalWon / total : null)}</small></h2>
      ${cur.length ? table('b1', [who(r => T(r.team).ab)].concat(cols), cur, { k: 'dnet', d: 1 }, r => r.team) : '<div class="empty">No quarterback has led enough must-have drives yet.</div>'}
      <p class="v-stake">Tap a row to open the team page, where every must-have drive is listed with its snaps and the hinge snaps marked. The passing line and WPA are for hinge snaps only.</p></section>
      ${BD.chart && cur.some(r => CHQ[r.pid]) ? `<section><h2>What the film shows <small>Charted snaps on must-have drives this season, through Week ${BD.chart.week} · snaps won of snaps taken</small></h2>
      ${table('b3', [who(r => T(r.team).ab), chCol(-1, 'Charted')].concat(BD.chart.labels.map((l, i) => chCol(i, l)), [chN(0, 'Drops', 'Passes his receivers dropped'), chN(1, 'Throwaways')]), cur.filter(r => CHQ[r.pid]), { k: 'c-1', d: 1 }, r => r.team)}<p style="color:var(--muted);font-size:12px;margin-top:8px">Charting: FTN Data via nflverse. The newest games are charted a few days after they are played, so the counts trail the table above.</p></section>` : ''}
      <section><h2>Since ${y0} <small>${count} ${bTab === 'career' ? `quarterbacks with ${minC}+ must-have drives` : bTab === 'season' ? `seasons with ${minY}+ must-have drives` : 'games on file'}</small></h2>
      <nav class="tabs sub" id="btabs">${tab('career', 'Careers')}${tab('season', 'Seasons')}${tab('game', 'Games')}<select id="bstage" class="v-sel" aria-label="Stage"><option value="2" ${bStage === 2 ? 'selected' : ''}>Regular season + playoffs</option><option value="0" ${bStage === 0 ? 'selected' : ''}>Regular season</option><option value="1" ${bStage === 1 ? 'selected' : ''}>Playoffs</option></select></nav>
      <div style="margin-top:12px">${allTime}</div>${!bMore && count > 25 ? `<p style="margin-top:12px"><button class="btn" id="bmore">Show all ${count}</button></p>` : ''}
      <p class="v-stake">Quarterbacks with fewer than 200 live snaps since ${y0} are left out. Single games need three must-have drives. This season counts through Week ${V.last}; its playoffs are added when they are played.</p></section>
      <section><h2>What counts</h2><div class="note"><p><b>The lens.</b> The offense is tied or behind by up to two scores, so a score wins the game, takes the lead or gets back within one score. Drives by a team that is ahead do not count.</p>
      <p><b>The game is in doubt.</b> Both teams hold at least a 5% chance when the drive starts. Checked against results: teams the model gave 5 to 7% went on to win ${BD.calib[1][2]}% of the time, and teams at 3 to 5% won ${BD.calib[0][2]}%.</p>
      <p><b>The bar.</b> For the spot where a drive starts (win probability and clock), the table holds how much of a team's chance to win is gone, on average, when the drive ends without points. A drive counts when that cost is at least ${bar}%. The number is not picked by hand: it is what 95% of real fourth-quarter comeback chances carry (${CC.fmt(an.n)} drives that started in the 4th quarter or overtime with the offense down one score). Half of those cost ${Math.round(100 * an.p50)}% or more.</p>
      <p><b>The record.</b> Each must-have drive is one rep for the quarterback who took the most snaps on it. It is won when it ends in a touchdown or a field goal. A first down by penalty moves the chains like any other: a foul is the defense's mistake, and the drive counts in full. Expected is what quarterbacks of the same season got from the same field position and clock.</p>
      ${BD.out ? `<p><b>Turnovers that are not his.</b> The play-by-play names who gave the ball away: the passer on an interception, the first player to fumble on a fumble. When that is a teammate (a receiver stripped after the catch, a back who puts a handoff on the ground), a drive that ended on it is left out of the quarterback's record, neither won nor lost, and the play itself is left out of his hinge snaps, his WPA and his grades. No corrected WPA exists for a play like that, so it is omitted, never re-scored, and expected is measured the same way, without those drives. Since ${y0} that is ${CC.fmt(BD.out.drives)} drives (${BD.out.catch} after a catch, ${BD.out.run} on a handoff or another play he did not throw, ${BD.out.pass} on a pass someone else threw) and ${BD.out.snaps} snaps${leftNow[0] || leftNow[1] ? `; this season, ${leftNow[0]} drive${leftNow[0] === 1 ? '' : 's'} and ${leftNow[1]} snap${leftNow[1] === 1 ? '' : 's'}` : ''}. Whether an interception or his own fumble was really on him is not in the play-by-play. That is a film call, made on the play card, and it is treated the same way.</p>` : ''}
      <p><b>Hinge snaps.</b> What rides on a snap is the gap between the team's win probability after winning it and after losing it, as a share of its win probability before the snap. A snap on a must-have drive is a hinge when that share is at least ${hbar}%, which is what 95% of third and fourth downs on fourth-quarter comeback drives carry (${CC.fmt(ha.n)} snaps; half of them carry ${Math.round(100 * ha.p50)}% or more). That is ${AH.ofMust}% of the quarterback snaps on these drives: ${AH.downs[2] + AH.downs[3]}% are third or fourth downs, the rest are early downs late in close games. A hinge snap is won when the play raised expected points. Kneel-downs, spikes, two-point tries and plays wiped out by a penalty are not graded.</p>
      <p><b>How these drives are won.</b> Since ${y0}, a must-have drive with a quarterback play of 20 yards or more ended in points ${AD.big[0]}% of the time; without one, ${AD.big[1]}%. With a sack, ${AD.sack[0]}%; without one, ${AD.sack[1]}%.</p></div>
      <h3 style="margin-top:18px">When a drive counts <small style="font:400 13px var(--body);color:var(--muted)">what an empty drive costs, and the share of those drives that clear the bar, ${y0} to ${BD.seasons[1]}</small></h3>
      <div class="tbl" style="margin-top:8px"><table class="v-tbl" style="min-width:${150 + 96 * G.stages.length}px"><tr><th>Score at the start</th>${G.stages.map(x => `<th class="r" style="cursor:default">${esc(x)}</th>`).join('')}</tr>
      ${G.rows.map(r => `<tr><td style="white-space:nowrap">${esc(r[0])}</td>${r[1].map(c => c ? `<td class="r num" style="background:rgba(86,194,131,${(0.42 * c[1] / 100).toFixed(2)})">${c[0]}% <small>${c[1] ? c[1] + ' in 100' : 'none'}</small></td>` : '<td class="r">–</td>').join('')}</tr>`).join('')}</table></div>
      <p class="v-stake">Each cell: the typical cost of an empty drive, then how many of 100 such drives count. A team down 14 in the 2nd quarter loses about ${BD.example.cost}% of its chance with an empty drive, and ${Math.round(BD.example.counted)} of 100 of those drives count.</p>
      <h3 style="margin-top:18px">The audit <small style="font:400 13px var(--body);color:var(--muted)">actual results, ${y0} to ${BD.seasons[1]}</small></h3>
      <ul class="v-points"><li>${CC.fmt(BD.drives)} must-have drives, about ${AD.perGame.toFixed(1)} a game for each team: ${AD.q[1]}% began in the 2nd quarter, ${AD.q[2]}% in the 3rd, ${AD.q[3]}% in the 4th or overtime.</li><li>${AD.score[0]}% began tied, ${AD.score[1]}% down one score, ${AD.score[2]}% down two. ${AD.pts}% ended in points and ${AD.td}% in a touchdown.</li><li>${CC.fmt(BD.hinge)} hinge snaps, about ${AH.perGame} a game. Quarterbacks won ${AH.rate}% of them. After a hinge snap won, the team went on to win ${AH.won[0]}% of those games; after one lost, ${AH.won[1]}%.</li></ul></section>`;
    $('bstage').onchange = e => { bStage = +e.target.value; bMore = false; brady(); };
    $('btabs').addEventListener('click', e => { const b = e.target.closest('[data-bt]'); if (b) { bTab = b.dataset.bt; bMore = false; brady(); } });
    if ($('bmore')) $('bmore').onclick = () => { bMore = true; brady(); };
    wireTable(brady);
  }

  /* ---------- custom windows of weeks ---------- */
  const full = () => wFrom === V.weeks[0] && wTo === V.last;
  const winLabel = () => full() ? `through Week ${V.last}` : (wFrom === wTo ? `Week ${wFrom} only` : `Weeks ${wFrom} to ${wTo}`);
  const winPick = () => `<div class="v-filters"><label>From week <select id="vwf" class="v-sel">${V.weeks.map(w => `<option ${w === wFrom ? 'selected' : ''}>${w}</option>`).join('')}</select></label><label>To week <select id="vwt" class="v-sel">${V.weeks.map(w => `<option ${w === wTo ? 'selected' : ''}>${w}</option>`).join('')}</select></label>
    <span class="v-quick">${[['Season', V.weeks[0]], ['Last 4', Math.max(V.weeks[0], V.last - 3)], ['Last 2', Math.max(V.weeks[0], V.last - 1)], ['Latest week', V.last]].map(x => `<button class="btn" data-wf="${x[1]}" aria-pressed="${wFrom === x[1] && wTo === V.last}">${x[0]}</button>`).join('')}</span></div>`;
  function wireWin(redraw) {
    const go = () => { if (wFrom > wTo) { const x = wFrom; wFrom = wTo; wTo = x; } if (full() || WK) return redraw(); CC.load('verse-weeks').then(j => { WK = j; redraw(); }).catch(() => { wFrom = V.weeks[0]; wTo = V.last; redraw(); }); };
    $('vwf').onchange = e => { wFrom = +e.target.value; go(); }; $('vwt').onchange = e => { wTo = +e.target.value; go(); };
    $('vbody').querySelectorAll('[data-wf]').forEach(b => { b.onclick = () => { wFrom = +b.dataset.wf; wTo = V.last; go(); }; });
  }
  const HI = ['ppg', 'ypg', 'oEpa', 'oSuc', 'oPass', 'oRush', 'oExpl', 'o3', 'oWpa', 'oClutch', 'oClutchWpa', 'dTo', 'dSk', 'dWpa', 'net'], LO = ['papg', 'yapg', 'oTo', 'dEpa', 'dSuc', 'dPass', 'dRush', 'dExpl', 'd3', 'dClutch'];
  function winTeams() {
    if (full() || !WK) return V.teams; const F = WK.tf, out = [];
    for (const ab in WK.t) { const o = {}, d = {}; F.forEach(k => { o[k] = 0; d[k] = 0; }); let g = 0, w = 0, l = 0, pf = 0, pa = 0;
      for (const wk in WK.t[ab]) { if (+wk < wFrom || +wk > wTo) continue; const r = WK.t[ab][wk]; g++; pf += r[0]; pa += r[1]; if (r[0] > r[1]) w++; else if (r[0] < r[1]) l++; F.forEach((k, i) => { o[k] += r[2 + i]; d[k] += r[2 + F.length + i]; }); }
      if (!g || !o.n || !d.n) continue; const m1 = x => Math.max(1, x);
      out.push({ ab, g, w, l, ppg: pf / g, papg: pa / g, ypg: o.yds / g, yapg: d.yds / g, oEpa: o.epa / o.n, oSuc: o.suc / o.n, oPass: o.pepa / m1(o.pn), oRush: o.repa / m1(o.rn), oExpl: o.expl / o.n, o3: o.t3c / m1(o.t3), oTo: o.to, oWpa: o.wpa, oClutch: o.cepa / m1(o.cn), oClutchWpa: o.cwpa, oGarb: o.gepa, passRate: o.pn / o.n,
        dEpa: d.epa / d.n, dSuc: d.suc / d.n, dPass: d.pepa / m1(d.pn), dRush: d.repa / m1(d.rn), dExpl: d.expl / d.n, d3: d.t3c / m1(d.t3), dTo: d.to, dSk: d.sk, dWpa: -d.wpa, dClutch: d.cepa / m1(d.cn), net: o.epa / o.n - d.epa / d.n, rk: {} }); }
    for (const k of HI.concat(LO)) out.slice().sort((a, b) => HI.includes(k) ? b[k] - a[k] : a[k] - b[k]).forEach((t, i) => { t.rk[k] = i + 1; });
    return out;
  }
  function winQbs() {
    if (full() || !WK) return V.qbs; const out = [], nW = V.weeks.filter(w => w >= wFrom && w <= wTo).length, minDb = Math.max(15, 14 * nW);
    for (const id in WK.q) { const q = WK.q[id], a = new Array(16).fill(0); let g = 0; for (const wk in q.w) { if (+wk < wFrom || +wk > wTo) continue; g++; q.w[wk].forEach((v, i) => { a[i] += v; }); }
      if (a[3] < minDb || !a[0]) continue; out.push({ id, name: q.name, team: q.team, head: q.head, g, db: a[3], epa: a[1] / a[0], wpa: a[2], wpaPer: 100 * a[2] / a[0], suc: a[4] / a[3], cpoe: a[6] ? a[5] / a[6] : null, clutchWpa: a[7], garb: a[8], garbShare: a[14] > 0 ? a[15] / a[14] : null, yds: a[9], td: a[10], int: a[11], cmp: a[12], att: a[13] }); }
    if (out.length > 1) { const mean = f => out.reduce((s, x) => s + f(x), 0) / out.length, zf = f => { const m = mean(f), sd = Math.sqrt(mean(x => (f(x) - m) ** 2)) || 1; return x => (f(x) - m) / sd; }, ze = zf(q => q.epa), zw = zf(q => q.wpaPer);
      const e = out.slice().sort((a, b) => b.epa - a.epa), w = out.slice().sort((a, b) => b.wpa - a.wpa), c = out.slice().sort((a, b) => b.clutchWpa - a.clutchWpa);
      out.forEach(q => { q.gap = zw(q) - ze(q); q.epaRk = e.indexOf(q) + 1; q.wpaRk = w.indexOf(q) + 1; q.clutchRk = c.indexOf(q) + 1; }); }
    return out;
  }

  /* ---------- tables ---------- */
  function table(id, cols, rows, key, onRow, limit) {
    const sk = sortKey[id] || key, c = cols.find(x => x.k === sk.k) || cols[0], dir = sk.d, tips = cols.filter(x => x.tip);
    const sorted = rows.slice().sort((a, b) => { const x = c.get(a), y = c.get(b); if (typeof x === 'string') return dir * x.localeCompare(y); return dir * ((y === null || y === undefined ? -1e9 : y) - (x === null || x === undefined ? -1e9 : x)); });
    return `<div class="tbl"><table class="v-tbl${limit !== undefined ? ' has-n' : ''}" data-id="${id}"><tr>${limit !== undefined ? '<th>#</th>' : ''}${cols.map(x => `<th class="${x.num ? 'r' : ''}" data-k="${x.k}" tabindex="0" title="${esc(x.tip || '')}"${x.k === c.k ? ` aria-sort="${dir > 0 ? 'descending' : 'ascending'}"` : ''}>${x.l}${x.k === c.k ? (dir > 0 ? ' ▾' : ' ▴') : ''}</th>`).join('')}</tr>
      ${(limit ? sorted.slice(0, limit) : sorted).map((r, i) => `<tr class="row" ${onRow ? `data-team="${onRow(r)}"` : ''}>${limit !== undefined ? `<td class="num">${i + 1}</td>` : ''}${cols.map(x => `<td class="${x.num ? 'r num' : ''}" ${x.rk ? `style="background:${rankColor(x.rk(r))}"` : ''}>${x.fmt ? x.fmt(x.get(r), r) : x.get(r)}</td>`).join('')}</tr>`).join('')}</table></div>${tips.length ? `<details class="key"><summary>What the columns mean</summary>${tips.map(x => `<p><b>${x.l}</b> ${esc(x.tip)}</p>`).join('')}</details>` : ''}`;
  }
  function wireTable(redraw) { $('vbody').querySelectorAll('.v-tbl').forEach(tb => { const act = e => { const th = e.target.closest('th'); if (th) { const id = tb.dataset.id, cur = sortKey[id]; sortKey[id] = { k: th.dataset.k, d: cur && cur.k === th.dataset.k ? -cur.d : 1 }; return redraw(); } const r = e.target.closest('tr[data-team]'); if (r && r.dataset.team) open(r.dataset.team); }; tb.addEventListener('click', act); tb.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.closest('th')) act(e); }); }); }
  const tcell = r => `<span class="tm">${CC.logo(T(r.ab))}<span>${esc(T(r.ab).loc)}</span></span>`;
  function teams() {
    const m = (k, l, d, tip, isPct) => ({ k, l, num: true, tip, get: r => r[k], rk: r => r.rk[k], fmt: v => isPct ? pct(v) : sg(v, d) });
    const plain = (k, l, d, tip) => ({ k, l, num: true, tip, get: r => r[k], rk: r => r.rk[k], fmt: v => v.toFixed(d) });
    const base = [{ k: 'ab', l: 'Team', get: r => T(r.ab).loc, fmt: (v, r) => tcell(r) }, { k: 'rec', l: 'W-L', get: r => r.w - r.l, fmt: (v, r) => r.w + '-' + r.l, num: true }];
    const sets = { off: [plain('ppg', 'Pts/G', 1), plain('ypg', 'Yds/G', 1), m('oEpa', 'EPA/play', 3, 'Expected points added per play'), m('oSuc', 'Success', 1, 'Share of plays with positive EPA', true), m('oPass', 'Pass EPA', 3), m('oRush', 'Rush EPA', 3), m('oExpl', 'Explosive', 1, 'Passes of 20+ and runs of 10+ per play', true), m('o3', '3rd down', 1, '', true), plain('oTo', 'Giveaways', 0), m('oWpa', 'WPA', 2, 'Win probability added by the offense, in wins')],
      def: [plain('papg', 'Pts/G', 1), plain('yapg', 'Yds/G', 1), m('dEpa', 'EPA/play', 3, 'Lower is better'), m('dSuc', 'Success', 1, '', true), m('dPass', 'Pass EPA', 3), m('dRush', 'Rush EPA', 3), m('dExpl', 'Explosive', 1, '', true), m('d3', '3rd down', 1, '', true), plain('dTo', 'Takeaways', 0), plain('dSk', 'Sacks', 0), m('dWpa', 'WPA', 2, 'Win probability the defense added, in wins')],
      clutch: [m('net', 'Net EPA/play', 3, 'Offense minus defense'), m('oClutch', 'Clutch EPA', 3, 'Offense, 4th quarter or overtime within one score'), m('oClutchWpa', 'Clutch WPA', 2), m('dClutch', 'Clutch EPA allowed', 3), { k: 'oGarb', l: 'Garbage EPA', num: true, tip: 'Offensive EPA gained with win probability above 95% or below 5%', get: r => r.oGarb, fmt: v => sg(v, 1) }, { k: 'passRate', l: 'Pass rate', num: true, get: r => r.passRate, fmt: v => pct(v) }] };
    const def = { off: 'oEpa', def: 'dEpa', clutch: 'net' }[tview];
    $('vbody').innerHTML = `<header class="top"><div class="eyebrow">NFL Verse · ${winLabel()}</div><h1>Team <span>stats hub</span></h1><p class="lede">Tap any column to sort. Cell color shows league rank inside the window you pick, green for top of the league and red for bottom. Tap a team to open its page.</p>${winPick()}
      <nav class="tabs sub" id="vtv">${[['off', 'Offense'], ['def', 'Defense'], ['clutch', 'Clutch and context']].map(x => `<button class="tab" data-t="${x[0]}" aria-pressed="${tview === x[0]}">${x[1]}</button>`).join('')}</nav></header>
      <section style="margin-top:16px">${table('t' + tview, base.concat(sets[tview]), winTeams(), { k: def, d: tview === 'def' ? -1 : 1 }, r => r.ab)}</section>`;
    $('vtv').addEventListener('click', e => { const b = e.target.closest('.tab'); if (b) { tview = b.dataset.t; teams(); } }); wireTable(teams); wireWin(teams);
  }
  const pcell = r => `<span class="tm">${head(r.head, 30)}<span>${esc(r.name)} <small>${T(r.team).ab}</small></span></span>`;
  function players() {
    const n = (k, l, f, tip) => ({ k, l, num: true, tip, get: r => r[k], fmt: f || (v => v) }), nm = { k: 'name', l: 'Player', get: r => r.name, fmt: (v, r) => pcell(r) };
    const sets = { qb: [nm, n('db', 'Dropbacks'), n('epa', 'EPA/play', v => sg(v, 3)), { k: 'adj', l: 'Adj. EPA/db', num: true, tip: 'EPA per dropback after adjusting for the defenses faced: each defense is measured by what it allowed every other quarterback. Full season only', get: r => r.adj ? r.adj[2] : null, fmt: v => v === null ? '–' : sg(v, 3) }, { k: 'dfc', l: 'Def. faced', num: true, tip: 'Rank of the pass defenses he has faced, 1 is hardest. Full season only', get: r => r.adj ? -r.adj[5] : null, fmt: (v, r) => r.adj ? '#' + r.adj[5] : '–' }, n('wpa', 'WPA', v => sg(v, 2), 'Total win probability added, in wins'), n('clutchWpa', 'Clutch WPA', v => sg(v, 2), '4th quarter or overtime within one score'), n('suc', 'Success', pct), n('cpoe', 'CPOE', v => sg(v, 1), 'Completion % over expected'), { k: 'bd', l: 'Brady Drives', num: true, tip: 'Must-have drives that ended in points / drives led, with drives over expected. Full season only', get: r => r.bd ? r.bd[1] - r.bd[2] : null, fmt: (v, r) => r.bd ? `${r.bd[1]}/${r.bd[0]} <small>${net(v)}</small>` : '–' }, n('yds', 'Yards'), n('td', 'TD'), n('int', 'INT'), n('garbShare', 'Garbage share', pct, 'Share of his positive EPA that came with the game decided: win probability above 95% or below 5%')],
      rb: [nm, n('car', 'Carries'), n('yds', 'Yards'), n('td', 'TD'), n('epa', 'EPA/carry', v => sg(v, 3)), n('wpa', 'WPA', v => sg(v, 2)), n('rec', 'Rec'), n('recy', 'Rec yds')], wr: [nm, n('tgt', 'Targets'), n('rec', 'Rec'), n('yds', 'Yards'), n('td', 'TD'), n('epa', 'EPA/target', v => sg(v, 3)), n('wpa', 'WPA', v => sg(v, 2))] };
    $('vbody').innerHTML = `<header class="top"><div class="eyebrow">NFL Verse · ${pview === 'qb' ? winLabel() : 'through Week ' + V.last}</div><h1>Player <span>leaderboards</span></h1><p class="lede">Tap any column to sort. EPA and WPA come from play-by-play; yards and touchdowns from the official box scores.${pview === 'qb' ? '' : ' Rushing and receiving tables cover the full season; the week window applies to quarterbacks and teams.'}</p>${pview === 'qb' ? winPick() : ''}
      <nav class="tabs sub" id="vpv">${[['qb', 'Quarterbacks'], ['rb', 'Rushing'], ['wr', 'Receiving']].map(x => `<button class="tab" data-t="${x[0]}" aria-pressed="${pview === x[0]}">${x[1]}</button>`).join('')}</nav></header>
      <section style="margin-top:16px">${table('p' + pview, sets[pview], { qb: winQbs(), rb: V.rbs, wr: V.wrs }[pview], { k: pview === 'qb' ? 'wpa' : 'yds', d: 1 }, r => r.team)}</section>`;
    $('vpv').addEventListener('click', e => { const b = e.target.closest('.tab'); if (b) { pview = b.dataset.t; players(); } }); wireTable(players); if (pview === 'qb') wireWin(players);
  }

  /* ---------- WPA vs EPA ---------- */
  function wpa() {
    const Q = winQbs(); if (Q.length < 3) { $('vbody').innerHTML = `<header class="top"><h1>WPA <span>vs EPA</span></h1>${winPick()}</header><section><div class="empty">Not enough quarterbacks qualify in that window. Widen it.</div></section>`; return wireWin(wpa); }
    const narrow = window.innerWidth < 640, W = narrow ? 400 : 640, H = narrow ? 480 : 420, pad = 44, xs = Q.map(q => q.epa), ys = Q.map(q => q.wpa), x0 = Math.min.apply(null, xs) - 0.03, x1 = Math.max.apply(null, xs) + 0.03, y0 = Math.min.apply(null, ys) - 0.3, y1 = Math.max.apply(null, ys) + 0.3;
    const X = v => pad + (v - x0) / (x1 - x0) * (W - pad - 12), Y = v => H - pad - (v - y0) / (y1 - y0) * (H - pad - 14), mean = a => a.reduce((s, v) => s + v, 0) / a.length, mx = mean(xs), my = mean(ys);
    const sxy = Q.reduce((s, q) => s + (q.epa - mx) * (q.wpa - my), 0), sxx = Q.reduce((s, q) => s + (q.epa - mx) ** 2, 0), b = sxx ? sxy / sxx : 0, a = my - b * mx;
    const up = Q.slice().sort((p, q) => q.gap - p.gap).slice(0, 6), dn = Q.slice().sort((p, q) => p.gap - q.gap).slice(0, 6), cl = Q.slice().sort((p, q) => q.clutchWpa - p.clutchWpa).slice(0, 6), gb = Q.filter(q => q.garbShare !== null).sort((p, q) => q.garbShare - p.garbShare).slice(0, 6);
    // names go where they fit: right of the dot, then left, above, below. A name with no free spot is left off.
    const boxes = Q.map(q => [X(q.epa) - 8, Y(q.wpa) - 8, X(q.epa) + 8, Y(q.wpa) + 8]), hit = (a, b) => !(a[2] < b[0] || a[0] > b[2] || a[3] < b[1] || a[1] > b[3]);
    const label = q => { const name = q.name.split(' ').slice(1).join(' ') || q.name, w = name.length * 6.2 + 4, cx = X(q.epa), cy = Y(q.wpa), self = boxes[Q.indexOf(q)];
      for (const [dx, dy, an] of [[11, 4, 'start'], [-11, 4, 'end'], [0, -12, 'middle'], [0, 20, 'middle']]) { const x0 = an === 'start' ? cx + dx : an === 'end' ? cx + dx - w : cx - w / 2, bx = [x0, cy + dy - 10, x0 + w, cy + dy + 2];
        if (bx[0] < pad || bx[2] > W - 4 || bx[1] < 6 || bx[3] > H - pad || boxes.some(b => b !== self && hit(bx, b))) continue; boxes.push(bx); return `<text x="${(cx + dx).toFixed(1)}" y="${(cy + dy).toFixed(1)}" text-anchor="${an}" class="lb">${esc(name)}</text>`; }
      return ''; };
    const labels = Q.slice().sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap)).map(label).join('');
    const li = (arr, f) => `<ol class="v-list">${arr.map(q => `<li data-team="${q.team}">${head(q.head, 28)}<span><b>${esc(q.name)}</b> <small>${T(q.team).ab}</small></span><i class="num">${f(q)}</i></li>`).join('')}</ol>`;
    $('vbody').innerHTML = `<header class="top"><div class="eyebrow">NFL Verse · ${winLabel()}</div><h1>WPA <span>vs EPA</span></h1>
      <p class="lede">EPA counts every expected point the same, whether the game is tied or already over. Win probability added weights each play by how much it moved the chance of winning, so a touchdown down 31 counts for almost nothing and a third-down conversion in a tied fourth quarter counts for a lot. Quarterbacks above the line are worth more wins than their EPA says.</p>${winPick()}<div class="yard" aria-hidden="true"></div></header>
      <section><h2>Every qualified quarterback <small>EPA per play across, total WPA up</small></h2>
      <div class="v-chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Scatter plot of quarterback EPA per play against win probability added">
        ${[0, 0.25, 0.5, 0.75, 1].map(k => { const xv = x0 + k * (x1 - x0), yv = y0 + k * (y1 - y0); return `<line x1="${X(xv)}" x2="${X(xv)}" y1="14" y2="${H - pad}" stroke="rgba(255,255,255,.07)"/><text x="${X(xv)}" y="${H - pad + 16}" text-anchor="middle" class="ax">${xv.toFixed(2)}</text><line x1="${pad}" x2="${W - 12}" y1="${Y(yv)}" y2="${Y(yv)}" stroke="rgba(255,255,255,.07)"/><text x="${pad - 6}" y="${Y(yv) + 4}" text-anchor="end" class="ax">${yv.toFixed(1)}</text>`; }).join('')}
        <line x1="${X(x0)}" y1="${Y(a + b * x0)}" x2="${X(x1)}" y2="${Y(a + b * x1)}" stroke="var(--accent)" stroke-dasharray="6 5" stroke-width="1.5"/>
        <text x="${W / 2}" y="${H - 6}" text-anchor="middle" class="ax">EPA per play</text><text x="12" y="${H / 2}" text-anchor="middle" class="ax" transform="rotate(-90 12 ${H / 2})">Win probability added (wins)</text>
        ${Q.map(q => { const p = CC.palette(T(q.team)); return `<g data-team="${q.team}" style="cursor:pointer"><title>${esc(q.name)}: EPA/play ${sg(q.epa)}, WPA ${sg(q.wpa, 2)}</title><circle cx="${X(q.epa).toFixed(1)}" cy="${Y(q.wpa).toFixed(1)}" r="7" fill="${p.brand}" stroke="${p.accent}" stroke-width="1.5"/></g>`; }).join('')}${labels}</svg></div>
      <p class="v-stake">Tap a dot to open that team's page. Names that would overlap are left off the chart; the Players tab lists every quarterback.</p></section>
      <section><div class="v-quad"><div><h4>WPA likes them more than EPA does</h4>${li(up, q => `EPA #${q.epaRk} → WPA #${q.wpaRk}`)}</div><div><h4>EPA flatters them</h4>${li(dn, q => `EPA #${q.epaRk} → WPA #${q.wpaRk}`)}</div>
      <div><h4>Clutch WPA <small>4th quarter and overtime, one-score games</small></h4>${li(cl, q => sg(q.clutchWpa, 2))}</div><div><h4>Most production with the game decided <small>share of positive EPA</small></h4>${li(gb, q => pct(q.garbShare))}</div></div></section>
      <section><div class="note"><h3>What WPA is, and its limits</h3><p>WPA here is nflverse's win probability model applied play by play. It answers "how much did this play change the chance of winning", where EPA answers "how many points was this play worth". It handles garbage time well. It is also noisier than EPA: one late play can swing a season total, and a quarterback gets credit or blame for situations his defense put him in. Read the two together.</p><p>Two things are taken out of a quarterback's WPA and EPA here. No touchdown counts against the team that scored it. And a turnover that was not his is left out: when a teammate loses the ball after the catch, the play is omitted from his totals, because no corrected number exists for it. ${V.qbs.some(q => q.out) ? `This season that is ${V.qbs.reduce((a, q) => a + (q.out ? q.out[0] : 0), 0)} plays across these ${V.qbs.length} quarterbacks, worth ${Math.abs(V.qbs.reduce((a, q) => a + (q.out ? q.out[1] : 0), 0)).toFixed(1)} wins of WPA that would have been charged to them.` : ''} The team and the player who lost the ball keep the play.</p></div></section>`;
    $('vbody').querySelectorAll('[data-team]').forEach(el => el.addEventListener('click', () => { if (el.dataset.team) open(el.dataset.team); }));
    wireWin(wpa);
  }

  /* ---------- record book ---------- */
  function recTable(list, cols) { return list.length ? `<div class="tbl"><table style="min-width:340px"><tr><th>#</th>${cols.map(c => `<th class="${c[2] ? 'r' : ''}">${c[0]}</th>`).join('')}</tr>${list.map((x, i) => `<tr class="${x.y === V.season ? 'sel' : ''}"><td class="num">${i + 1}</td>${cols.map(c => `<td class="${c[2] ? 'r num' : ''}">${c[1](x)}</td>`).join('')}</tr>`).join('')}</table></div>` : '<div class="empty">Nothing recorded.</div>'; }
  const histNote = () => V.histOk === false ? `<div class="empty" style="margin-top:12px">This build loaded ${V.histYears} of ${V.season - V.since} past seasons, so the record books below are incomplete until the next refresh.</div>` : '';
  const statPick = () => histNote() + `<div class="v-filters" style="margin-top:12px"><label>Stat <select id="vstat" class="v-sel">${Object.keys(V.labels).map(k => `<option value="${k}" ${k === statSel ? 'selected' : ''}>${V.labels[k]}</option>`).join('')}</select></label></div>`;
  function records() {
    $('vbody').innerHTML = `<header class="top"><div class="eyebrow">NFL Verse · regular season, ${V.since} to ${V.season}</div><h1>League <span>record book</span></h1><p class="lede">The best single games by any player since ${V.since}, the first season nflverse covers. This season's entries are highlighted, and opponents appear under their current franchise abbreviation. Each team page has its own franchise book.</p>${statPick()}</header>
      <section style="margin-top:16px">${recTable(V.league[statSel] || [], [['Player', x => esc(x.n)], ['Team', x => T(x.t).ab], ['Game', x => `${x.y} Wk ${x.w} vs ${T(x.o).ab}`], [V.labels[statSel], x => x.v, 1]])}</section>`;
    $('vstat').onchange = e => { statSel = e.target.value; records(); };
  }

  /* ---------- team page ---------- */
  function points(ab, m, d) {
    const out = [], N = CC.cache('nfl'), i = nflIdx(ab), nm = tn('{' + ab + '}'), Nm = nm.charAt(0).toUpperCase() + nm.slice(1), plural = !!SHARED[ab];
    out.push(`${Nm} ${plural ? 'are' : 'is'} ${m.w}-${m.l} and rank${plural ? '' : 's'} ${ord(m.rk.net)} in net EPA per play: ${ord(m.rk.oEpa)} on offense, ${ord(m.rk.dEpa)} on defense.`);
    const cats = Object.keys(NAMES).map(k => ({ l: NAMES[k], r: m.rk[k] })).sort((a, b) => a.r - b.r), best = cats.slice(0, 2), worst = cats.slice(-2).reverse();
    out.push(`Best at: ${best.map(x => `${x.l} (${ord(x.r)})`).join(' and ')}. Worst at: ${worst.map(x => `${x.l} (${ord(x.r)})`).join(' and ')}.`);
    const qb = d.qbs.slice().sort((a, b) => b.db - a.db)[0];
    if (qb) out.push(`${qb.name} ranks ${ord(qb.epaRk)} of ${V.qbs.length} quarterbacks in EPA per play and ${ord(qb.wpaRk)} in win probability added. Late in one-score games he has added ${sg(qb.clutchWpa, 2)} wins, which ranks ${ord(qb.clutchRk)}.`);
    const L = d.log, last4 = L.slice(-4), prev = L.slice(0, -4), avg = (a, f) => a.reduce((x, g) => x + f(g), 0) / a.length;
    if (prev.length >= 4) out.push(`Last four games: ${last4.filter(g => g.pf > g.pa).length}-${last4.filter(g => g.pf < g.pa).length}. Offensive EPA per play averaged ${sg(avg(last4, g => g.oEpa))} in those games against ${sg(avg(prev, g => g.oEpa))} before; the defense allowed ${sg(avg(last4, g => g.dEpa))} against ${sg(avg(prev, g => g.dEpa))} before.`);
    const close = L.filter(g => Math.abs(g.pf - g.pa) <= 8), cw = close.filter(g => g.pf > g.pa).length, cl = close.filter(g => g.pf < g.pa).length;
    if (qb && qb.bd && qb.bd[0] >= 5) out.push(`${qb.name.split(' ').slice(-1)[0]} has led ${qb.bd[0]} must-have drives, the possessions that start tied or behind with the game riding on them, and ${qb.bd[1]} ended in points. Quarterbacks this season get points on ${qb.bd[2].toFixed(1)} of ${qb.bd[0]} from the same spots.${qb.br && qb.br[0] ? ` On the ${qb.br[0]} hinge snaps inside them he has won ${qb.br[1]}${qb.bs && qb.bs[1] ? `, going ${qb.bs[0]} of ${qb.bs[1]} for ${qb.bs[2]} yards, ${qb.bs[3]} touchdown${qb.bs[3] === 1 ? '' : 's'} and ${qb.bs[4]} interception${qb.bs[4] === 1 ? '' : 's'}` : ''}.` : ''}`);
    if (close.length >= 3) out.push(`Record in one-score games: ${cw}-${cl}. In the fourth quarter and overtime of one-score games the offense ranks ${ord(m.rk.oClutch)} in EPA per play and the defense ${ord(m.rk.dClutch)}.`);
    if (i >= 0) { const s = N.stats[i]; out.push(s.clinched ? 'A playoff spot is clinched.' : s.dead ? 'Out of the playoff race.' : `Playoff odds: ${CC.pc(s.make)} across ${CC.fmt(N.n)} simulated seasons, ${CC.pc(s.divw)} to win the division.`); }
    return out;
  }
  function team() {
    const ab = sub, t = T(ab), m = V.teams.find(x => x.ab === ab), p = CC.palette(t), N = CC.cache('nfl'), ni = nflIdx(ab), ns = ni >= 0 ? N.stats[ni] : null; CC.theme(p); document.title = t.loc + ' ' + t.nick + ' · NFL Verse · ChampCalc';
    const prof = [['Offense', [['oEpa', 'EPA per play', v => sg(v)], ['oSuc', 'Success rate', pct], ['oPass', 'Pass EPA', v => sg(v)], ['oRush', 'Rush EPA', v => sg(v)], ['oExpl', 'Explosive plays', pct], ['o3', 'Third down', pct], ['ppg', 'Points per game', v => v.toFixed(1)], ['oWpa', 'Offensive WPA', v => sg(v, 2)]]], ['Defense', [['dEpa', 'EPA per play allowed', v => sg(v)], ['dSuc', 'Success rate allowed', pct], ['dPass', 'Pass EPA allowed', v => sg(v)], ['dRush', 'Rush EPA allowed', v => sg(v)], ['dExpl', 'Explosive plays allowed', pct], ['d3', 'Third down allowed', pct], ['papg', 'Points allowed per game', v => v.toFixed(1)], ['dSk', 'Sacks', v => v]]], ['Clutch', [['net', 'Net EPA per play', v => sg(v)], ['oClutch', 'Clutch EPA per play', v => sg(v)], ['oClutchWpa', 'Clutch WPA', v => sg(v, 2)], ['dClutch', 'Clutch EPA allowed', v => sg(v)]]]];
    const st = V.stories.filter(s => s.teams.includes(ab)).slice(0, 12);
    const pw = V.power && V.power.teams[ab], wl = a => a[0] + '-' + a[1] + (a[2] ? '-' + a[2] : ''), kv = (b, l) => `<div><b class="num">${b}</b><span>${l}</span></div>`;
    const pwSec = pw ? `<section><h2>Schedule and expectations <small>Ratings count every opponent · league average ${V.power.avg}</small></h2><div class="v-kpis v-kp2">${kv(pw.elo, `rating, ${ord(pw.rk.elo)} of ${V.teams.length}`)}${kv(sg(pw.woe, 1), `wins over expectation (${pw.xw.toFixed(1)} expected)`)}${pw.rk.sosP ? kv('#' + pw.rk.sosP, `hardest schedule played (${pw.sosP})`) : ''}${pw.nR ? kv('#' + pw.rk.sosR, `hardest schedule left (${pw.sosR})`) + kv(pw.proj.toFixed(1), 'projected wins') : ''}${kv(wl(pw.ats), 'against the spread')}${kv(wl(pw.fav), 'as a favorite')}${kv(wl(pw.dog), 'as an underdog')}${kv(wl(pw.ou), 'overs-unders')}</div><p style="margin-top:10px"><button class="btn" id="vpow">All ratings and schedules</button></p></section>` : '';
    $('vbody').innerHTML = `<header class="v-hero pt${motif(ab)}" style="${grad(ab)}"><div class="v-ghost" aria-hidden="true">${esc(t.ab)}</div>
      <div class="hero"><div class="herologo">${CC.logo(t)}</div><div><div class="eyebrow" style="color:var(--va)">${V.season} season · through Week ${V.last}</div><h1 style="color:#fff">${esc(t.loc)} <span style="color:var(--va)">${esc(t.nick)}</span></h1></div></div>
      <div class="v-kpis"><div><b class="num">${m.w}-${m.l}</b><span>record</span></div><div><b class="num">#${m.rk.net}</b><span>net EPA per play</span></div><div><b class="num">#${m.rk.oEpa}</b><span>offense</span></div><div><b class="num">#${m.rk.dEpa}</b><span>defense</span></div><div><b class="num">#${m.rk.oClutchWpa}</b><span>clutch WPA</span></div>${ns ? `<div><b class="num">${ns.clinched ? 'In' : ns.dead ? 'Out' : CC.pc(ns.make)}</b><span>playoff odds</span></div>` : ''}</div>
      ${ns ? '<p style="margin:14px 0 0;position:relative"><button class="btn" id="vplay" style="border-color:rgba(255,255,255,.5);color:#fff">Playoff paths and seeding</button></p>' : ''}</header>
      <div id="vpoints"></div>
      ${pwSec}
      <section><h2>Profile <small>League rank in each category, 1 is best</small></h2><div class="v-prof">${prof.map(g => `<div><h4>${g[0]}</h4>${g[1].map(x => { const r = m.rk[x[0]]; return `<div class="v-rank"><span>${x[1]}</span><em><b style="width:${100 * (33 - r) / 32}%;background:${rankColor(r, 1)}"></b></em><i class="num">${x[2](m[x[0]])}</i><u class="num">#${r}</u></div>`; }).join('')}</div>`).join('')}</div></section>
      <div id="vteamx"><p class="loading">Loading ${esc(t.loc)}…</p></div>
      ${st.length ? `<section><h2>${esc(t.loc)} storylines <small>This season, newest first</small></h2><div class="v-grid">${st.map(s => card(s, false)).join('')}</div></section>` : ''}`;
    if ($('vplay')) $('vplay').onclick = () => CC.go('nfl', N.teams[ni].id, true);
    if ($('vpow')) $('vpow').onclick = () => { sub = 'power'; draw(); window.scrollTo(0, 0); };
    CC.load('verse-' + ab).then(d => { if (sub !== ab || !$('vteamx')) return;
      $('vpoints').innerHTML = `<section><h2>Talking points <small>Generated from this season's numbers</small></h2><ul class="v-points">${points(ab, m, d).map(x => `<li>${esc(x)}</li>`).join('')}</ul></section>`;
      const mxE = Math.max.apply(null, d.log.map(g => Math.abs(g.oEpa))) || 0.3, bw = 100 / d.log.length;
      const chart = `<svg class="v-epa" viewBox="0 0 100 44" preserveAspectRatio="none" role="img" aria-label="Offensive EPA per play by week">${d.log.map((g, i) => { const h = Math.abs(g.oEpa) / mxE * 20; return `<rect x="${(i * bw + bw * 0.15).toFixed(2)}" width="${(bw * 0.7).toFixed(2)}" y="${(g.oEpa >= 0 ? 22 - h : 22).toFixed(2)}" height="${h.toFixed(2)}" fill="${g.pf > g.pa ? 'var(--ok)' : 'var(--bad)'}" opacity=".85"><title>Week ${g.w} vs ${g.opp}: ${sg(g.oEpa)}</title></rect>`; }).join('')}<line x1="0" x2="100" y1="22" y2="22" stroke="rgba(255,255,255,.4)" stroke-width=".3"/></svg>`;
      const qb = d.qbs.slice().sort((a, b) => b.db - a.db)[0], nowCards = !!(V.cards && V.cards.some(x => x.y === V.season)), lastCards = !!(V.cards && V.cards.some(x => x.y === V.season - 1));
      $('vteamx').innerHTML = `${qb ? `<section><h2>Quarterback</h2><div class="v-qbcard pt${motif(ab)}" style="${grad(ab)}">${head(qb.head, 110)}<div><h3>${esc(qb.name)}</h3><p class="num">${qb.cmp}-${qb.att}, ${qb.yds} yards, ${qb.td} TD, ${qb.int} INT${qb.ry ? ` · ${qb.ry} rushing yards` : ''}</p>${qb.adj ? `<p class="num">Adjusted for defenses faced: ${sg(qb.adj[2])} EPA per dropback, ${ord(qb.adj[4])} of ${V.adj.n} (raw ${sg(qb.adj[0])}, ${ord(qb.adj[3])}) · his slate of defenses is the ${ord(qb.adj[5])} hardest</p>` : ''}${qb.ngs ? `<p class="num">Next Gen Stats: ${qb.ngs[0]} seconds to throw · ${qb.ngs[1]} air yards per attempt · ${qb.ngs[2]}% of throws into tight windows</p>` : ''}
        <div class="v-kpis"><div><b class="num">#${qb.epaRk}</b><span>EPA per play (${sg(qb.epa)})</span></div><div><b class="num">#${qb.wpaRk}</b><span>WPA (${sg(qb.wpa, 2)} wins)</span></div><div><b class="num">#${qb.clutchRk}</b><span>clutch WPA (${sg(qb.clutchWpa, 2)})</span></div><div><b class="num">${qb.cpoe === null ? '–' : sg(qb.cpoe, 1)}</b><span>CPOE</span></div>${qb.bd ? `<div><b class="num">${qb.bd[1]}/${qb.bd[0]}</b><span>must-have drives ended in points (${net(qb.bd[1] - qb.bd[2])} vs expected)</span></div>` : ''}</div>
        <p>${qb.wpaRk < qb.epaRk ? `WPA ranks him ${qb.epaRk - qb.wpaRk} spot${qb.epaRk - qb.wpaRk === 1 ? '' : 's'} higher than EPA does, so more of his value has come when games were in the balance.` : qb.wpaRk > qb.epaRk ? `EPA ranks him ${qb.wpaRk - qb.epaRk} spot${qb.wpaRk - qb.epaRk === 1 ? '' : 's'} higher than WPA does, so more of his production has come when it mattered less.` : 'EPA and WPA rank him the same.'} Ranks are among ${V.qbs.length} qualified quarterbacks.</p>${qb.out ? `<p class="v-left">Left out of his numbers: ${qb.out[0]} play${qb.out[0] === 1 ? '' : 's'} on which a teammate lost the ball. ${qb.out[0] === 1 ? 'It' : 'They'} would have cost him ${Math.abs(qb.out[1]).toFixed(2)} WPA.</p>` : ''}<p><button class="btn" id="vqbcard">Career card and closest matches</button></p></div></div></section>` : ''}
        ${(d.drives && d.drives.length) || lastCards ? `<section><h2>Must-have drives <small>${d.drives && d.drives.length ? `${d.drives.filter(x => /Touchdown|Field goal/.test(x.res)).length} of ${d.drives.filter(x => !x.out).length} ended in points${d.drives.some(x => x.out) ? ` · ${d.drives.filter(x => x.out).length} left out for a teammate's turnover` : ''} · tap a drive for its snaps, hinge snaps marked${nowCards ? ', and play it as a graded diagram' : ''} · newest first` : 'None yet this season'}</small></h2>${d.drives && d.drives.length ? `<div class="v-plays">${d.drives.slice(-6).reverse().map(drvLine).join('')}</div>${d.drives.length > 6 ? `<details class="more"><summary>All ${d.drives.length} drives</summary>${d.drives.slice(0, -6).reverse().map(drvLine).join('')}</details>` : ''}` : ''}${lastCards ? `<details class="more" id="vlast"><summary>${V.season - 1} drives, with the stopwatch on every throw</summary><p style="color:var(--muted);font-size:13px;margin:8px 0 10px">Time to throw, pressure, route and coverage for single snaps are published once a season ends, so last season's drives play with all of it.</p><div id="vlastx"><p class="loading">Loading…</p></div></details>` : ''}${(d.drives || []).some(x => x.s) ? '<p style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="vcue">Copy film cues for every drive</button>' + (V.cards && V.cards.length ? '<button class="btn" id="vfilm">Copy my film calls</button>' : '') + '</p>' : ''}</section>` : ''}
        <section><h2>Game log <small>Bars show offensive EPA per play, green for wins · the line is the closing spread, green when covered</small></h2>${chart}
        <div class="tbl" style="margin-top:10px"><table><tr><th>Wk</th><th>Opp</th><th>Result</th><th class="r" title="Closing spread, green when the team covered">Line</th><th class="r" title="Chance to win before kickoff, from the ratings">Exp.</th><th class="r">Off EPA</th><th class="r">Def EPA</th><th class="r">Success</th><th class="r">Yards</th><th>QB</th><th class="r">QB WPA</th></tr>${d.log.map(g => `<tr><td class="num">${g.w}</td><td>${g.home ? 'vs' : 'at'} ${T(g.opp).ab}</td><td class="num" style="color:var(--${g.pf > g.pa ? 'ok' : g.pf < g.pa ? 'bad' : 'muted'})">${g.pf > g.pa ? 'W' : g.pf < g.pa ? 'L' : 'T'} ${g.pf}-${g.pa}</td><td class="r num"${g.cov ? ` style="color:var(--${g.cov > 0 ? 'ok' : 'bad'})"` : ''}>${g.ln === null || g.ln === undefined ? '–' : g.ln === 0 ? 'PK' : (g.ln > 0 ? '+' : '') + g.ln}</td><td class="r num">${g.xp === undefined ? '–' : g.xp + '%'}</td><td class="r num">${sg(g.oEpa)}</td><td class="r num">${sg(g.dEpa)}</td><td class="r num">${pct(g.oSuc)}</td><td class="r num">${g.yds}</td><td>${esc(g.qb)}</td><td class="r num">${sg(g.qbWpa, 2)}</td></tr>${g.out ? `<tr><td></td><td colspan="10" style="color:var(--muted);font-size:12px;padding-top:0">Without ${esc(g.out.join(', '))}</td></tr>` : ''}`).join('')}</table></div></section>
        ${d.best.length ? `<section><h2>Biggest plays of the season <small>By win probability swung</small></h2><div class="v-plays">${d.best.map(b => `<p><b class="num" style="color:var(--ok)">${sg(100 * b.v, 0)} pts</b> · Week ${b.w} vs ${T(b.opp).ab}, Q${b.q}<br>${esc(b.d)}</p>`).join('')}</div>${d.worst.length ? `<details class="more"><summary>The ones that hurt most</summary>${d.worst.map(b => `<p><b class="num" style="color:var(--bad)">${sg(100 * b.v, 0)} pts</b> · Week ${b.w} vs ${T(b.opp).ab}, Q${b.q}<br>${esc(b.d)}</p>`).join('')}</details>` : ''}</section>` : ''}
        <section id="vbook"><h2>${esc(t.loc)} record book <small>Regular season since ${V.since}. This season highlighted</small></h2>${statPick()}
        <div class="v-quad" style="margin-top:12px"><div><h4>Best single games</h4>${recTable(d.rec[statSel] || [], [['Player', x => esc(x.n)], ['Game', x => `${x.y} Wk ${x.w} vs ${T(x.o).ab}`], [V.labels[statSel], x => x.v, 1]])}</div>
        <div><h4>Best seasons</h4>${recTable(d.srec[statSel] || [], [['Player', x => esc(x.n)], ['Season', x => x.y + (x.y === V.season ? ' (so far)' : '')], ['G', x => x.g, 1], [V.labels[statSel], x => x.v, 1]])}</div></div></section>`;
      if ($('vcue')) $('vcue').onclick = e => copyOut(e.currentTarget, drvCues(ab, d.drives));
      const pcx = { name: a => T(a).nick || T(a).ab };   // play cards: an animated diagram and a grade for every snap of a must-have drive
      // an address that names a drive: season.week.quarter.minutes.seconds, then the snap. The play card writes these, so a drive can be linked to.
      if (wantSec) { const h = Array.from($('vteamx').querySelectorAll('h2')).find(x => x.textContent.toLowerCase().indexOf(wantSec) === 0); wantSec = ''; if (h) setTimeout(() => h.scrollIntoView({ block: 'start' }), 60); }
      if (wantCard && window.PlayCard) { const m = /^(\d{4})\.(\d+)\.(Q\d|OT)\.(\d+)\.(\d+)(?:\.(\d+))?$/.exec(wantCard); wantCard = ''; if (m) CC.load('cards-' + m[1] + '-' + ab).then(f => { if (sub === ab) PlayCard.open(f, `${+m[2]}|${m[3]} ${+m[4]}:${m[5]}`, pcx, m[6] ? +m[6] - 1 : 0); }).catch(() => { }); }
      $('vteamx').addEventListener('click', e => { const b = e.target.closest('[data-pc]'); if (!b || !window.PlayCard) return; e.preventDefault(); b.disabled = true; CC.load('cards-' + V.season + '-' + ab).then(f => { b.disabled = false; if (!PlayCard.open(f, b.dataset.pc, pcx)) b.textContent = 'No card for this drive'; }).catch(() => { b.disabled = false; b.textContent = 'Play cards did not load'; }); });
      if ($('vlast')) $('vlast').addEventListener('toggle', e => { if (!e.currentTarget.open || e.currentTarget.dataset.on) return; e.currentTarget.dataset.on = '1'; CC.load('cards-' + (V.season - 1) + '-' + ab).then(f => { if ($('vlastx') && window.PlayCard) PlayCard.list($('vlastx'), f, pcx); }).catch(() => { if ($('vlastx')) $('vlastx').innerHTML = '<div class="empty">Those drives did not load.</div>'; }); });
      if ($('vfilm')) $('vfilm').onclick = e => { const t = window.PlayCard ? PlayCard.exportFilm() : ''; if (!t) { e.currentTarget.textContent = 'No film calls saved here yet'; return; } copyOut(e.currentTarget, t); };
      if ($('vqbcard')) $('vqbcard').onclick = () => { cName = qb.name; sub = 'cards'; draw(); window.scrollTo(0, 0); };
      const sp = $('vstat'); if (sp) sp.onchange = e => { statSel = e.target.value; const y = window.scrollY; team(); CC.load('verse-' + ab).then(() => window.scrollTo(0, y)); };
    }).catch(() => { if ($('vteamx')) $('vteamx').innerHTML = '<div class="empty">Team detail is not available.</div>'; });
  }

  /* ---------- QB cards: a quarterback's first starts, measured by winning ---------- */
  let CQ = null, cSel = '', cN = 0, cMode = '', cSort = { k: 'pct', d: 1 }, cName = '', cAll = false;
  const CHIPS = [32, 48, 64, 80, 96, 128, 160, 200, 250];
  const cnt = (s, ch, n) => { let c = 0; for (let i = 0; i < n; i++) if (s[i] === ch) c++; return c; };
  const span = (q, n) => { let left = n, y1 = q.s[0][0]; for (const [y, k] of q.s) { y1 = y; left -= k; if (left <= 0) break; } const y0 = q.s[0][0]; return y0 === y1 ? String(y0) : y0 + '–' + String(y1).slice(2); };
  const qteam = q => q.tm[0] || q.now || '';      // the team he started most for
  const rec = x => `${x.w}-${x.l}${x.t ? '-' + x.t : ''}`, p3 = v => v >= 1 ? '1.000' : v.toFixed(3).slice(1);
  // one quarterback through his first n regular-season starts
  function cline(q, n) {
    const o = { q, n, w: cnt(q.r, 'W', n), l: cnt(q.r, 'L', n), t: cnt(q.r, 'T', n), ow: 0, ol: 0, os: 0, pf: 0, pa: 0 };
    for (let i = 0; i < n; i++) { if (q.o[i] === '1') { o.os++; if (q.r[i] === 'W') o.ow++; else if (q.r[i] === 'L') o.ol++; } o.pf += q.pf.charCodeAt(i) - 48; o.pa += q.pa.charCodeAt(i) - 48; }
    o.pct = (o.w + o.t / 2) / n; o.known = q.f.slice(0, n).indexOf('-') < 0;
    o.f = o.known ? cnt(q.f, '1', n) : null; o.g = o.known ? cnt(q.g, '1', n) : null; o.c = o.known ? cnt(q.c, '1', n) : null;
    o.mar = (o.pf - o.pa) / n; o.osp = o.ow + o.ol ? o.ow / (o.ow + o.ol) : 0.5; o.oss = o.os / n;
    o.xw = null; o.woe = null; o.opp = null;   // what team ratings expected from these games, and how good the opponents were
    if (q.x && q.e && q.x.length >= n) { let xs = 0, es = 0; for (let i = 0; i < n; i++) { xs += (q.x.charCodeAt(i) - 48) / 75; es += 1100 + 10 * (q.e.charCodeAt(i) - 48); } o.xw = xs; o.woe = o.w + o.t / 2 - xs; o.opp = es / n; }
    return o;
  }
  // what makes two starts to a career alike: results only before play-by-play, results plus comebacks after it
  const FEAT = { rec: [x => x.pct, x => x.mar, x => x.osp, x => x.oss], full: [x => x.pct, x => x.mar, x => x.osp, x => x.oss, x => x.f / x.n, x => x.g / x.n, x => x.c / x.n] };
  const cpool = (n, mode) => CQ.qbs.filter(q => q.r.length >= Math.max(n, CQ.min)).map(q => cline(q, n)).filter(x => mode === 'rec' || x.known);
  function comps(me, pool, mode) {
    const F = FEAT[mode], st = F.map(f => { const v = pool.map(f), m = v.reduce((a, b) => a + b, 0) / v.length, s = Math.sqrt(v.reduce((a, b) => a + (b - m) * (b - m), 0) / v.length) || 1; return [m, s]; });
    const z = x => F.map((f, i) => (f(x) - st[i][0]) / st[i][1]), zm = z(me);
    return pool.filter(x => x.q !== me.q).map(x => { const zx = z(x), d = Math.sqrt(zx.reduce((a, v, i) => a + (v - zm[i]) * (v - zm[i]), 0) / F.length); return { x, d, m: Math.round(100 * Math.exp(-0.8 * d)) }; }).sort((a, b) => a.d - b.d);
  }
  function cardStory(a, b, m, mode, rk) {
    const n = a.n, full = mode === 'full' && a.known && (!b || b.known), k = x => `${x.q.n}: ${rec(x)}, ${x.ow}-${x.ol} in one-score games${x.xw === null ? '' : `, ${sg(x.woe, 1)} wins against what team ratings expected`}${x.known ? `, ${x.f} fourth-quarter comebacks, ${x.g} game-winning drives` : ''}`;
    const s = { type: 'cards', season: true, teams: [qteam(a.q)].concat(b ? [qteam(b.q)] : []), fname: `champcalc-qb-card-${a.q.k}${b ? '-' + b.q.k : ''}-${n}`,
      big: b ? String(m) : rec(a), bigLabel: b ? 'match score out of 100' : `through ${n} starts`,
      headline: b ? `${a.q.n} and ${b.q.n} through ${n} starts: ${rec(a)} and ${rec(b)}.` : `${a.q.n} through ${n} starts: ${rec(a)}.`,
      deck: (b ? `${k(a)}. ${k(b)}.` : `${k(a)}.`) + (full ? '' : ` Comebacks and game-winning drives are not tracked before ${CQ.pbpFrom}.`),
      barLabel: `First ${n} starts`, bars: (b ? [a, b] : [a]).map(x => ({ l: x.q.n, v: x.pct, show: rec(x) })), also: [],
      src: `Source: starts since ${CQ.from} from FiveThirtyEight's NFL Elo data and nfelo, play-by-play from nflverse, via ChampCalc.` };
    s.draw = fmt => drawCard(a, b, m, fmt, rk);
    return s;
  }
  function cards() {
    const vb = $('vbody');
    if (!CQ) { vb.innerHTML = '<p class="loading">Loading quarterback careers…</p>'; CC.load('careers').then(j => { CQ = j; CQ.by = {}; j.qbs.forEach(q => { CQ.by[q.k] = q; }); if (sub === 'cards') draw(); }).catch(() => { if (sub === 'cards' && $('vbody')) $('vbody').innerHTML = '<div class="empty">Quarterback cards are not available right now.</div>'; }); return; }
    if (cName) { const f = CQ.qbs.find(q => q.n === cName); cName = ''; if (f && f.k !== cSel) { cSel = f.k; cN = 0; return draw(); } }
    if (cSel && !CQ.by[cSel]) { cSel = ''; return draw(); }
    const q = cSel ? CQ.by[cSel] : null, total = q ? q.r.length : 0, ok = !!q && total >= CQ.min, size = c => CQ.qbs.filter(x => x.r.length >= c).length;
    const opts = q ? CHIPS.filter(c => c < total).concat(total) : CHIPS.slice(0, 6);
    const n = opts.includes(cN) ? cN : !q ? 48 : ok ? (opts.slice().reverse().find(c => size(c) >= 12) || opts[0]) : total;
    const me = q ? cline(q, n) : null, canFull = !q || me.known, mode = canFull && cMode !== 'rec' ? 'full' : 'rec';
    const pool = cpool(n, mode), rk = f => 1 + pool.filter(x => f(x) > f(me)).length;
    const lists = !ok ? [] : (me.known ? [['full', `Since ${CQ.pbpFrom}, with comebacks and game-winning drives`]] : []).concat([['rec', `Since ${CQ.from}, on results alone`]]).map(([md, title]) => { const pl = md === mode ? pool : cpool(n, md); return { md, title, size: pl.length, list: comps(me, pl, md).slice(0, 4) }; });
    const chip = (v, l, on, attr) => `<button class="tab" ${attr}="${v}" aria-pressed="${on}">${l}</button>`, kp = (big, lab) => `<div><b class="num">${big}</b><span>${lab}</span></div>`;
    const of = (f, need) => ok && (!need || mode === 'full') ? ` · ${ord(rk(f))} of ${pool.length}` : '';
    const wins = `<nav class="tabs sub" id="cwin" aria-label="How many starts to count">${opts.map(c => chip(c, q && c === total ? `All ${c}` : `First ${c}`, c === n, 'data-n')).join('')}</nav>`;
    const modes = `<nav class="tabs sub" aria-label="Which quarterbacks to compare">${canFull ? chip('full', `Since ${CQ.pbpFrom}, with comebacks`, mode === 'full', 'data-m') : ''}${chip('rec', `Since ${CQ.from}, results only`, mode === 'rec', 'data-m')}</nav>`;
    let prof = '';
    if (q) {
      const ab = q.now || qteam(q), po = q.p ? `${cnt(q.p, 'W', q.p.length)}-${cnt(q.p, 'L', q.p.length)}` : '';
      EXTRA['card-solo'] = cardStory(me, null, 0, mode, ok ? { n: pool.length, since: mode === 'full' ? CQ.pbpFrom : CQ.from, pct: rk(x => x.pct), f: mode === 'full' ? rk(x => x.f) : 0, g: mode === 'full' ? rk(x => x.g) : 0, c: mode === 'full' ? rk(x => x.c) : 0 } : null);
      prof = `<section><div class="v-qbcard pt${motif(ab || 'X')}" style="${grad(ab)}">${head(q.h, 110)}<div><h3>${esc(q.n)}</h3><p class="num">First ${n} starts${n < total ? ` of ${total}` : ''} · ${span(q, n)} · ${q.tm.map(a => T(a).ab).join(', ')}</p>
        <div class="v-kpis">${kp(rec(me), 'record' + of(x => x.pct))}${kp(p3(me.pct), 'win pct')}${kp(me.ow + '-' + me.ol, 'one-score games')}${me.xw === null ? '' : kp(sg(me.woe, 1), 'wins over expectation' + of(x => x.woe)) + kp(Math.round(me.opp), 'average opponent rating' + of(x => x.opp))}${me.known ? kp(me.f, '4th-quarter comebacks' + of(x => x.f, 1)) + kp(me.g, 'game-winning drives' + of(x => x.g, 1)) + kp(me.c, 'wins from 10+ down') : ''}${po ? kp(po, 'playoffs, career') : ''}${q.sb[0] + q.sb[1] ? kp(q.sb[0] + '-' + q.sb[1], 'Super Bowls') : ''}</div>
        ${me.known ? '' : `<p>Comebacks and game-winning drives come from play-by-play, which starts in ${CQ.pbpFrom}. For starts before that only the results are known.</p>`}
        <div class="v-act" style="margin-top:12px"><button class="btn" data-save="card-solo">Make his card</button></div></div></div>${wins}</section>`;
    }
    const last = q ? q.n.split(' ').slice(-1)[0] : '';
    const compRow = (c, md) => { const x = c.x, ab = qteam(x.q), id = 'card-' + md + x.q.k; EXTRA[id] = cardStory(me, x, c.m, md);
      return `<div class="v-comp" style="${grad(ab)}">${head(x.q.h, 54)}<div class="v-ct"><b data-qb="${x.q.k}" role="link" tabindex="0">${esc(x.q.n)}</b><span class="num">${rec(x)} · one-score ${x.ow}-${x.ol}${md === 'full' ? ` · 4QC ${x.f} · GWD ${x.g}` : ''}</span><small>${span(x.q, n)} · ${esc(T(ab).ab)}</small></div><div class="v-match"><b class="num">${c.m}</b><span>match</span></div><div class="v-act"><button class="btn" data-save="${id}">Card with ${esc(last)}</button></div></div>`; };
    const cols = [['pct', 'W-L', x => x.pct, x => rec(x)], ['os', '1-score', x => x.osp + x.ow / 1e4, x => x.ow + '-' + x.ol]].concat(mode === 'full' ? [['f', '4QC', x => x.f, x => x.f], ['g', 'GWD', x => x.g, x => x.g], ['c', '10+ down', x => x.c, x => x.c]] : [['mar', 'Margin', x => x.mar, x => sg(x.mar, 1)]], [['woe', 'Over exp.', x => x.woe, x => x.woe === null ? '–' : sg(x.woe, 1)], ['opp', 'Opp.', x => x.opp, x => x.opp === null ? '–' : Math.round(x.opp)]]);
    const sc = cols.find(c => c[0] === cSort.k) || cols[0], rows = pool.slice().sort((a, b) => cSort.d * (sc[2](b) - sc[2](a)) || b.pct - a.pct), shown = cAll ? rows : rows.slice(0, 25);
    const board = `<div class="tbl"><table class="v-tbl"><tr><th>#</th><th>Quarterback</th>${cols.map(c => `<th class="r" data-ck="${c[0]}" tabindex="0" title="${c[0] === 'c' ? 'Wins after trailing by 10 or more' : c[0] === 'mar' ? 'Average margin of the team\'s games' : c[0] === 'woe' ? 'Wins minus the wins team ratings expected, game by game' : c[0] === 'opp' ? 'Average rating of the opponents; the league average is about 1505' : ''}">${c[1]}${c[0] === sc[0] ? (cSort.d > 0 ? ' ▾' : ' ▴') : ''}</th>`).join('')}</tr>${shown.map((x, i) => `<tr class="row" data-qb="${x.q.k}"${q && x.q === q ? ' style="outline:2px solid var(--accent);outline-offset:-2px"' : ''}><td class="num">${i + 1}</td><td><span class="tm">${head(x.q.h, 28)}<span>${esc(x.q.n)} <small>${span(x.q, n)}</small></span></span></td>${cols.map(c => `<td class="r num">${c[3](x)}</td>`).join('')}</tr>`).join('')}</table></div>${rows.length > 25 ? `<p style="margin-top:10px"><button class="btn" id="call">${cAll ? 'Show top 25' : `Show all ${rows.length}`}</button></p>` : ''}`;
    const starters = CQ.qbs.filter(x => x.now).sort((a, b) => T(a.now).loc.localeCompare(T(b.now).loc) || b.r.length - a.r.length);
    vb.innerHTML = `<header class="top"><div class="eyebrow">NFL Verse · every start since ${CQ.from}</div><h1>QB <span>cards</span></h1><p class="lede">A quarterback's first starts, measured by winning: record, one-score games, fourth-quarter comebacks and game-winning drives. Pick one to see who matched him at the same stage of a career, then make a card of the pair.</p>
      <div class="v-find"><input id="cfind" type="search" placeholder="Find a quarterback" aria-label="Find a quarterback" autocomplete="off"><select id="cnow" class="v-sel" aria-label="This season's starters"><option value="">This season's starters…</option>${starters.map(x => `<option value="${x.k}" ${x.k === cSel ? 'selected' : ''}>${esc(T(x.now).ab + ' · ' + x.n)}</option>`).join('')}</select></div><div id="cres" class="v-qblist"></div></header>
      ${prof}
      ${q ? (ok ? `<section><h2>Closest matches <small>Same number of starts · 100 is identical</small></h2>${lists.map(L => `<h4 class="v-sub">${L.title} <small>${L.size} quarterbacks</small></h4>${L.list.map(c => compRow(c, L.md)).join('')}`).join('')}</section>` : `<div class="empty" style="margin-top:14px">Comparisons start at ${CQ.min} starts. ${esc(q.n)} has ${total}.</div>`) : ''}
      <section><h2>${q ? 'The field' : 'Best starts to a career'} <small>First ${n} starts · ${pool.length} quarterbacks · tap a name to open his card</small></h2>${q ? '' : wins}${modes}<div style="margin-top:12px">${board}</div></section>
      <p class="lede" style="font-size:13px;margin-top:18px">Regular season unless marked career. Starters and results since ${CQ.from} come from FiveThirtyEight's NFL Elo data (CC BY 4.0), kept current by nfelo. Fourth-quarter comebacks, game-winning drives and wins from 10 or more down are worked out from nflverse play-by-play, which starts in ${CQ.pbpFrom}. A quarterback needs ${CQ.min} starts to be compared. A match score weighs record, average margin and one-score games, plus comebacks where they are known. Wins over expectation sets the record against the chance to win each game that team ratings gave before kickoff; it credits the whole team, not the quarterback alone, and it is not part of the match score.</p>`;
    const pick = k => { cSel = k; cN = 0; cAll = false; draw(); window.scrollTo(0, 0); };
    $('cfind').oninput = e => { const v = e.target.value.trim().toLowerCase(); $('cres').innerHTML = v.length < 2 ? '' : CQ.qbs.filter(x => x.n.toLowerCase().includes(v)).slice(0, 8).map(x => `<button class="tab" data-qb="${x.k}">${esc(x.n)} <small>${x.s[0][0]}–${String(x.s[x.s.length - 1][0]).slice(2)}</small></button>`).join('') || '<span style="color:var(--muted);font-size:14px">No quarterback by that name with 16 or more starts.</span>'; };
    $('cnow').onchange = e => { if (e.target.value) pick(e.target.value); };
    vb.onclick = e => {
      if (e.target.closest('[data-save]')) return;      // the graphic overlay is opened by the listener in draw()
      const w = e.target.closest('[data-n]'); if (w) { cN = +w.dataset.n; cAll = false; return cards(); }
      const m = e.target.closest('[data-m]'); if (m) { cMode = m.dataset.m; return cards(); }
      const th = e.target.closest('[data-ck]'); if (th) { cSort = { k: th.dataset.ck, d: cSort.k === th.dataset.ck ? -cSort.d : 1 }; return cards(); }
      if (e.target.closest('#call')) { cAll = !cAll; return cards(); }
      const b = e.target.closest('[data-qb]'); if (b) pick(b.dataset.qb);
    };
  }
  // the trading card: one quarterback, or two side by side
  function drawCard(a, b, m, fmt, rk) {
    const W = FORMATS[fmt][1], H = FORMATS[fmt][2], wide = W > H, sq = W === H, tall = H > 1500, two = !!b, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
    const ta = T(qteam(a.q)), tb = two ? T(qteam(b.q)) : null, pa = CC.palette(ta), pb = two ? CC.palette(tb) : null, n = a.n, M = wide ? 80 : 60;
    const GOLD = '#f2c14e', rr = (X, Y, w, h, r) => { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r); x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.closePath(); };
    const g0 = x.createLinearGradient(0, 0, W, H); g0.addColorStop(0, pa.brand); g0.addColorStop(0.6, '#161212'); g0.addColorStop(1, '#0a0808'); x.fillStyle = g0; x.fillRect(0, 0, W, H); pattern(x, W, H, motif(ta.ab || 'X'));
    if (two) { x.save(); x.beginPath(); x.moveTo(W * 0.62, 0); x.lineTo(W, 0); x.lineTo(W, H); x.lineTo(W * 0.38, H); x.closePath(); x.clip(); const g = x.createLinearGradient(W, 0, 0, H); g.addColorStop(0, pb.brand); g.addColorStop(0.6, '#161212'); g.addColorStop(1, '#0a0808'); x.fillStyle = g; x.fillRect(0, 0, W, H); pattern(x, W, H, motif(tb.ab || 'X')); x.restore(); }
    x.textAlign = 'left'; x.fillStyle = pa.accent; x.fillRect(M, 64, 120, 10); x.fillStyle = '#fff'; x.font = `700 ${wide ? 40 : 38}px ${FD}`; x.fillText(`QB CARD  ·  FIRST ${n} STARTS`, M, 128);
    const gap = 36, fw = wide ? 430 : two ? (W - 2 * M - gap) / 2 : 520, fh = wide ? 560 : sq ? (two ? 300 : 320) : tall ? 640 : 470, fy = 168;
    const fa = { x: wide || two ? M : (W - fw) / 2, y: fy, w: fw, h: fh, t: ta, p: pa, l: a }, fb = two ? { x: wide ? W - M - fw : M + fw + gap, y: fy, w: fw, h: fh, t: tb, p: pb, l: b } : null, frames = two ? [fa, fb] : [fa];
    for (const f of frames) {
      x.save(); rr(f.x, f.y, f.w, f.h, 22); x.clip(); const g = x.createLinearGradient(f.x, f.y, f.x + f.w, f.y + f.h); g.addColorStop(0, f.p.brand); g.addColorStop(1, '#1b1616'); x.fillStyle = g; x.fillRect(f.x, f.y, f.w, f.h);
      x.globalAlpha = 0.16; x.fillStyle = '#fff'; x.font = `700 ${Math.round(f.h * 0.62)}px ${FD}`; x.textAlign = 'center'; x.fillText(f.l.q.n.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase(), f.x + f.w / 2, f.y + f.h * 0.72); x.restore();
      let px = wide ? 58 : two ? 56 : 66; const nm = f.l.q.n.toUpperCase(); x.font = `700 ${px}px ${FD}`; while (px > 30 && x.measureText(nm).width > f.w - (two && !wide ? 64 : 8)) { px -= 2; x.font = `700 ${px}px ${FD}`; }
      x.textAlign = 'center'; x.fillStyle = '#fff'; x.fillText(nm, f.x + f.w / 2, f.y + f.h + 62); x.font = `600 27px ${FB}`; x.fillStyle = 'rgba(255,255,255,.8)'; x.fillText(`${f.t.ab || qteam(f.l.q)}  ·  ${span(f.l.q, n)}`, f.x + f.w / 2, f.y + f.h + 102);
    }
    const tx = wide ? fa.x + fw + (two ? 50 : 80) : M, tw = wide ? (two ? fb.x - 50 - tx : W - M - tx) : W - 2 * M, ty = wide ? (two ? 318 : 210) : fy + fh + 140, cx = tx + tw / 2;
    const dash = '–', kn = v => v === null || v === undefined ? dash : String(v), po = q => q.p ? cnt(q.p, 'W', q.p.length) + '-' + cnt(q.p, 'L', q.p.length) : dash, sb = q => q.sb[0] + q.sb[1] ? q.sb[0] + '-' + q.sb[1] : dash;
    const win = (u, v) => !two || u === null || v === null || u === v ? 0 : u > v ? -1 : 1, row = (l, f, key, cmp) => [l, f(a), two ? f(b) : '', two && cmp ? win(cmp(a), cmp(b)) : 0, key];
    let R = [row('RECORD', rec, 'pct', y => y.pct), (a.xw !== null && (!two || b.xw !== null) ? row('WINS OVER EXPECTATION', y => sg(y.woe, 1), 0, y => y.woe) : row('WIN PCT', y => p3(y.pct))), row('ONE-SCORE GAMES', y => y.ow + '-' + y.ol, 0, y => y.osp), row('4TH-QUARTER COMEBACKS', y => kn(y.f), 'f', y => y.f), row('GAME-WINNING DRIVES', y => kn(y.g), 'g', y => y.g), row('WINS FROM 10+ DOWN', y => kn(y.c), 'c', y => y.c), row('CAREER PLAYOFFS', y => po(y.q)), row('CAREER SUPER BOWLS', y => sb(y.q))];
    R = R.filter(r => r[1] !== dash || (two && r[2] !== dash)); const avail = H - 104 - ty; while (R.length > 3 && avail / R.length < 56) R.pop();
    const rh = Math.min(wide ? 86 : 94, Math.floor(avail / R.length)), vs = Math.min(62, rh - 24), note = R.some(r => r[1] === dash || r[2] === dash);
    R.forEach((r, i) => { const y = ty + i * rh; x.strokeStyle = 'rgba(255,255,255,.16)'; x.lineWidth = 2; x.beginPath(); x.moveTo(tx, y); x.lineTo(tx + tw, y); x.stroke();
      x.font = `600 ${two ? 25 : 28}px ${FD}`; x.fillStyle = 'rgba(255,255,255,.7)';
      if (two) { x.textAlign = 'center'; x.fillText(r[0], cx, y + rh / 2 + 9); x.font = `700 ${vs}px ${FD}`; x.fillStyle = r[3] < 0 ? GOLD : '#fff'; x.fillText(r[1], tx + tw * 0.15, y + rh / 2 + vs * 0.36); x.fillStyle = r[3] > 0 ? GOLD : '#fff'; x.fillText(r[2], tx + tw * 0.85, y + rh / 2 + vs * 0.36); }
      else { const rank = rk && rk[r[4]] ? `${ord(rk[r[4]]).toUpperCase()} OF ${rk.n} SINCE ${rk.since}` : ''; x.textAlign = 'left'; x.fillText(r[0], tx, y + rh / 2 + (rank ? -4 : 10)); if (rank) { x.fillStyle = GOLD; x.font = `600 21px ${FD}`; x.fillText(rank, tx, y + rh / 2 + 24); } x.font = `700 ${vs}px ${FD}`; x.fillStyle = '#fff'; x.textAlign = 'right'; x.fillText(r[1], tx + tw, y + rh / 2 + vs * 0.36); } });
    x.textAlign = 'left'; x.fillStyle = 'rgba(255,255,255,.55)'; x.font = `600 26px ${FD}`; x.fillText('CHAMPCALC  ·  NFL VERSE', M, H - 44);
    if (note) { x.textAlign = 'right'; x.fillText(`–  NOT TRACKED BEFORE ${CQ.pbpFrom}`, W - M, H - 44); }
    const im = {}, jobs = frames.map((f, i) => pic(f.l.q.h, v => { im['h' + i] = v; })).concat(frames.map((f, i) => pic(f.t.logo, v => { im['l' + i] = v; })));
    return Promise.all(jobs).then(() => {
      frames.forEach((f, i) => { const h = im['h' + i];
        if (h) { x.save(); rr(f.x, f.y, f.w, f.h, 22); x.clip(); const g = x.createLinearGradient(f.x, f.y, f.x + f.w, f.y + f.h); g.addColorStop(0, f.p.brand); g.addColorStop(1, '#1b1616'); x.fillStyle = g; x.fillRect(f.x, f.y, f.w, f.h); const s = Math.max(f.w / h.width, f.h / h.height); x.drawImage(h, f.x + (f.w - h.width * s) / 2, f.y, h.width * s, h.height * s); const sh = x.createLinearGradient(0, f.y + f.h * 0.62, 0, f.y + f.h); sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,.6)'); x.fillStyle = sh; x.fillRect(f.x, f.y, f.w, f.h); x.restore(); }
        rr(f.x, f.y, f.w, f.h, 22); x.strokeStyle = f.p.accent; x.lineWidth = 7; x.stroke(); rr(f.x + 12, f.y + 12, f.w - 24, f.h - 24, 14); x.strokeStyle = 'rgba(255,255,255,.28)'; x.lineWidth = 2; x.stroke();
        if (im['l' + i]) x.drawImage(im['l' + i], f.x + 20, f.y + 20, 84, 84); });
      if (two) { const bx = W / 2, by = wide ? 214 : fy + fh - 50, r = wide ? 84 : 76; x.beginPath(); x.arc(bx, by, r, 0, Math.PI * 2); x.fillStyle = '#0d0b0b'; x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 6; x.stroke(); x.textAlign = 'center'; x.fillStyle = '#fff'; x.font = `700 ${wide ? 80 : 72}px ${FD}`; x.fillText(String(m), bx, by + 16); x.font = `600 20px ${FD}`; x.fillStyle = 'rgba(255,255,255,.75)'; x.fillText('MATCH', bx, by + 44); }
      return c;
    });
  }

  /* ---------- graphic export: 4:5 for feeds, 16:9 for a broadcast slot ---------- */
  const FD = '"Barlow Condensed","Arial Narrow",Impact,sans-serif', FB = 'Barlow,Arial,sans-serif';
  function lines(x, text, maxW, maxLines) {
    const words = String(text).split(/\s+/).filter(Boolean), out = []; let line = '';
    for (const w of words) { const test = line ? line + ' ' + w : w; if (x.measureText(test).width > maxW && line) { out.push(line); line = w; } else line = test; }
    if (line) out.push(line);
    if (out.length > maxLines) { out.length = maxLines; let l = out[maxLines - 1]; while (l.length > 1 && x.measureText(l + '…').width > maxW) l = l.slice(0, -1); out[maxLines - 1] = l.replace(/[\s,.;:]+$/, '') + '…'; }
    return out;
  }
  function pattern(x, W, H, k) {
    x.save(); x.strokeStyle = '#fff'; x.fillStyle = '#fff'; x.globalAlpha = 0.06;
    if (k === 0) { x.lineWidth = 26; for (let i = -H; i < W; i += 90) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + H, H); x.stroke(); } }
    else if (k === 1) { x.lineWidth = 4; for (let i = 0; i < W + H; i += 30) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i - H, H); x.stroke(); } }
    else if (k === 2) { x.globalAlpha = 0.13; for (let yy = 0, r = 0; yy < H; yy += 34, r++) for (let xx = (r % 2) * 17; xx < W; xx += 34) { const rad = 8 * (1 - (xx / W + yy / H) * 0.62); if (rad > 0.7) { x.beginPath(); x.arc(xx, yy, rad, 0, 6.2832); x.fill(); } } }
    else if (k === 3) { x.lineWidth = 3; for (let i = 60; i < W; i += 120) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, H); x.stroke(); } x.lineWidth = 2; for (let yy = 20; yy < H; yy += 30) for (let i = 60; i < W; i += 120) { x.beginPath(); x.moveTo(i + 48, yy); x.lineTo(i + 72, yy); x.stroke(); } }
    else { x.lineWidth = 16; for (let yy = -80; yy < H + 140; yy += 120) { x.beginPath(); for (let i = 0; i * 140 <= W + 140; i++) x.lineTo(i * 140, yy + (i % 2 ? 70 : 0)); x.stroke(); } }
    x.restore();
  }
  function drawBars(x, s, b, p) {
    const mx = Math.max.apply(null, s.bars.map(r => Math.abs(r.v))) || 1, n = Math.max(0, Math.min(6, s.bars.length, Math.floor((b.h - 44) / 58))); if (n < Math.min(3, s.bars.length)) return;   // a chart of one bar says nothing
    x.font = `600 26px ${FD}`; x.fillStyle = 'rgba(255,255,255,.62)'; x.textAlign = 'left'; x.fillText(lines(x, tn(s.barLabel || '').toUpperCase(), b.w, 1)[0] || '', b.x, b.y + 22); let y = b.y + 44;
    s.bars.slice(0, n).forEach(r => { const frac = Math.abs(r.v) / mx, val = r.show || String(r.v);
      x.fillStyle = 'rgba(255,255,255,.1)'; x.fillRect(b.x, y, b.w, 44); x.fillStyle = r.hi ? p.accent : 'rgba(255,255,255,.34)'; x.fillRect(b.x, y, b.w * frac, 44);
      x.font = `600 28px ${FB}`; const vw = x.measureText(val).width, lab = lines(x, r.l, b.w - vw - 44, 1)[0] || '', lw = x.measureText(lab).width;
      x.fillStyle = r.hi && b.w * frac > lw + 20 ? '#111' : '#fff'; x.textAlign = 'left'; x.fillText(lab, b.x + 14, y + 31);
      x.fillStyle = r.hi && frac > 0.97 ? '#111' : '#fff'; x.textAlign = 'right'; x.fillText(val, b.x + b.w - 14, y + 31); x.textAlign = 'left'; y += 58; });
  }
  function drawWp(x, s, b, p) {
    const away = s.teams.find(a => a !== s.wpHome) || s.teams[1], h = Math.min(b.h - 40, 430), mx = Math.max(3600, s.wp[s.wp.length - 1][0]), y0 = b.y + 40;
    x.font = `600 26px ${FD}`; x.fillStyle = 'rgba(255,255,255,.62)'; x.textAlign = 'left'; x.fillText('WIN PROBABILITY, KICKOFF TO FINAL', b.x, b.y + 22);
    x.fillStyle = 'rgba(0,0,0,.3)'; x.fillRect(b.x, y0, b.w, h); x.strokeStyle = 'rgba(255,255,255,.14)'; x.lineWidth = 2;
    [900, 1800, 2700, 3600].forEach(t => { if (t < mx) { const xx = b.x + t / mx * b.w; x.beginPath(); x.moveTo(xx, y0); x.lineTo(xx, y0 + h); x.stroke(); } });
    x.setLineDash([10, 10]); x.strokeStyle = 'rgba(255,255,255,.4)'; x.beginPath(); x.moveTo(b.x, y0 + h / 2); x.lineTo(b.x + b.w, y0 + h / 2); x.stroke(); x.setLineDash([]);
    x.strokeStyle = p.accent; x.lineWidth = 6; x.lineJoin = 'round'; x.beginPath(); s.wp.forEach((pt, i) => { const xx = b.x + pt[0] / mx * b.w, yy = y0 + (1 - pt[1]) * h; if (i) x.lineTo(xx, yy); else x.moveTo(xx, yy); }); x.stroke();
    x.font = `600 24px ${FB}`; x.fillStyle = 'rgba(255,255,255,.78)'; x.fillText(T(s.wpHome).ab + ' wins', b.x + 12, y0 + 32); x.fillText(T(away).ab + ' wins', b.x + 12, y0 + h - 14);
  }
  const pic = (url, put) => new Promise(res => { if (!url) return res(); const im = new Image(); im.crossOrigin = 'anonymous'; let fin = false; const end = ok => { if (fin) return; fin = true; if (ok) { try { put(im); } catch (e) { } } res(); }; im.onload = () => end(true); im.onerror = () => end(false); setTimeout(() => end(false), 2500); im.src = url; });
  const FORMATS = [['Portrait 4:5', 1080, 1350, ''], ['Wide 16:9', 1920, 1080, '-wide'], ['Square 1:1', 1080, 1080, '-square'], ['Story 9:16', 1080, 1920, '-story']];
  function render(s, fmt) {
    const fonts = document.fonts && document.fonts.load ? Promise.all([`700 200px "Barlow Condensed"`, `600 44px "Barlow Condensed"`, `400 34px Barlow`, `600 28px Barlow`].map(f => document.fonts.load(f).catch(() => null))) : Promise.resolve();
    return Promise.race([fonts, new Promise(r => setTimeout(r, 1500))]).then(() => {
      if (s.draw) return s.draw(fmt);
      const t = T(s.teams[0]), t2 = s.split ? T(s.teams[1]) : null, p = CC.palette(t), W = FORMATS[fmt][1], H = FORMATS[fmt][2], wide = W > H, sq = W === H, tall = H > 1500, by = wide ? 392 : sq ? 356 : tall ? 540 : 400, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
      const g0 = x.createLinearGradient(0, 0, W, H); g0.addColorStop(0, p.brand); g0.addColorStop(0.64, '#161212'); g0.addColorStop(1, '#0a0808'); x.fillStyle = g0; x.fillRect(0, 0, W, H); pattern(x, W, H, motif(t.ab));
      if (t2) { const p2 = CC.palette(t2); x.save(); x.beginPath(); x.moveTo(W * 0.56, 0); x.lineTo(W, 0); x.lineTo(W, H * (wide ? 0.7 : 0.36)); x.closePath(); x.clip(); const g = x.createLinearGradient(W, 0, W * 0.6, H * 0.4); g.addColorStop(0, p2.brand); g.addColorStop(1, '#161212'); x.fillStyle = g; x.fillRect(0, 0, W, H); pattern(x, W, H, motif(t2.ab)); x.restore(); }
      x.save(); x.globalAlpha = 0.1; x.fillStyle = '#fff'; x.font = `700 ${wide ? 620 : 520}px ${FD}`; x.textAlign = 'right'; x.fillText((t2 || t).ab, W + 20, wide ? 540 : by + 70); x.restore();
      const L = wide ? 96 : 70, colW = wide ? 1010 : W - 140;
      x.textAlign = 'left'; x.fillStyle = p.accent; x.fillRect(L, wide ? 80 : 86, 120, 10); x.font = `700 ${wide ? 36 : 34}px ${FD}`; x.fillText(((TYPE[s.type] || s.type) + '  ·  ' + (s.season ? V.season + ' season' : 'Week ' + s.week)).toUpperCase(), L, wide ? 146 : 150);
      let px = wide ? 250 : sq ? 200 : tall ? 260 : 230; const maxBig = wide ? 900 : (s.head || t2 ? 600 : 940); x.font = `700 ${px}px ${FD}`; const bw = x.measureText(s.big).width; if (bw > maxBig) { px = Math.floor(px * maxBig / bw); x.font = `700 ${px}px ${FD}`; }
      x.fillStyle = '#fff'; x.fillText(s.big, L - 6, by); x.fillStyle = p.accent; x.font = `600 ${wide ? 46 : 44}px ${FD}`; x.fillText(lines(x, String(s.bigLabel).toUpperCase(), colW, 1)[0] || '', L, by + 62);
      const sizes = wide ? [60, 52, 46] : sq ? [56, 50, 44] : [62, 54, 48], want = wide || sq ? 4 : 5, htxt = tn(s.headline).toUpperCase(); let hs = sizes[sizes.length - 1], hl = null;
      for (const sz of sizes) { x.font = `700 ${sz}px ${FD}`; const ls = lines(x, htxt, colW, 99); if (ls.length <= want) { hs = sz; hl = ls; break; } }
      if (!hl) { x.font = `700 ${hs}px ${FD}`; hl = lines(x, htxt, colW, want + 1); }
      x.fillStyle = '#fff'; x.font = `700 ${hs}px ${FD}`; let y = by + 114 + hs; for (const ln of hl) { x.fillText(ln, L, y); y += Math.round(hs * 1.1); }
      x.fillStyle = 'rgba(255,255,255,.84)'; x.font = `400 ${wide ? 31 : 34}px ${FB}`; y += 14; for (const ln of lines(x, tn(s.deck || ''), colW, wide || sq ? 3 : tall ? 6 : 4)) { x.fillText(ln, L, y); y += wide ? 42 : 44; }
      if (tall) y += 30;
      const box = wide ? { x: 1190, y: 330, w: 640, h: 600 } : { x: 70, y: y + 14, w: W - 140, h: H - 120 - (y + 14) };
      if (s.wp && s.wp.length > 2 && box.h > 220) drawWp(x, s, box, p); else if (s.bars && s.bars.length && box.h > 100) drawBars(x, s, box, p);
      x.fillStyle = 'rgba(255,255,255,.55)'; x.font = `600 28px ${FD}`; x.textAlign = 'left'; x.fillText('CHAMPCALC  ·  NFL VERSE  ·  DATA: NFLVERSE', L, H - 56);
      const lg = wide ? 190 : 180, circle = (im, cx, cy, r) => { x.save(); x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.closePath(); x.fillStyle = 'rgba(255,255,255,.12)'; x.fill(); x.clip(); const sc = Math.max(2 * r / im.width, 2 * r / im.height); x.drawImage(im, cx - im.width * sc / 2, cy - r, im.width * sc, im.height * sc); x.restore(); x.strokeStyle = p.accent; x.lineWidth = 6; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.stroke(); };
      const jobs = [pic((t2 || t).logo, im => x.drawImage(im, W - lg - 70, 60, lg, lg))];
      if (t2) jobs.push(pic(t.logo, im => x.drawImage(im, W - 2 * lg - 110, 60, lg, lg)));
      else jobs.push(pic(s.head, im => wide ? circle(im, W - lg - 220, 160, 100) : circle(im, W - 210, by - 10, sq ? 105 : tall ? 135 : 120)));
      return Promise.all(jobs).then(() => c);
    });
  }
  // the same story as text, in four voices, for a script, a post or a segment
  const COUNTER = { allowed: 'One game against one defense. Game script and injuries in the secondary move a yardage total as much as the quarterback does.', leaguehigh: 'Volume drives single-game highs. Overtime, shootouts and trailing all add snaps.', history: 'The books here start in 1999, and offenses throw more now than in any era before it.', held: 'One quiet day is a small sample. Weather, injuries and a run-heavy plan hold a passer down as much as coverage does.', comeback: 'A comeback this size needs the other team to help. Win probability is calibrated on average teams.', game: 'Volatile is not the same as well played.', wpa: 'WPA hands the quarterback credit for situations his defense and his receivers created, and one close finish can carry a whole week.', empty: 'Yards and touchdowns with the game decided still came against an NFL defense, and prevent coverage gives some of them away.', clutch: 'Late-game samples are small and swing from year to year.', play: 'It is one snap.', streak: 'Who the games were against matters more than how many.', offense: 'One game, with no adjustment for the opponent.', defense: 'One game, with no adjustment for the opponent.', trend: 'Four weeks is a small sample, and the schedule inside it may explain most of the move.', close: 'One-score records fall back toward even from one season to the next.', brady: 'A starter leads about 30 of these drives in a season, so three drives either way moves the number. The line, the backs, the receivers and the kicker share in every one.', matchup: 'Season ranks do not know who is hurt this week.', cards: 'Wins belong to teams. A record leans on the defense, the kicker and the schedule, and comeback chances only come to teams that fall behind.', upset: 'A closing line is a forecast with a wide error. Big underdogs win outright most weeks of a season, and one upset says little about either team the week after.', line: 'Records against the spread drift back toward even: the line moves to meet a team that keeps covering, and a run of four or five happens by chance to several teams every season.', sched: 'Opponent ratings are today\'s ratings. A team that was hurt or playing a backup when you met it counts at full strength here.', expect: 'Ratings move after every game, so a team that keeps winning is expected to win more each week. Close games decided by a kick account for much of any gap.', adjust: 'This is one pass of adjustment. Each defense is measured by what it allowed every other quarterback, and those quarterbacks faced unequal schedules too. Small gaps are noise.' };
  const cueSheet = (title, blocks) => `FILM CUES · ${title}\n\n${blocks.join('\n\n')}\n\nQuarter and game clock come from the play-by-play: open the game, go to the quarter and scrub to the time.`;
  const drvCues = (ab, drives) => cueSheet(`${T(ab).loc} must-have drives, ${V.season}`, drives.filter(x => x.s && x.s.length).slice().reverse().map(x => `Week ${x.w} vs ${T(x.opp).ab} · ${x.qb} · drive began ${x.t}, ${x.sd === 0 ? 'tied' : 'down ' + -x.sd} · ${x.res}\n${x.s.map(c => '  ' + c[0] + ' · ' + (c[1] ? 'HINGE SNAP, ' : '') + (c[2] ? 'won' : 'lost')).join('\n')}`));
  function copyOut(btn, text) { const lab = btn.textContent, done = () => { btn.textContent = 'Copied'; setTimeout(() => { btn.textContent = lab; }, 1500); }, old = () => { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); done(); }; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, old); else old(); }
  function copyText(s, kind) {
    const h = tn(s.headline), d = tn(s.deck || ''), also = (s.also || []).map(tn), list = s.bars && s.bars.length > 1 ? s.bars.map(b => `${b.l}: ${b.show || b.v}`) : [], src = s.src || `Source: nflverse play-by-play via ChampCalc, ${V.season} season${s.season ? '' : ', Week ' + s.week}.`;
    if (kind === 'film') return cueSheet(h, [(s.season ? '' : `Week ${s.week} · `) + s.teams.map(a => T(a).ab).join(' vs ') + '\n' + (s.cues || []).map(c => '  ' + c).join('\n')]);
    if (kind === 'social') return `${h}${list.length ? '\n\n' + list.slice(0, 4).join('\n') : ''}\n\nchampcalc.vercel.app`;
    if (kind === 'debate') return `CASE: ${h} ${d}\n\nCOUNTERPOINT: ${COUNTER[s.type] || 'One data point is not a verdict.'}\n\n${src}`;
    if (kind === 'broadcast') return `Here's the number to know: ${s.big}, ${s.bigLabel}. ${h} ${d}${also.length ? ' One more thing: ' + also[0] : ''}`;
    return `${h}\n\n${d}${also.length ? '\n\nAlso: ' + also.join(' ') : ''}${list.length ? '\n\n' + tn(s.barLabel || '') + '\n' + list.map(x => '- ' + x).join('\n') : ''}\n\n${src}`;
  }
  function gfx(s) {
    if (!s) return; let fmt = 0, url = null, blob = null;
    const ov = document.createElement('div'); ov.className = 'v-gfx'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'Graphic preview');
    ov.innerHTML = `<div class="v-gfxin"><div class="v-gfxbar">${FORMATS.map((f, i) => `<button class="tab" data-f="${i}" aria-pressed="${i === 0}">${f[0]}</button>`).join('')}<button class="btn" data-x="1" style="margin-left:auto">Close</button></div><div class="v-gfxim"><p class="loading">Drawing…</p></div><div class="v-gfxbar"><button class="btn" data-d="1">Download PNG</button>${navigator.share ? '<button class="btn" data-sh="1">Share</button>' : ''}</div>
      <div class="v-gfxbar"><select class="v-sel" data-ck="1" aria-label="Text format"><option value="analyst">Analyst brief</option><option value="social">Social caption</option><option value="debate">Debate + counterpoint</option><option value="broadcast">Broadcast script</option>${s.cues && s.cues.length ? '<option value="film">Film cue sheet</option>' : ''}</select><button class="btn" data-cp="1">Copy text</button></div><textarea class="v-gfxtxt" rows="7" aria-label="Story text, editable"></textarea></div>`;
    document.body.appendChild(ov);
    const name = () => (s.fname || `champcalc-${s.season ? 'season' : 'wk' + s.week}-${s.teams.join('-')}-${s.type}`) + `${FORMATS[fmt][3]}.png`, txt = ov.querySelector('.v-gfxtxt'), kind = ov.querySelector('[data-ck]'); txt.value = copyText(s, 'analyst'); kind.onchange = () => { txt.value = copyText(s, kind.value); };
    const key = e => { if (e.key === 'Escape') close(); }, close = () => { if (url) URL.revokeObjectURL(url); document.removeEventListener('keydown', key); ov.remove(); };
    const paint = () => { blob = null; ov.querySelector('.v-gfxim').innerHTML = '<p class="loading">Drawing…</p>'; const w = fmt; render(s, w).then(c => c.toBlob(b => { if (w !== fmt || !ov.isConnected || !b) return; blob = b; if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(b); ov.querySelector('.v-gfxim').innerHTML = `<img src="${url}" alt="${esc(tn(s.headline))}">`; }, 'image/png')); };
    document.addEventListener('keydown', key);
    ov.addEventListener('click', e => {
      if (e.target === ov || e.target.closest('[data-x]')) return close();
      const f = e.target.closest('[data-f]'); if (f) { fmt = +f.dataset.f; ov.querySelectorAll('[data-f]').forEach(b => b.setAttribute('aria-pressed', String(b === f))); return paint(); }
      const cp = e.target.closest('[data-cp]'); if (cp) { const done = () => { cp.textContent = 'Copied'; setTimeout(() => { cp.textContent = 'Copy text'; }, 1500); }; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt.value).then(done, () => { txt.select(); document.execCommand('copy'); done(); }); else { txt.select(); document.execCommand('copy'); done(); } return; }
      if (!blob) return;
      if (e.target.closest('[data-d]')) { const a = document.createElement('a'); a.href = url; a.download = name(); document.body.appendChild(a); a.click(); a.remove(); }
      if (e.target.closest('[data-sh]')) { const file = new File([blob], name(), { type: 'image/png' }); (navigator.canShare && navigator.canShare({ files: [file] }) ? navigator.share({ files: [file], title: tn(s.headline) }) : navigator.share({ title: 'ChampCalc NFL Verse', text: tn(s.headline), url: location.href })).catch(() => { }); }
    });
    paint();
  }

  // ---- ratings, schedule strength and records against the line ----
  function power() {
    const P = V.power, rec = a => a[0] + '-' + a[1] + (a[2] ? '-' + a[2] : ''); document.title = 'Ratings and schedule · NFL Verse · ChampCalc';
    if (!P) { $('vbody').innerHTML = '<div class="empty" style="margin-top:14px">Ratings are not in this build.</div>'; return; }
    const rows = V.teams.filter(t => P.teams[t.ab]).map(t => Object.assign({ ab: t.ab }, P.teams[t.ab]));
    const n = (k, l, f, tip, rk) => ({ k, l, num: true, tip, get: r => r[k], fmt: f || (v => v === null ? '–' : v), rk: rk ? r => r.rk[k] : undefined }), wl = (k, l, tip) => ({ k, l, num: true, tip, get: r => r[k][0] - r[k][1], fmt: (v, r) => rec(r[k]) });
    const cols = [{ k: 'ab', l: 'Team', get: r => T(r.ab).loc, fmt: (v, r) => tcell(r) }, n('elo', 'Rating', null, 'Every result, margin and opponent, carried over from last season. The league average is about 1505', 1), { k: 'rec', l: 'W-L', num: true, get: r => r.w + r.t / 2 - r.l, fmt: (v, r) => rec([r.w, r.l, r.t]) },
      n('woe', 'Over exp.', v => sg(v, 1), 'Wins minus the wins the ratings expected, game by game', 1), n('proj', 'Proj. wins', v => v.toFixed(1), 'Wins so far plus what the ratings expect from the games left'), n('sosP', 'Sched. played', null, 'Average rating today of the opponents played. Higher is harder'), n('sosR', 'Sched. left', null, 'Average rating today of the opponents left'),
      wl('ats', 'vs spread', 'Record against the closing line'), wl('fav', 'Favorite', 'Straight-up record when favored'), wl('dog', 'Underdog', 'Straight-up record as an underdog'), wl('ou', 'Over-under', 'Games over and under the closing total')];
    const nm = ab => SHARED[ab] && T(ab).nick ? T(ab).nick : T(ab).loc, line = g => g.sp === null ? 'no line yet' : g.sp === 0 ? 'pick’em' : `${T(g.sp > 0 ? g.home : g.away).ab} by ${Math.abs(g.sp)}`;
    const nx = P.next.map(g => { const fh = g.p >= 0.5, f = fh ? g.home : g.away; return `<div class="v-comp" style="${grad(f)}"><div class="v-ct"><b>${esc(nm(g.away))} ${g.n ? 'vs' : 'at'} ${esc(nm(g.home))}</b><span class="num">Ratings: ${esc(T(f).ab)} ${Math.round(100 * (fh ? g.p : 1 - g.p))}% · Line: ${line(g)}${g.tot === null ? '' : ' · total ' + g.tot}</span><small>Week ${g.w}</small></div></div>`; }).join('');
    const up = P.upsets.map(u => `<p><b class="num" style="color:var(--accent)">+${u.by}</b> · Week ${u.w}: ${esc(nm(u.win))} ${u.ws}, ${esc(nm(u.lose))} ${u.ls}${u.ml ? ` <small>(${u.ml > 0 ? '+' : ''}${u.ml} to win)</small>` : ''}</p>`).join('');
    $('vbody').innerHTML = `<header class="top"><div class="eyebrow">NFL Verse · through Week ${V.last}</div><h1>Ratings and <span>schedule</span></h1><p class="lede">How good each team is once opponents are counted, how hard its schedule has been and will be, how many games it has won against what the ratings expected, and its record against the closing line. Tap a column to sort, a team to open its page.</p></header>
      <section style="margin-top:16px">${table('pw', cols, rows, { k: 'elo', d: 1 }, r => r.ab)}</section>
      ${nx ? `<section><h2>Next up <small>The ratings against the market</small></h2>${nx}</section>` : ''}
      ${up ? `<section><h2>Biggest upsets <small>By the closing line, this season</small></h2><div class="v-plays">${up}</div></section>` : ''}
      <section><h2>How to read it</h2><div class="note"><p><b>Rating.</b> An Elo rating in the FiveThirtyEight style. A win moves a team up by more when the margin is big and the opponent is good, ratings carry over from last season pulled a third of the way back to average, and the home team gets ${P.hfa} points. It knows nothing about injuries or who is at quarterback.</p><p><b>Over expectation.</b> Before each game the two ratings give a chance to win. Add those up and you have the wins a team was expected to have; the column is actual wins minus that.</p><p><b>Schedule.</b> The average rating, as of today, of the opponents already played and of those still to come. The league average is ${P.avg}.</p><p><b>Lines.</b> Closing spreads and totals from the nflverse schedule file. A team covers when it beats the spread, win or lose.</p></div></section>`;
    wireTable(power);
  }
  /* ---------- Teams: the way in to all 32 team pages, by division ---------- */
  function clubs() {
    const N = CC.cache('nfl'), by = {}; V.teams.forEach(t => { by[t.ab] = t; });
    const tile = ab => { const t = T(ab), m = by[ab], p = CC.palette(t); return `<button class="club" data-team="${ab}" style="--cb:${p.hi}">${CC.logo(t)}<span><b>${esc(t.loc)} ${esc(t.nick)}</b><small>Offense ${ord(m.rk.oEpa)} · defense ${ord(m.rk.dEpa)} · clutch WPA ${ord(m.rk.oClutchWpa)}</small></span><i class="num">${m.w}-${m.l}</i></button>`; };
    const groups = N && N.divName ? N.divName.map((dn, di) => [dn, N.teams.filter((t, i) => N.div[i] === di && by[t.ab]).map(t => t.ab).sort((a, b) => by[b].w - by[a].w || by[a].l - by[b].l)]).filter(g => g[1].length) : [];
    if (!groups.length) groups.push(['All teams', V.teams.map(t => t.ab)]);
    $('vbody').innerHTML = `<header class="top"><div class="eyebrow">NFL Verse · ${V.season} season · through Week ${V.last}</div><h1>Team <span>pages</span></h1>
      <p class="lede">A team page holds its talking points, schedule and rating, the quarterback, every must-have drive with its snaps and play cards, the game log, the biggest plays and the franchise record book.</p><div class="yard" aria-hidden="true"></div></header>
      <section style="margin-top:24px"><div class="clubs">${groups.map(g => `<div><h3>${esc(g[0])}</h3>${g[1].map(tile).join('')}</div>`).join('')}</div></section>`;
    $('vbody').querySelector('.clubs').addEventListener('click', e => { const b = e.target.closest('[data-team]'); if (b) open(b.dataset.team); });
  }
  const VIEWS = { prep, clubs, brady, cards, matchups, teams, power, players, wpa, records };
  window.Verse = { init, PAGES };
})();
