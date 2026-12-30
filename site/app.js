/* ChampCalc front end. Data comes from /data/*.json, written by build/build.js at deploy time. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id), view = $('view');
  const fmt = n => Math.round(n).toLocaleString('en-US');
  const pc = x => { const v = 100 * x; return (v === 0 ? '0' : v >= 99.95 ? '100' : v >= 1 ? v.toFixed(1) : v >= 0.01 ? v.toFixed(2) : '<0.01') + '%'; };
  const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
  let N = null, NE = null, ncur = 0, npicks = [], njob = 0, ndiv = null;
  let INDEX = null, D = null, E = null, CFP = null, cur = 0, slug = '', flying = null;
  const cache = {};
  const load = f => cache[f] ? Promise.resolve(cache[f]) : fetch('data/' + f + '.json').then(r => { if (!r.ok) throw new Error(f); return r.json(); }).then(j => (cache[f] = j));

  /* colors */
  const rgb = h => { h = h.replace('#', ''); return [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16)); };
  const hex = c => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  function palette(t) {
    let c = rgb(t.color || '555555'), a = rgb(t.alt || 'cccccc');
    if ((lum(c) < 0.03 && lum(a) > 0.06) || (lum(c) > 0.8 && lum(a) < 0.6)) { const x = c; c = a; a = x; }
    let hi = c, n = 0; while (lum(hi) < 0.2 && n++ < 12) hi = mix(hi, [255, 255, 255], 0.14);
    let ac = a; n = 0; while (lum(ac) < 0.42 && n++ < 12) ac = mix(ac, [255, 255, 255], 0.16);
    if (dist(ac, hi) < 70) ac = [236, 228, 210];
    return { brand: hex(c), hi: hex(hi), accent: hex(ac), on: lum(c) > 0.36 ? '#141414' : '#ffffff' };
  }
  function theme(p) { const s = document.documentElement.style; s.setProperty('--brand', p.brand); s.setProperty('--brand-hi', p.hi); s.setProperty('--accent', p.accent); s.setProperty('--on-brand', p.on); }
  const logo = t => { const p = palette(t); return `<span class="logo" style="--lb:${p.brand};--lo:${p.on}"><img src="${t.logo}" alt="${t.loc} logo" loading="lazy" onerror="this.parentNode.classList.add('nologo')"><b aria-hidden="true">${t.ab}</b></span>`; };
  const meter = (a, b, extra) => `<span class="meter"><em><b style="width:${Math.max(a ? 1.5 : 0, 100 * a / b)}%"></b></em><span class="num">In: ${fmt(a)} of ${fmt(b)} ${unit()} · ${pc(a / b)}${extra ? ' · ' + extra : ''}</span></span>`;
  const unit = () => D.exact ? 'combinations' : 'simulations';

  /* ---------- navigation: two rows, the same shape everywhere. The first picks the section, the second the page inside it ---------- */
  const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const area = () => slug === 'verse' || slug === 'nfl' || slug === 'glossary' ? slug : 'college';
  function drawTabs() {
    const pill = (k, l, on) => `<button class="tab" data-s="${k}" aria-pressed="${on}">${l}</button>`, a = area();
    $('tabs').innerHTML = (INDEX.verse ? pill('verse', 'NFL Verse', a === 'verse') : '') + (INDEX.nfl ? pill('nfl', 'NFL Playoffs', a === 'nfl') : '') + pill('cfp', 'College', a === 'college');
    // college lists the playoff and every conference; the Verse draws its own second row (CC.subnav); the playoff page has its division row
    if (a === 'college') subnav([['cfp', 'Playoff odds']].concat(INDEX.confs.map(c => [c.slug, c.name])), slug, k => go(k)); else if (a !== 'verse') subnav(null);
  }
  let subPick = null;
  function subnav(items, active, onPick) {
    const el = $('subnav'); if (!items || !items.length) { el.hidden = true; el.innerHTML = ''; subPick = null; return; }
    subPick = onPick; el.hidden = false; el.innerHTML = items.map(x => `<button class="tab" data-k="${esc(x[0])}" aria-pressed="${x[0] === active}">${esc(x[1])}</button>`).join('');
    const on = el.querySelector('[aria-pressed="true"]'); el.scrollLeft = on ? Math.max(0, on.offsetLeft - el.clientWidth / 2 + on.offsetWidth / 2) : 0; edges(el);
  }
  $('tabs').addEventListener('click', e => { const b = e.target.closest('.tab'); if (b) { go(b.dataset.s); window.scrollTo(0, 0); } });
  $('subnav').addEventListener('click', e => { const b = e.target.closest('.tab'); if (b && subPick) { subPick(b.dataset.k); window.scrollTo(0, 0); } });
  // the bar's breadcrumb: the section, then the page
  function crumb(sec, page) { $('crumb').innerHTML = esc(sec) + (page ? ` <i>/</i> <b>${esc(page)}</b>` : ''); }
  /* History. Every page change is one entry, so Back returns to the page before and to the place on it.
     The first page shown, and a page reached with Back or Forward, take over the entry they arrive on instead of adding one. */
  let lastHash = '', takeOver = true, sy = 0, sh = 0, restoring = false, saveT = 0;
  try { history.scrollRestoration = 'manual'; } catch (e) { }
  function setHash(h) {
    if (h === lastHash) { takeOver = false; frozen = false; return; }
    try { if (takeOver || !lastHash) history.replaceState(history.state, '', '#' + h); else { history.replaceState(Object.assign({}, history.state, { y: sy, h: sh }), ''); history.pushState(null, '', '#' + h); } } catch (e) { location.hash = h; }
    takeOver = false; frozen = false; lastHash = h; try { localStorage.setItem('champcalc', h); } catch (e) { }
  }
  // Each entry remembers how far down its page the reader was, and how tall the page was then (kept up to date as they scroll).
  function keep() { if (frozen || restoring || !lastHash) return; try { history.replaceState(Object.assign({}, history.state, { y: sy, h: sh }), ''); } catch (e) { } }
  // Back at a page: once it has grown back to the height it had, return to the same place. A touch or a wheel cancels it. No saved place: the top.
  function restore(st) {
    const y = st && st.y, h = st && st.h; if (!y) { restoring = false; window.scrollTo(0, 0); return; }
    restoring = true; let n = 0; const done = () => { clearInterval(t); restoring = false; }, t = setInterval(() => { const H = document.documentElement.scrollHeight, max = H - window.innerHeight; if ((h ? H >= h - 24 : max >= y - 4) || ++n > 45) { window.scrollTo(0, Math.min(y, Math.max(0, max))); done(); } }, 60);
    window.addEventListener('wheel', done, { once: true, passive: true }); window.addEventListener('touchstart', done, { once: true, passive: true });
  }
  function go(s, teamId, animate, extra) {
    if (flying) flying(); frozen = true; setTimeout(() => { frozen = false; }, 4000);   // the place on the page being left is kept until the new page takes its history entry
    if (s === 'verse' && INDEX.verse) { slug = 'verse'; drawTabs(); if (!cache.verse) view.innerHTML = '<p class="loading">Loading NFL Verse…</p>'; return Promise.all([load('verse'), INDEX.nfl ? load('nfl').catch(() => null) : null]).then(() => { window.Verse.init(teamId, extra); }).catch(fail); }
    if (s === 'nfl' && INDEX.nfl) { slug = 'nfl'; drawTabs(); if (!cache.nfl) view.innerHTML = '<p class="loading">Loading NFL…</p>'; return load('nfl').then(j => { N = j; nflInit(teamId, animate); }).catch(fail); }
    if (s === 'glossary') { slug = 'glossary'; drawTabs(); return Promise.resolve(drawGloss(teamId)); }
    if (s === 'cfp') { slug = 'cfp'; drawTabs(); setHash('cfp'); crumb('College', 'Playoff odds'); view.innerHTML = '<p class="loading">Loading playoff odds…</p>'; return load('cfp').then(j => { CFP = j; drawCFP(); }).catch(fail); }
    const meta = INDEX.confs.find(c => c.slug === s) || INDEX.confs[0];
    slug = meta.slug; drawTabs();
    if (!cache[slug]) view.innerHTML = '<p class="loading">Loading ' + meta.name + '…</p>';
    return load(slug).then(j => {
      D = j; E = Engine.make({ slug: D.slug, n: D.teams.length, played: D.played, rem: D.rem.map(r => [r[0], r[1]]), pools: D.pools, spots: D.spots, ab: D.teams.map(t => t.ab), rate: D.rate, rank: D.rank, nc: D.nc });
      let i = D.teams.findIndex(t => t.id === String(teamId)); if (i < 0) i = D.teams.findIndex(t => t.id === meta.best); if (i < 0) i = 0;
      shell(); select(i, animate);
    }).catch(fail);
  }
  const fail = e => { frozen = false; view.innerHTML = '<div class="empty">This page did not load (' + esc(e && e.message) + '). Check the connection and try again in a minute.</div>'; };

  /* conference page */
  const NOW = i => D.teams[i], left = i => D.rem.map((g, k) => ({ k, g })).filter(x => x.g[0] === i || x.g[1] === i);
  const dead = i => D.stats[i].dead, name = i => D.teams[i].loc;
  const total = i => D.teams[i].w + D.teams[i].l + left(i).length;
  const recOf = (i, w) => w + '-' + (total(i) - w);
  const poolOf = i => D.pools.findIndex(p => p.includes(i));
  const goal = () => 'the ' + D.name + ' title game';
  function shell() {
    view.innerHTML = `<nav class="picker" id="picker" aria-label="Pick a school"></nav><header class="top" id="top"></header>
    <section id="s-paths"><h2>Five most likely paths <small>Ranked by ESPN FPI win probabilities</small></h2><div class="paths" id="paths"></div></section>
    <section id="s-tree"><h2>The path tree <small>Tap a node to open its branches</small></h2>
      <div class="legend"><span class="t-ok"><i class="dot"></i>Viable path</span><span class="t-warn"><i class="dot"></i>Requires tiebreaker</span><span class="t-bad"><i class="dot"></i>Eliminated</span>
      <span><span data-tip="${D.exact ? 'One combination is one full set of winners for every remaining conference game. Counts treat each game as a coin flip. Model chance weights each game by FPI.' : 'This conference has too many games left to list every combination, so counts come from ' + fmt(D.total) + ' coin-flip simulations. Model chance weights each game by FPI.'}" tabindex="0">${D.exact ? 'Combinations' : 'Simulations'} vs model chance</span></span></div>
      <div class="toolbar"><button class="btn" id="expand">Expand all</button><button class="btn" id="collapse">Collapse all</button></div><div id="tree"></div></section>
    <section><h2>Scenario builder <small>Pick winners and the tiebreaker runs live</small></h2>
      <div class="toolbar"><button class="btn" id="winout">Selected school wins out</button><button class="btn" id="chalk">Pick all favorites</button><button class="btn" id="reset">Clear all</button></div>
      <div class="builder"><div class="games" id="games"></div><div class="verdict" id="verdict" aria-live="polite"></div></div></section>
    <section id="s-guide"><h2>Rooting guide <small id="guide-sub"></small></h2>
      <div class="legend"><span class="t-ok"><i class="dot"></i>Title-game chance if the listed team wins</span><span class="t-bad"><i class="dot"></i>If it loses</span></div><div class="guide" id="guide"></div></section>
    <section><h2>${D.name} standings <small>Tap a row to switch schools</small></h2><div class="tbl"><table id="table"></table></div></section>
    <section><details><summary>How the ${D.name} breaks ties</summary>${rulesHTML()}</details></section>
    <section><div class="note" id="note"></div></section>`;
    $('picker').addEventListener('click', e => { const b = e.target.closest('.chip'); if (b) select(+b.dataset.t, true); });
    $('table').addEventListener('click', e => { const r = e.target.closest('tr.row'); if (r) select(+r.dataset.t, true); });
    $('table').addEventListener('keydown', e => { if (e.key === 'Enter') { const r = e.target.closest('tr.row'); if (r) select(+r.dataset.t, true); } });
    $('expand').onclick = () => setAll(true);
    $('collapse').onclick = () => { setAll(false); const b = document.querySelector('#tree button'); if (b) b.click(); };
    $('games').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const i = +b.dataset.g, s = +b.dataset.s; picks[i] = picks[i] === s ? null : s; drawGames(); evaluate(); });
    $('reset').onclick = () => { picks.fill(null); drawGames(); evaluate(); };
    $('winout').onclick = () => { winOut(); drawGames(); evaluate(); };
    $('chalk').onclick = () => { D.rem.forEach((g, i) => { picks[i] = g[3] >= 0.5 ? 1 : 0; }); drawGames(); evaluate(); };
    picks = D.rem.map(() => null);
  }
  function rulesHTML() {
    const r = E.rules, L = Engine.LABEL, long = { H2H: 'Head-to-head among the tied teams', H2H_B12: 'Head-to-head: record among the tied teams, or a team that beat all the others', H2H_WIN: 'Head-to-head: record among the tied teams, or a team that beat all the others', H2H_RR: 'Head-to-head, only if every tied team played every other', H2H_PCT: 'Winning percentage in games among the tied teams',
      COMMON: 'Record against common conference opponents', WALK: 'Record against the highest-placed common opponent, then on down the standings', SOS: "Combined conference winning percentage of each team's conference opponents", WINS: 'Total regular-season wins',
      CFP: 'Highest CFP committee ranking', RATING: r.rating, DIVPCT: 'Record inside the division', DIVWALK: 'Record against the next-highest finishers in the division', NONDIV: 'Record against common opponents from the other division' };
    const est = { CFP: ' <i style="color:var(--warn);font-style:normal">Estimated with the current CFP ranking.</i>', RATING: ' <i style="color:var(--warn);font-style:normal">Not public, so estimated with ESPN FPI.</i>', WINS: ' <i style="color:var(--warn);font-style:normal">Unplayed non-conference games are given to the favorite.</i>' };
    const ol = a => '<ol>' + a.map(x => `<li><b>${long[x] || L[x]}.</b>${est[x] || ''}</li>`).join('') + `<li><b>${r.stop ? r.stop.charAt(0).toUpperCase() + r.stop.slice(1) + ', then a draw' : 'Coin toss or draw'}.</b></li></ol>`;
    const same = r.two.join() === r.multi.join();
    return (same ? ol(r.two) : `<p style="margin:0 0 4px;color:var(--muted);font-size:14px">Two teams tied:</p>${ol(r.two)}<p style="margin:0 0 4px;color:var(--muted);font-size:14px">Three or more tied:</p>${ol(r.multi)}`) +
      `<p style="margin:0 0 14px;color:var(--muted);font-size:14px">${r.note} ${r.mode === 'elim' ? 'When a step lifts one team clear, that team is in and the others start over. ' : ''}Source: ${r.src}. The league office has the final say.</p>`;
  }
  const estMode = () => D.und === 'est';
  const odds = i => { const s = D.stats[i]; return s.dead ? 'OUT' : (s.p === 0 && (s.rare || s.c || s.mc) ? '<0.01%' : pc(s.p)); };
  function drawPicker() {
    const order = D.teams.map((_, i) => i).sort((a, b) => D.stats[b].p - D.stats[a].p || D.teams[b].w - D.teams[a].w);
    $('picker').innerHTML = order.map(i => `<button type="button" class="chip${dead(i) ? ' dead' : ''}" data-t="${i}" aria-pressed="${i === cur}" style="--sz:38px" title="${name(i)}">${logo(D.teams[i])}<span>${D.teams[i].ab}</span><small class="num">${odds(i)}</small></button>`).join('');
    $('table').innerHTML = `<tr><th>Team</th><th>Conf</th><th>Overall</th><th class="r">FPI</th><th>Left</th><th class="r">Title game, model</th><th class="r">${D.exact ? 'Combinations' : 'Sim share'}</th></tr>` +
      order.map(i => { const t = D.teams[i], s = D.stats[i]; return `<tr class="row${i === cur ? ' sel' : ''}" data-t="${i}" tabindex="0"><td class="tm">${logo(t)}${t.loc}${t.rk ? ' <span style="color:var(--muted);font-weight:400">#' + t.rk + '</span>' : ''}</td><td class="num">${t.w}-${t.l}</td><td class="num">${t.ow}-${t.ol}</td><td class="r num">${t.fpi.toFixed(1)}</td>
      <td>${left(i).map(x => (x.g[0] === i ? 'at ' + D.teams[x.g[1]].ab : 'vs ' + D.teams[x.g[0]].ab)).join(', ') || 'Done'}</td><td class="r num">${s.dead ? '<span style="color:var(--bad)">Eliminated</span>' : odds(i)}</td><td class="r num">${D.exact ? fmt(s.c) : pc(s.c / D.total)}</td></tr>`; }).join('');
  }
  function quote(i) { return D.slug === 'sec' ? `In the SEC it just means more, it didn't mean enough to ${name(i)} this year.` : `The ${D.name} title game goes on without ${name(i)} this year.`; }
  function drawTop(i) {
    const t = D.teams[i], d = D.stats[i], L = left(i), mx = t.w + L.length, R = d.rec, gone = dead(i);
    const live = Object.keys(R).map(Number).filter(w => R[w].i || R[w].m).sort((a, b) => b - a), top = R[mx];
    let badge = 'Eliminated';
    if (!gone) badge = !L.length ? (d.p > 0.5 ? 'Clinched' : 'Waiting on tiebreakers') : (top && top.i === top.t ? 'Wins out and it is in' : (live.length <= 1 || (R[live[1]].i / R[live[1]].t < 0.02) ? 'Win Out Required' : 'Needs help'));
    const tiles = gone ? '' : `<div class="tiles">
      <div class="tile"><b class="num">${odds(i)}</b><span>model chance to reach ${goal()}, from ESPN FPI win probabilities</span></div>
      <div class="tile"><b class="num">${pc(d.c / D.total)}</b><span>of all ${unit()} put ${t.loc} in${D.exact ? ' (' + fmt(d.c) + ' of ' + fmt(D.total) + ')' : ''}</span></div>
      <div class="tile"><b class="num">${top ? pc(top.i / top.t) : 'n/a'}</b><span>of ${unit()} work if ${t.loc} wins out to finish ${recOf(i, mx)}</span></div></div>`;
    $('top').innerHTML = `<div class="hero"><div class="herologo" id="herologo">${logo(t)}${gone ? '<div class="stamp">Eliminated</div>' : ''}</div>
      <div><div class="eyebrow">${D.name} · results through ${INDEX.through || 'this week'} · ${INDEX.season}</div>
      <h1>${t.loc} ${t.nick} <span>${D.name} Championship</span> Paths</h1></div></div>
      ${gone ? `<p class="quote">${quote(i)}</p><p class="lede">${t.loc} is ${t.w}-${t.l} in the ${D.name} and can finish no better than ${recOf(i, mx)}. ${D.exact ? 'None of the ' + fmt(D.total) + ' ways the remaining conference games can finish puts it in ' + goal() + '.' : 'No path turned up in ' + fmt(D.total) + ' simulations or in a targeted search of its best cases.'}</p>`
        : `<p class="lede">${t.loc} is ${t.w}-${t.l} in the ${D.name} (${t.ow}-${t.ol} overall) with ${L.length} conference game${L.length === 1 ? '' : 's'} left. ${D.exact ? 'Every one of the ' + fmt(D.total) + ' ways the last ' + D.rem.length + ' conference games can finish was run through the tiebreaker.' : 'With ' + D.rem.length + ' conference games left there are too many combinations to list, so these numbers come from ' + fmt(D.total) + ' simulations.'}</p>`}
      <p style="margin:14px 0 0"><span class="badge"><i></i>${badge}</span></p>
      <div class="wins">${L.map(x => `<div><small>${x.g[2]} · ${x.g[1] === i ? 'Home' : 'Away'}</small>${x.g[1] === i ? 'vs ' + name(x.g[0]) : 'at ' + name(x.g[1])} <span style="color:var(--muted)" class="num">· ${pc(x.g[1] === i ? x.g[3] : 1 - x.g[3])}</span></div>`).join('')}</div>
      ${tiles}<div class="yard" aria-hidden="true"></div>`;
    const head = gone ? 'Eliminated' : d.p >= 0.5 ? 'Favorite to get there' : d.p >= 0.1 ? 'Live contender' : d.p >= 0.01 ? 'Long shot, mathematically open' : 'Extremely low probability but mathematically open';
    $('note').innerHTML = `<h3>${head}</h3><p>${gone ? `No ${D.exact ? 'combination of results' : 'simulated season'} gets ${t.loc} to ${goal()}.` :
      `${t.loc} reaches ${goal()} in ${D.exact ? fmt(d.c) + ' of ' + fmt(D.total) + ' remaining combinations (' + pc(d.c / D.total) + ')' : pc(d.c / D.total) + ' of coin-flip simulations'}${d.mc ? (estMode() ? `. In ${pc(d.mc / Math.max(1, d.c))} of those, the deciding step is a rating or ranking that ChampCalc can only estimate` : `, plus ${D.exact ? fmt(d.mc) : pc(d.mc / D.total)} that would come down to ${E.rules.stop}`) : ''}. Weighted by FPI win probabilities, that is a ${odds(i)} chance, which is the better estimate of real odds.`}</p>`;
  }
  function drawPaths(i) {
    const d = D.stats[i], div = D.spots === 1 ? D.divNames[poolOf(i)] : null;
    if (!D.rem.length) { E.apply(new Uint8Array(0)); const r = E.title(), inn = r.sel.includes(i);
      $('paths').innerHTML = `<div class="empty" style="border-color:var(--${inn ? 'ok' : 'line'});color:var(--cream)">The ${D.name} regular season is complete, so there are no paths left to rank. ${r.und.length ? 'One spot is still waiting on a later tiebreaker.' : 'Title game: ' + r.sel.map(name).join(' vs ') + '.'}${inn ? ' ' + name(i) + ' is in.' : ''}</div>`; return; }
    $('paths').innerHTML = d.paths.length ? d.paths.map((p, k) => {
      const rec = recOf(i, p.w), ab = p.above.map(name), ti = p.tied.map(name), n = ti.length + 1; let h, sub;
      if (div) { if (!ti.length) { h = `Finish ${rec}, win the ${div} outright`; sub = 'No tiebreaker needed.'; } else { h = `Finish ${rec}, win a ${n}-way tiebreak for the ${div}`; sub = `Tied at the top of the division with ${list(ti)}.`; } }
      else if (!ab.length && !ti.length) { h = `Finish ${rec}, alone in first`; sub = 'No tiebreaker. The top seed.'; }
      else if (!ab.length && ti.length === 1) { h = `Finish ${rec}, tied for first with ${ti[0]}`; sub = 'Both teams go. The tiebreaker only sets the seeding.'; }
      else if (!ab.length) { h = `Finish ${rec}, survive a ${n}-way tie for first`; sub = `Tied with ${list(ti)}. Top two of the group advance.`; }
      else if (!ti.length) { h = `Finish ${rec}, second outright behind ${ab[0]}`; sub = 'No tiebreaker needed.'; }
      else { h = `Finish ${rec} behind ${ab[0]}, win a ${n}-way tiebreak for second`; sub = `Tied with ${list(ti)}. One spot for the group.`; }
      const line = x => { const g = D.rem[x[0]], w = x[1] ? g[1] : g[0], l = x[1] ? g[0] : g[1]; return { x, g, w, l, mine: w === i || l === i }; };
      const all = p.g.map(line), must = all.filter(o => o.x[2] === 1), rest = all.filter(o => o.x[2] !== 1).sort((a, b2) => b2.x[2] - a.x[2]);
      const chip = o => `<span${o.mine ? ' style="border-color:var(--brand-hi)"' : ''}>${name(o.w)} over ${name(o.l)} <i class="num">${o.g[2]} · ${pc(o.x[1] ? o.g[3] : 1 - o.g[3])}</i></span>`;
      const pk = new Uint8Array(D.rem.length); p.g.forEach(x => { pk[x[0]] = x[1]; }); E.apply(pk);
      const ord = D.teams.map((_, t) => t).sort((a, b2) => E.pct[b2] - E.pct[a]).slice(0, 6); if (!ord.includes(i)) ord.push(i);
      const stand = ord.map(t => `<span${t === i ? ' style="border-color:var(--brand-hi)"' : ''}>${D.teams[t].ab} <i class="num">${E.W[t]}-${E.G[t] - E.W[t]}</i></span>`).join('');
      const losers = {}; all.forEach(o => { if (o.l !== i && (p.above.includes(o.l) || p.tied.includes(o.l) || D.stats[o.l].p > 0.002)) (losers[o.l] = losers[o.l] || []).push(o); });
      const lose = Object.keys(losers).map(Number).filter(t => t !== i).sort((a, b2) => D.stats[b2].p - D.stats[a].p).map(t => `<li><b>${name(t)}</b> loses to ${list(losers[t].map(o => name(o.w) + (o.x[2] === 1 ? '' : ' (' + pc(o.x[2]) + ' of versions)')))}</li>`).join('');
      return `<article class="path"><div class="rk num">${k + 1}</div><div><h3>${h}</h3><p>${sub}</p>
        <div class="pr"><span><b class="num">${pc(p.prob)}</b> model chance</span><span><b class="num">${pc(p.prob / d.p)}</b> of ${name(i)}'s title-game chance</span></div>
        ${must.length ? `<p style="margin-top:10px;color:var(--cream)">Has to happen in every ${D.exact ? '' : 'simulated '}version (${must.length}):</p><div class="must">${must.map(chip).join('')}</div>` : '<p style="margin-top:10px">No single game is mandatory. Several different result sets produce these final standings.</p>'}
        ${lose ? `<p style="margin-top:10px;color:var(--cream)">Which contenders lose, in the most likely version:</p><ul class="lose">${lose}</ul>` : ''}
        ${rest.length ? `<details class="more"><summary>Most likely version: all ${all.length} results</summary><p>The single likeliest set of results that produces this path. The percentage is how often that result appears across every version of the path, so anything near 50% does not matter to it.</p><div class="must">${rest.map(o => `<span${o.mine ? ' style="border-color:var(--brand-hi)"' : ''}>${name(o.w)} over ${name(o.l)} <i class="num">${o.g[2]} · in ${pc(o.x[2])}</i></span>`).join('')}</div><p style="margin-top:10px">Final standings in that version:</p><div class="must">${stand}</div></details>` : `<p style="margin-top:10px">Final standings:</p><div class="must">${stand}</div>`}</div></article>`;
    }).join('') : '<div class="empty">No path showed up in the model-weighted runs. Any remaining route is too unlikely to rank.</div>';
  }

  /* tree */
  let uid = 0;
  function renderNode(n) {
    const id = 'n' + (++uid), has = !!(n.detail || (n.kids && n.kids.length)), el = document.createElement('div');
    el.className = 'node t-' + n.tone + (has ? '' : ' leaf');
    el.innerHTML = `<button type="button" ${has ? `aria-expanded="${!!n.open}" aria-controls="${id}"` : 'aria-disabled="true"'}><span class="mark" aria-hidden="true">${n.mark}</span>
      <span><span class="nt">${n.title}</span>${n.pill ? `<span class="pill">${n.pill}</span>` : ''}<span class="ns">${n.sub || ''}</span>${n.meter || ''}</span>${has ? '<span class="chev" aria-hidden="true">▶</span>' : '<span></span>'}</button>`;
    if (has) {
      const fold = document.createElement('div'); fold.className = 'fold' + (n.open ? ' open' : ''); fold.id = id;
      const inner = document.createElement('div'), kids = document.createElement('div'); kids.className = 'kids';
      if (n.detail) { const dd = document.createElement('div'); dd.className = 'detail'; dd.innerHTML = n.detail; kids.appendChild(dd); }
      (n.kids || []).forEach(k => kids.appendChild(renderNode(k)));
      inner.appendChild(kids); fold.appendChild(inner); el.appendChild(fold);
      el.firstElementChild.addEventListener('click', e => { const b = e.currentTarget, o = b.getAttribute('aria-expanded') !== 'true'; b.setAttribute('aria-expanded', o); fold.classList.toggle('open', o); });
    }
    return el;
  }
  const setAll = o => document.querySelectorAll('#tree button[aria-expanded]').forEach(b => { b.setAttribute('aria-expanded', o); $(b.getAttribute('aria-controls')).classList.toggle('open', o); });
  function sizeRows(B, tone) { const ks = Object.keys(B.s).map(Number).sort((a, b) => a - b); return `<div class="rows t-${tone}">` + ks.map(k => `<div><span>${k === 1 ? 'Alone at this record' : k + ' teams tied'}</span><em><b style="width:${100 * B.s[k][0] / B.s[k][1]}%"></b></em><span class="num">${fmt(B.s[k][0])} / ${fmt(B.s[k][1])}</span></div>`).join('') + '</div>'; }
  function branch(B, k, rec, i) {
    if (!B) return null; const nm = name(i), S = D.spots, where = S === 1 ? ' in the division' : '';
    if (k >= S) return { tone: 'bad', mark: '✕', title: `${S === 1 ? '1+' : '2+'} teams better than ${rec}${where}`, pill: 'Eliminated', sub: `${S === 1 ? 'A better record takes the division.' : 'Two teams ahead fill both spots.'} ${fmt(B.t)} ${unit()}, zero for ${nm}. No further paths.` };
    const tone = B.i === 0 ? (B.m ? 'warn' : 'bad') : (B.i === B.t ? 'ok' : 'warn');
    return { tone, mark: k ? 'B' : 'A', title: (k ? 'Branch B · Exactly 1 team' : 'Branch A · 0 teams') + ` better than ${rec}${where}`, pill: tone === 'ok' ? 'Viable' : tone === 'bad' ? 'Eliminated' : 'Tiebreaker',
      sub: k ? `One team is locked in as the top seed. ${nm} needs to be the best of the teams at ${rec}.` : (S === 1 ? `${rec} is the best record in the division. ${nm} needs to win any tie at the top.` : `${rec} is the best record in the league. ${nm} needs to rank in the top two of the teams at ${rec}.`),
      meter: meter(B.i, B.t, 'model ' + pc(B.ip)), detail: `<p>Results by how many teams finish ${rec}, counting ${nm}${B.m ? (estMode() ? `. ${fmt(B.m)} of the winning ones rest on an estimated rating step` : `. ${fmt(B.m)} more go to ${E.rules.stop}`) : ''}:</p>` + sizeRows(B, tone) };
  }
  function drawTree(i) {
    const d = D.stats[i], R = d.rec, L = left(i), t = D.teams[i], mx = t.w + L.length, nm = t.loc;
    const ws = Object.keys(R).map(Number).sort((a, b) => b - a), live = ws.filter(w => R[w].i || R[w].m), deadW = ws.filter(w => !(R[w].i || R[w].m));
    const kids = live.map((w, ix) => { const r = R[w], rec = recOf(i, w), got = w - t.w, tone = r.i === r.t ? 'ok' : 'warn';
      const br = [];
      if (D.spots === 1) { const b0 = branch(r.b[0], 0, rec, i), tt = (r.b[1] ? r.b[1].t : 0) + (r.b[2] ? r.b[2].t : 0); if (b0) br.push(b0); if (tt) br.push(branch({ t: tt }, 1, rec, i)); }
      else for (let k = 0; k < 3; k++) { const b = branch(r.b[k], k, rec, i); if (b) br.push(b); }
      return { tone, mark: String(w), open: ix === 0, title: `Finish ${rec}` + (!L.length ? '' : w === mx ? ' · win out' : ` · go ${got}-${L.length - got}`), pill: tone === 'ok' ? 'Viable' : 'Needs help',
        sub: `Model chance of this record: ${pc(r.tp)}. ${nm} is in for ${pc(r.i / r.t)} of the ${unit()} at ${rec}.`, meter: meter(r.i, r.t, 'model ' + pc(r.ip)),
        kids: [{ tone: 'info', mark: '?', open: ix === 0, title: `How many teams finish better than ${rec}?`, sub: D.spots === 1 ? 'Zero keeps the path open. Any team ahead in the division closes it.' : 'Zero or one keeps the path open. Two or more closes it.', kids: br }] }; });
    if (deadW.length) kids.push({ tone: 'bad', mark: '✕', title: `Finish ${recOf(i, deadW[0])} or worse`, pill: 'Eliminated', sub: `No ${D.exact ? 'combination' : 'simulation'} at ${deadW.map(w => recOf(i, w)).join(', ')} reaches the title game.` });
    const top = R[mx], must = live.length === 1 && L.length;
    const root = { tone: top && top.i === top.t ? 'ok' : 'warn', mark: '★', open: true, title: must ? `${nm} must finish ${recOf(i, mx)}` : `${nm} can get in at ${live.map(w => recOf(i, w)).join(', ')}`, pill: must ? 'Win Out Required' : '',
      sub: `Now ${t.w}-${t.l}. Left: ${L.map(x => x.g[1] === i ? 'vs ' + name(x.g[0]) : 'at ' + name(x.g[1])).join(', ') || 'nothing'}.`, meter: meter(d.c, D.total, 'model ' + pc(d.p)), kids };
    const el = $('tree'); el.innerHTML = ''; el.appendChild(renderNode(root));
  }
  function drawGuide(i) {
    const d = D.stats[i];
    const rows = D.rem.map((g, k) => { const a = d.lev[k][0], h = d.lev[k][1], hw = h >= a; return { lab: `${name(hw ? g[1] : g[0])} over ${name(hw ? g[0] : g[1])}`, date: g[2], hi: Math.max(a, h), lo: Math.min(a, h) }; }).sort((x, y) => (y.hi - y.lo) - (x.hi - x.lo)).slice(0, 10), mx = Math.max.apply(null, rows.map(r => r.hi).concat([1e-9]));
    $('guide-sub').textContent = `${name(i)}'s model chance by result, biggest swings first`;
    $('guide').innerHTML = rows.map(r => `<div><span>${r.lab} <span style="color:var(--muted);font-size:12.5px">· ${r.date}</span></span><span class="bar" title="${pc(r.hi)} if it happens, ${pc(r.lo)} if not"><b style="width:${r.hi / mx * 100}%"></b><i style="left:${r.lo / mx * 100}%"></i><span class="num">${pc(r.hi)} / ${pc(r.lo)}</span></span></div>`).join('');
  }

  /* builder */
  let picks = [], job = 0;
  function winOut() { picks.fill(null); left(cur).forEach(x => { picks[x.k] = x.g[1] === cur ? 1 : 0; }); }
  function drawGames() {
    const mine = left(cur).map(x => x.k), order = mine.concat(D.rem.map((g, k) => k).filter(k => !mine.includes(k)));
    $('games').innerHTML = order.length ? order.map((k, n) => { const g = D.rem[k], h = g[3];
      return (n === 0 && mine.length ? `<div class="grp">${name(cur)}</div>` : '') + (n === mine.length ? `<div class="grp">Rest of the ${D.name}</div>` : '') +
        `<div class="game"><button type="button" data-g="${k}" data-s="0" aria-pressed="${picks[k] === 0}">${name(g[0])}<small class="num">${pc(1 - h)}</small></button><span class="at">at</span><button type="button" data-g="${k}" data-s="1" aria-pressed="${picks[k] === 1}">${name(g[1])}<small class="num">${pc(h)}</small></button><span class="dt">${g[2]}</span></div>`; }).join('') : '<div class="empty">The conference regular season is complete.</div>';
  }
  function evaluate() {
    const my = ++job, t = cur, nm = name(t), V = $('verdict'), R = D.rem.length, und = []; picks.forEach((p, k) => { if (p === null) und.push(k); });
    const stat = r => r.sel.includes(t) ? 1 : (r.und.some(u => u.group.includes(t)) ? 2 : 0), tone = c => V.style.setProperty('--tone', `var(--${c})`);
    const p = new Uint8Array(R); picks.forEach((v, k) => { p[k] = v || 0; });
    if (!und.length) {
      const log = []; E.apply(p); const r = E.title(log), st = stat(r), order = D.teams.map((_, k) => k).sort((a, b) => E.pct[b] - E.pct[a]).slice(0, 8); if (!order.includes(t)) order.push(t);
      tone(['bad', 'ok', 'warn'][st]);
      V.innerHTML = `<h3>${[nm + ' is out', nm + ' is in', 'Down to ' + (E.rules.stop || 'a draw')][st]}</h3><p>${r.und.length ? 'A spot is still undecided after the steps ChampCalc can compute.' : 'Title game: ' + r.sel.map(name).join(' vs ')}${r.est.length ? '. ' + list(r.est.map(name)) + ' got in on an estimated rating step' : ''}</p>
        ${log.length ? '<ol>' + log.map(l => '<li>' + l + '</li>').join('') + '</ol>' : '<p style="color:var(--muted)">No tiebreaker needed.</p>'}
        <div class="stand">${order.map(x => `<div class="${r.sel.includes(x) ? 'in' : ''} ${x === t ? 'me' : ''}"><span>${name(x)}</span><span class="num">${E.W[x]}-${E.G[x] - E.W[x]}</span></div>`).join('')}</div>`;
      return;
    }
    const show = (inn, mar, tot, pw, sampled) => { tone(pw > 0 ? (inn === tot ? 'ok' : 'warn') : (mar ? 'warn' : 'bad'));
      V.innerHTML = `<h3>${pw > 0 ? pc(pw) + ' model chance' : (mar ? 'Only through ' + (E.rules.stop || 'a draw') : nm + ' is out')}</h3>
        <p class="num">${sampled ? `Estimated from ${fmt(tot)} simulations of the ${und.length} open games.` : `${nm} reaches the title game in <b>${fmt(inn)}</b> of ${fmt(tot)} combinations of the ${und.length} open games${mar ? (estMode() ? `, ${fmt(mar)} of them through an estimated rating step` : `, with ${fmt(mar)} more decided by ${E.rules.stop}`) : ''}.`}</p>
        <p style="color:var(--muted)">Percentages under each team are FPI win chances. Tap a selected team again to reopen that game.</p>`; };
    if (und.length === R) { const d = D.stats[t]; return show(d.c, d.mc, D.total, d.p, !D.exact); }
    const exact = und.length <= 16, tot = exact ? Math.pow(2, und.length) : 40000; let m = 0, inn = 0, mar = 0, pw = 0;
    tone('accent');
    (function step() {
      if (my !== job) return; const end = Math.min(tot, m + 4000);
      for (; m < end; m++) { let w = 1; for (let k = 0; k < und.length; k++) { const g = und[k], h = D.rem[g][3], b = exact ? (m >> k) & 1 : (Math.random() < h ? 1 : 0); p[g] = b; if (exact) w *= b ? h : 1 - h; }
        E.apply(p); const r = E.title(), s = stat(r); if (s === 1) { inn++; pw += exact ? w : 1 / tot; if (r.est.includes(t)) mar++; } else if (s === 2) mar++; }
      if (m < tot) { V.innerHTML = `<h3>Calculating ${Math.round(100 * m / tot)}%</h3><p>${und.length} games open.</p>`; setTimeout(step, 0); return; }
      show(inn, mar, tot, pw, !exact);
    })();
  }

  /* select + animation */
  function select(i, animate) {
    if (flying) flying();
    cur = i; const t = D.teams[i], gone = dead(i); theme(palette(t)); setHash(D.slug + '-' + t.id); crumb(D.name, t.loc); document.title = t.loc + ' · ' + D.name + ' paths · ChampCalc';
    drawPicker(); drawTop(i);
    ['s-paths', 's-tree', 's-guide'].forEach(id => { $(id).hidden = gone; });
    if (!gone) { drawPaths(i); drawTree(i); drawGuide(i); }
    winOut(); drawGames(); evaluate();
    if (animate) celebrate(t, gone, gone ? quote(i) : '');
  }
  function celebrate(t, gone, qtext) {
    if (matchMedia('(prefers-reduced-motion:reduce)').matches || !document.body.animate) return;
    window.scrollTo(0, 0);
    const target = $('herologo'); target.style.visibility = 'hidden';
    const ov = document.createElement('div'); ov.className = 'ov';
    ov.innerHTML = `<div class="ov-bg"></div><div class="ov-logo">${logo(t)}${gone ? '<div class="stamp">Eliminated</div>' : ''}</div>${gone ? `<p class="ov-q">${qtext}</p>` : ''}`;
    document.body.appendChild(ov);
    const L = ov.querySelector('.ov-logo'), bg = ov.querySelector('.ov-bg'), q = ov.querySelector('.ov-q'), st = ov.querySelector('.stamp');
    bg.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, fill: 'both' });
    L.animate([{ transform: 'scale(.12)', opacity: 0 }, { transform: 'scale(1.1)', opacity: 1, offset: .7 }, { transform: 'scale(1)', opacity: 1 }], { duration: 520, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' });
    if (gone) {
      st.animate([{ transform: 'rotate(-34deg) scale(3.6)', opacity: 0 }, { transform: 'rotate(-14deg) scale(.94)', opacity: 1, offset: .85 }, { transform: 'rotate(-14deg) scale(1)', opacity: 1 }], { duration: 300, delay: 420, easing: 'cubic-bezier(.7,0,.9,.5)', fill: 'both' });
      setTimeout(() => { if (ov.isConnected) ov.animate([{ transform: 'translate(0,0)' }, { transform: 'translate(-7px,5px)' }, { transform: 'translate(6px,-4px)' }, { transform: 'translate(-3px,2px)' }, { transform: 'translate(0,0)' }], { duration: 240 }); }, 700);
      q.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 900, fill: 'both' });
    }
    let done = false;
    const end = () => { target.style.visibility = ''; ov.remove(); flying = null; };
    const fly = () => {
      if (done) return; done = true; clearTimeout(timer);
      const a = L.getBoundingClientRect(), b = target.getBoundingClientRect(), s = b.width / a.width, dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2);
      bg.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 520, fill: 'forwards' }); if (q) q.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' });
      const an = L.animate([{ transform: 'translate(0,0) scale(1)' }, { transform: `translate(${dx}px,${dy}px) scale(${s})` }], { duration: 620, easing: 'cubic-bezier(.5,0,.2,1)', fill: 'forwards' });
      an.onfinish = end; flying = () => { an.cancel(); end(); };
    };
    const timer = setTimeout(fly, gone ? 3600 : 950);
    ov.addEventListener('click', fly);
    flying = () => { done = true; clearTimeout(timer); end(); };
  }

  /* CFP */
  let openId = null;
  function drawCFP() {
    theme({ brand: '#7a5c14', hi: '#d9b25c', accent: '#ead9a4', on: '#ffffff' }); document.title = 'College Football Playoff odds · ChampCalc';
    const T = CFP.teams, by = {}; T.forEach(t => { by[t.id] = t; });
    const row = c => `<div class="seedrow"><i class="num">${c.seed}</i>${logo(c)}<span>${c.loc}<small>${c.tag}${by[c.id] ? ' · in the field ' + pc(by[c.id].make) : ''}</small></span></div>`;
    const S = CFP.chalk, pair = (bye, hi, lo) => `<div class="slot"><h4>Seed ${bye} awaits</h4>${row(S[bye - 1])}<div class="vs">Quarterfinal vs winner of</div>${row(S[hi - 1])}${row(S[lo - 1])}</div>`;
    const shown = T.filter(t => t.make >= 0.0005 || t.rk);
    view.innerHTML = `<header class="top"><div class="eyebrow">${INDEX.season} season · results through ${INDEX.through || 'this week'} · ${fmt(CFP.n)} simulated seasons</div>
      <h1>College Football Playoff <span>Mathematical Odds</span></h1>
      <p class="lede">Every remaining FBS game and all ten conference title games are simulated, then a model of the selection committee ranks the teams and fills the 12-team bracket. Conference races decide the automatic bids, so each team links back to its conference paths.</p>
      <div class="wins"><div><small>Automatic</small>SEC, Big Ten, Big 12 and ACC champions</div><div><small>Automatic</small>Highest-ranked champion from the other six leagues</div><div><small>Automatic</small>Notre Dame, if ranked in the top 12</div><div><small>At-large</small>Best remaining teams until the field has 12</div></div>
      <div class="yard" aria-hidden="true"></div></header>
      <section><h2>If every favorite wins <small>The bracket the model projects from here</small></h2><div class="bracket">${pair(1, 8, 9)}${pair(4, 5, 12)}${pair(3, 6, 11)}${pair(2, 7, 10)}</div></section>
      <section><h2>Playoff odds <small>Tap a team for its breakdown</small></h2>
      <div id="cdet"></div><div class="tbl"><table id="ctable"><thead><tr><th>Team</th><th>Rec</th><th class="r">Make field</th><th class="r">Bye</th><th class="r">Win conf</th><th class="r">Win title</th></tr></thead><tbody></tbody></table></div></section>
      <section><div class="note"><h3>How to read this</h3><p>Conference title games are real paths, and the conference tabs map every one of them. Everything after that is a judgment call by 13 people, so these are modeled odds, not paths. The committee model scores each team by wins above what a bubble-level team would expect against the same schedule, plus FPI and a penalty per loss${CFP.fit !== null ? `. Ranked teams start exactly where the committee has them in its latest ranking (${CFP.rankName || 'CFP'}), and simulated results move them from there` : ''}.</p></div></section>`;
    const cell = v => `<td class="r num pctcell">${pc(v)}<em><b style="width:${100 * v}%"></b></em></td>`;
    function rows() {
      $('ctable').tBodies[0].innerHTML = shown.map(t => `<tr class="row${t.id === openId ? ' open' : ''}" data-id="${t.id}" tabindex="0"><td class="tm">${logo(t)}${t.loc}${t.rk ? ' <span style="color:var(--muted);font-weight:400">#' + t.rk + '</span>' : ''}</td><td class="num">${t.w}-${t.l}</td>${cell(t.make)}${cell(t.bye)}${cell(t.champ)}${cell(t.title)}</tr>` ).join('');
      const o = shown.find(t => t.id === openId); $('cdet').innerHTML = o ? `<div class="path" style="display:block;margin-bottom:10px"><h3 style="display:flex;gap:10px;align-items:center;margin-bottom:10px">${logo(o)}${o.loc} · ${pc(o.make)} to make the field</h3>${detail(o)}</div>` : '';
    }
    function detail(t) {
      const mx = Math.max.apply(null, t.seed.concat([1e-9])), Ls = Object.keys(t.byL).map(Number).sort((a, b) => a - b).filter(l => t.byL[l][0] / CFP.n >= 0.002);
      return `<div class="cdetail"><div><h4>Seed distribution</h4><div class="hist">${t.seed.map(v => `<div style="height:${100 * v / mx}%" title="${pc(v)}"></div>`).join('')}</div><div class="histx">${t.seed.map((_, i) => `<span>${i + 1}</span>`).join('')}</div>
        <p style="margin:10px 0 0;font-size:14px;color:var(--muted)">Seeds 1 to 4 get a bye. Seeds 5 to 8 host a first-round game.</p></div>
        <div><h4>How ${t.loc} gets in</h4><div class="kv">
        <span>As an automatic qualifier</span><span class="num">${pc(t.auto)}</span><span>As an at-large</span><span class="num">${pc(t.atl)}</span>
        <span>Reach conference title game</span><span class="num">${t.conf === 'ind' ? 'n/a' : pc(t.ccg)}</span>
        <span>If it wins every remaining regular-season game</span><span class="num">${t.wo[0] ? pc(t.wo[1] / t.wo[0]) : 'n/a'}</span>
        ${Ls.map(l => `<span>Finishing with ${l} loss${l === 1 ? '' : 'es'} <i style="font-style:normal;opacity:.7">(${pc(t.byL[l][0] / CFP.n)} of seasons)</i></span><span class="num">${pc(t.byL[l][1] / t.byL[l][0])}</span>`).join('')}
        <span>Reach the final</span><span class="num">${pc(t.fin)}</span></div>
        ${t.conf !== 'ind' ? `<p style="margin:12px 0 0"><button class="btn" data-go="${t.conf}" data-team="${t.id}">Open ${t.loc}'s ${t.confName} paths</button></p>` : ''}</div></div>`;
    }
    rows();
    const tb = $('ctable');
    const act = e => { const g = e.target.closest('[data-go]'); if (g) return go(g.dataset.go, g.dataset.team, true); const r = e.target.closest('tr.row'); if (r) { openId = openId === r.dataset.id ? null : r.dataset.id; rows(); if (openId) $('cdet').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } };
    tb.addEventListener('click', act); $('cdet').addEventListener('click', act); tb.addEventListener('keydown', e => { if (e.key === 'Enter') act(e); });
  }

  /* ---------- NFL ---------- */
  const nName = t => N.teams[t].loc, nFull = t => N.teams[t].loc + ' ' + N.teams[t].nick, nRec = t => { const x = N.teams[t]; return x.w + '-' + x.l + (x.t ? '-' + x.t : ''); };
  const nLeft = t => N.rem.map((g, k) => ({ k, g })).filter(x => x.g[0] === t || x.g[1] === t);
  const nGone = t => N.stats[t].dead, ord = k => k + ['st', 'nd', 'rd', 'th', 'th', 'th', 'th'][k - 1];
  const nOdds = v => v === 0 ? '0%' : pc(v);
  function nflInit(teamId, animate) {
    NE = NFL.make({ n: N.teams.length, div: N.div, cf: N.cf, played: N.played, rem: N.rem.map(r => [r[0], r[1]]), rate: N.rate, ab: N.teams.map(t => t.ab), divName: N.divName, cfName: N.cfName });
    view.innerHTML = `<nav class="tabs sub" id="ndivs" aria-label="Division"></nav><nav id="npicker" aria-label="Pick a team"></nav><section id="ns-div" style="margin-top:18px"></section><header class="top" id="ntop"></header>
    <section id="ns-seed"><h2>Where it lands <small>Share of simulated seasons at each seed</small></h2><div id="nseed"></div></section>
    <section id="ns-paths"><h2>Five most likely paths <small>Ranked by ESPN FPI win probabilities</small></h2><div class="paths" id="npaths"></div></section>
    <section id="ns-tree"><h2>The path tree <small>By final record. Tap a node to open it</small></h2>
      <div class="legend"><span class="t-ok"><i class="dot"></i>In at this record</span><span class="t-warn"><i class="dot"></i>Needs help or a tiebreaker</span><span class="t-bad"><i class="dot"></i>Out</span></div>
      <div class="toolbar"><button class="btn" id="expand">Expand all</button><button class="btn" id="collapse">Collapse all</button></div><div id="tree"></div></section>
    <section><h2>Scenario builder <small>Pick winners and the seeding reruns</small></h2>
      <div class="toolbar"><button class="btn" id="nwinout">Selected team wins out</button><button class="btn" id="nchalk">Pick all favorites</button><button class="btn" id="nreset">Clear all</button></div>
      <div class="builder"><div class="games" id="ngames"></div><div class="verdict" id="nverdict" aria-live="polite"></div></div></section>
    <section id="ns-guide"><h2>Rooting guide <small id="nguide-sub"></small></h2>
      <div class="legend"><span class="t-ok"><i class="dot"></i>Playoff chance if the listed team wins</span><span class="t-bad"><i class="dot"></i>If it loses</span></div><div class="guide" id="nguide"></div></section>
    <section><h2>Playoff picture <small>Seeded as if the season ended today. Tap a row to switch teams</small></h2><div id="ntables"></div></section>
    <section><h2>Division races <small>All eight, in current order</small></h2><div id="ndivall" class="divgrid"></div></section>
    <section><details><summary>How the NFL breaks ties</summary>
      <p style="margin:0 0 4px;color:var(--muted);font-size:14px">Inside a division:</p>
      <ol><li><b>Head-to-head</b> record among the tied clubs.</li><li><b>Division record.</b></li><li><b>Record in common games.</b></li><li><b>Conference record.</b></li><li><b>Strength of victory</b>, the combined record of the teams a club beat.</li><li><b>Strength of schedule</b>, the combined record of every opponent.</li><li><b>Points-based steps</b>: conference and league rankings in points scored and allowed, net points, net touchdowns, then a coin toss.</li></ol>
      <p style="margin:0 0 4px;color:var(--muted);font-size:14px">For wild cards and for seeding division winners:</p>
      <ol><li><b>Division tiebreaker first</b>, so only the best club from each division stays in the tie.</li><li><b>Head-to-head</b>, if the two clubs met. With three or more, only a sweep counts: one club beat all the others, or lost to all of them.</li><li><b>Conference record.</b></li><li><b>Record in common games</b>, minimum of four.</li><li><b>Strength of victory.</b></li><li><b>Strength of schedule.</b></li><li><b>Points-based steps</b>, then a coin toss.</li></ol>
      <p style="margin:0 0 14px;color:var(--muted);font-size:14px">When a step drops some clubs, the rest start over at the top. ChampCalc computes every step through strength of schedule exactly. A simulated game has a winner but no score, so the points-based steps cannot be computed for future games. Ties that reach them (${pc(N.est)} of simulated seasons have at least one) are settled by FPI rating as an estimate.</p></details></section>
    <section><div class="note" id="nnote"></div></section>`;
    $('npicker').addEventListener('click', e => { const b = e.target.closest('.chip'); if (b) nSelect(+b.dataset.t, true); });
    const rowPick = e => { const r = e.target.closest('tr.row'); if (r) { const t = +r.dataset.t; if (ndiv !== null) ndiv = N.div[t]; nSelect(t, true); } };
    $('ntables').addEventListener('click', rowPick); $('ndivall').addEventListener('click', rowPick); $('ns-div').addEventListener('click', rowPick);
    $('ndivs').addEventListener('click', e => { const b = e.target.closest('.tab'); if (!b) return; ndiv = b.dataset.d === '' ? null : +b.dataset.d; nSelect(ndiv === null ? ncur : (N.div[ncur] === ndiv ? ncur : N.curDiv[ndiv][0]), false); });
    $('expand').onclick = () => setAll(true);
    $('collapse').onclick = () => { setAll(false); const b = document.querySelector('#tree button'); if (b) b.click(); };
    $('ngames').addEventListener('click', e => { const b = e.target.closest('button[data-g]'); if (!b) return; const i = +b.dataset.g, s = +b.dataset.s; npicks[i] = npicks[i] === s ? null : s; nDrawGames(); nEval(); });
    $('nreset').onclick = () => { npicks.fill(null); nDrawGames(); nEval(); };
    $('nwinout').onclick = () => { nWinOut(); nDrawGames(); nEval(); };
    $('nchalk').onclick = () => { N.rem.forEach((g, i) => { npicks[i] = g[3] >= 0.5 ? 1 : 0; }); nDrawGames(); nEval(); };
    npicks = N.rem.map(() => null);
    let i = N.teams.findIndex(t => t.id === String(teamId)); if (i < 0) i = N.cur[0][0];
    if (ndiv !== null && N.div[i] !== ndiv) ndiv = N.div[i];
    nSelect(i, animate);
  }
  const seedNow = t => { const o = N.cur[N.cf[t]]; return o.indexOf(t) + 1; };
  function divTable(d, head) {
    const cell = v => `<td class="r num pctcell">${pc(v)}<em><b style="width:${100 * v}%"></b></em></td>`;
    return (head ? `<h3 style="font-size:19px;text-transform:uppercase;margin:0 0 8px;color:var(--accent)">${N.divName[d]}</h3>` : '') + `<div class="tbl"><table style="min-width:${head ? 330 : 520}px"><tr><th>Team</th><th>Rec</th><th>Div</th>${head ? '' : '<th>Conf</th>'}<th class="r">Win division</th><th class="r">Playoffs</th>${head ? '' : '<th class="r">No. 1 seed</th>'}</tr>` +
      N.curDiv[d].map(t => { const x = N.teams[t], s = N.stats[t]; return `<tr class="row${t === ncur ? ' sel' : ''}" data-t="${t}" tabindex="0"><td class="tm">${logo(x)}${head ? x.ab : x.loc}</td><td class="num">${nRec(t)}</td><td class="num">${x.dw}-${x.dl}${x.dt ? '-' + x.dt : ''}</td>${head ? '' : `<td class="num">${x.cw}-${x.cl}${x.ct ? '-' + x.ct : ''}</td>`}${cell(s.divw)}${s.dead ? '<td class="r" style="color:var(--bad)">Out</td>' : cell(s.make)}${head ? '' : cell(s.seed[0])}</tr>`; }).join('') + '</table></div>';
  }
  function nDivPanel() {
    $('ndivs').innerHTML = `<button class="tab" data-d="" aria-pressed="${ndiv === null}">All teams</button>` + N.divName.map((nm, d) => `<button class="tab" data-d="${d}" aria-pressed="${ndiv === d}">${nm}</button>`).join('');
    $('ndivall').innerHTML = N.divName.map((_, d) => `<div>${divTable(d, true)}</div>`).join('');
    const el = $('ns-div'); if (ndiv === null) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false; const d = ndiv, ts = N.curDiv[d], inDiv = N.rem.map((g, k) => ({ k, g })).filter(o => N.div[o.g[0]] === d && N.div[o.g[1]] === d);
    const B = NFL.make({ n: N.teams.length, div: N.div, cf: N.cf, played: N.played, rem: [], rate: N.rate, ab: N.teams.map(t => t.ab), divName: N.divName, cfName: N.cfName }), log = []; B.apply(new Uint8Array(0)); B.seeds(log);
    const why = log.filter(l => l.indexOf(N.divName[d] + ':') === 0), lead = ts[0], fav = ts.slice().sort((a, b) => N.stats[b].divw - N.stats[a].divw)[0];
    el.innerHTML = `<h2>${N.divName[d]} race <small>Current order. Tap a row to open that team</small></h2>${divTable(d, false)}
      <p style="margin:12px 0 0;font-size:14.5px">${nName(lead)} leads at ${nRec(lead)}. ${fav === lead ? 'It is also the favorite to win the division at ' + pc(N.stats[lead].divw) + '.' : nName(fav) + ' is the model favorite to win it at ' + pc(N.stats[fav].divw) + ', ahead of ' + nName(lead) + ' at ' + pc(N.stats[lead].divw) + '.'}${why.length ? ' Ties in the current order: ' + why.map(l => l.replace(N.divName[d] + ': ', '')).join('; ') + '.' : ''}</p>
      ${inDiv.length ? `<p style="margin:12px 0 6px;color:var(--muted);font-size:14px">Division games left (${inDiv.length}):</p><div class="must">${inDiv.map(o => `<span>${nName(o.g[0])} at ${nName(o.g[1])} <i class="num">Wk ${o.g[4]} · ${o.g[2]} · home ${pc(o.g[3])}</i></span>`).join('')}</div>` : '<p style="margin:12px 0 0;color:var(--muted);font-size:14px">No division games left.</p>'}`;
  }
  function nPicker() {
    nDivPanel();
    if (ndiv !== null) { $('npicker').innerHTML = `<div class="picker" style="grid-template-columns:repeat(4,minmax(0,1fr));padding-top:10px">` + N.curDiv[ndiv].map(t => `<button type="button" class="chip${nGone(t) ? ' dead' : ''}" data-t="${t}" aria-pressed="${t === ncur}" style="--sz:44px" title="${nFull(t)}">${logo(N.teams[t])}<span>${N.teams[t].ab}</span><small class="num">${nGone(t) ? 'OUT' : N.stats[t].clinched ? 'IN' : nOdds(N.stats[t].make)}</small></button>`).join('') + '</div>'; }
    else $('npicker').innerHTML = [0, 1].map(c => `<div class="grp" style="margin-top:12px">${N.cfName[c]}</div><div class="picker npick">` + N.cur[c].map(t => `<button type="button" class="chip${nGone(t) ? ' dead' : ''}" data-t="${t}" aria-pressed="${t === ncur}" title="${nFull(t)}">${logo(N.teams[t])}<span>${N.teams[t].ab}</span><small class="num">${nGone(t) ? 'OUT' : N.stats[t].clinched ? 'IN' : nOdds(N.stats[t].make)}</small></button>`).join('') + '</div>').join('');
    const cell = v => `<td class="r num pctcell">${pc(v)}<em><b style="width:${100 * v}%"></b></em></td>`;
    $('ntables').innerHTML = [N.cf[ncur], 1 - N.cf[ncur]].map(c => `<h3 style="font-size:20px;text-transform:uppercase;margin:14px 0 8px;color:var(--accent)">${N.cfName[c]}</h3><div class="tbl"><table><tr><th>Seed</th><th>Team</th><th>Rec</th><th>Div</th><th>Conf</th><th class="r">Playoffs</th><th class="r">Division</th><th class="r">No. 1 seed</th><th class="r">Super Bowl</th></tr>` +
      N.cur[c].map((t, k) => { const x = N.teams[t], s = N.stats[t]; return `<tr class="row${t === ncur ? ' sel' : ''}" data-t="${t}" tabindex="0" ${k === 6 ? 'style="border-bottom:2px solid var(--accent)"' : ''}><td class="num">${k < 7 ? k + 1 : ''}</td><td class="tm">${logo(x)}${x.loc}</td><td class="num">${nRec(t)}</td><td class="num">${x.dw}-${x.dl}${x.dt ? '-' + x.dt : ''}</td><td class="num">${x.cw}-${x.cl}${x.ct ? '-' + x.ct : ''}</td>${s.dead ? '<td class="r" style="color:var(--bad)">Out</td>' : cell(s.make)}${cell(s.divw)}${cell(s.seed[0])}${cell(s.sb)}</tr>`; }).join('') + '</table></div>').join('');
  }
  function nTop(t) {
    const x = N.teams[t], s = N.stats[t], L = nLeft(t), gone = s.dead, sd = seedNow(t);
    const badge = gone ? 'Eliminated' : s.clinched ? 'Clinched a playoff spot' : s.make >= 0.9 ? 'In strong position' : s.make >= 0.4 ? 'On the bubble' : s.make >= 0.05 ? 'Needs help' : 'Long shot';
    $('ntop').innerHTML = `<div class="hero"><div class="herologo" id="herologo">${logo(x)}${gone ? '<div class="stamp">Eliminated</div>' : ''}</div>
      <div><div class="eyebrow">${N.divName[N.div[t]]} · results through ${(INDEX.nfl && INDEX.nfl.through) || 'this week'} · ${fmt(N.n)} simulated seasons</div>
      <h1>${x.loc} ${x.nick} <span>NFL Playoff</span> Paths</h1></div></div>
      ${gone ? `<p class="quote">The playoffs go on without ${x.loc} this year.</p><p class="lede">${x.loc} is ${nRec(t)}. No path to the playoffs turned up in ${fmt(N.n)} simulated seasons or in a targeted search of its best cases.</p>`
        : `<p class="lede">${x.loc} is ${nRec(t)} (${x.dw}-${x.dl} in the division, ${x.cw}-${x.cl} in the ${N.cfName[N.cf[t]]}) with ${L.length} game${L.length === 1 ? '' : 's'} left. If the season ended today it would be ${sd <= 7 ? 'the ' + N.cfName[N.cf[t]] + "'s No. " + sd + ' seed' : 'out, ' + ord(Math.min(7, sd - 7)) + ' team outside the field'}.</p>`}
      <p style="margin:14px 0 0"><span class="badge"><i></i>${badge}</span></p>
      <div class="wins">${L.map(o => `<div><small>Wk ${o.g[4]} · ${o.g[2]} · ${o.g[1] === t ? 'Home' : 'Away'}</small>${o.g[1] === t ? 'vs ' + nName(o.g[0]) : 'at ' + nName(o.g[1])} <span style="color:var(--muted)" class="num">· ${pc(o.g[1] === t ? o.g[3] : 1 - o.g[3])}</span></div>`).join('')}</div>
      ${gone ? '' : `<div class="tiles"><div class="tile"><b class="num">${s.clinched ? '100%' : nOdds(s.make)}</b><span>chance to make the playoffs</span></div>
      <div class="tile"><b class="num">${nOdds(s.divw)}</b><span>chance to win the ${N.divName[N.div[t]]}</span></div>
      <div class="tile"><b class="num">${nOdds(s.seed[0])}</b><span>chance at the No. 1 seed and the only bye</span></div></div>`}<div class="yard" aria-hidden="true"></div>`;
    $('nnote').innerHTML = `<h3>${gone ? 'Eliminated' : s.clinched ? 'Clinched' : s.make >= 0.5 ? 'More likely in than out' : s.make >= 0.05 ? 'Live, but needs help' : 'Extremely low probability but still open'}</h3><p>${gone ? `${x.loc} did not reach the playoffs in any simulated season.` : `${x.loc} makes the playoffs in ${nOdds(s.make)} of ${fmt(N.n)} simulated seasons: ${nOdds(s.divw)} as a division winner and ${nOdds(Math.max(0, s.make - s.divw))} as a wild card. It reaches the Super Bowl in ${nOdds(s.conf)} and wins it in ${nOdds(s.sb)}.`} ${s.clinched ? 'A targeted search of its worst cases found no way out, which is why it is marked as clinched.' : ''} These are sampled odds, so the last decimal moves a little from build to build.</p>`;
  }
  function nSeed(t) {
    const s = N.stats[t], v = s.seed.concat([Math.max(0, 1 - s.make)]), mx = Math.max.apply(null, v.concat([1e-9])), lab = ['1', '2', '3', '4', '5', '6', '7', 'Out'];
    $('nseed').innerHTML = `<div class="hist" style="grid-template-columns:repeat(8,1fr);height:110px">${v.map((x, i) => `<div style="height:${100 * x / mx}%;${i === 7 ? 'background:var(--bad)' : i > 3 ? 'opacity:.6' : ''}" title="${pc(x)}"></div>`).join('')}</div>
      <div class="histx" style="grid-template-columns:repeat(8,1fr);font-size:12px">${v.map((x, i) => `<span><b style="color:var(--cream)">${lab[i]}</b><br>${pc(x)}</span>`).join('')}</div>
      <p style="margin:10px 0 0;font-size:14px;color:var(--muted)">Seeds 1 to 4 are division winners. Seeds 5 to 7 are wild cards. Only the No. 1 seed gets a bye.</p>`;
  }
  function nPaths(t) {
    const s = N.stats[t];
    $('npaths').innerHTML = s.paths.length ? s.paths.map((p, k) => {
      const rec = p.w + '-' + (N.teams[t].w + N.teams[t].l + nLeft(t).length - p.w) + (N.teams[t].t ? '-' + N.teams[t].t : ''), dv = p.seed <= 4;
      const h = `Finish ${rec}, ${dv ? 'win the ' + N.divName[N.div[t]] : 'take a wild card'} as the No. ${p.seed} seed`;
      const line = x => { const g = N.rem[x[0]], w = x[1] ? g[1] : g[0], l = x[1] ? g[0] : g[1]; return { x, g, w, l, mine: w === t || l === t }; }, all = p.g.map(line);
      const chip = o => `<span${o.mine ? ' style="border-color:var(--brand-hi)"' : ''}>${nName(o.w)} over ${nName(o.l)} <i class="num">${o.g[2]} · in ${pc(o.x[2])}</i></span>`;
      const mine = all.filter(o => o.mine), help = all.filter(o => !o.mine);
      return `<article class="path"><div class="rk num">${k + 1}</div><div><h3>${h}</h3><p>${p.seed === 1 ? 'First-round bye and home field.' : dv ? 'Hosts a wild-card game.' : 'Opens on the road.'}</p>
        <div class="pr"><span><b class="num">${pc(p.prob)}</b> of seasons</span><span><b class="num">${pc(p.prob / Math.max(s.make, 1e-9))}</b> of ${nName(t)}'s playoff chance</span></div>
        ${mine.length ? `<p style="margin-top:10px;color:var(--cream)">${nName(t)}'s own results in the usual version:</p><div class="must">${mine.map(chip).join('')}</div>` : ''}
        ${help.length ? `<p style="margin-top:10px;color:var(--cream)">Results elsewhere that show up far more often on this path:</p><div class="must">${help.map(chip).join('')}</div>` : '<p style="margin-top:10px">No outside result stands out. This path mostly comes down to its own games.</p>'}
        <p style="margin-top:8px;font-size:13px">The percentage is how often that result appears among the simulated seasons on this path.</p></div></article>`;
    }).join('') : '<div class="empty">No playoff path showed up in the simulations.</div>';
  }
  function nTree(t) {
    const s = N.stats[t], x = N.teams[t], L = nLeft(t), tot = x.w + x.l + L.length, ws = Object.keys(s.byW).map(Number).sort((a, b) => b - a);
    const kids = ws.filter(w => s.byW[w][0] / N.n >= 0.0005).map((w, ix) => { const b = s.byW[w], inn = b[1] + b[2], share = inn / b[0], rec = w + '-' + (tot - w) + (x.t ? '-' + x.t : ''), tone = share >= 0.995 ? 'ok' : share <= 0.005 ? 'bad' : 'warn', got = w - x.w;
      return { tone, mark: String(w), open: ix === 0, title: `Finish ${rec}` + (L.length ? (got === L.length ? ' · win out' : ` · go ${got}-${L.length - got}`) : ''), pill: tone === 'ok' ? 'In' : tone === 'bad' ? 'Out' : 'Depends',
        sub: `Happens in ${pc(b[0] / N.n)} of seasons. ${nName(t)} makes the playoffs in ${pc(share)} of them.`, meter: `<span class="meter"><em><b style="width:${100 * share}%"></b></em><span class="num">In: ${pc(share)} at this record</span></span>`,
        kids: [{ tone: b[1] ? 'ok' : 'bad', mark: 'D', title: 'Wins the ' + N.divName[N.div[t]], pill: b[1] ? pc(b[1] / b[0]) : 'Never', sub: b[1] ? 'A top-four seed and at least one home game.' : 'This record never took the division in the simulations.' },
          { tone: b[2] ? 'warn' : 'bad', mark: 'W', title: 'Gets a wild card', pill: b[2] ? pc(b[2] / b[0]) : 'Never', sub: b[2] ? 'Seeds 5 to 7, decided by record and then the wild-card tiebreakers.' : 'This record never earned a wild card in the simulations.' },
          { tone: 'bad', mark: '✕', title: 'Misses the playoffs', pill: pc(1 - share), sub: share >= 0.9995 ? 'Did not happen at this record.' : 'Loses out on record or on a tiebreaker.' }] }; });
    const root = { tone: s.dead ? 'bad' : s.make > 0.995 ? 'ok' : 'warn', mark: '★', open: true, title: `${nName(t)} by final record`, sub: `Now ${nRec(t)} with ${L.length} to play.`, meter: `<span class="meter"><em><b style="width:${100 * s.make}%"></b></em><span class="num">Playoffs: ${nOdds(s.make)} · Division: ${nOdds(s.divw)}</span></span>`, kids };
    const el = $('tree'); el.innerHTML = ''; el.appendChild(renderNode(root));
  }
  function nGuide(t) {
    const s = N.stats[t];
    const rows = N.rem.map((g, k) => { const a = s.lev[k][0], h = s.lev[k][1], hw = h >= a; return { lab: `${nName(hw ? g[1] : g[0])} over ${nName(hw ? g[0] : g[1])}`, date: 'Wk ' + g[4], hi: Math.max(a, h), lo: Math.min(a, h) }; }).sort((x, y) => (y.hi - y.lo) - (x.hi - x.lo)).slice(0, 12), mx = Math.max.apply(null, rows.map(r => r.hi).concat([1e-9]));
    $('nguide-sub').textContent = `${nName(t)}'s playoff chance by result, biggest swings first`;
    $('nguide').innerHTML = rows.map(r => `<div><span>${r.lab} <span style="color:var(--muted);font-size:12.5px">· ${r.date}</span></span><span class="bar" title="${pc(r.hi)} if it happens, ${pc(r.lo)} if not"><b style="width:${r.hi / mx * 100}%"></b><i style="left:${r.lo / mx * 100}%"></i><span class="num">${pc(r.hi)} / ${pc(r.lo)}</span></span></div>`).join('');
  }
  function nWinOut() { npicks.fill(null); nLeft(ncur).forEach(o => { npicks[o.k] = o.g[1] === ncur ? 1 : 0; }); }
  function nDrawGames() {
    const row = k => { const g = N.rem[k], h = g[3]; return `<div class="game"><button type="button" data-g="${k}" data-s="0" aria-pressed="${npicks[k] === 0}">${nName(g[0])}<small class="num">${pc(1 - h)}</small></button><span class="at">at</span><button type="button" data-g="${k}" data-s="1" aria-pressed="${npicks[k] === 1}">${nName(g[1])}<small class="num">${pc(h)}</small></button><span class="dt">${g[2]}</span></div>`; };
    const mine = nLeft(ncur).map(o => o.k), wks = Array.from(new Set(N.rem.map(g => g[4]))).sort((a, b) => a - b), openW = {}; document.querySelectorAll('#ngames details[open]').forEach(d => { openW[d.dataset.w] = 1; });
    $('ngames').innerHTML = N.rem.length ? (mine.length ? `<div class="grp">${nName(ncur)}</div>` + mine.map(row).join('') : '') + wks.map((wk, i) => { const ks = N.rem.map((g, k) => k).filter(k => N.rem[k][4] === wk && !mine.includes(k)), set = ks.filter(k => npicks[k] !== null).length; return ks.length ? `<details class="more" data-w="${wk}" ${openW[wk] ? 'open' : ''} style="margin-top:6px"><summary>Week ${wk} <small style="font:400 12px var(--body);color:var(--muted)">${set} of ${ks.length} picked</small></summary><div class="games" style="padding-bottom:10px">${ks.map(row).join('')}</div></details>` : ''; }).join('') : '<div class="empty">The regular season is complete.</div>';
  }
  function nEval() {
    const my = ++njob, t = ncur, nm = nName(t), V = $('nverdict'), R = N.rem.length, und = []; npicks.forEach((p, k) => { if (p === null) und.push(k); });
    const tone = c => V.style.setProperty('--tone', `var(--${c})`), p = new Uint8Array(R); npicks.forEach((v, k) => { p[k] = v || 0; });
    const c = N.cf[t];
    if (!und.length) {
      const log = []; NE.apply(p); const r = NE.seeds(log), o = r.order[c], k = o.indexOf(t); tone(k < 7 ? 'ok' : 'bad');
      V.innerHTML = `<h3>${k < 7 ? nm + ' is the No. ' + (k + 1) + ' seed' : nm + ' is out'}</h3><p>${N.cfName[c]} field in this scenario:</p>
        <div class="stand">${o.slice(0, Math.max(8, k + 1)).map((x, i) => `<div class="${i < 7 ? 'in' : ''} ${x === t ? 'me' : ''}"><span>${i < 7 ? (i + 1) + '. ' : ''}${nName(x)}</span><span class="num">${NE.W[x]}-${NE.L[x]}${NE.T[x] ? '-' + NE.T[x] : ''}</span></div>`).join('')}</div>
        ${log.filter(l => l.indexOf(N.cfName[c]) === 0).length ? '<ol>' + log.filter(l => l.indexOf(N.cfName[c]) === 0).map(l => '<li>' + l + '</li>').join('') + '</ol>' : '<p style="color:var(--muted)">No tiebreaker needed.</p>'}`;
      return;
    }
    if (und.length === R) { const s = N.stats[t]; tone(s.dead ? 'bad' : s.make > 0.995 ? 'ok' : 'warn'); V.innerHTML = `<h3>${s.dead ? nm + ' is out' : nOdds(s.make) + ' to make the playoffs'}</h3><p>Nothing picked yet. Pick winners to see how the odds and the seeding move.</p>`; return; }
    const tot = 12000; let m = 0, inn = 0, dv = 0; const seed = new Array(7).fill(0);
    tone('accent');
    (function step() {
      if (my !== njob) return; const end = Math.min(tot, m + 1500);
      for (; m < end; m++) { for (let k = 0; k < und.length; k++) { const g = und[k]; p[g] = Math.random() < N.rem[g][3] ? 1 : 0; } NE.apply(p); const k = NE.seeds().order[c].indexOf(t); if (k < 7) { inn++; seed[k]++; if (k < 4) dv++; } }
      if (m < tot) { V.innerHTML = `<h3>Simulating ${Math.round(100 * m / tot)}%</h3><p>${und.length} games still open.</p>`; setTimeout(step, 0); return; }
      tone(inn === tot ? 'ok' : inn ? 'warn' : 'bad'); const best = seed.indexOf(Math.max.apply(null, seed));
      V.innerHTML = `<h3>${inn ? pc(inn / tot) + ' to make the playoffs' : nm + ' is out'}</h3><p class="num">With your picks locked in, across ${fmt(tot)} simulations of the ${und.length} open games: division ${pc(dv / tot)}, wild card ${pc((inn - dv) / tot)}${inn ? ', most often the No. ' + (best + 1) + ' seed' : ''}.</p>
        <p style="color:var(--muted)">Pick every game to see exact seeds and which tiebreaker decided each one. Tap a selected team again to reopen that game.</p>`;
    })();
  }
  function nSelect(t, animate) {
    if (flying) flying();
    ncur = t; const x = N.teams[t], gone = nGone(t); theme(palette(x)); setHash('nfl-' + x.id); crumb('NFL Playoffs', x.loc + ' ' + x.nick); document.title = x.loc + ' ' + x.nick + ' · NFL playoff paths · ChampCalc';
    nPicker(); nTop(t);
    ['ns-seed', 'ns-paths', 'ns-tree', 'ns-guide'].forEach(id => { $(id).hidden = gone; });
    if (!gone) { nSeed(t); nPaths(t); nTree(t); nGuide(t); }
    nWinOut(); nDrawGames(); nEval();
    if (animate) celebrate(x, gone, gone ? `The playoffs go on without ${x.loc} this year.` : '');
  }

  /* ---------- where you are on the page: its sections, the yard-marker strip, the rail, back to top ---------- */
  let secs = [], secSig = '', tick = 0, spyAt = 0, spyT = 0, spyCur = null, frozen = false, scanT = 0, measT = 0;
  const calm = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const label = h => { let t = ''; for (const n of h.childNodes) { if (n.nodeType === 3 || (n.nodeType === 1 && n.tagName !== 'SMALL')) t += n.textContent; } return t.replace(/\s+/g, ' ').trim(); };
  const jump = id => { const el = document.getElementById(id); if (el) el.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' }); };
  // a row or a table that runs off the side gets a fade at that edge
  // on a wide screen a table that does not fit the column may use the empty space on both sides of it
  function edges(el) { if (el.classList.contains('tbl') && !el.classList.contains('wide') && window.innerWidth >= 1280 && el.clientWidth >= 900 && el.scrollWidth - el.clientWidth > 4 && view.contains(el)) el.classList.add('wide');
    const more = el.scrollWidth - el.clientWidth; el.classList.toggle('can-r', more > 4 && el.scrollLeft < more - 4); el.classList.toggle('can-l', more > 4 && el.scrollLeft > 4 && !el.classList.contains('tbl')); }   // a table keeps its first column crisp: it stays put, which says the same thing
  document.addEventListener('scroll', e => { const t = e.target; if (t && t.classList && (t.classList.contains('tbl') || t.classList.contains('tabs') || t.classList.contains('toc'))) edges(t); }, true);
  // read the page's sections off its h2s; with three or more, list them under the page header, in the rail on a wide screen, and in the index
  function scan() {
    document.querySelectorAll('.tbl, .tabs, .toc').forEach(edges);
    const hs = Array.from(view.querySelectorAll('h2')).filter(h => h.offsetParent !== null);
    hs.forEach((h, i) => { if (!h.id) h.id = 'sec-' + i + '-' + label(h).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30); });
    secs = hs.map(h => ({ id: h.id, l: label(h), el: h })).filter(x => x.l);
    const sig = secs.map(x => x.id + '|' + x.l).join('~'), toc = document.getElementById('toc'), want = secs.length >= 3;
    if (sig !== secSig || !!toc !== want) {
      secSig = sig; spyCur = null; if (toc) toc.remove();
      const items = secs.map(x => `<button data-sec="${esc(x.id)}">${esc(x.l)}</button>`).join('');
      if (want) { const n = document.createElement('nav'); n.className = 'toc'; n.id = 'toc'; n.setAttribute('aria-label', 'On this page'); n.innerHTML = '<span>On this page</span>' + items; const hd = view.querySelector('header'); if (hd && hd.parentNode) hd.insertAdjacentElement('afterend', n); else view.prepend(n); edges(n); }
      const rail = $('rail'); rail.hidden = !want; rail.innerHTML = want ? '<h4>On this page</h4>' + items : '';
    }
    measure();
  }
  // a notch on the strip where each section starts
  function measure() { const max = document.documentElement.scrollHeight - window.innerHeight; $('marks').innerHTML = max < 600 || secs.length < 2 ? '' : secs.map(x => { const y = x.el.getBoundingClientRect().top + window.scrollY - 74; return y > 60 && y < max ? `<u style="left:${(100 * y / max).toFixed(2)}%"></u>` : ''; }).join(''); paint(); }
  function paint() {
    tick = 0; const y = window.scrollY, H = document.documentElement.scrollHeight, max = H - window.innerHeight; if (!frozen && !restoring) { sy = y; sh = H; clearTimeout(saveT); saveT = setTimeout(keep, 220); }
    $('fill').style.transform = 'scaleX(' + (max > 300 ? Math.min(1, y / max) : 0).toFixed(4) + ')'; $('totop').hidden = y < 1.2 * window.innerHeight;
    const now = Date.now(); if (!secs.length) return; if (now - spyAt < 120) { clearTimeout(spyT); spyT = setTimeout(paint, 140); return; } spyAt = now;   // the last position always gets looked at
    let cur = ''; for (const x of secs) { if (x.el.getBoundingClientRect().top <= 96) cur = x.id; else break; }
    if (cur !== spyCur) { spyCur = cur; document.querySelectorAll('#toc button, #rail button').forEach(b => b.setAttribute('aria-current', b.dataset.sec === cur ? 'true' : 'false')); }
  }
  window.addEventListener('scroll', () => { if (!tick) tick = requestAnimationFrame(paint); }, { passive: true });
  window.addEventListener('resize', () => { clearTimeout(scanT); scanT = setTimeout(scan, 160); });
  new MutationObserver(() => { clearTimeout(scanT); scanT = setTimeout(scan, 140); }).observe(view, { childList: true, subtree: true });
  if (window.ResizeObserver) new ResizeObserver(() => { clearTimeout(measT); measT = setTimeout(measure, 220); }).observe(view);
  document.addEventListener('click', e => { const b = e.target.closest('[data-sec]'); if (!b) return; const id = b.dataset.sec; if (ixOpen) { closeIx(); setTimeout(() => jump(id), 80); } else jump(id); });
  $('totop').onclick = () => window.scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' });

  /* ---------- definitions: every number the site uses, in plain words ---------- */
  // [key, term, what it means, where to see it (hash, label), extra words to find it by]
  const GLOSS = [
    ['Points and win probability', [
      ['epa', 'EPA', 'Expected points added. Every down, distance and spot on the field is worth some number of points on average. EPA is how far one play moved that number. It counts a touchdown in a blowout the same as one in a tie game.', ['verse-wpa', 'WPA vs EPA'], 'expected points added epa per play'],
      ['wpa', 'WPA', 'Win probability added. How much a play changed the team\'s chance of winning, in wins: +0.25 is a quarter of a win. Points scored when a game is already decided barely move it, so it does not reward garbage time. Two things are taken out of a quarterback\'s WPA here: no touchdown counts against the team that scored it, and a turnover that was not his is left out.', ['verse-wpa', 'WPA vs EPA'], 'win probability added'],
      ['success', 'Success rate', 'The share of plays that raised expected points.', ['verse-teams', 'Team stats'], 'successful plays'],
      ['cpoe', 'CPOE', 'Completion percentage over expected. How often a quarterback completes passes compared with what the depth and situation of his throws predict, in percentage points.', ['verse-players', 'Players'], 'completion percentage over expected accuracy'],
      ['clutch', 'Clutch', 'The fourth quarter or overtime with the score within eight points.', ['verse-teams', 'Team stats'], 'late close one score'],
      ['garbage', 'Garbage time', 'Plays run with one team above a 95% chance to win. EPA piles up there; WPA does not.', ['verse-wpa', 'WPA vs EPA'], 'blowout empty production'],
      ['adjusted', 'Adjusted for defenses faced', 'A quarterback\'s EPA per dropback minus what the defenses he played usually allow. Each defense is measured by what it gave up to every other quarterback.', ['verse-players', 'Players'], 'opponent adjusted strength of defenses']]],
    ['Brady Drives', [
      ['drive', 'Must-have drive', 'A possession a team has to have: tied or behind by up to two scores, both teams still holding at least a 5% chance, and coming up empty would cost about 22% of the team\'s chance to win or more. That bar is what 95% of real fourth-quarter comeback chances carry. The drive is won when it ends in a touchdown or field goal, and it goes on the record of the quarterback who took the most snaps.', ['verse-brady', 'Brady Drives'], 'brady drive rep must have drives'],
      ['cost', 'Empty-drive cost', 'How much of a team\'s chance to win is gone, on average, when a drive that starts from that win probability and clock ends without points.', ['verse-brady', 'Brady Drives'], 'cost of an empty drive stakes'],
      ['hinge', 'Hinge snap', 'A quarterback snap on a must-have drive with about 27% or more of the team\'s remaining chance to win riding on that one play. What rides on a snap is the gap between the win probability after winning it and after losing it. A hinge snap is won when the play raised expected points.', ['verse-brady', 'Brady Drives'], 'hinge snaps leverage high leverage'],
      ['expected', 'Expected, and over expected', 'What quarterbacks of the same season got from the same spots: the same field position and clock for a drive, the same down, distance and game state for a snap. Over expected is the real count minus that.', ['verse-brady', 'Brady Drives'], 'over expected net'],
      ['nothis', 'A turnover that is not his', 'The play-by-play names who gave the ball away: the passer on an interception, the first player to fumble on a fumble. When that is a teammate, the play is left out of the quarterback\'s WPA, EPA, hinge snaps and grades, and a must-have drive it ended is left out of his record. No corrected WPA exists for such a play, so it is omitted, never re-scored. The team and the player who lost the ball keep it.', ['verse-brady', 'Brady Drives'], 'fumble receiver fumbled not on the quarterback left out omitted']]],
    ['Play cards', [
      ['grade', 'Snap grade', 'A 0 to 100 grade for one snap on a must-have drive: the average of read, result, impact and consequences, times a difficulty multiplier from 1.00 to 1.20. The drive grade weights each snap by how much was riding on it.', ['verse-clubs', 'Pick a team, then a drive'], 'play card grade drive grade'],
      ['read', 'Read', 'The decision the charting records: threw to a read, threw it away, took a sack. It is never a judgement of the throw, and a checkdown grades like a first read. It is averaged with your film grade when there is one.', null, 'first read checkdown decision'],
      ['result', 'Result', 'Expected points added by the play: 50 is break-even, two points or better is 100.', null, ''],
      ['impact', 'Impact', 'The share of what was riding on the snap that the play took or gave back, in win probability.', null, ''],
      ['cons', 'Consequences', 'What followed: how the drive ended (60%) and how the game ended (40%). Left out when a teammate\'s turnover ended the drive.', null, ''],
      ['difficulty', 'Difficulty', 'Only ever adds to a grade: up to 12% for what he was up against (the spot, the defense\'s rank for that kind of down, the rush) and up to 8% for completing a hard throw. An easy completion keeps its full grade, and a deep ball that falls incomplete earns nothing for having been hard.', null, 'multiplier hard throw'],
      ['film', 'Film call', 'Your own call from watching the play, made in the box on a play card: a 0 to 100 grade for the read, and whose turnover it was when film disagrees with the play-by-play. The team page copies them in the form the site reads.', null, 'film grade whose turnover']]],
    ['Ratings and schedule', [
      ['rating', 'Rating', 'An Elo rating in the FiveThirtyEight style. A win moves a team up by more when the margin is big and the opponent is good, and ratings carry over from last season pulled a third of the way back to average. It knows nothing about injuries or who is at quarterback.', ['verse-power', 'Ratings'], 'elo power ranking'],
      ['woe', 'Wins over expectation', 'Before each game the two ratings give a chance to win. Add those up for the wins a team was expected to have; this is actual wins minus that.', ['verse-power', 'Ratings'], 'expected wins luck'],
      ['sos', 'Schedule strength', 'The average rating, as of today, of the opponents already played and of those still to come.', ['verse-power', 'Ratings'], 'strength of schedule sos'],
      ['ats', 'Against the spread', 'A team covers when it beats the closing spread, win or lose.', ['verse-power', 'Ratings'], 'cover line spread betting']]],
    ['QB cards', [
      ['4qc', 'Fourth-quarter comeback', 'The offense scores in the fourth quarter or overtime while down one score, the score ties the game or takes the lead, and the team wins or ties. Worked out from play-by-play, so it starts in 1999.', ['verse-cards', 'QB cards'], '4qc comebacks'],
      ['gwd', 'Game-winning drive', 'The offensive score in the fourth quarter or overtime that puts the winner ahead for the last time. It goes to the quarterback with the most dropbacks on that drive.', ['verse-cards', 'QB cards'], 'gwd game winning drives'],
      ['match', 'Closest matches', 'Quarterbacks whose first starts looked most like his, measured by winning: record, one-score games, wins against what team ratings expected, comebacks and game-winning drives. Not by passing yards.', ['verse-cards', 'QB cards'], 'comparison comps similar quarterbacks']]],
    ['Paths and odds', [
      ['path', 'Path', 'One way the remaining games can go that puts a team in its conference title game or the NFL playoffs. The most likely paths are ranked by the chance of every result in them happening.', ['cfp', 'College'], 'scenario paths to the title game'],
      ['exact', 'Counted or simulated', 'When few enough games are left, every combination of results is counted exactly. Larger fields are simulated many thousands of times until the field narrows.', ['cfp', 'College'], 'exact enumeration simulation monte carlo'],
      ['fpi', 'FPI', 'ESPN\'s Football Power Index, a rating in points. ChampCalc turns the gap between two ratings, plus home field, into a chance to win each game. That conversion is ChampCalc\'s assumption, not ESPN\'s.', ['cfp', 'College'], 'football power index espn'],
      ['out', 'Eliminated', 'No combination of the remaining results puts the team in.', ['cfp', 'College'], 'eliminated out dead']]]];
  function drawGloss(term) {
    theme({ brand: '#3b2f52', hi: '#a892d8', accent: '#e2c66f', on: '#ffffff' }); setHash('glossary' + (term ? '-' + term : '')); crumb('ChampCalc', 'Definitions'); document.title = 'Definitions · ChampCalc';
    view.innerHTML = `<div class="gl"><header class="top"><h1>What every number <span>means</span></h1><p class="lede">Each measure on the site in plain words, with the page where it is used. The rules behind Brady Drives and the play-card grade are spelled out in full on those pages.</p><div class="yard" aria-hidden="true"></div></header>
      ${GLOSS.map(g => `<section><h2>${esc(g[0])}</h2><dl>${g[1].map(x => `<div id="def-${x[0]}"${x[0] === term ? ' class="hit"' : ''}><dt>${esc(x[1])}</dt><dd>${esc(x[2])}${x[3] ? `<br><button class="btn" data-go="${x[3][0]}">${esc(x[3][1])}</button>` : ''}</dd></div>`).join('')}</dl></section>`).join('')}</div>`;
    if (term) setTimeout(() => { const el = document.getElementById('def-' + term); if (el) el.scrollIntoView({ block: 'center' }); }, 60);
  }
  view.addEventListener('click', e => { const b = e.target.closest('.gl [data-go]'); if (b) { route(b.dataset.go); window.scrollTo(0, 0); } });

  /* ---------- the index: search, and everything on the site one tap away ---------- */
  let IX = null, ixOpen = false, ixBack = null, ixPushed = false, ixSel = -1;
  const vpages = () => (window.Verse && window.Verse.PAGES) || [], vhash = k => k === 'prep' ? 'verse' : 'verse-' + k;
  const GLASS = '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M13 13l5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  // everything that can be found, gathered once; the files behind teams and quarterbacks arrive when they arrive
  function ixLoad() {
    if (IX) return IX; IX = { e: [], nfl: null };
    const add = (g, l, sub, hash, more) => IX.e.push({ g, l, sub, hash, t: (l + ' ' + (more || '')).toLowerCase() }), again = () => { if (ixOpen) ixDraw(); };
    if (INDEX.verse) vpages().forEach(x => add('Page', x[1], 'NFL Verse · ' + x[2], vhash(x[0]), 'nfl verse'));
    if (INDEX.nfl) add('Page', 'NFL playoff picture', 'Seeding, paths and tiebreakers', 'nfl', 'playoffs seeds afc nfc wild card division');
    add('Page', 'College Football Playoff odds', 'Every team\'s chance to make the field', 'cfp', 'cfp bracket college');
    add('Page', 'Definitions', 'What every number on the site means', 'glossary', 'glossary terms help');
    INDEX.confs.forEach(c => { add('Conference', c.name, 'Paths to the title game', c.slug, 'college conference'); (c.tl || []).forEach(t => add('College team', t[1], c.name + ' · paths to the title game', c.slug + '-' + t[0], t[2] + ' ' + c.name)); });
    GLOSS.forEach(g => g[1].forEach(x => add('Definition', x[1], x[2].length > 96 ? x[2].slice(0, 94).replace(/\s+\S*$/, '') + '…' : x[2], 'glossary-' + x[0], x[4])));
    if (INDEX.nfl) load('nfl').then(N => { IX.nfl = N; N.teams.forEach((t, i) => { add('NFL team', t.loc + ' ' + t.nick, `${INDEX.verse ? 'Team page' : 'Playoff paths'} · ${t.w}-${t.l}${t.t ? '-' + t.t : ''} · ${N.divName[N.div[i]]}`, INDEX.verse ? 'verse-' + t.ab : 'nfl-' + t.id, t.ab + ' ' + N.divName[N.div[i]]); if (INDEX.verse) add('Playoff paths', t.loc + ' ' + t.nick, 'Seeding and every path to the playoffs', 'nfl-' + t.id, t.ab); }); again(); }).catch(() => { });
    if (INDEX.verse) { load('careers').then(C => { C.qbs.forEach(q => add('Quarterback', q.n, 'QB card · ' + q.r.length + ' starts, ' + q.s[0][0] + (q.s.length > 1 ? ' to ' + q.s[q.s.length - 1][0] : ''), 'verse-qb' + q.k, 'qb card career')); again(); }).catch(() => { });
      load('verse').then(V => { [['qbs', 'Quarterback'], ['rbs', 'Running back'], ['wrs', 'Receiver']].forEach(([k, pos]) => (V[k] || []).forEach(p => add('Player', p.name, `${pos}, ${p.team} · on the team page`, 'verse-' + p.team, p.team + ' ' + pos))); again(); }).catch(() => { }); }
    return IX;
  }
  const IX_ORDER = ['NFL team', 'Quarterback', 'Player', 'Page', 'Definition', 'Playoff paths', 'College team', 'Conference'];
  function ixFind(q) {
    const ws = q.toLowerCase().split(/\s+/).filter(Boolean); if (!ws.length) return [];
    const hit = IX.e.filter(e => ws.every(w => e.t.includes(w))).map(e => { const l = e.l.toLowerCase(); return { e, s: l === ws.join(' ') ? 4 : l.startsWith(ws[0]) ? 3 : l.split(/[\s-]+/).some(p => p.startsWith(ws[0])) ? 2 : l.includes(ws[0]) ? 1 : 0 }; });
    hit.sort((a, b) => b.s - a.s || IX_ORDER.indexOf(a.e.g) - IX_ORDER.indexOf(b.e.g) || a.e.l.localeCompare(b.e.l));
    const per = {}, out = []; for (const h of hit) { per[h.e.g] = (per[h.e.g] || 0) + 1; if (per[h.e.g] <= 5 && out.length < 24) out.push(h.e); } return out;
  }
  function ixDraw() {
    const q = $('ix-q').value.trim(), body = $('ix-body');
    if (q) { const r = ixFind(q); ixSel = r.length ? 0 : -1; body.innerHTML = r.length ? r.map((e, i) => `<button class="ix-r${i === 0 ? ' on' : ''}" data-go="${esc(e.hash)}"><i>${esc(e.g)}</i><b>${esc(e.l)}</b><small>${esc(e.sub)}</small></button>`).join('') : `<p class="ix-none">Nothing matches “${esc(q)}”. Try a team, a quarterback, a page, or a term like WPA.</p>`; return; }
    ixSel = -1; const N = IX.nfl, vp = vpages(), cur = k => lastHash === k ? ' aria-current="true"' : '';
    const here = secs.length >= 2 ? `<h4>On this page</h4><div class="ix-pills">${secs.map(x => `<button data-sec="${esc(x.id)}"${spyCur === x.id ? ' aria-current="true"' : ''}>${esc(x.l)}</button>`).join('')}</div>` : '';
    const pages = INDEX.verse && vp.length ? `<h4>NFL Verse</h4><div class="ix-pills">${vp.map(x => `<button data-go="${vhash(x[0])}"${cur(vhash(x[0]))}>${esc(x[1])}</button>`).join('')}</div>` : '';
    const grid = !N ? '<p class="ix-none">Loading teams…</p>' : `<div class="ix-tm">${N.cfName.map((cf, ci) => `<div>${N.divName.map((dn, di) => N.cf[N.div.indexOf(di)] !== ci ? '' : `<h5>${esc(dn)}</h5>` + N.teams.map((t, i) => N.div[i] !== di ? '' : `<button data-go="${INDEX.verse ? 'verse-' + t.ab : 'nfl-' + t.id}" aria-label="${esc(t.loc + ' ' + t.nick)}">${logo(t)}${esc(t.ab)}</button>`).join('')).join('')}</div>`).join('')}</div><div class="ix-pills" style="margin-top:12px"><button data-go="nfl"${cur('nfl')}>Playoff picture and seeding</button></div>`;
    body.innerHTML = here + pages + (INDEX.nfl ? '<h4>NFL teams</h4>' + grid : '') + `<h4>College</h4><div class="ix-pills"><button data-go="cfp"${cur('cfp')}>Playoff odds</button>${INDEX.confs.map(c => `<button data-go="${c.slug}">${esc(c.name)}</button>`).join('')}</div><h4>Definitions</h4><div class="ix-pills"><button data-go="glossary"${cur('glossary')}>What every number means</button></div>`;
  }
  // focus: true puts the cursor in the search box (the search button, the / key); false leaves the keyboard down (the breadcrumb)
  function openIx(focus) {
    if (ixOpen || !INDEX) return; ixOpen = true; ixBack = document.activeElement; ixLoad(); const el = $('ix'); el.hidden = false; document.body.style.overflow = 'hidden';
    el.innerHTML = `<div class="ix-in"><div class="ix-top"><label class="ix-box">${GLASS}<input id="ix-q" type="search" placeholder="Team, quarterback, page or term" aria-label="Search ChampCalc" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go"></label><button class="btn" id="ix-x">Close</button></div><div id="ix-body"></div></div>`;
    ixDraw(); $('ix-q').addEventListener('input', ixDraw); $('ix-x').onclick = () => closeIx();
    // one history entry while it is open, so the phone's Back button closes it
    try { history.replaceState(Object.assign({}, history.state, { y: sy, h: sh }), ''); history.pushState({ ix: 1 }, ''); ixPushed = true; } catch (e) { }
    (focus ? $('ix-q') : $('ix-x')).focus();
  }
  // how: 'back' when the Back button closed it, 'go' when a result was chosen (the new page then takes over the index's entry)
  function closeIx(how) {
    if (!ixOpen) return; ixOpen = false; $('ix').hidden = true; $('ix').innerHTML = ''; document.body.style.overflow = '';
    if (ixPushed) { ixPushed = false; if (how === 'go') takeOver = true; else if (how !== 'back') history.back(); }
    if (how !== 'go' && ixBack && ixBack.focus && document.contains(ixBack)) ixBack.focus();
  }
  function ixGo(h) { if (h === lastHash) { closeIx(); window.scrollTo(0, 0); return; } closeIx('go'); route(h); window.scrollTo(0, 0); }
  $('ix').addEventListener('click', e => { const g = e.target.closest('[data-go]'); if (g) ixGo(g.dataset.go); });
  document.addEventListener('focusin', e => { if (ixOpen && !$('ix').contains(e.target)) { const q = $('ix-q'); if (q) q.focus(); } });
  document.addEventListener('keydown', e => {
    if (ixOpen) { if (e.key === 'Escape') { e.preventDefault(); return closeIx(); } const rs = Array.from(document.querySelectorAll('#ix-body .ix-r')); if (!rs.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); ixSel = (Math.max(0, ixSel) + (e.key === 'ArrowDown' ? 1 : rs.length - 1)) % rs.length; rs.forEach((r, i) => r.classList.toggle('on', i === ixSel)); rs[ixSel].scrollIntoView({ block: 'nearest' }); }
      else if (e.key === 'Enter' && document.activeElement === $('ix-q') && ixSel >= 0) { e.preventDefault(); ixGo(rs[ixSel].dataset.go); } return; }
    if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '') && !document.querySelector('.pc, .v-gfx, .ov')) { e.preventDefault(); openIx(true); }
  });
  $('foot').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (!b) return; if (b.dataset.f === 'ix') openIx(true); else if (b.dataset.f === 'top') window.scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' }); else { route('glossary'); window.scrollTo(0, 0); } });
  $('bar-home').onclick = () => { if (!INDEX) return; go(INDEX.verse ? 'verse' : 'cfp'); window.scrollTo(0, 0); };
  $('bar-crumb').onclick = () => openIx(false); $('bar-find').onclick = () => openIx(true);

  window.CC = { palette, logo, pc, fmt, theme, view, setHash, load, subnav, crumb, esc, edges, lum: h => lum(rgb(h)), go: (a, b, c) => go(a, b, c), route: h => route(h), cache: k => cache[k] };
  function foot() {
    const m = INDEX.model, b = new Date(INDEX.built);
    $('foot').innerHTML = `<p class="foot-nav"><button class="btn" data-f="ix">Search and index</button><button class="btn" data-f="gl">What every number means</button><button class="btn" data-f="top">Back to the top</button></p><p>Data: results, schedules, FPI ratings, CFP rankings, colors and logos come from ESPN's public API, pulled at build time. Last built ${b.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}. The site rebuilds itself on a schedule during the season.</p>
      <p>Model: each game's win probability is the FPI rating gap plus ${m.hfa} points of home field, with a ${m.sd}-point standard deviation. That conversion is ChampCalc's assumption, not ESPN's. Conferences with ${m.exactMax} or fewer games left are enumerated exactly; larger ones use ${fmt(m.mcN)} simulations until the field narrows.</p>
      <p>NFL Verse: EPA, WPA, success rate and CPOE come from nflverse play-by-play; box-score stats and the record books come from nflverse weekly player stats, regular season since 1999. Storylines are generated by rules from that data, not written by hand. Two corrections are made to WPA. No touchdown counts against the team that scored it, so the few the model marks as a loss of win probability are scored as no movement. And a turnover that was not the quarterback's (a teammate lost the ball) is left out of his WPA, EPA, drive record and grades; it is omitted, not re-scored, and the team keeps it. Brady Drives and hinge snaps use tables estimated from nflverse play-by-play since 1999; the rules and the audit are on the Brady Drives tab. QB cards use starting quarterbacks and results since 1950 from FiveThirtyEight's NFL Elo data (CC BY 4.0), kept current by nfelo. Team ratings follow the same Elo method. Schedules and closing lines come from the nflverse schedule file, tracking numbers from NFL Next Gen Stats via nflverse, weekly roster status from nflverse, and play charting from FTN Data via nflverse (CC BY-SA 4.0). Play cards are diagrams drawn from that charting and the play-by-play, not from player tracking; time to throw, pressure, route, coverage and personnel for single snaps are also FTN Data via nflverse (CC BY-SA 4.0), published after each season ends.</p>
      <p>NFL playoffs: the same approach with ESPN's NFL FPI, 1.8 points of home field and a 13.2-point standard deviation, simulated season by season.</p>
      <p>ChampCalc is an independent fan project, not affiliated with ESPN, the CFP, the NFL or any conference, school or team.</p>`;
  }
  // Back and Forward: close the index if it is open; a change of address shows that page and returns to the place on it
  window.addEventListener('popstate', e => { if (ixOpen) { ixPushed = false; closeIx('back'); } const h = location.hash.slice(1); if (!INDEX || !h || h.split('~')[0] === lastHash) return; lastHash = h; takeOver = true; restoring = true; route(h); restore(e.state); });
  // an address typed or pasted in: the browser has already made its entry
  window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (INDEX && h && h !== lastHash) { lastHash = h.split('~')[0]; route(h); window.scrollTo(0, 0); } });
  // an address is section-page, and a team page's address can carry one drive and snap after a ~ (the play card writes those)
  function route(h) { const part = String(h || '').split('~'), m = /^([a-z0-9]+)(?:-([A-Za-z0-9]+))?$/.exec(part[0]); if (!m) return go(INDEX.verse ? 'verse' : 'sec', INDEX.verse ? undefined : '201'); return go(m[1], m[2], false, part[1]); }
  load('index').then(j => { INDEX = j; foot(); let h = location.hash.slice(1); if (!h) { try { h = localStorage.getItem('champcalc') || ''; } catch (e) { } } route(h || (INDEX.verse ? 'verse' : 'sec-201')); if (history.state && history.state.y && location.hash.slice(1) === h) restore(history.state); }).catch(fail);
})();
