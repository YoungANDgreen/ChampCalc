// prints a compact view of the Verse output so a build can be sanity-checked from a terminal: node build/peek.js [week]
const fs = require('fs'), path = require('path'), D = path.join(__dirname, '..', 'public', 'data');
const v = JSON.parse(fs.readFileSync(path.join(D, 'verse.json'))), wk = +process.argv[2] || v.week, cut = (s, n) => String(s || '').slice(0, n);
console.log('season', v.season, 'default week', v.week, 'last', v.last, 'weeks', v.weeks.join(','), 'stories', v.stories.length, 'qbs', v.qbs.length, 'bytes', fs.statSync(path.join(D, 'verse.json')).size);
for (const s of v.stories.filter(s => s.week === wk)) console.log(`${s.rank} ${s.type} | ${s.headline} || ${cut(s.deck, 260)}${s.also ? ' ALSO ' + s.also.join(' / ') : ''}`);
console.log('--- QBs by WPA'); v.qbs.slice().sort((a, b) => b.wpa - a.wpa).forEach(q => console.log(`${q.name} ${q.team} db${q.db} epa ${q.epa} (#${q.epaRk}) wpa ${q.wpa} (#${q.wpaRk}) clutch ${q.clutchWpa} (#${q.clutchRk}) cpoe ${q.cpoe} garb ${q.garbShare} ${q.cmp}-${q.att} ${q.yds}y ${q.td}td ${q.int}int`));
console.log('--- teams by net EPA'); v.teams.slice().sort((a, b) => b.net - a.net).forEach(t => console.log(`${t.ab} ${t.w}-${t.l} ppg ${t.ppg} papg ${t.papg} oEpa ${t.oEpa} (#${t.rk.oEpa}) dEpa ${t.dEpa} (#${t.rk.dEpa}) oSuc ${t.oSuc} o3 ${t.o3} oTo ${t.oTo} dTo ${t.dTo} dSk ${t.dSk} oWpa ${t.oWpa} dWpa ${t.dWpa}`));
