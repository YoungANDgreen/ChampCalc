/* Play cards: every quarterback snap on a must-have drive, with what is publicly charted about it and a five-part grade.
   The drive and hinge rules are the ones in build/brady.js. Nothing here is player tracking: the site draws a diagram from
   these facts (where the ball was snapped and thrown, who rushed, what was recorded) and says so.
   Sources, all through nflverse:
     play-by-play           the play, air yards, completion probability, recorded quarterback hits and sacks, flags
     FTN charting (2022 on) hash, alignment, box and rush counts, blitzers, which read was thrown, catchable, throwaway
     participation file     time to throw, pressure, route, coverage and personnel on every play, from FTN Data
                            (CC BY-SA 4.0, credit "FTN Data via nflverse"). A season's file is published after that
                            season ends, so the current season has none of it until then
     Next Gen Stats         game averages for the passer and the receiver, and the league's season averages beside them
   The grade, 0 to 100:  total = average(read, result, impact, consequences) x difficulty multiplier (0.80 to 1.20)
     read          what the charting says about the decision and the throw, with nothing taken off for the kind of read
                   or for hypotheticals; averaged with the owner's film grade when build/film-grades.csv has one
     result        expected points added: 50 is break-even, +2 points or more is 100, -2 or worse is 0
     impact        share of what was riding on the snap that the play took or gave back, in win probability
     consequences  what followed: how the drive ended (60%) and how the game ended (40%)
     difficulty    how hard the snap was against every other graded snap of the season: the throw (completion probability),
                   the spot (how often quarterbacks win it), the defense (its rank for that kind of down) and the rush
   A first down by penalty is a first down: the flag is recorded on the card as a fact and nothing is taken off for it. */
