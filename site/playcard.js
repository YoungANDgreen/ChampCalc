/* Play cards: an animated diagram of one quarterback snap, with its grade.
   The diagram is drawn from what is publicly charted about the snap and nothing else. It is not player tracking.
     placed from data   the hash, the quarterback's alignment, how many backs, how many in the box, how many rushed,
                        the third of the field and the depth the ball went to, yards after the catch, the spot of a sack or run
     stands for a count the five linemen, the box defenders, the deep shell of a charted coverage (shown before the snap only)
     never drawn        a path for any player other than the quarterback, the ball and the man who caught it
   Timing: when a season's per-play time to throw is published (nflverse participation file, after the season ends) the
   stopwatch runs to that number; until then it shows the quarterback's Next Gen Stats average for the game, labelled as such.
   Data: data/cards-<season>-<TEAM>.json from build/cards.js. Film grades typed here stay in this browser until they are
   copied into build/film-grades.csv. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id), esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const DN = ['', '1st', '2nd', '3rd', '4th'], FW = 53.33, HASH = { L: 23.58, M: 26.67, R: 29.75 }, ZONE = { left: 10.5, middle: 26.67, right: 42.8 }, GOLD = '#f2c14e', BLUE = '#6fb3ff', RED = '#f06464', KEY = 'cc-film';
  const READ = { 1: 'first read', 2: 'second read', DES: 'designed throw', CHK: 'checkdown', SD: 'scramble drill' }, QBL = { S: 'Shotgun', U: 'Under center', P: 'Pistol' }, PKG = { 4: 'base defense', 5: 'nickel', 6: 'dime', 7: 'seven defensive backs' };
  // deep defenders a coverage is defined by, across the field: drawn before the snap only, for coverages with one plain meaning
  const SHELL = { COVER_0: [], COVER_1: [26.67], COVER_2: [15.5, 37.8], '2_MAN': [15.5, 37.8], COVER_3: [9, 26.67, 44.3], COVER_4: [7.5, 20.3, 33, 45.8], COVER_6: [8.5, 21.5, 39.5] };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, u) => a + (b - a) * u, ease = u => u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2, ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  const spot = y => y === 50 ? 'midfield' : y > 50 ? 'own ' + (100 - y) : 'opp ' + y, sg = (v, d) => (v > 0 ? '+' : '') + v.toFixed(d === undefined ? 1 : d), has = v => v !== null && v !== undefined;
  const nice = s => { const t = String(s || '').toLowerCase().replace(/_/g, ' ').replace(/ coverage$/, '').replace(/^2 man$/, '2-man'); return t.charAt(0).toUpperCase() + t.slice(1); };
  const an = n => /^(8|11|18)/.test(String(n)) ? 'an' : 'a';
  const yd = n => Math.abs(n) === 1 ? n + ' yard' : n + ' yards', surname = s => String(s || '').replace(/^[A-Za-z]{1,3}\./, '');
  const film = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } }, keep = o => { try { localStorage.setItem(KEY, JSON.stringify(o)); return true; } catch (e) { return false; } };
  // the same arithmetic as build/cards.js: the average of read, result, impact and consequences, times the difficulty multiplier
  // A snap that ended in a turnover that was not the quarterback's (g.out from the build, or a film call made in this browser) has no total.
  const grade = (g, mine, out) => { const fl = has(mine) ? mine : g.film, read = !has(fl) ? g.read : !has(g.read) ? fl : (g.read + fl) / 2; if (out || g.out) return { read, film: fl, base: null, total: null };
    const parts = [read, g.result, g.impact, g.cons].filter(has), base = parts.reduce((a, b) => a + b, 0) / parts.length; return { read, film: fl, base, total: Math.round(clamp(base * g.mult, 0, 100)) }; };
  const mineOf = (d, c) => { const m = film()[d.gid + '|' + c.i]; return m && has(m.g) ? m.g : undefined; };
  // whose turnover: a film call made in this browser comes first, then what the build decided (play-by-play, or a film call already on the site)
  const callOf = (d, c) => { const m = film()[d.gid + '|' + c.i]; return (m && m.t) || ''; }, notHis = (d, c) => { if (!c.to) return false; const t = callOf(d, c); return t ? t === 'not_his' : !!c.nh; };
  const gradeOf = (d, c) => grade(c.g, mineOf(d, c), notHis(d, c)), show = v => has(v) ? v : '–';
  const lostBy = c => surname(c.to) || 'A teammate', howLost = c => c.tk === 1 ? 'threw the interception' : c.k === 'pass' && c.cmp ? 'lost the ball after the catch' : 'lost the ball';
  // why a snap is left out: the play-by-play names a teammate, or film says the quarterback's own interception or fumble was not on him
  const byFilm = (d, c) => { const t = callOf(d, c); return t ? t === 'not_his' : c.tm === 'not_his'; }, whyLeft = (d, c) => byFilm(d, c) ? `Film call: the ${c.tk === 1 ? 'interception' : 'fumble'} was not on him` : `${lostBy(c)} ${howLost(c)}`;
  const calm = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  let S = null, pushed = false;

  /* ---------- one snap as a sequence of beats ---------- */
  const rushed = c => { const f = c.f || {}, pr = c.pr; return c.k === 'sack' || pr.hit === 1 || pr.press === 1 || f.blitz > 0; };
  function plan(c) {
    const pr = c.pr, pass = c.k === 'pass', B = [['pre', 1900], ['drop', has(pr.ttt) ? clamp(pr.ttt * 520, 700, 2900) : c.k === 'run' ? 500 : 1400]];
    if (rushed(c)) B.push(['rush', 2500]);                                          // slow motion: what the defense got there with
    if (pass) { B.push(['air', clamp(520 + 30 * Math.abs(c.air || 0), 560, 1500)], ['catch', 2700]); if (c.cmp && c.yac > 0) B.push(['yac', clamp(400 + 45 * c.yac, 500, 1400)]); }   // slow motion at the catch: how hard it was
    else B.push([c.k === 'sack' ? 'sack' : 'run', c.k === 'sack' ? 700 : clamp(520 + 60 * Math.abs(c.yds || 0), 620, 1500)]);
    B.push(['end', 2800]); let t = 0; const out = B.map(b => { const o = { id: b[0], a: t, d: b[1] }; t += b[1]; return o; }); out.total = t; return out;
  }
  function geo(c) {
    const f = c.f || {}, pt = c.pt || {}, pass = c.k === 'pass', hx = HASH[f.hash] || 26.67, side = c.loc === 'left' ? -1 : c.loc === 'right' ? 1 : 0;
    const qbl = f.qbl || (pt.form === 'UNDER CENTER' ? 'U' : pt.form === 'PISTOL' ? 'P' : pt.form === 'SHOTGUN' || c.sg ? 'S' : 'U'), depth = qbl === 'U' ? 1.7 : qbl === 'P' ? 4 : 5;
    const qb0 = [hx, -depth], qb1 = [hx + (f.oop ? (side || 1) * 7 : side * 1.2), c.k === 'run' ? -depth : -7.5], tgt = pass ? [ZONE[c.loc] || 26.67, has(c.air) ? c.air : 4] : null;
    const fin = pass ? (c.cmp ? [tgt[0] + (26.67 - tgt[0]) * 0.1, tgt[1] + (c.yac || 0)] : tgt) : [c.k === 'sack' ? qb1[0] : hx + (side || (f.hash === 'L' ? 1 : -1)) * 2.5, c.yds || 0];
    const far = pass ? Math.max(tgt[1], fin[1]) : fin[1], lo = Math.min(-11, (pass ? tgt[1] : fin[1]) - 4), hi = Math.min(c.yl + 11, Math.max(14, (c.tg || 0) + 5, far + 6));
    return { f, pt, pass, hx, side, qbl, qb0, qb1, tgt, fin, lo, hi, box: has(f.box) ? f.box : has(pt.box) ? pt.box : 0, rush: has(f.rush) ? f.rush : has(pt.rush) ? pt.rush : 0, shell: SHELL[pt.cov] || null };
  }
  const beat = (B, id) => B.filter(x => x.id === id)[0], at = (B, t) => { for (const b of B) if (t < b.a + b.d) return { b, u: clamp((t - b.a) / b.d, 0, 1) }; const b = B[B.length - 1]; return { b, u: 1 }; };
  const since = (B, id, t) => { const b = beat(B, id); return b ? clamp((t - b.a) / b.d, 0, 1) : 0; }, started = (B, id, t) => { const b = beat(B, id); return !!b && t >= b.a; };
  // the stopwatch: most of the time passes in the dropback, the rest inside the slow-motion beat
  const watch = (c, B, t) => { if (!has(c.pr.ttt)) return null; const r = beat(B, 'rush'), d = since(B, 'drop', t); return c.pr.ttt * (r ? 0.82 * d + 0.18 * since(B, 'rush', t) : d); };
  // a flag as the play-by-play records it: what for, on whom, how far
  const flag = c => `${nice(String(c.pen[1]).replace(/^(defensive|offensive) /i, ''))} on the ${c.pen[0] ? 'defense' : 'offense'}${c.pen[2] ? ', ' + yd(c.pen[2]) : ''}`;
  const rushLine = G => G.rush ? G.rush + ' rushers' + (G.f.blitz > 0 ? ', ' + G.f.blitz + ' blitzing' : '') : '';

  /* ---------- drawing ---------- */
  function fit(cv) { const box = cv.parentNode.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1), w = Math.round(box.width), h = Math.round(box.height); if (cv.width !== w * dpr || cv.height !== h * dpr) { cv.width = w * dpr; cv.height = h * dpr; } const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, w, h); return { x, w, h }; }
  function pill(x, w, cx, cy, text, col, fg, beside) { x.font = '700 11px system-ui,sans-serif'; const tw = x.measureText(text).width + 14, px = clamp(beside ? (cx < w / 2 ? cx + beside : cx - beside - tw) : cx - tw / 2, 4, w - tw - 4); x.fillStyle = col; x.beginPath(); if (x.roundRect) x.roundRect(px, cy - 10, tw, 20, 10); else x.rect(px, cy - 10, tw, 20); x.fill(); x.fillStyle = fg || '#1b1413'; x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillText(text, px + 7, cy + 0.5); }
  function turf(x, w, h, c, G, X, Y) {
    x.fillStyle = '#143021'; x.fillRect(0, 0, w, h);
    if (c.yl <= G.hi) { x.fillStyle = 'rgba(242,193,78,.16)'; const top = Y(Math.min(G.hi, c.yl + 10)); x.fillRect(X(0), top, X(FW) - X(0), Y(c.yl) - top); }      // end zone
    x.lineWidth = 1; x.font = '600 11px system-ui,sans-serif'; x.textAlign = 'left'; x.textBaseline = 'middle';
    for (let y = Math.ceil(G.lo); y <= G.hi; y++) { const abs = 100 - c.yl + y; if (abs < 0 || abs > 100) continue;
      if (abs % 5 === 0) { x.strokeStyle = abs % 10 === 0 ? 'rgba(255,255,255,.30)' : 'rgba(255,255,255,.14)'; x.beginPath(); x.moveTo(X(0), Y(y)); x.lineTo(X(FW), Y(y)); x.stroke(); if (abs % 10 === 0 && abs > 0 && abs < 100) { x.fillStyle = 'rgba(255,255,255,.34)'; x.fillText(String(abs > 50 ? 100 - abs : abs), X(1.2), Y(y) - 8); } }
      x.strokeStyle = 'rgba(255,255,255,.22)'; for (const hx of [HASH.L, HASH.R]) { x.beginPath(); x.moveTo(X(hx) - 3, Y(y)); x.lineTo(X(hx) + 3, Y(y)); x.stroke(); } }
  }
  function draw() {
    if (S.chart) return drawChart();
    const c = S.c, B = S.B, G = S.G, r = fit($('pc-cv')), x = r.x, w = r.w, h = r.h, PX = 10, PT = 44, PB = 12, X = v => PX + v / FW * (w - 2 * PX), Y = v => h - PB - (v - G.lo) / (G.hi - G.lo) * (h - PT - PB), now = at(B, S.t), id = now.b.id, u = now.u, f = G.f;
    turf(x, w, h, c, G, X, Y);
    const line = (y, col, lab, under) => { x.strokeStyle = col; x.lineWidth = 2; x.beginPath(); x.moveTo(X(0), Y(y)); x.lineTo(X(FW), Y(y)); x.stroke(); x.fillStyle = col; x.textAlign = 'right'; x.textBaseline = 'middle'; x.font = '600 11px system-ui,sans-serif'; x.fillText(lab, X(FW) - 4, Y(y) + (under ? 9 : -8)); x.lineWidth = 1; };
    const mark = Math.min(c.tg, c.yl); line(0, BLUE, 'line of scrimmage', Y(0) - Y(mark) < 30); line(mark, GOLD, c.tg < c.yl ? 'line to gain' : 'goal line');
    const dot = (p, rad, fill, stroke, lab, labCol) => { x.beginPath(); x.arc(X(p[0]), Y(p[1]), rad, 0, 7); if (fill) { x.fillStyle = fill; x.fill(); } if (stroke) { x.strokeStyle = stroke; x.lineWidth = 2; x.stroke(); x.lineWidth = 1; } if (lab) { x.fillStyle = labCol || '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '700 10px system-ui,sans-serif'; x.fillText(lab, X(p[0]), Y(p[1]) + 0.5); } };
    const ex = (px, py, col, s) => { x.strokeStyle = col; x.lineWidth = 2.2; x.beginPath(); x.moveTo(px - s, py - s); x.lineTo(px + s, py + s); x.moveTo(px + s, py - s); x.lineTo(px - s, py + s); x.stroke(); x.lineWidth = 1; };
    const snapped = id !== 'pre', dropU = id === 'pre' ? 0 : id === 'drop' ? ease(u) : 1, slow = id === 'rush' || id === 'catch';
    // the coverage shell, before the snap only
    if (G.shell && G.shell.length && dropU < 1) { x.globalAlpha = 0.55 * (1 - dropU); const sy = Y(Math.min(G.hi - 1.2, 13)); for (const sx of G.shell) ex(X(sx), sy, '#fff', 5); x.globalAlpha = 1; }
    // five linemen and the backs: counts, not tracked positions
    for (let i = -2; i <= 2; i++) dot([G.hx + i * 2, -0.7 - 0.6 * dropU], 5.5, null, 'rgba(255,255,255,.75)');
    const backs = Math.min(3, f.bf || 0); for (let i = 0; i < backs; i++) dot([G.qb0[0] + (G.qbl === 'U' ? [0, -2.2, 2.2][i] : [2.4, -2.4, 0][i]), G.qbl === 'U' ? -6 : G.qb0[1] - (i === 2 ? 2 : 0)], 6, null, 'rgba(255,255,255,.55)');
    // the quarterback
    let qb = [lerp(G.qb0[0], G.qb1[0], dropU), lerp(G.qb0[1], G.qb1[1], dropU)];
    if (!G.pass) { const e = ease(since(B, c.k === 'sack' ? 'sack' : 'run', S.t)); qb = [lerp(qb[0], G.fin[0], e), lerp(qb[1], G.fin[1], e)]; }
    // the box: the ones who rushed step upfield at the snap; one closes on the quarterback when a hit, sack or pressure was recorded
    const nb = Math.min(11, G.box), nr = Math.min(nb, G.rush), slots = Array.from({ length: nb }, (_, i) => i).sort((a, b) => Math.abs(a - (nb - 1) / 2) - Math.abs(b - (nb - 1) / 2)), got = c.k === 'sack' || c.pr.hit === 1 || c.pr.press === 1, ru = got ? ease(since(B, 'rush', S.t)) : 0;
    let closer = null;
    slots.forEach((slot, k) => { const isR = k < nr, bx = G.hx + (slot - (nb - 1) / 2) * 2.3; let px = X(bx), py = Y(1.7 - (isR ? 2.6 * dropU : 0));
      if (got && k === 0 && snapped) { const stop = c.k === 'sack' || c.pr.hit === 1 ? 0.92 : 0.7; px = lerp(px, X(qb[0]), stop * ru); py = lerp(py, Y(qb[1]), stop * ru); closer = [px, py]; }
      ex(px, py, isR && snapped ? GOLD : 'rgba(255,255,255,.6)', 5); });
    if (got && !closer && snapped) { closer = [lerp(X(G.hx + 3), X(qb[0]), 0.9 * ru), lerp(Y(0.5), Y(qb[1]), 0.9 * ru)]; ex(closer[0], closer[1], GOLD, 5); }      // a recorded hit on a snap with no charted box
    // the throw: target zone, ball in flight with its air-yards counter, the catch and the run after it
    let ball = qb, fly = null;
    if (G.pass && started(B, 'air', S.t)) { const au = since(B, 'air', S.t), sx = X(qb[0]), sy = Y(qb[1]), tx = X(G.tgt[0]), ty = Y(G.tgt[1]), arc = Math.sin(Math.PI * au) * Math.min(46, Math.hypot(tx - sx, ty - sy) * 0.22), yu = c.cmp ? ease(since(B, 'yac', S.t)) : 0, rcv = [lerp(G.tgt[0], G.fin[0], yu), lerp(G.tgt[1], G.fin[1], yu)];
      x.globalAlpha = clamp((au - 0.3) / 0.4, 0, 1); x.fillStyle = 'rgba(111,179,255,.14)'; x.beginPath(); x.ellipse(tx, ty, X(7) - X(0), Math.max(9, Math.abs(Y(2.2) - Y(0))), 0, 0, 7); x.fill(); if (!f.ta) dot(rcv, 8, null, BLUE); x.globalAlpha = 1;
      x.strokeStyle = 'rgba(255,255,255,.35)'; x.setLineDash([4, 4]); x.beginPath(); x.moveTo(sx, sy); x.lineTo(lerp(sx, tx, au), lerp(sy, ty, au)); x.stroke(); x.setLineDash([]);
      if (au < 1) { ball = null; fly = { px: lerp(sx, tx, au), py: lerp(sy, ty, au) - arc, v: Math.round((c.air || 0) * au) }; }
      else { ball = c.cmp ? rcv : null; if (!c.cmp) ex(tx, ty, c.int ? RED : 'rgba(255,255,255,.8)', 7);
        if (c.cmp && yu > 0) { x.strokeStyle = BLUE; x.lineWidth = 2; x.beginPath(); x.moveTo(tx, ty); x.lineTo(X(rcv[0]), Y(rcv[1])); x.stroke(); x.lineWidth = 1; }
        if (c.rc) { const lx = clamp(X(rcv[0]), 46, w - 46), ly = Y(rcv[1]) + 20; x.textAlign = 'center'; x.font = '600 11px system-ui,sans-serif'; x.lineJoin = 'round'; x.strokeStyle = 'rgba(12,10,10,.85)'; x.lineWidth = 3; x.strokeText(c.rc, lx, ly); x.lineWidth = 1; x.fillStyle = '#cfe4ff'; x.fillText(c.rc, lx, ly); } } }
    if (slow) { x.fillStyle = 'rgba(6,5,5,.28)'; x.fillRect(0, 0, w, h); }                                                    // dim the field while a pop-up is up
    dot(qb, 10, '#f4ecd9', null, 'QB', '#1b1413');
    if (c.k === 'sack' && started(B, 'sack', S.t)) ex(X(qb[0]), Y(qb[1]), RED, 9);
    if (ball) { const own = ball === qb, bx = !snapped ? X(G.hx) : X(ball[0]) + (own ? 9 : 0), by = !snapped ? Y(-0.1) : Y(ball[1]) - (own ? 7 : 0); x.fillStyle = '#b5651d'; x.beginPath(); x.ellipse(bx, by, 5, 3.2, snapped ? -0.6 : 1.57, 0, 7); x.fill(); }
    if (fly) { x.fillStyle = '#b5651d'; x.beginPath(); x.ellipse(fly.px, fly.py, 6, 3.8, -0.6, 0, 7); x.fill(); pill(x, w, fly.px, fly.py - 22, fly.v + ' air yards', 'rgba(12,10,10,.88)', GOLD); }
    // call-outs pinned to the action during the slow beats
    if (id === 'rush') { const pulse = 14 + 5 * Math.sin(S.t / 160); x.strokeStyle = GOLD; x.lineWidth = 2; x.beginPath(); x.arc(X(qb[0]), Y(qb[1]), pulse, 0, 7); x.stroke(); x.lineWidth = 1;
      const who = c.k === 'sack' ? c.pr.sby : c.pr.by, tag = c.k === 'sack' ? 'SACK' : c.pr.hit === 1 ? 'QB HIT' : c.pr.press === 1 ? 'PRESSURE' : f.blitz > 0 ? 'BLITZ' : 'OUT OF POCKET';
      pill(x, w, X(qb[0]), Y(qb[1]), tag + (who ? ' · ' + who : ''), GOLD, null, 26); }
    if (id === 'catch') { const pulse = 15 + 5 * Math.sin(S.t / 160), tx = X(G.tgt[0]), ty = Y(G.tgt[1]); x.strokeStyle = c.cmp ? GOLD : c.int ? RED : '#fff'; x.lineWidth = 2; x.beginPath(); x.arc(tx, ty, pulse, 0, 7); x.stroke(); x.lineWidth = 1;
      pill(x, w, tx, ty - 28, has(c.cp) ? c.cp + '% completion probability' : c.cmp ? 'caught' : 'incomplete', GOLD); }
    if (id === 'end' && c.td) { x.fillStyle = GOLD; x.textAlign = 'center'; x.font = '800 22px system-ui,sans-serif'; x.fillText('TOUCHDOWN', w / 2, PT + 18); }
    hud(id);
  }

  /* ---------- the pop-ups: what was recorded, shown when the diagram reaches it ---------- */
  function hud(id) {
    const c = S.c, f = c.f || {}, pt = c.pt || {}, pr = c.pr, ng = c.ng || {}, lg = S.file.lg || {}, B = S.B, g = c.g, lines = [], rc = surname(c.rc);
    // the stopwatch
    const t = watch(c, B, S.t), thrown = started(B, 'air', S.t), tm = $('pc-timer');
    const th = c.k !== 'pass' ? '' : has(pr.ttt) ? `<b>${(thrown ? pr.ttt : t).toFixed(1)}<i>s</i></b><span>TIME TO THROW</span>` : `<b>–</b><span>TIME TO THROW${has(ng.ttt) ? `<em>game average ${ng.ttt.toFixed(2)}s</em>` : ''}</span>`;
    if (tm.dataset.h !== th) { tm.dataset.h = th; tm.innerHTML = th; }
    const NG = '<em>Next Gen</em>';
    if (id === 'pre') { const a = [pt.form ? nice(pt.form) : QBL[f.qbl] || (c.sg ? 'Shotgun' : ''), pt.pers ? pt.pers + ' personnel' : '', f.mot ? 'motion' : '', f.pa ? 'play action' : '', f.rpo ? 'run-pass option' : '', f.scr ? 'screen' : ''].filter(Boolean), b = [S.G.box ? S.G.box + ' in the box' : '', PKG[pt.dbs] || '', pt.cov ? nice(pt.cov) + (pt.mz ? ', ' + nice(pt.mz).toLowerCase() : '') : ''].filter(Boolean);
      lines.push(`<b>${DN[c.dn]} & ${c.tg} at ${spot(c.yl)}${c.hg ? ' · <u>hinge snap</u>' : ''}</b>`, a.join(' · ') || (c.f ? '' : 'Not charted yet'), b.length ? 'Defense: ' + b.join(' · ') : ''); }
    if (id === 'drop') lines.push(`<b>${c.k === 'run' ? 'Quarterback keeps it' : 'Dropback'}</b>`, [rushLine(S.G), f.oop ? 'leaves the pocket' : ''].filter(Boolean).join(' · '), c.k === 'pass' && !has(pr.ttt) ? 'Time to throw for a single snap is published after the season' : '');
    if (id === 'rush' || id === 'sack') { lines.push(`<b>${c.k === 'sack' ? 'Sack' + (pr.sby ? ' by ' + esc(pr.sby) : '') : pr.hit === 1 ? 'Quarterback hit' + (pr.by ? ' by ' + esc(pr.by) : '') : pr.press === 1 ? 'Pressure recorded' : 'Blitz'}</b>`);
      lines.push([pr.hit === 1 && pr.press === 1 && c.k !== 'sack' ? 'pressure recorded' : '', rushLine(S.G), f.oop && c.k !== 'sack' ? 'left the pocket' : '', c.k === 'sack' ? (f.qfs ? 'charted as the quarterback\'s fault' : c.f ? 'not charged to the quarterback' : '') : '', c.k === 'sack' ? yd(c.yds || 0) : ''].filter(Boolean).join(' · '));
      lines.push(has(pr.ttt) ? `Time to throw ${pr.ttt.toFixed(1)}s${has(lg.ttt) ? ` · league ${lg.ttt.toFixed(2)}` : ''}${has(ng.ttt) ? ` · his game average ${ng.ttt.toFixed(2)}` : ''}` : c.k === 'pass' && has(ng.ttt) ? `${NG}His time to throw this game: ${ng.ttt.toFixed(2)}s on average` : ''); }
    if (id === 'air') { const goal = c.tg >= c.yl, past = has(c.air) ? c.air - (goal ? c.yl : c.tg) : null, mark = goal ? 'the goal line' : 'the sticks';
      lines.push(`<b>${f.ta ? 'Throwing it away' : 'Ball in the air'}</b>`, [has(c.air) ? (c.air > 0 ? yd(c.air) + ' downfield' : c.air === 0 ? 'at the line of scrimmage' : yd(-c.air) + ' behind the line') + (c.loc ? ', ' + c.loc : '') : '', pt.route && !f.ta ? nice(pt.route).toLowerCase() + ' route' : '', has(past) && !f.ta ? (past > 0 ? (goal ? 'into the end zone' : past + ' past ' + mark) : past === 0 ? 'at ' + mark : -past + ' short of ' + mark) : ''].filter(Boolean).join(' · '), has(ng.iay) && !f.ta ? `${NG}His average throw this game: ${ng.iay.toFixed(1)} air yards` : ''); }
    if (id === 'catch') { const df = c.df, dk = c.dn >= 3 ? ord(df.third) + ' on third down' : c.yl <= 20 ? ord(df.rz) + ' in the red zone' : ord(df.pass) + ' against the pass';
      lines.push(`<b>${c.int ? 'Intercepted' + (c.ib ? ' by ' + esc(c.ib) : '') : (c.cmp ? (f.con ? 'Contested catch' : 'Caught') : f.drop ? 'Dropped' : f.ta ? 'Thrown away' : 'Incomplete') + (c.rc ? ' · ' + esc(c.rc) : '')}</b>`);
      lines.push([has(S.shown.total) ? `Difficulty adds ${Math.round(100 * (g.mult - 1))}%` : '', c.cmp && g.th > 0 && has(c.cp) ? 'completed ' + an(c.cp) + ' ' + c.cp + '% throw' : '', `${esc(S.name(df.t))} ${dk}`, pr.hit === 1 ? 'hit as he threw' : pr.press === 1 ? 'under pressure' : ''].filter(Boolean).join(' · '));
      lines.push([c.int && c.rc ? 'meant for ' + esc(c.rc) : '', f.ta ? '' : READ[f.read] || '', f.cre ? 'receiver made the play' : ''].filter(Boolean).join(' · '));
      lines.push(has(ng.sep) ? `${NG}${esc(rc)}: ${ng.sep.toFixed(1)} yards of separation this game${has(lg.sep) ? `, league ${lg.sep.toFixed(1)}` : ''}` : ''); }
    if (id === 'yac') lines.push(`<b>+${c.yac} after the catch</b>`, has(c.xyac) ? `Expected from that spot: ${c.xyac.toFixed(1)}` : '', has(ng.yx) ? `${NG}${esc(rc)} this game: ${sg(ng.yx)} a catch over expected` : '');
    if (id === 'run') lines.push(`<b>${c.k === 'scramble' ? 'Scramble' : 'Quarterback run'}</b>`, (c.yds > 0 ? '+' : '') + yd(c.yds || 0));
    if (id === 'end') { const a = Math.round(100 * c.wp), b = Math.round(100 * (has(c.wp1) ? c.wp1 : c.wp + c.wpa));
      if (has(S.shown.total)) lines.push(`<b>${c.td ? 'Touchdown' : c.int ? 'Interception' : c.fum ? 'Fumble lost' : c.k === 'sack' ? 'Sack, ' + yd(c.yds || 0) : (c.yds > 0 ? '+' : '') + yd(c.yds || 0)}${c.fd && !c.td ? ' · first down' : ''}</b>`, c.pen ? flag(c) : '', c.wz ? `Win probability after the score: ${b}%` : `Win probability ${a}% → ${b}%`, `Snap grade ${S.shown.total}`);
      else lines.push(`<b>${esc(whyLeft(S.drive, c))}</b>`, 'Not the quarterback\'s turnover: left out of his numbers', `Team win probability ${a}% → ${b}%`, 'Not graded'); }
    const cap = $('pc-cap'), html = lines.filter(Boolean).map((p, i) => i ? `<span>${p}</span>` : p).join(''); if (cap.dataset.h !== html) { cap.dataset.h = html; cap.innerHTML = html; cap.className = 'pc-cap' + (id === 'rush' || id === 'catch' ? ' slow' : ''); void cap.offsetWidth; cap.classList.add('on'); }
    $('pc-slow').style.display = id === 'rush' || id === 'catch' ? 'block' : 'none';
  }

  /* ---------- the drive on one chart: where every throw went, measured from the line of scrimmage ---------- */
  function drawChart() {
    const d = S.drive, r = fit($('pc-cv')), x = r.x, w = r.w, h = r.h, th = d.snaps.map((c, k) => ({ c, k })).filter(o => o.c.k === 'pass' && has(o.c.air)), hi = Math.max(22, ...th.map(o => o.c.air + 6)), lo = Math.min(-9, ...th.map(o => o.c.air - 4)), PX = 10, PT = 30, PB = 14, X = v => PX + v / FW * (w - 2 * PX), Y = v => h - PB - (v - lo) / (hi - lo) * (h - PT - PB);
    x.fillStyle = '#143021'; x.fillRect(0, 0, w, h); x.font = '600 11px system-ui,sans-serif'; x.textBaseline = 'middle';
    for (let y = -5; y <= hi; y += 5) { x.strokeStyle = y === 0 ? BLUE : 'rgba(255,255,255,.16)'; x.lineWidth = y === 0 ? 2 : 1; x.beginPath(); x.moveTo(X(0), Y(y)); x.lineTo(X(FW), Y(y)); x.stroke(); x.fillStyle = y === 0 ? BLUE : 'rgba(255,255,255,.4)'; x.textAlign = 'left'; x.fillText(y === 0 ? 'line of scrimmage' : (y > 0 ? '+' : '') + y, X(1), Y(y) - 8); }
    x.lineWidth = 1; x.strokeStyle = 'rgba(255,255,255,.12)'; for (const vx of [FW / 3, 2 * FW / 3]) { x.beginPath(); x.moveTo(X(vx), PT); x.lineTo(X(vx), h - PB); x.stroke(); }
    x.fillStyle = 'rgba(255,255,255,.5)'; x.textAlign = 'center'; ['left', 'middle', 'right'].forEach((s, i) => x.fillText(s.toUpperCase(), X(FW / 6 + i * FW / 3), 16));
    const seen = {}; for (const o of th) { const c = o.c, zone = ZONE[c.loc] ? c.loc : 'middle', n = seen[zone] = (seen[zone] || 0) + 1, px = X(ZONE[zone] + ((n - 1) % 4 - 1.5) * 3.1), py = Y(c.air), col = c.int ? RED : c.td ? GOLD : c.cmp ? '#f4ecd9' : 'rgba(255,255,255,.75)';
      x.beginPath(); x.arc(px, py, 11, 0, 7); if (c.cmp || c.int) { x.fillStyle = col; x.fill(); } else { x.strokeStyle = col; x.lineWidth = 2; x.stroke(); x.lineWidth = 1; }
      x.fillStyle = c.cmp || c.int ? '#1b1413' : '#fff'; x.font = '700 11px system-ui,sans-serif'; x.textAlign = 'center'; x.fillText(String(o.k + 1), px, py + 0.5); if (c.hg) { x.strokeStyle = GOLD; x.lineWidth = 1.5; x.beginPath(); x.arc(px, py, 14.5, 0, 7); x.stroke(); x.lineWidth = 1; } }
    const cmp = th.filter(o => o.c.cmp).length, other = d.snaps.map((c, k) => ({ c, k })).filter(o => !(o.c.k === 'pass' && has(o.c.air))), tm = $('pc-timer'); tm.dataset.h = ''; tm.innerHTML = ''; $('pc-slow').style.display = 'none';
    const cap = $('pc-cap'), html = `<b>Drive chart · ${cmp} of ${th.length} passing</b><span>Snaps in order, by depth and third of the field. Filled caught, open incomplete, gold touchdown, red intercepted. Gold ring: hinge snap.</span>${other.length ? `<span>Not on the chart: ${other.map(o => `${o.k + 1} ${o.c.k}${o.c.k === 'pass' ? '' : ' ' + (o.c.yds > 0 ? '+' : '') + (o.c.yds || 0)}`).join(', ')}.</span>` : ''}`;
    if (cap.dataset.h !== html) { cap.dataset.h = html; cap.innerHTML = html; cap.className = 'pc-cap on'; }
  }

  /* ---------- the grade and the facts under the diagram ---------- */
  const driveGrade = d => { const gs = d.snaps.map(c => [c.sh, gradeOf(d, c).total]).filter(x => has(x[1])), w = gs.reduce((a, x) => a + x[0], 0); return !gs.length || !has(d.grade) ? null : w ? Math.round(gs.reduce((a, x) => a + x[0] * x[1], 0) / w) : d.grade; };   // null when no snap on the drive carries a grade
  // a must-have drive that ended on a turnover its quarterback did not commit is in nobody's record
  const outLine = d => d.out ? `Left out of ${esc(d.qb)}'s must-have record: the drive ended when ${esc(surname(d.out[0]) || 'a teammate')} ${d.out[1] === 1 ? 'threw an interception' : 'lost a fumble'}${d.out[2] ? ' (film call)' : ''}.` : '';
  const share = what => `<p class="pc-share"><button class="btn" id="pc-link">Copy link to this ${what}</button></p>`;
  function panel() {
    const d = S.drive, won = d.fin[0] > d.fin[1] ? 'won' : d.fin[0] < d.fin[1] ? 'lost' : 'tied', out = $('pc-out');
    if (S.chart) { const rows = d.snaps.map((c, k) => { const sh = gradeOf(d, c); return `<tr data-k="${k}"><td class="num">${k + 1}</td><td>${DN[c.dn]} & ${c.tg}${c.hg ? ' <u>hinge</u>' : ''}</td><td>${c.k === 'pass' ? (c.cmp ? 'complete' : c.int ? 'intercepted' : 'incomplete') : c.k}${c.td ? ', TD' : ''}${has(sh.total) ? '' : ' <small>not his turnover</small>'}</td><td class="r num">${(c.yds > 0 ? '+' : '') + (c.yds || 0)}</td><td class="r num">${has(sh.total) ? sg(100 * c.wpa) : '–'}</td><td class="r num"><b>${show(sh.total)}</b></td></tr>`; }).join('');
      out.innerHTML = `<div class="pc-score"><b class="num">${show(driveGrade(d))}</b><span>drive grade</span><small>each snap's grade, weighted by how much of the team's chance was riding on it</small></div>${share('drive')}<div class="tbl" style="margin-top:12px"><table class="pc-tbl"><tr><th>#</th><th>Down</th><th>Play</th><th class="r">Yds</th><th class="r" title="Win probability added, in points">WP</th><th class="r">Grade</th></tr>${rows}</table></div>${d.out ? `<p class="pc-left">${outLine(d)} His snaps before it are graded on read, result and impact; how the drive ended is not held against him.</p>` : ''}<p class="pc-desc">Drive: ${esc((d.res || 'no score').toLowerCase())}. Game: ${won} ${d.fin[0]}-${d.fin[1]}. Tap a row to play that snap.</p>`; return; }
    const c = S.c, g = c.g, mine = film()[d.gid + '|' + c.i], sh = gradeOf(d, c), f = c.f || {}, ng = c.ng || {}, lg = S.file.lg || {}, df = c.df, rc = surname(c.rc), call = callOf(d, c), left = !has(sh.total); S.shown = sh;
    const bar = (l, v, note) => `<div class="pc-row"><span>${l}</span><i><em style="width:${has(v) ? v : 0}%"></em></i><b class="num">${has(v) ? Math.round(v) : '–'}</b><small>${note}</small></div>`;
    const dk = c.dn >= 3 && c.yl <= 20 ? `third-down defense ${ord(df.third)} and red-zone defense ${ord(df.rz)}` : c.dn >= 3 ? `third-down defense ${ord(df.third)}` : c.yl <= 20 ? `red-zone defense ${ord(df.rz)}` : `pass defense ${ord(df.pass)}`;
    const rush = c.k === 'sack' ? (f.qfs ? '' : 'sacked') : c.pr.hit === 1 ? 'hit on the play' : c.pr.press === 1 ? 'pressured' : f.blitz > 0 ? 'blitzed' : '';
    const add = Math.round(100 * (g.mult - 1)), upTxt = [`${esc(S.name(df.t))} ${dk} of ${df.n}`, rush, `a spot quarterbacks win ${c.x}% of the time`].filter(Boolean).join(', ');
    const pending = c.to && call && (call === 'not_his') !== !!c.nh;   // a film call made here that the site has not been rebuilt with yet
    const whose = !c.to ? '' : `<label for="pc-ft">Whose turnover</label><div><select id="pc-ft"><option value="">As recorded: ${c.nh ? 'not on him' : 'on him'}</option><option value="not_his"${call === 'not_his' ? ' selected' : ''}>Film says: not on him</option><option value="his"${call === 'his' ? ' selected' : ''}>Film says: on him</option></select></div>`;
    const hard = add === 0 ? `Adds nothing: ${upTxt}.` : g.th > 0 ? `Adds ${add}% to the grade: ${Math.round(g.up)} for what he was up against (${upTxt}) and ${Math.max(0, add - Math.round(g.up))} for completing ${an(c.cp)} ${c.cp}% throw.` : `Adds ${add}% to the grade for what he was up against: ${upTxt}.`;
    const next = c.td ? 'Touchdown.' : c.nx ? `Led to ${DN[c.nx[0]]} & ${c.nx[1]} at ${spot(c.nx[2])}.` : c.int || c.fum ? 'Gave the ball away.' : 'Last snap of the drive.';
    const facts = [];
    if (has(c.pr.ttt)) facts.push(`Time to throw on this snap: ${c.pr.ttt.toFixed(1)}s${has(ng.ttt) ? ` · his average this game ${ng.ttt.toFixed(2)}s` : ''}${has(lg.ttt) ? ` · league ${lg.ttt.toFixed(2)}s` : ''}`); else if (has(ng.ttt)) facts.push(`Time to throw, his average this game: ${ng.ttt.toFixed(2)}s${has(lg.ttt) ? ` · league ${lg.ttt.toFixed(2)}s` : ''}. The number for this snap is published after the season.`);
    if (has(ng.iay)) facts.push(`Air yards per throw this game: ${ng.iay.toFixed(1)}${has(c.air) ? ` · this throw ${c.air}` : ''}${has(ng.ats) ? ` · ${sg(ng.ats)} to the sticks on average` : ''}`);
    if (has(ng.xc)) facts.push(`Expected completion rate of his throws this game: ${ng.xc.toFixed(0)}%${has(ng.cx) ? ` · he finished ${sg(ng.cx)} points against it` : ''}${has(ng.agg) ? ` · ${ng.agg.toFixed(0)}% into tight windows` : ''}`);
    if (has(ng.sep)) facts.push(`${esc(rc)} this game: ${ng.sep.toFixed(1)} yards of separation${has(lg.sep) ? ` (league ${lg.sep.toFixed(1)})` : ''}${has(ng.cush) ? `, ${ng.cush.toFixed(1)} of cushion at the snap` : ''}`);
    const ours = [`${esc(S.name(df.t))} defense, of ${df.n}: ${ord(df.pass)} against the pass, ${ord(df.third)} on third down, ${ord(df.rz)} in the red zone`, `Quarterbacks win this down, distance, field position and game state ${c.x}% of the time`, has(c.cp) ? `Completion probability of this throw: ${c.cp}%` : '', has(c.xyac) && has(c.yac) ? `After the catch: ${c.yac}, against ${c.xyac.toFixed(1)} expected` : ''].filter(Boolean);
    const filmBox = `<div class="pc-film"><label for="pc-fg">Your film grade for the read</label><div><input id="pc-fg" type="number" min="0" max="100" inputmode="numeric" placeholder="0-100" value="${mine && has(mine.g) ? mine.g : has(g.film) ? g.film : ''}"><input id="pc-fn" type="text" maxlength="80" placeholder="Why (optional)" value="${esc(mine ? mine.n || '' : g.note || '')}"><button class="btn" id="pc-fs">Save</button></div>${whose}<small id="pc-fm">${mine ? 'Saved in this browser. "Copy my film calls" on the team page puts them in the form the site reads.' : has(g.film) ? 'On the site already.' : c.to ? 'Did he make the right read? And was the turnover his? The play-by-play charges an interception to the passer and a fumble to whoever lost it; film can overrule it.' : 'Did he make the right read for the coverage? Averaged with the charting grade.'}</small></div>`;
    const tail = `${facts.length ? `<div class="pc-facts"><b>Next Gen Stats</b>${facts.map(t => `<p>${t}</p>`).join('')}</div>` : ''}<div class="pc-facts"><b>ChampCalc</b>${ours.map(t => `<p>${t}</p>`).join('')}</div><p class="pc-desc">${esc(c.d)}</p><p class="pc-desc">Reading the diagram: circles are the offense, crosses the defense, gold crosses rushed. The quarterback, the ball and the catch are placed from this play's own numbers. Linemen, box defenders and the coverage shell before the snap stand for charted counts, and nobody else's path is drawn.</p>`;
    if (left) { const a = Math.round(100 * c.wp), b = Math.round(100 * (has(c.wp1) ? c.wp1 : c.wp + c.wpa)), did = c.k === 'pass' && c.cmp ? `He completed the pass to ${esc(rc || 'his receiver')} for ${yd(c.yds || 0)}. ` : '', back = call === 'his' && c.nh, why = whyLeft(d, c);
      const note = back ? `<b>Your film call: this turnover is on him.</b> The play-by-play charged it to ${esc(lostBy(c))}, so the site has no grade for the snap yet. The grade and his numbers are filled in at the next build after the line is pasted into build/film-grades.csv.`
        : `<b>Not the quarterback's turnover.</b> ${did}${esc(why)}, so the play is left out of ${esc(d.qb)}'s win probability added, his EPA, his hinge snaps and his grades. No corrected number exists for a play like this, so it is omitted, not re-scored. The team's win probability went from ${a}% to ${b}%; that stays in the team's numbers${byFilm(d, c) ? '' : ' and with the player who lost the ball'}.${pending ? ' <i>This is your film call. It reaches the season numbers at the next build after the line is pasted into build/film-grades.csv.</i>' : ''}`;
      out.innerHTML = `<div class="pc-score left"><b class="num">–</b><span>not graded${c.hg ? ' · <u>hinge snap</u>' : ''} · ${c.sh}% of the team's chance riding</span><small>${back ? 'waiting for the next build' : esc(why)}</small></div>${share('snap')}
      <p class="pc-left">${note}</p>
      <div class="pc-bars">${bar('Read', sh.read, esc(g.why) + ' Shown for the record; it counts toward nothing on this snap.')}</div>${filmBox}${tail}`; }
    else out.innerHTML = `<div class="pc-score"><b class="num">${sh.total}</b><span>snap grade${c.hg ? ' · <u>hinge snap</u>' : ''} · ${c.sh}% of the team's chance riding</span><small>${Math.round(sh.base)} from read, result, impact${has(g.cons) ? ' and consequences' : ''} × ${g.mult.toFixed(2)} for difficulty</small></div>${share('snap')}
      ${pending ? `<p class="pc-left"><i>Your film call puts this turnover on him. Its grade and his numbers are filled in at the next build after the line is pasted into build/film-grades.csv.</i></p>` : ''}
      <div class="pc-bars">${bar('Read', sh.read, esc(g.why) + (has(sh.film) ? ` Charting ${has(g.read) ? g.read : '–'}, your film grade ${sh.film}.` : ''))}
      ${bar('Result', g.result, `${sg(c.epa, 2)} expected points.`)}${bar('Impact', g.impact, `${c.gap.toFixed(1)} points of win probability were riding on the snap; ${c.wz ? 'the model already had this touchdown all but counted, so the score is credited as no movement' : 'the play moved it ' + sg(100 * c.wpa)}.`)}
      ${has(g.cons) || !d.out ? bar('Consequences', g.cons, `${next}${c.pen ? ' ' + flag(c) + '.' : ''} Drive: ${esc((d.res || 'no score').toLowerCase())}. Game: ${won} ${d.fin[0]}-${d.fin[1]}.`) : bar('Consequences', null, `Left out. ${next} The drive ended when ${esc(surname(d.out[0]) || 'a teammate')} ${d.out[1] === 1 ? 'threw an interception' : 'lost a fumble'}, and that is not held against the quarterback.`)}
      ${bar('Difficulty', g.diff, `${hard}${c.k === 'pass' && !c.cmp ? ' A throw\'s own difficulty counts only when it is completed.' : ''} Difficulty never takes points off.`)}</div>${filmBox}${tail}`;
    $('pc-fs').onclick = () => { const v = $('pc-fg').value.trim(), t = $('pc-ft') ? $('pc-ft').value : '', o = film(), k = d.gid + '|' + c.i; if (v === '' && !t) delete o[k]; else o[k] = { g: v === '' ? null : clamp(Math.round(+v) || 0, 0, 100), n: $('pc-fn').value.replace(/[\r\n,]+/g, ' ').replace(/\s+/g, ' ').trim(), t }; const ok = keep(o); S.hold = false; chips(); panel(); draw(); if (!ok) $('pc-fm').textContent = 'This browser would not save it.'; };
  }
  function chips() { const d = S.drive; $('pc-snaps').innerHTML = d.snaps.map((c, k) => `<button data-k="${k}" aria-pressed="${!S.chart && k === S.i}" class="${c.hg ? 'hg' : ''}"><b class="num">${show(gradeOf(d, c).total)}</b>${c.cl.replace(/^Q\d |^OT /, '')}<small>${DN[c.dn]} & ${c.tg}</small></button>`).join('') + `<button data-k="chart" aria-pressed="${!!S.chart}"><b class="num">${show(driveGrade(d))}</b>Drive<small>chart</small></button>`;
    $('pc-sub').textContent = `${d.t}, ${d.sd === 0 ? 'tied' : 'down ' + -d.sd} · ${d.qb}${has(driveGrade(d)) ? ' · drive grade ' + driveGrade(d) : ''}`;
    const on = $('pc-snaps').querySelector('[aria-pressed="true"]'), nav = $('pc-snaps'); if (on) nav.scrollLeft = on.offsetLeft - nav.clientWidth / 2 + on.offsetWidth / 2; }
  // The address of a drive, and of a snap on it. While a card is open its history entry carries this, so the address bar can be shared.
  const linkOf = (file, d, i) => '#verse-' + file.team + '~' + file.season + '.' + String(d.key).replace(/[| :]/g, '.') + (i > 0 ? '.' + (i + 1) : '');
  function load(i, play) {
    const d = S.drive; cancelAnimationFrame(S.raf); clearTimeout(S.next); S.hold = false; S.chart = i === 'chart';
    if (pushed) { try { history.replaceState(history.state, '', linkOf(S.file, d, S.chart ? 0 : Math.max(0, Math.min(d.snaps.length - 1, i)))); } catch (e) { } }
    if (S.chart) { S.playing = false; chips(); panel(); $('pc-play').textContent = 'Play drive'; draw(); return; }
    S.i = clamp(i, 0, d.snaps.length - 1); S.c = d.snaps[S.i]; S.B = plan(S.c); S.G = geo(S.c); S.t = 0; S.last = 0;
    chips(); panel(); S.playing = play !== false && !calm(); if (!S.playing && play !== false) S.t = S.B.total;
    $('pc-play').textContent = S.playing ? 'Pause' : S.t >= S.B.total ? 'Replay' : 'Play'; draw(); if (S.playing) loop();
  }
  function loop() { cancelAnimationFrame(S.raf); S.last = 0; const step = ts => { if (!S || !S.playing || S.chart) return; if (S.last) S.t += Math.min(80, ts - S.last) * S.speed; S.last = ts;
    if (S.t >= S.B.total) { S.t = S.B.total; S.playing = false; draw(); $('pc-play').textContent = 'Replay'; if ($('pc-auto').checked && !S.hold) S.next = setTimeout(() => { if (S && !S.hold) load(S.i < S.drive.snaps.length - 1 ? S.i + 1 : 'chart'); }, 600); return; }
    draw(); S.raf = requestAnimationFrame(step); }; S.raf = requestAnimationFrame(step); }
  function teardown() { if (!S) return; cancelAnimationFrame(S.raf); clearTimeout(S.next); const back = S.back; S = null; const el = $('pc'); if (el) el.remove(); document.body.style.overflow = ''; if (back && back.focus && document.contains(back)) back.focus(); }
  // the phone's Back button closes the card instead of leaving the page: opening adds one history entry, closing takes it away
  function close(fromBack) { teardown(); if (pushed) { pushed = false; if (fromBack !== true) history.back(); } }
  // file: one team's cards for a season. key: "week|start of drive". ctx.name(ab) gives a team's name.
  function open(file, key, ctx, at0) {
    const drive = (file.drives || []).filter(d => d.key === key)[0]; if (!drive || !drive.snaps.length) return false; const back = S ? S.back : document.activeElement; teardown();
    const el = document.createElement('div'); el.id = 'pc'; el.className = 'pc'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Play card');
    const name = (ctx && ctx.name) || (a => a);
    el.innerHTML = `<div class="pc-in"><header class="pc-top"><div><b>${esc(file.season)} Week ${drive.w} ${drive.home ? 'v' : 'at'} ${esc(name(drive.opp))} · ${esc(drive.res || 'No score')}</b><span id="pc-sub"></span></div><button class="btn" id="pc-x">Close</button></header><nav class="pc-snaps" id="pc-snaps" aria-label="Snaps on this drive"></nav>
      <div class="pc-stage"><canvas id="pc-cv" role="img" aria-label="Diagram of the play"></canvas><div class="pc-timer" id="pc-timer"></div><div class="pc-slow" id="pc-slow">Slow motion</div><div class="pc-tag">Diagram from charted facts, not player tracking</div></div>
      <div class="pc-cap" id="pc-cap" aria-live="polite"></div>
      <div class="pc-ctl"><button class="btn" id="pc-prev">Prev</button><button class="btn" id="pc-play">Pause</button><button class="btn" id="pc-next">Next</button><button class="btn" id="pc-spd" aria-label="Playback speed">1x</button><label><input type="checkbox" id="pc-auto" checked> whole drive</label></div><div id="pc-out"></div></div>`;
    document.body.appendChild(el); document.body.style.overflow = 'hidden';
    S = { file, drive, name, speed: 1, t: 0, playing: true, chart: false, i: 0, back };
    if (!pushed) { try { history.pushState({ playcard: 1 }, '', linkOf(file, drive, at0 || 0)); pushed = true; } catch (e) { } }
    if (calm()) $('pc-auto').checked = false;
    $('pc-x').onclick = () => close(); $('pc-x').focus();
    // the card's address names this drive and snap (see linkOf); the button under the grade copies it
    el.addEventListener('click', e => { const b = e.target.closest('#pc-link'); if (!b) return; const label = b.textContent, done = ok => { b.textContent = ok ? 'Link copied' : 'Copy it from the address bar'; setTimeout(() => { if (document.contains(b)) b.textContent = label; }, 1800); }; try { navigator.clipboard.writeText(location.href).then(() => done(true), () => done(false)); } catch (err) { done(false); } });
    el.addEventListener('click', e => { if (e.target === el) return close(); const b = e.target.closest('[data-k]'); if (b) load(b.dataset.k === 'chart' ? 'chart' : +b.dataset.k); });
    el.addEventListener('focusin', e => { if (e.target.closest('.pc-film')) { S.hold = true; clearTimeout(S.next); } });       // never move on while a film grade is being typed
    $('pc-prev').onclick = () => load(S.chart ? S.drive.snaps.length - 1 : S.i - 1); $('pc-next').onclick = () => load(S.chart ? 0 : S.i < S.drive.snaps.length - 1 ? S.i + 1 : 'chart');
    $('pc-play').onclick = () => { clearTimeout(S.next); if (S.chart) return load(0); if (S.t >= S.B.total) { S.t = 0; S.playing = true; $('pc-play').textContent = 'Pause'; loop(); } else { S.playing = !S.playing; $('pc-play').textContent = S.playing ? 'Pause' : 'Play'; if (S.playing) loop(); } };
    $('pc-spd').onclick = () => { S.speed = S.speed === 1 ? 0.5 : S.speed === 0.5 ? 2 : 1; $('pc-spd').textContent = S.speed + 'x'; };
    load(at0 || 0); return true;
  }
  // a plain list of a season's drives, newest first, each opening its play card
  function list(el, file, ctx) {
    const ds = (file.drives || []).slice().reverse(); if (!ds.length) { el.innerHTML = '<div class="empty">No must-have drives on file.</div>'; return; }
    el.innerHTML = ds.map(d => `<button class="pc-item" data-pck="${esc(d.key)}" aria-label="Play this drive"><span><b style="color:var(--${d.pts ? 'ok' : 'bad'})">${esc(d.res || 'No score')}</b> · Week ${d.w} ${d.home ? 'v' : 'at'} ${esc(ctx.name(d.opp))} · ${esc(d.t)}, ${d.sd === 0 ? 'tied' : 'down ' + -d.sd}<br><span class="num">${esc(d.qb)} · ${d.snaps.length} snap${d.snaps.length === 1 ? '' : 's'}, ${d.snaps.filter(c => c.hg).length} hinge · drive grade ${show(driveGrade(d))}${d.out ? ' · left out of his record' : ''}</span></span><i aria-hidden="true">▶</i></button>`).join('');
    el.onclick = e => { const b = e.target.closest('[data-pck]'); if (b) open(file, b.dataset.pck, ctx); };
  }
  // lines for build/film-grades.csv from the film grades and turnover calls made in this browser: game_id,play_id,grade,turnover,note
  const exportFilm = () => { const o = film(), ks = Object.keys(o).sort(); return ks.map(k => { const p = k.split('|'); return `${p[0]},${p[1]},${has(o[k].g) ? o[k].g : ''},${o[k].t || ''},${String(o[k].n || '').replace(/,/g, ' ')}`; }).join('\n'); };
  document.addEventListener('keydown', e => { if (S && e.key === 'Escape') close(); });
  window.addEventListener('popstate', () => { if (pushed) { pushed = false; teardown(); } });
  window.addEventListener('resize', () => { if (S) draw(); });
  // seek(t) freezes the current snap at t milliseconds and returns its beats: used by the tests
  window.PlayCard = { open, list, close: () => close(), exportFilm, grade, seek: t => { if (!S || S.chart) return null; cancelAnimationFrame(S.raf); clearTimeout(S.next); S.playing = false; S.t = clamp(t, 0, S.B.total); draw(); return S.B.map(b => [b.id, b.a, b.d]); } };
})();
