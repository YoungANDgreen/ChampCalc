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
  const TYPE = { allowed: 'Season high allowed', leaguehigh: 'League season high', history: 'Franchise history', held: 'Shut down', comeback: 'Comeback', game: 'Game of the week', wpa: 'WPA leader', empty: 'Empty production', clutch: 'Clutch', play: 'Play of the week', streak: 'Streak', offense: 'Offense', defense: 'Defense', trend: 'Trending', close: 'One-score games', matchup: 'Matchup' };
  const rankColor = (r, a) => { const t = (r - 1) / 31, g = [86, 194, 131], m = [60, 56, 56], b = [240, 100, 100], mix = (x, c, k) => x.map((v, i) => Math.round(v + (c[i] - v) * k)), c = t < 0.5 ? mix(g, m, t * 2) : mix(m, b, (t - 0.5) * 2); return `rgba(${c[0]},${c[1]},${c[2]},${a || (0.2 + 0.5 * Math.abs(t - 0.5) * 2)})`; };
  const head = (url, sz) => url ? `<img class="v-head" src="${esc(url)}" alt="" loading="lazy" style="width:${sz}px;height:${sz}px" onerror="this.remove()">` : '';
  const motif = ab => (ab.charCodeAt(0) * 7 + ab.charCodeAt(ab.length - 1) * 3 + ab.length) % 5;
  const grad = ab => { const p = CC.palette(T(ab)); return `background:linear-gradient(135deg,${p.brand} 0%,color-mix(in srgb,${p.brand} 55%,#000) 62%,#0c0a0a 100%);--vb:${p.brand};--va:${p.accent};--vo:${p.on}`; };
  const nflIdx = ab => { const N = CC.cache('nfl'); return N ? N.teams.findIndex(x => x.ab === ab) : -1; };
  const open = ab => { sub = ab; draw(); window.scrollTo(0, 0); };

  function init(arg) {
    V = CC.cache('verse'); const N = CC.cache('nfl'); TEAM = {}; if (N) N.teams.forEach(t => { TEAM[t.ab] = t; });
    if (V.last === undefined) V.last = V.week;
    if (week === null) week = V.week;
    if (wFrom === null) { wFrom = V.weeks[0]; wTo = V.last; }
    if (arg && V.teams.some(t => t.ab === arg.toUpperCase())) sub = arg.toUpperCase(); else if (arg && VIEWS[arg]) sub = arg; else sub = 'prep';
    draw();
  }
  function nav() {
    const b = (k, l) => `<button class="tab" data-v="${k}" aria-pressed="${sub === k}">${l}</button>`;
    return `<nav class="tabs sub" id="vnav">${b('prep', 'Show prep')}${b('matchups', 'Matchups')}${b('teams', 'Team stats')}${b('players', 'Players')}${b('wpa', 'WPA vs EPA')}${b('records', 'Record book')}
      <select id="vteam" class="v-sel" aria-label="Open a team page"><option value="">Team pages…</option>${V.teams.map(t => `<option value="${t.ab}" ${sub === t.ab ? 'selected' : ''}>${esc(T(t.ab).loc + ' ' + T(t.ab).nick)}</option>`).join('')}</select></nav>`;
  }
  function draw() {
    const isTeam = V.teams.some(t => t.ab === sub);
    CC.setHash('verse' + (sub === 'prep' ? '' : '-' + sub));
    if (!isTeam) { CC.theme({ brand: '#1d2b4f', hi: '#6f93e8', accent: '#f2c14e', on: '#ffffff' }); document.title = 'NFL Verse · ChampCalc'; }
    CC.view.innerHTML = nav() + '<div id="vbody"></div>';
    $('vnav').addEventListener('click', e => { const b = e.target.closest('.tab'); if (b) { sub = b.dataset.v; draw(); } });
    $('vteam').onchange = e => { if (e.target.value) open(e.target.value); };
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
      <div class="v-filters"><label>Window <select id="vwk" class="v-sel"><option value="0" ${week === 0 ? 'selected' : ''}>Whole season</option>${V.weeks.slice().reverse().map(w => `<option value="${w}" ${w === week ? 'selected' : ''}>Week ${w}</option>`).join('')}</select></label>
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
      $('vgames').innerHTML = gs.map(g => { const qb = (q, t) => q ? `<div class="v-qb"><b>${esc(q.name)}</b> <span>${T(t).ab}</span><br>${esc(q.line)}<br><span class="num">EPA/play ${sg(q.epa, 2)} · WPA ${sg(q.wpa, 2)}</span></div>` : '<div></div>';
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
  function table(id, cols, rows, key, onRow) {
    const sk = sortKey[id] || key, c = cols.find(x => x.k === sk.k) || cols[0], dir = sk.d;
    const sorted = rows.slice().sort((a, b) => { const x = c.get(a), y = c.get(b); if (typeof x === 'string') return dir * x.localeCompare(y); return dir * ((y === null || y === undefined ? -1e9 : y) - (x === null || x === undefined ? -1e9 : x)); });
    return `<div class="tbl"><table class="v-tbl" data-id="${id}"><tr>${cols.map(x => `<th class="${x.num ? 'r' : ''}" data-k="${x.k}" tabindex="0" title="${esc(x.tip || '')}">${x.l}${x.k === c.k ? (dir > 0 ? ' ▾' : ' ▴') : ''}</th>`).join('')}</tr>
      ${sorted.map(r => `<tr class="row" ${onRow ? `data-team="${onRow(r)}"` : ''}>${cols.map(x => `<td class="${x.num ? 'r num' : ''}" ${x.rk ? `style="background:${rankColor(x.rk(r))}"` : ''}>${x.fmt ? x.fmt(x.get(r), r) : x.get(r)}</td>`).join('')}</tr>`).join('')}</table></div>`;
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
    const sets = { qb: [nm, n('db', 'Dropbacks'), n('epa', 'EPA/play', v => sg(v, 3)), n('wpa', 'WPA', v => sg(v, 2), 'Total win probability added, in wins'), n('clutchWpa', 'Clutch WPA', v => sg(v, 2), '4th quarter or overtime within one score'), n('suc', 'Success', pct), n('cpoe', 'CPOE', v => sg(v, 1), 'Completion % over expected'), n('yds', 'Yards'), n('td', 'TD'), n('int', 'INT'), n('garbShare', 'Garbage share', pct, 'Share of his positive EPA that came with the game decided: win probability above 95% or below 5%')],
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
      <section><div class="note"><h3>What WPA is, and its limits</h3><p>WPA here is nflverse's win probability model applied play by play. It answers "how much did this play change the chance of winning", where EPA answers "how many points was this play worth". It handles garbage time well. It is also noisier than EPA: one late play can swing a season total, and a quarterback gets credit or blame for situations his defense put him in. Read the two together.</p></div></section>`;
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
    if (close.length >= 3) out.push(`Record in one-score games: ${cw}-${cl}. In the fourth quarter and overtime of one-score games the offense ranks ${ord(m.rk.oClutch)} in EPA per play and the defense ${ord(m.rk.dClutch)}.`);
    if (i >= 0) { const s = N.stats[i]; out.push(s.clinched ? 'A playoff spot is clinched.' : s.dead ? 'Out of the playoff race.' : `Playoff odds: ${CC.pc(s.make)} across ${CC.fmt(N.n)} simulated seasons, ${CC.pc(s.divw)} to win the division.`); }
    return out;
  }
  function team() {
    const ab = sub, t = T(ab), m = V.teams.find(x => x.ab === ab), p = CC.palette(t), N = CC.cache('nfl'), ni = nflIdx(ab), ns = ni >= 0 ? N.stats[ni] : null; CC.theme(p); document.title = t.loc + ' ' + t.nick + ' · NFL Verse · ChampCalc';
    const prof = [['Offense', [['oEpa', 'EPA per play', v => sg(v)], ['oSuc', 'Success rate', pct], ['oPass', 'Pass EPA', v => sg(v)], ['oRush', 'Rush EPA', v => sg(v)], ['oExpl', 'Explosive plays', pct], ['o3', 'Third down', pct], ['ppg', 'Points per game', v => v.toFixed(1)], ['oWpa', 'Offensive WPA', v => sg(v, 2)]]], ['Defense', [['dEpa', 'EPA per play allowed', v => sg(v)], ['dSuc', 'Success rate allowed', pct], ['dPass', 'Pass EPA allowed', v => sg(v)], ['dRush', 'Rush EPA allowed', v => sg(v)], ['dExpl', 'Explosive plays allowed', pct], ['d3', 'Third down allowed', pct], ['papg', 'Points allowed per game', v => v.toFixed(1)], ['dSk', 'Sacks', v => v]]], ['Clutch', [['net', 'Net EPA per play', v => sg(v)], ['oClutch', 'Clutch EPA per play', v => sg(v)], ['oClutchWpa', 'Clutch WPA', v => sg(v, 2)], ['dClutch', 'Clutch EPA allowed', v => sg(v)]]]];
    const st = V.stories.filter(s => s.teams.includes(ab)).slice(0, 12);
    $('vbody').innerHTML = `<header class="v-hero pt${motif(ab)}" style="${grad(ab)}"><div class="v-ghost" aria-hidden="true">${esc(t.ab)}</div>
      <div class="hero"><div class="herologo">${CC.logo(t)}</div><div><div class="eyebrow" style="color:var(--va)">${V.season} season · through Week ${V.last}</div><h1 style="color:#fff">${esc(t.loc)} <span style="color:var(--va)">${esc(t.nick)}</span></h1></div></div>
      <div class="v-kpis"><div><b class="num">${m.w}-${m.l}</b><span>record</span></div><div><b class="num">#${m.rk.net}</b><span>net EPA per play</span></div><div><b class="num">#${m.rk.oEpa}</b><span>offense</span></div><div><b class="num">#${m.rk.dEpa}</b><span>defense</span></div><div><b class="num">#${m.rk.oClutchWpa}</b><span>clutch WPA</span></div>${ns ? `<div><b class="num">${ns.clinched ? 'In' : ns.dead ? 'Out' : CC.pc(ns.make)}</b><span>playoff odds</span></div>` : ''}</div>
      ${ns ? '<p style="margin:14px 0 0;position:relative"><button class="btn" id="vplay" style="border-color:rgba(255,255,255,.5);color:#fff">Playoff paths and seeding</button></p>' : ''}</header>
      <div id="vpoints"></div>
      <section><h2>Profile <small>League rank in each category, 1 is best</small></h2><div class="v-prof">${prof.map(g => `<div><h4>${g[0]}</h4>${g[1].map(x => { const r = m.rk[x[0]]; return `<div class="v-rank"><span>${x[1]}</span><em><b style="width:${100 * (33 - r) / 32}%;background:${rankColor(r, 1)}"></b></em><i class="num">${x[2](m[x[0]])}</i><u class="num">#${r}</u></div>`; }).join('')}</div>`).join('')}</div></section>
      <div id="vteamx"><p class="loading">Loading ${esc(t.loc)}…</p></div>
      ${st.length ? `<section><h2>${esc(t.loc)} storylines <small>This season, newest first</small></h2><div class="v-grid">${st.map(s => card(s, false)).join('')}</div></section>` : ''}`;
    if ($('vplay')) $('vplay').onclick = () => CC.go('nfl', N.teams[ni].id, true);
    CC.load('verse-' + ab).then(d => { if (sub !== ab || !$('vteamx')) return;
      $('vpoints').innerHTML = `<section><h2>Talking points <small>Generated from this season's numbers</small></h2><ul class="v-points">${points(ab, m, d).map(x => `<li>${esc(x)}</li>`).join('')}</ul></section>`;
      const mxE = Math.max.apply(null, d.log.map(g => Math.abs(g.oEpa))) || 0.3, bw = 100 / d.log.length;
      const chart = `<svg class="v-epa" viewBox="0 0 100 44" preserveAspectRatio="none" role="img" aria-label="Offensive EPA per play by week">${d.log.map((g, i) => { const h = Math.abs(g.oEpa) / mxE * 20; return `<rect x="${(i * bw + bw * 0.15).toFixed(2)}" width="${(bw * 0.7).toFixed(2)}" y="${(g.oEpa >= 0 ? 22 - h : 22).toFixed(2)}" height="${h.toFixed(2)}" fill="${g.pf > g.pa ? 'var(--ok)' : 'var(--bad)'}" opacity=".85"><title>Week ${g.w} vs ${g.opp}: ${sg(g.oEpa)}</title></rect>`; }).join('')}<line x1="0" x2="100" y1="22" y2="22" stroke="rgba(255,255,255,.4)" stroke-width=".3"/></svg>`;
      const qb = d.qbs.slice().sort((a, b) => b.db - a.db)[0];
      $('vteamx').innerHTML = `${qb ? `<section><h2>Quarterback</h2><div class="v-qbcard pt${motif(ab)}" style="${grad(ab)}">${head(qb.head, 110)}<div><h3>${esc(qb.name)}</h3><p class="num">${qb.cmp}-${qb.att}, ${qb.yds} yards, ${qb.td} TD, ${qb.int} INT${qb.ry ? ` · ${qb.ry} rushing yards` : ''}</p>
        <div class="v-kpis"><div><b class="num">#${qb.epaRk}</b><span>EPA per play (${sg(qb.epa)})</span></div><div><b class="num">#${qb.wpaRk}</b><span>WPA (${sg(qb.wpa, 2)} wins)</span></div><div><b class="num">#${qb.clutchRk}</b><span>clutch WPA (${sg(qb.clutchWpa, 2)})</span></div><div><b class="num">${qb.cpoe === null ? '–' : sg(qb.cpoe, 1)}</b><span>CPOE</span></div></div>
        <p>${qb.wpaRk < qb.epaRk ? `WPA ranks him ${qb.epaRk - qb.wpaRk} spot${qb.epaRk - qb.wpaRk === 1 ? '' : 's'} higher than EPA does, so more of his value has come when games were in the balance.` : qb.wpaRk > qb.epaRk ? `EPA ranks him ${qb.wpaRk - qb.epaRk} spot${qb.wpaRk - qb.epaRk === 1 ? '' : 's'} higher than WPA does, so more of his production has come when it mattered less.` : 'EPA and WPA rank him the same.'} Ranks are among ${V.qbs.length} qualified quarterbacks.</p></div></div></section>` : ''}
        <section><h2>Game log <small>Bars show offensive EPA per play, green for wins</small></h2>${chart}
        <div class="tbl" style="margin-top:10px"><table><tr><th>Wk</th><th>Opp</th><th>Result</th><th class="r">Off EPA</th><th class="r">Def EPA</th><th class="r">Success</th><th class="r">Yards</th><th>QB</th><th class="r">QB WPA</th></tr>${d.log.map(g => `<tr><td class="num">${g.w}</td><td>${g.home ? 'vs' : 'at'} ${T(g.opp).ab}</td><td class="num" style="color:var(--${g.pf > g.pa ? 'ok' : g.pf < g.pa ? 'bad' : 'muted'})">${g.pf > g.pa ? 'W' : g.pf < g.pa ? 'L' : 'T'} ${g.pf}-${g.pa}</td><td class="r num">${sg(g.oEpa)}</td><td class="r num">${sg(g.dEpa)}</td><td class="r num">${pct(g.oSuc)}</td><td class="r num">${g.yds}</td><td>${esc(g.qb)}</td><td class="r num">${sg(g.qbWpa, 2)}</td></tr>`).join('')}</table></div></section>
        ${d.best.length ? `<section><h2>Biggest plays of the season <small>By win probability swung</small></h2><div class="v-plays">${d.best.map(b => `<p><b class="num" style="color:var(--ok)">${sg(100 * b.v, 0)} pts</b> · Week ${b.w} vs ${T(b.opp).ab}, Q${b.q}<br>${esc(b.d)}</p>`).join('')}</div>${d.worst.length ? `<details class="more"><summary>The ones that hurt most</summary>${d.worst.map(b => `<p><b class="num" style="color:var(--bad)">${sg(100 * b.v, 0)} pts</b> · Week ${b.w} vs ${T(b.opp).ab}, Q${b.q}<br>${esc(b.d)}</p>`).join('')}</details>` : ''}</section>` : ''}
        <section id="vbook"><h2>${esc(t.loc)} record book <small>Regular season since ${V.since}. This season highlighted</small></h2>${statPick()}
        <div class="v-quad" style="margin-top:12px"><div><h4>Best single games</h4>${recTable(d.rec[statSel] || [], [['Player', x => esc(x.n)], ['Game', x => `${x.y} Wk ${x.w} vs ${T(x.o).ab}`], [V.labels[statSel], x => x.v, 1]])}</div>
        <div><h4>Best seasons</h4>${recTable(d.srec[statSel] || [], [['Player', x => esc(x.n)], ['Season', x => x.y + (x.y === V.season ? ' (so far)' : '')], ['G', x => x.g, 1], [V.labels[statSel], x => x.v, 1]])}</div></div></section>`;
      const sp = $('vstat'); if (sp) sp.onchange = e => { statSel = e.target.value; const y = window.scrollY; team(); CC.load('verse-' + ab).then(() => window.scrollTo(0, y)); };
    }).catch(() => { if ($('vteamx')) $('vteamx').innerHTML = '<div class="empty">Team detail is not available.</div>'; });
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
    const mx = Math.max.apply(null, s.bars.map(r => Math.abs(r.v))) || 1, n = Math.max(0, Math.min(6, s.bars.length, Math.floor((b.h - 44) / 58))); if (!n) return;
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
  function render(s, wide) {
    const fonts = document.fonts && document.fonts.load ? Promise.all([`700 200px "Barlow Condensed"`, `600 44px "Barlow Condensed"`, `400 34px Barlow`, `600 28px Barlow`].map(f => document.fonts.load(f).catch(() => null))) : Promise.resolve();
    return Promise.race([fonts, new Promise(r => setTimeout(r, 1500))]).then(() => {
      const t = T(s.teams[0]), t2 = s.split ? T(s.teams[1]) : null, p = CC.palette(t), W = wide ? 1920 : 1080, H = wide ? 1080 : 1350, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
      const g0 = x.createLinearGradient(0, 0, W, H); g0.addColorStop(0, p.brand); g0.addColorStop(0.64, '#161212'); g0.addColorStop(1, '#0a0808'); x.fillStyle = g0; x.fillRect(0, 0, W, H); pattern(x, W, H, motif(t.ab));
      if (t2) { const p2 = CC.palette(t2); x.save(); x.beginPath(); x.moveTo(W * 0.56, 0); x.lineTo(W, 0); x.lineTo(W, H * (wide ? 0.7 : 0.36)); x.closePath(); x.clip(); const g = x.createLinearGradient(W, 0, W * 0.6, H * 0.4); g.addColorStop(0, p2.brand); g.addColorStop(1, '#161212'); x.fillStyle = g; x.fillRect(0, 0, W, H); pattern(x, W, H, motif(t2.ab)); x.restore(); }
      x.save(); x.globalAlpha = 0.1; x.fillStyle = '#fff'; x.font = `700 ${wide ? 620 : 520}px ${FD}`; x.textAlign = 'right'; x.fillText((t2 || t).ab, W + 20, wide ? 540 : 470); x.restore();
      const L = wide ? 96 : 70, colW = wide ? 1010 : W - 140;
      x.textAlign = 'left'; x.fillStyle = p.accent; x.fillRect(L, wide ? 80 : 86, 120, 10); x.font = `700 ${wide ? 36 : 34}px ${FD}`; x.fillText(((TYPE[s.type] || s.type) + '  ·  ' + (s.season ? V.season + ' season' : 'Week ' + s.week)).toUpperCase(), L, wide ? 146 : 150);
      let px = wide ? 250 : 230; const maxBig = wide ? 900 : (s.head || t2 ? 600 : 940); x.font = `700 ${px}px ${FD}`; const bw = x.measureText(s.big).width; if (bw > maxBig) { px = Math.floor(px * maxBig / bw); x.font = `700 ${px}px ${FD}`; }
      const by = wide ? 392 : 400; x.fillStyle = '#fff'; x.fillText(s.big, L - 6, by); x.fillStyle = p.accent; x.font = `600 ${wide ? 46 : 44}px ${FD}`; x.fillText(lines(x, String(s.bigLabel).toUpperCase(), colW, 1)[0] || '', L, by + 62);
      const sizes = wide ? [60, 52, 46] : [62, 54, 48], want = wide ? 4 : 5, htxt = tn(s.headline).toUpperCase(); let hs = sizes[sizes.length - 1], hl = null;
      for (const sz of sizes) { x.font = `700 ${sz}px ${FD}`; const ls = lines(x, htxt, colW, 99); if (ls.length <= want) { hs = sz; hl = ls; break; } }
      if (!hl) { x.font = `700 ${hs}px ${FD}`; hl = lines(x, htxt, colW, want + 1); }
      x.fillStyle = '#fff'; x.font = `700 ${hs}px ${FD}`; let y = by + 114 + hs; for (const ln of hl) { x.fillText(ln, L, y); y += Math.round(hs * 1.1); }
      x.fillStyle = 'rgba(255,255,255,.84)'; x.font = `400 ${wide ? 31 : 34}px ${FB}`; y += 14; for (const ln of lines(x, tn(s.deck || ''), colW, wide ? 3 : 4)) { x.fillText(ln, L, y); y += wide ? 42 : 44; }
      const box = wide ? { x: 1190, y: 330, w: 640, h: 600 } : { x: 70, y: y + 14, w: W - 140, h: H - 120 - (y + 14) };
      if (s.wp && s.wp.length > 2 && box.h > 220) drawWp(x, s, box, p); else if (s.bars && s.bars.length && box.h > 100) drawBars(x, s, box, p);
      x.fillStyle = 'rgba(255,255,255,.55)'; x.font = `600 28px ${FD}`; x.textAlign = 'left'; x.fillText('CHAMPCALC  ·  NFL VERSE  ·  DATA: NFLVERSE', L, H - 56);
      const lg = wide ? 190 : 180, circle = (im, cx, cy, r) => { x.save(); x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.closePath(); x.fillStyle = 'rgba(255,255,255,.12)'; x.fill(); x.clip(); const sc = Math.max(2 * r / im.width, 2 * r / im.height); x.drawImage(im, cx - im.width * sc / 2, cy - r, im.width * sc, im.height * sc); x.restore(); x.strokeStyle = p.accent; x.lineWidth = 6; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.stroke(); };
      const jobs = [pic((t2 || t).logo, im => x.drawImage(im, W - lg - 70, 60, lg, lg))];
      if (t2) jobs.push(pic(t.logo, im => x.drawImage(im, W - 2 * lg - 110, 60, lg, lg)));
      else jobs.push(pic(s.head, im => wide ? circle(im, W - lg - 220, 160, 100) : circle(im, W - 210, 390, 120)));
      return Promise.all(jobs).then(() => c);
    });
  }
  function gfx(s) {
    if (!s) return; let wide = false, url = null, blob = null;
    const ov = document.createElement('div'); ov.className = 'v-gfx'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'Graphic preview');
    ov.innerHTML = `<div class="v-gfxin"><div class="v-gfxbar"><button class="tab" data-f="0" aria-pressed="true">Portrait 4:5</button><button class="tab" data-f="1" aria-pressed="false">Wide 16:9</button><button class="btn" data-x="1" style="margin-left:auto">Close</button></div><div class="v-gfxim"><p class="loading">Drawing…</p></div><div class="v-gfxbar"><button class="btn" data-d="1">Download PNG</button>${navigator.share ? '<button class="btn" data-sh="1">Share</button>' : ''}</div></div>`;
    document.body.appendChild(ov);
    const name = () => `champcalc-${s.season ? 'season' : 'wk' + s.week}-${s.teams.join('-')}-${s.type}${wide ? '-wide' : ''}.png`;
    const key = e => { if (e.key === 'Escape') close(); }, close = () => { if (url) URL.revokeObjectURL(url); document.removeEventListener('keydown', key); ov.remove(); };
    const paint = () => { blob = null; ov.querySelector('.v-gfxim').innerHTML = '<p class="loading">Drawing…</p>'; const w = wide; render(s, w).then(c => c.toBlob(b => { if (w !== wide || !ov.isConnected || !b) return; blob = b; if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(b); ov.querySelector('.v-gfxim').innerHTML = `<img src="${url}" alt="${esc(tn(s.headline))}">`; }, 'image/png')); };
    document.addEventListener('keydown', key);
    ov.addEventListener('click', e => {
      if (e.target === ov || e.target.closest('[data-x]')) return close();
      const f = e.target.closest('[data-f]'); if (f) { wide = f.dataset.f === '1'; ov.querySelectorAll('[data-f]').forEach(b => b.setAttribute('aria-pressed', String(b === f))); return paint(); }
      if (!blob) return;
      if (e.target.closest('[data-d]')) { const a = document.createElement('a'); a.href = url; a.download = name(); document.body.appendChild(a); a.click(); a.remove(); }
      if (e.target.closest('[data-sh]')) { const file = new File([blob], name(), { type: 'image/png' }); (navigator.canShare && navigator.canShare({ files: [file] }) ? navigator.share({ files: [file], title: tn(s.headline) }) : navigator.share({ title: 'ChampCalc NFL Verse', text: tn(s.headline), url: location.href })).catch(() => { }); }
    });
    paint();
  }

  const VIEWS = { prep, matchups, teams, players, wpa, records };
  window.Verse = { init };
})();