const fs = require('fs'), path = require('path'), zlib = require('zlib'), B = require('./brady.js');
const NUM = ['week', 'qtr', 'down', 'ydstogo', 'yardline_100', 'game_seconds_remaining', 'score_differential', 'wp', 'wpa', 'epa', 'home_wp', 'fixed_drive', 'home_score', 'away_score', 'pass', 'rush', 'qb_dropback', 'qb_kneel', 'qb_spike', 'qb_scramble', 'two_point_attempt', 'complete_pass', 'incomplete_pass', 'interception', 'sack', 'yards_gained', 'air_yards', 'yards_after_catch', 'xyac_mean_yardage', 'cp', 'qb_hit', 'shotgun', 'first_down', 'touchdown', 'pass_touchdown', 'rush_touchdown', 'fumble_lost', 'third_down_converted', 'third_down_failed', 'penalty', 'penalty_yards'];
const STR = ['game_id', 'play_id', 'season_type', 'home_team', 'away_team', 'posteam', 'defteam', 'play_type', 'passer_id', 'rusher_id', 'receiver_id', 'receiver_player_name', 'fixed_drive_result', 'pass_location', 'pass_length', 'qb_hit_1_player_name', 'qb_hit_2_player_name', 'sack_player_name', 'half_sack_1_player_name', 'half_sack_2_player_name', 'interception_player_name', 'penalty_team', 'penalty_type', 'desc'];
const num = x => (x === undefined || x === '' || x === 'NA' ? null : +x), str = x => (x === undefined || x === 'NA' ? '' : x);
const clamp = (v, a = 0, b = 100) => Math.max(a, Math.min(b, v)), r1 = x => Math.round(x * 10) / 10, r3 = x => Math.round(x * 1000) / 1000;
const when = (qtr, gsr) => { const s = qtr >= 5 ? gsr : gsr - (4 - qtr) * 900; return (qtr >= 5 ? 'OT ' : 'Q' + qtr + ' ') + Math.floor(s / 60) + ':' + String(Math.round(s % 60)).padStart(2, '0'); };
const DRIVE_END = { Touchdown: 100, 'Field goal': 75, 'Missed field goal': 30, Punt: 25, 'End of half': 20, 'End of game': 20, 'Turnover on downs': 10, Turnover: 0, 'Opp touchdown': 0, Safety: 0 };
// The read, from charting alone: [score, why]. null when the snap was not charted.
// The score moves only on what the charters recorded about the decision and the throw itself: whose fault a sack was, whether
// the ball was catchable, whether he worked past his first option or made a play off schedule. It takes nothing off for the
// kind of read a throw went to (a checkdown grades like a first read), for where the ball landed against the sticks, for a
// judgement that a ball might have been intercepted, or for being intercepted. What a play cost is scored in result, impact
// and consequences, and the owner's film grade is where a wrong read is marked down.
const READ = { 1: 'First read', 2: 'Second read', DES: 'Designed throw', CHK: 'Checkdown', SD: 'Scramble drill' };
function readScore(c) {
  const f = c.f; if (!f) return [null, 'This snap has not been charted yet.'];
  if (c.k === 'sack') return f.qfs ? [15, 'Sack charted as the quarterback\'s fault.'] : [50, 'Sack not charged to the quarterback.'];
  if (c.k === 'run' || c.k === 'scramble') return [50 + (c.fd || c.td ? 20 : c.epa > 0 ? 10 : 0), (c.k === 'scramble' ? 'Scramble' : 'Quarterback run') + (c.td ? ' for the touchdown.' : c.fd ? ' that moved the chains.' : c.epa > 0 ? ' that gained ground.' : '.')];
  if (f.ta) return c.dn === 4 ? [20, 'Thrown away on fourth down.'] : (c.pr.hit || c.pr.press || f.oop) ? [55, 'Thrown away under the rush; no negative play.'] : [50, 'Thrown away; no negative play.'];
  const on = f.cat || c.cmp, rd = READ[f.read] || 'Throw'; let s, why;
  if (f.read === 'SD') { s = on ? 80 : 45; why = on ? 'Scramble drill: extended the play and put a catchable ball on a receiver.' : 'Scramble drill, ball not charted as catchable.'; }
  else { s = on ? (f.read === '2' ? 80 : 75) : 35; why = rd + (on ? ', catchable ball.' : ', ball not charted as catchable.'); }
  if (f.blitz > 0 && c.epa > 0) { s += 5; why += ' Beat the blitz.'; }
  return [clamp(s), why];
}
// who was on the field, from the participation file: '11' is one back and one tight end; dbs counts defensive backs
const count = (s, re) => { let n = 0; for (const part of s.split(',')) { const m = part.trim().match(/^(\d+)\s+(\S+)$/); if (m && re.test(m[2])) n += +m[1]; } return n; };
const pers = s => { if (!s || !/QB/.test(s)) return ''; const rb = count(s, /^(RB|FB|HB)$/), te = count(s, /^TE$/); return rb > 3 || te > 4 ? '' : String(rb) + String(te); };
const dbs = s => { if (!s) return null; const n = count(s, /^(CB|FS|SS|DB|S)$/); return n >= 3 && n <= 8 ? n : null; };
// total from the parts; the site recomputes it the same way when a film grade is typed in
const total = g => { const read = g.film === null || g.film === undefined ? g.read : g.read === null ? g.film : (g.read + g.film) / 2, parts = [read, g.result, g.impact, g.cons].filter(v => v !== null && v !== undefined); return Math.round(clamp(parts.reduce((a, b) => a + b, 0) / parts.length * g.mult)); };

