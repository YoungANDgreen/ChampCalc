// Browser smoke test for a built site. Run after `node build/build.js`:
//   npm i --no-save playwright && npx playwright install chromium && node test/smoke.js
// Opens every section at phone width and reports page errors, sideways overflow, broken images and whether graphics export.
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', 'public'), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
const srv = http.createServer((q, s) => { let f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!path.extname(f)) f = path.join(f, 'index.html'); fs.readFile(f, (e, b) => { if (e) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); s.end(b); }); });
(async () => {
  await new Promise(r => srv.listen(8765, r));
  const { chromium } = require('playwright'), b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), out = [], errs = [];
  const pg = await b.newPage({ viewport: { width: 390, height: 844 } }); pg.on('pageerror', e => errs.push(String(e).slice(0, 200)));
  const probe = async tag => { await pg.waitForTimeout(+process.env.WAIT || 2500); const r = await pg.evaluate(() => { const q = s => Array.from(document.querySelectorAll(s)); return { w: document.documentElement.scrollWidth, imgs: q('img').length, broken: q('img').filter(i => i.complete && !i.naturalWidth).length, tiny: q('img').filter(i => i.naturalWidth > 0 && i.getBoundingClientRect().width < 12).length, nologo: q('.nologo').length, heads: q('.v-head').filter(i => i.naturalWidth > 0).length, cards: q('.v-card').length, rows: q('tr.row').length, clipped: q('.v-card h3, .v-card p, .v-points li, .v-edge, .v-kpis b').filter(e => e.scrollWidth > e.clientWidth + 1).length, title: document.title }; }); out.push(tag + ' ' + JSON.stringify(r)); };
  for (const h of ['verse', 'verse-clubs', 'verse-brady', 'verse-cards', 'verse-qb000039732', 'verse-matchups', 'verse-teams', 'verse-power', 'verse-players', 'verse-wpa', 'verse-records', 'verse-DEN', 'verse-NYJ', 'nfl', 'cfp', 'sec', 'glossary']) { await pg.goto('http://localhost:8765/#' + h); await pg.reload(); await probe(h); if (process.env.SHOTS) await pg.screenshot({ path: `${process.env.SHOTS}/s-${h}.png`, fullPage: true }); }
  await pg.goto('http://localhost:8765/#verse'); await pg.reload(); await pg.waitForTimeout(3000);
  const cors = await pg.evaluate(async () => { const t = u => new Promise(res => { if (!u) return res(null); const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => res(true); im.onerror = () => res(false); setTimeout(() => res('timeout'), 6000); im.src = u; }); const logo = document.querySelector('.v-card .logo img'), head = document.querySelector('.v-card .v-head'); return { logo: await t(logo && logo.src), head: await t(head && head.src) }; });
  out.push('canvas-safe images ' + JSON.stringify(cors));
  for (const wide of [false, true]) {
    await pg.locator('[data-save]').first().click(); await pg.waitForSelector('.v-gfxim img', { timeout: 20000 }); if (wide) { await pg.click('.v-gfx [data-f="1"]'); await pg.waitForTimeout(4500); }
    const g = await pg.evaluate(async () => { const im = document.querySelector('.v-gfxim img'); await im.decode(); return [im.naturalWidth, im.naturalHeight]; });
    const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('.v-gfx [data-d]')]); const f = `${process.env.SHOTS || '/tmp'}/g-${wide ? 'wide' : 'port'}.png`; await dl.saveAs(f);
    out.push(`graphic ${g.join('x')} ${fs.statSync(f).size} bytes ${dl.suggestedFilename()}`); await pg.click('.v-gfx [data-x]');
  }
  // the shell: the second row of navigation, the team directory, the index and its search, and Back
  await pg.goto('http://localhost:8765/#verse'); await pg.reload(); await pg.waitForSelector('#subnav .tab', { timeout: 15000 }); const pages = await pg.locator('#subnav .tab').count();
  await pg.click('#subnav [data-k="clubs"]'); await pg.waitForSelector('.club', { timeout: 15000 }); const clubs = await pg.locator('.club').count();
  await pg.click('#bar-find'); await pg.waitForSelector('#ix-q'); await pg.fill('#ix-q', 'record'); await pg.waitForTimeout(400); const hits = await pg.locator('#ix-body .ix-r').count();
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(400); await pg.goBack(); await pg.waitForTimeout(1200); const back = await pg.evaluate(() => location.hash);
  out.push('shell ' + JSON.stringify({ pages, clubs, hits, back })); if (pages < 8 || !clubs || !hits || back !== '#verse') errs.push('shell: navigation, index or Back is broken');
  console.log(out.join('\n')); console.log('page errors', JSON.stringify(errs)); await b.close(); srv.close(); if (errs.length) process.exit(1);
})().catch(e => { console.error('SMOKE FAILED', e); process.exit(1); });
