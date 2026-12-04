/* ChampCalc NFL seeding engine. Shared by the build (node) and the browser.
   C = { n, div:[division idx per team], cf:[conference idx per team], played:[[away,home,res]] (res 1 home win, 0 away win, 2 tie),
         rem:[[away,home]], rate:[power rating], ab:[abbr], divName:[..], cfName:[..] }
   Implements the NFL division and wild-card tiebreakers through strength of schedule. The later steps use points
   scored and allowed, which a simulated game does not have, so ties that reach them are settled by rating and flagged. */
(function (root, factory) { if (typeof module !== 'undefined') module.exports = factory(); else root.NFL = factory(); })(this, function () {
  function make(C) {
    const n = C.n, rem = C.rem, R = rem.length, div = C.div, cf = C.cf, rate = C.rate;
    const bw = new Int8Array(n * n), bt = new Int8Array(n * n);
    const W0 = new Int16Array(n), L0 = new Int16Array(n), T = new Int16Array(n), dW0 = new Int16Array(n), dL0 = new Int16Array(n), dT = new Int16Array(n), cW0 = new Int16Array(n), cL0 = new Int16Array(n), cT = new Int16Array(n);
    for (const g of C.played) {
      const a = g[0], h = g[1], sd = div[a] === div[h], sc = cf[a] === cf[h];
      if (g[2] === 2) { bt[a * n + h]++; bt[h * n + a]++; T[a]++; T[h]++; if (sd) { dT[a]++; dT[h]++; } if (sc) { cT[a]++; cT[h]++; } continue; }
      const w = g[2] ? h : a, l = g[2] ? a : h; bw[w * n + l]++; W0[w]++; L0[l]++; if (sd) { dW0[w]++; dL0[l]++; } if (sc) { cW0[w]++; cL0[l]++; }
    }
    const w = new Int8Array(n * n), W = new Int16Array(n), L = new Int16Array(n), dW = new Int16Array(n), dL = new Int16Array(n), cW = new Int16Array(n), cL = new Int16Array(n), P = new Float64Array(n);
    const divTeams = [], cfDivs = [[], []]; for (let t = 0; t < n; t++) (divTeams[div[t]] = divTeams[div[t]] || []).push(t);
    divTeams.forEach((ts, d) => { cfDivs[cf[ts[0]]].push(d); });
    const dpos = new Int8Array(n), divOrder = [];
    let est = false;
    const q = x => Math.round(1e9 * x);
    function apply(p) {
      w.set(bw); W.set(W0); L.set(L0); dW.set(dW0); dL.set(dL0); cW.set(cW0); cL.set(cL0);
      for (let i = 0; i < R; i++) {
        const a = rem[i][0], h = rem[i][1], wi = p[i] ? h : a, lo = p[i] ? a : h;
        w[wi * n + lo]++; W[wi]++; L[lo]++; if (div[a] === div[h]) { dW[wi]++; dL[lo]++; } if (cf[a] === cf[h]) { cW[wi]++; cL[lo]++; }
      }
      for (let t = 0; t < n; t++) { const g = W[t] + L[t] + T[t]; P[t] = g ? q((W[t] + T[t] / 2) / g) : 0; }
    }
    const gp = (a, b) => w[a * n + b] + w[b * n + a] + bt[a * n + b];
    const pctOf = (wi, lo, ti) => (wi + lo + ti ? q((wi + ti / 2) / (wi + lo + ti)) : -1);
    function h2h(t, g) { let wi = 0, lo = 0, ti = 0; for (const o of g) if (o !== t) { wi += w[t * n + o]; lo += w[o * n + t]; ti += bt[t * n + o]; } return pctOf(wi, lo, ti); }
    function common(g, min) {
      const opp = []; for (let o = 0; o < n; o++) { if (g.indexOf(o) >= 0) continue; let all = true; for (const t of g) if (!gp(t, o)) { all = false; break; } if (all) opp.push(o); }
      if (!opp.length) return null;
      const vals = []; for (const t of g) { let wi = 0, lo = 0, ti = 0; for (const o of opp) { wi += w[t * n + o]; lo += w[o * n + t]; ti += bt[t * n + o]; } if (wi + lo + ti < min) return null; vals.push(pctOf(wi, lo, ti)); }
      return vals;
    }
    function sov(t) { let a = 0, b = 0; for (let o = 0; o < n; o++) { const k = w[t * n + o]; if (k) { a += k * (W[o] + T[o] / 2); b += k * (W[o] + L[o] + T[o]); } } return b ? q(a / b) : 0; }
    function sos(t) { let a = 0, b = 0; for (let o = 0; o < n; o++) { const k = gp(t, o); if (k) { a += k * (W[o] + T[o] / 2); b += k * (W[o] + L[o] + T[o]); } } return b ? q(a / b) : 0; }
    const names = g => g.map(t => C.ab[t]).join(', ');
    const LBL = { H2H: 'head-to-head', DIV: 'division record', COMMON: 'record in common games', CONF: 'conference record', SOV: 'strength of victory', SOS: 'strength of schedule' };
    function vals(step, g, wc) {
      switch (step) {
        case 'H2H': { const v = g.map(t => h2h(t, g)); return v.some(x => x < 0) ? null : v; }
        case 'DIV': return g.map(t => pctOf(dW[t], dL[t], dT[t]));
        case 'COMMON': return common(g, wc ? 4 : 1);
        case 'CONF': return g.map(t => pctOf(cW[t], cL[t], cT[t]));
        case 'SOV': return g.map(sov);
        case 'SOS': return g.map(sos);
      }
    }
    // returns the single best team of a tied group. wc=false: division procedure. wc=true: wild-card procedure.
    function tie(g, wc, log, tag) {
      for (;;) {
        if (g.length === 1) return g[0];
        let reduced = false;
        if (wc && g.length > 2) { // head-to-head sweep
          const k = g.length, beat = t => g.every(o => o === t || (w[t * n + o] > 0 && w[o * n + t] === 0 && bt[t * n + o] === 0)), lost = t => g.every(o => o === t || (w[o * n + t] > 0 && w[t * n + o] === 0 && bt[t * n + o] === 0));
          const s = g.find(beat); if (s !== undefined) { if (log) log.push(tag + ': ' + C.ab[s] + ' swept ' + names(g.filter(x => x !== s)) + ' head-to-head'); return s; }
          const z = g.find(lost); if (z !== undefined && k > 2) { if (log) log.push(tag + ': ' + C.ab[z] + ' drops out, swept head-to-head'); g = g.filter(x => x !== z); continue; }
        }
        const steps = wc ? (g.length === 2 ? ['H2H', 'CONF', 'COMMON', 'SOV', 'SOS'] : ['CONF', 'COMMON', 'SOV', 'SOS']) : ['H2H', 'DIV', 'COMMON', 'CONF', 'SOV', 'SOS'];
        for (const st of steps) {
          const v = vals(st, g, wc); if (!v) continue;
          let mx = -Infinity; for (const x of v) if (x > mx) mx = x;
          const top = g.filter((t, i) => v[i] === mx);
          if (top.length < g.length) { if (log) log.push(tag + ': ' + (top.length === 1 ? C.ab[top[0]] + ' wins on ' : names(g.filter(x => top.indexOf(x) < 0)) + ' out on ') + LBL[st]); g = top; reduced = true; break; }
        }
        if (!reduced) { est = true; const b = g.slice().sort((x, y) => rate[y] - rate[x])[0]; if (log) log.push(tag + ': ' + names(g) + ' still tied after strength of schedule. Points-based steps decide it; ' + C.ab[b] + ' is the estimate'); return b; }
      }
    }
    function order(group, wc, log, tag) { // full order of a tied group by repeated selection
      const out = []; let g = group.slice(); while (g.length) { const t = tie(g, wc, log, tag); out.push(t); g = g.filter(x => x !== t); } return out;
    }
    function rankDivs(log) {
      divTeams.forEach((ts, d) => {
        const ord = [], left = ts.slice();
        while (left.length) { let mx = -1; for (const t of left) if (P[t] > mx) mx = P[t]; const g = left.filter(t => P[t] === mx); (g.length > 1 ? order(g, false, log, C.divName[d]) : g).forEach(t => ord.push(t)); for (const t of g) left.splice(left.indexOf(t), 1); }
        divOrder[d] = ord; ord.forEach((t, i) => { dpos[t] = i; });
      });
    }
    // call apply(p) first. returns per conference the full order: seeds 1-4 division winners, 5-7 wild cards, then the rest.
    function seeds(log) {
      est = false; rankDivs(log); const out = [];
      for (let c = 0; c < 2; c++) {
        const res = []; let win = cfDivs[c].map(d => divOrder[d][0]);
        while (win.length) { let mx = -1; for (const t of win) if (P[t] > mx) mx = P[t]; const g = win.filter(t => P[t] === mx); const t = g.length > 1 ? tie(g, true, log, C.cfName[c] + ' seed ' + (res.length + 1)) : g[0]; res.push(t); win.splice(win.indexOf(t), 1); }
        let pool = []; for (const d of cfDivs[c]) for (let i = 1; i < divOrder[d].length; i++) pool.push(divOrder[d][i]);
        while (pool.length) {
          let mx = -1; for (const t of pool) if (P[t] > mx) mx = P[t];
          const g = pool.filter(t => P[t] === mx), reps = []; for (const t of g) { const i = reps.findIndex(r => div[r] === div[t]); if (i < 0) reps.push(t); else if (dpos[t] < dpos[reps[i]]) reps[i] = t; }
          const t = reps.length > 1 ? tie(reps, true, res.length < 7 && log ? log : null, C.cfName[c] + ' seed ' + (res.length + 1)) : reps[0]; res.push(t); pool.splice(pool.indexOf(t), 1);
        }
        out.push(res);
      }
      return { order: out, est };
    }
    return { n, R, W, L, T, dW, dL, dT, cW, cL, cT, P, apply, seeds, divOrder };
  }
  return { make };
});