async function seasonCards(season, h) {
  const { getBuf, REL, A, csv } = h, opt = async f => { try { return await f(); } catch (e) { return null; } };
  const pos = {}, name = {}; csv((await getBuf(`${REL}/players/players.csv`)).toString('utf8'), get => { const id = get('gsis_id'); if (id) { pos[id] = get('position'); name[id] = get('display_name'); } });
  const LV = JSON.parse(fs.readFileSync(path.join(__dirname, 'history', 'leverage.json'), 'utf8')); if (LV.v !== 3) throw new Error('leverage tables predate play cards');
  const gz = await getBuf(`${REL}/pbp/play_by_play_${season}.csv.gz`); if (!gz) throw new Error('no play-by-play for ' + season);
  const plays = []; csv(zlib.gunzipSync(gz).toString('utf8'), get => { const st = get('season_type'); if (st !== 'REG' || get('home_score') === '' || get('home_score') === 'NA') return; const p = {}; for (const k of NUM) p[k] = num(get(k)); for (const k of STR) p[k] = str(get(k)); B.tdFloor(p, B.scoredBy(p.touchdown, get('td_team'), p.posteam, p.defteam)); p.posteam = p.posteam ? A(p.posteam) : ''; p.defteam = p.defteam ? A(p.defteam) : ''; p.home_team = A(p.home_team); p.away_team = A(p.away_team); p.penalty_team = p.penalty_team ? A(p.penalty_team) : ''; plays.push(p); });
  if (plays.length < 2000) throw new Error('play-by-play too small for play cards');
  // charting, per-play timing and pressure, and Next Gen Stats by game: each one optional
  const ftn = await opt(async () => { const b = await getBuf(`${REL}/ftn_charting/ftn_charting_${season}.csv`); if (!b) return null; const M = new Map(), t = k => k === 'TRUE' ? 1 : 0; csv(b.toString('utf8'), get => { M.set(get('nflverse_game_id') + '|' + get('nflverse_play_id'), { hash: str(get('starting_hash')), qbl: str(get('qb_location')), bf: num(get('n_offense_backfield')), box: num(get('n_defense_box')), rush: num(get('n_pass_rushers')), blitz: num(get('n_blitzers')) || 0, mot: t(get('is_motion')), pa: t(get('is_play_action')), rpo: t(get('is_rpo')), scr: t(get('is_screen_pass')), oop: t(get('is_qb_out_of_pocket')), read: str(get('read_thrown')), cat: t(get('is_catchable_ball')), con: t(get('is_contested_ball')), cre: t(get('is_created_reception')), drop: t(get('is_drop')), ta: t(get('is_throw_away')), qfs: t(get('is_qb_fault_sack')) }); }); return M.size ? M : null; });
  const part = await opt(async () => { const b = await getBuf(`${REL}/pbp_participation/pbp_participation_${season}.csv`); if (!b || b.length < 100000) return null; const M = new Map(); csv(b.toString('utf8'), get => { const ttt = num(get('time_to_throw')), wp = get('was_pressure'), route = str(get('route')), cov = str(get('defense_coverage_type')); if (ttt === null && wp !== 'TRUE' && wp !== 'FALSE' && !route && !cov && !get('offense_formation')) return; M.set(get('nflverse_game_id') + '|' + get('play_id'), { ttt, press: wp === 'TRUE' ? 1 : wp === 'FALSE' ? 0 : null, route, cov, mz: str(get('defense_man_zone_type')), form: str(get('offense_formation')), box: num(get('defenders_in_box')), rush: num(get('number_of_pass_rushers')), pers: pers(str(get('offense_personnel'))), dbs: dbs(str(get('defense_personnel'))) }); }); return M.size ? M : null; });
  const LG = {}, lgAdd = (k, v, w) => { if (v === null || !w) return; const o = LG[k] || (LG[k] = [0, 0]); o[0] += v * w; o[1] += w; };
  const ngs = async (file, wt, pick) => opt(async () => { const z = await getBuf(`${REL}/nextgen_stats/${file}.csv.gz`); if (!z) return null; const M = {}; csv(zlib.gunzipSync(z).toString('utf8'), get => { if (+get('season') !== season || get('season_type') !== 'REG' || get('week') === '0') return; const w = num(get(wt)) || 0, o = pick(k => { const v = num(get(k)); return v === null ? null : Math.round(v * 100) / 100; }); for (const k in o) lgAdd(k, o[k], w); M[get('player_gsis_id') + '|' + get('week')] = o; }); return M; });
  const ngP = (await ngs('ngs_passing', 'attempts', g => ({ ttt: g('avg_time_to_throw'), iay: g('avg_intended_air_yards'), agg: g('aggressiveness'), ats: g('avg_air_yards_to_sticks'), xc: g('expected_completion_percentage'), cx: g('completion_percentage_above_expectation') }))) || {}, ngR = (await ngs('ngs_receiving', 'targets', g => ({ sep: g('avg_separation'), cush: g('avg_cushion'), yx: g('avg_yac_above_expectation') }))) || {};
  const lg = {}; for (const k in LG) lg[k] = Math.round(LG[k][0] / LG[k][1] * 100) / 100;
  const film = {}; { const f = path.join(__dirname, 'film-grades.csv'); if (fs.existsSync(f)) for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) { if (!line.trim() || line[0] === '#') continue; const m = line.match(/^([^,]+),([^,]+),(\d{1,3})(?:,(.*))?$/); if (m && m[1] !== 'game_id') film[m[1].trim() + '|' + m[2].trim()] = { g: clamp(+m[3]), n: (m[4] || '').replace(/^"|"$/g, '').trim() }; } }
  // drives, and the defenses each one faced
  const tr = B.tracker(); for (const p of plays) tr.push(p); const D = tr.end(); for (const d of D.values()) d.cost = B.isLive(d.wp0) && d.gsr !== null && d.qtr !== null ? B.costOf(d.wp0, LV.mf[B.dCell(d.wp0, d.gsr, d.qtr)] / 1000) : -1;
  const DEF = {}; for (const p of plays) { if (!p.defteam || p.epa === null) continue; const d = DEF[p.defteam] || (DEF[p.defteam] = { pn: 0, pe: 0, tn: 0, tc: 0, rn: 0, re: 0 }); if (p.qb_dropback === 1) { d.pn++; d.pe += p.epa; } if (p.down === 3 && (p.third_down_converted === 1 || p.third_down_failed === 1)) { d.tn++; d.tc += p.third_down_converted; } if (p.yardline_100 !== null && p.yardline_100 <= 20 && (p.pass === 1 || p.rush === 1)) { d.rn++; d.re += p.epa; } }
  const rank = f => { const o = {}; Object.keys(DEF).sort((a, b) => f(DEF[a]) - f(DEF[b])).forEach((t, i) => { o[t] = i + 1; }); return o; }, RK = { pass: rank(d => d.pe / (d.pn || 1)), third: rank(d => d.tc / (d.tn || 1)), rz: rank(d => d.re / (d.rn || 1)) }, NT = Object.keys(DEF).length;
  const fin = {}; for (const p of plays) if (!fin[p.game_id]) fin[p.game_id] = [p.home_team, p.home_score, p.away_score];
  // one card per graded quarterback snap on a must-have drive
  const cards = [];
  for (let pi = 0; pi < plays.length; pi++) { const p = plays[pi];
    if (!p.posteam || !B.gradable(p)) continue; const pid = p.qb_dropback === 1 && p.passer_id ? p.passer_id : (p.rush === 1 && p.rusher_id && pos[p.rusher_id] === 'QB' ? p.rusher_id : null); if (!pid) continue;
    const dv = D.get(p.game_id + '|' + (p.posteam === p.home_team ? 1 : 0) + '|' + p.fixed_drive); if (dv) { (dv.by = dv.by || {})[pid] = (dv.by[pid] || 0) + 1; if (!dv.p0) dv.p0 = p; }
    if (!B.isLive(p.wp) || !B.mustHave(dv, LV.bar) || !B.needs(p.score_differential)) continue;
    const cell = B.cellOf(p.wp, p.game_seconds_remaining, p.qtr, p.down, p.ydstogo, p.yardline_100), st = B.stake(p.wp, LV.up[cell] / 1000, LV.dn[cell] / 1000), key = p.game_id + '|' + p.play_id, F = ftn ? ftn.get(key) || null : null, P = part ? part.get(key) || null : null;
    const thrown = p.complete_pass === 1 || p.incomplete_pass === 1 || p.interception === 1, k = p.sack === 1 ? 'sack' : thrown ? 'pass' : p.qb_scramble === 1 ? 'scramble' : 'run', np = ngP[pid + '|' + p.week], nr = p.receiver_id ? ngR[p.receiver_id + '|' + p.week] : null;
    const c = { i: p.play_id, pid, dv, q: p.qtr, cl: when(p.qtr, p.game_seconds_remaining), dn: p.down, tg: p.ydstogo, yl: p.yardline_100, sd: p.score_differential, wp: r3(p.wp), wpa: r3(p.wpa), epa: Math.round(p.epa * 100) / 100, sh: Math.round(100 * st.share), gap: r1(100 * st.gap), hg: st.share >= LV.hbar ? 1 : 0, x: Math.round(LV.exp[cell] / 10),
      k, cmp: p.complete_pass === 1 ? 1 : 0, int: p.interception === 1 ? 1 : 0, td: p.pass_touchdown === 1 || p.rush_touchdown === 1 ? 1 : 0, fd: p.first_down === 1 ? 1 : 0, fum: p.fumble_lost === 1 ? 1 : 0, yds: p.yards_gained, air: thrown ? p.air_yards : null, yac: p.complete_pass === 1 ? p.yards_after_catch : null, xyac: p.complete_pass === 1 && p.xyac_mean_yardage !== null ? r1(p.xyac_mean_yardage) : null, loc: thrown ? (p.pass_location || '') : '', rc: thrown ? p.receiver_player_name : '', cp: thrown && p.cp !== null ? Math.round(100 * p.cp) : null, sg: p.shotgun === 1 ? 1 : 0,
      f: F, pt: P ? { form: P.form, cov: P.cov, mz: P.mz, route: P.route, pers: P.pers, dbs: P.dbs, box: P.box, rush: P.rush } : null,
      pr: { hit: p.qb_hit === 1 ? 1 : 0, by: [p.qb_hit_1_player_name, p.qb_hit_2_player_name].filter(Boolean).join(' and '), sby: [p.sack_player_name, p.half_sack_1_player_name, p.half_sack_2_player_name].filter(Boolean).join(' and '), press: P ? P.press : null, ttt: P ? P.ttt : null },
      ng: np || nr ? Object.assign({}, np || {}, nr || {}) : null,
      df: { t: p.defteam, pass: RK.pass[p.defteam], third: RK.third[p.defteam], rz: RK.rz[p.defteam], n: NT }, d: p.desc.replace(/^\(\d*:\d+\)\s*/, '').slice(0, 220) };
    // the offense's chance once the play was over, as the model has it. A touchdown the model scored as a loss of ground has
    // already been set to no movement where the play was read (brady.js tdFloor); the card is marked so it can say so.
    c.wp1 = r3(p.wp + (p.wpa0 !== undefined ? p.wpa0 : p.wpa)); if (p.wpa0 !== undefined) c.wz = 1;
    if (p.interception === 1 && p.interception_player_name) c.ib = p.interception_player_name;
    // a flag enforced on top of a play that stood, as recorded: which side, what for, how many yards
    if (p.penalty === 1 && p.penalty_type && (p.penalty_team === p.defteam || p.penalty_team === p.posteam)) c.pen = [p.penalty_team === p.defteam ? 1 : 0, p.penalty_type, p.penalty_yards || 0];
    // how hard: the throw, the spot, the defense for this kind of down, the rush
    const T = c.cp === null ? null : 1 - c.cp / 100, S = 1 - c.x / 100, dr = c.dn >= 3 && c.yl <= 20 ? (c.df.third + c.df.rz) / 2 : c.dn >= 3 ? c.df.third : c.yl <= 20 ? c.df.rz : c.df.pass, O = (NT + 1 - dr) / NT;
    const R = c.k === 'sack' || c.pr.hit || c.pr.press === 1 ? 1 : (F && (F.blitz > 0 || F.oop)) ? 0.6 : 0; c.raw = T === null ? 0.35 * S + 0.35 * O + 0.3 * R : 0.4 * T + 0.2 * S + 0.25 * O + 0.15 * R;
    // the snap this one led to: the offense's next down and distance on the same drive
    for (let j = pi + 1; j < plays.length && j < pi + 12; j++) { const q = plays[j]; if (q.game_id !== p.game_id) break; if (q.down === null || !q.posteam) continue; if (q.posteam === p.posteam && q.fixed_drive === p.fixed_drive) c.nx = [q.down, q.ydstogo, q.yardline_100]; break; }
    cards.push(c);
  }
  const sorted = cards.map(c => c.raw).sort((a, b) => a - b), pctOf = v => { let lo = 0, hi = sorted.length; while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] < v) lo = m + 1; else hi = m; } return Math.round(100 * lo / Math.max(1, sorted.length - 1)); };
  const teams = {};
  for (const d of D.values()) { if (!B.mustHave(d, LV.bar) || !d.by) continue; d.qbid = B.credit(d.by); }
  for (const c of cards) { const d = c.dv, f = fin[d.game], side = d.side, mine = side ? f[1] : f[2], theirs = side ? f[2] : f[1], gw = mine > theirs ? 100 : mine < theirs ? 0 : 50;
    const fl = film[d.game + '|' + c.i] || null, rs = readScore(c), g = { read: rs[0], why: rs[1], film: fl ? fl.g : null, note: fl ? fl.n : '', result: Math.round(clamp(50 + 25 * c.epa)), impact: Math.round(clamp(50 + 50 * (c.wpa * 100) / Math.max(1, c.gap))), cons: Math.round(0.6 * (DRIVE_END[d.res] === undefined ? 20 : DRIVE_END[d.res]) + 0.4 * gw), diff: clamp(pctOf(c.raw)) };
    g.mult = Math.round((0.8 + 0.4 * g.diff / 100) * 100) / 100; g.total = total(g); c.g = g;
    const tm = d.p0.posteam, T = teams[tm] || (teams[tm] = { season, team: tm, timed: !!part, charted: !!ftn, lg, drives: {} }), k = d.game + '|' + d.drive;
    const dc = T.drives[k] || (T.drives[k] = { key: d.p0.week + '|' + when(d.qtr, d.gsr), gid: d.game, w: d.p0.week, opp: d.p0.defteam, home: side, t: when(d.qtr, d.gsr), q0: d.qtr, gsr: d.gsr, sd: d.sd, cost: Math.round(100 * d.cost), res: d.res, pts: B.scored(d.res) ? 1 : 0, qb: name[d.qbid] || '', fin: [mine, theirs], snaps: [] });
    delete c.dv; delete c.raw; delete c.pid; dc.snaps.push(c); }
  for (const t in teams) { const ord = d => d.q0 >= 5 ? 10000 - d.gsr : 3600 - d.gsr, list = Object.values(teams[t].drives).sort((a, b) => a.w - b.w || ord(a) - ord(b)); for (const d of list) { const w = d.snaps.reduce((a, c) => a + c.sh, 0); d.grade = w ? Math.round(d.snaps.reduce((a, c) => a + c.sh * c.g.total, 0) / w) : null; delete d.gsr; delete d.q0; } teams[t].drives = list; }
  return { season, teams, cards: cards.length, timed: !!part, charted: !!ftn, films: Object.keys(film).length };
}
module.exports = { seasonCards, total, readScore };
