/* The presentation file (ipo-desk/source/present_build.py) opened from disk in a real browser: both tabs, records, the refresh from its
 * sources, the BrsApi key, and the saved copy. The sources are stand-ins with the real field names. Pictures go to $SHOT_DIR.
 * Run: node tests/e2e/test_ipo_present.js */
const { chromium } = require('playwright'); const fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '../..'), DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ipo-present-')), F = path.join(DIR, 'present.html'), SHOTS = process.env.SHOT_DIR || DIR, KEY = 'test-key-0000';
execFileSync('python3', [path.join(ROOT, 'ipo-desk/source/present_build.py'), F]); const PD = JSON.parse(fs.readFileSync(F, 'utf8').split('id="PD">')[1].split('</script>')[0]);
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } else console.log('ok  ', m); }, url = (f) => 'file://' + encodeURI(f);
let mode = 'on'; const seen = [], errs = [], price = (r) => PD.live.rows[r.s].m * r.off * (r.ev || []).reduce((k, e) => k * e[1], 1) * (PD.live.rows[r.s].ev || []).reduce((k, e) => k * e.f, 1);
const J = (b, status) => ({ status: status || 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: JSON.stringify(b) });
async function launch() {
  const c = await chromium.launchPersistentContext(path.join(DIR, 'profile'), { viewport: { width: 1366, height: 768 }, acceptDownloads: true, locale: 'fa-IR' });
  await c.route(/^https?:/, (q) => { const u = q.request().url(); seen.push(u); if (mode === 'off') return q.abort();
    if (/ipo-live\.json/.test(u)) { const j = JSON.parse(JSON.stringify(PD.live)); j.session = 20270102; j.index *= 1.01; for (const [n, x] of Object.entries(j.rows)) if (!x.halt && n !== HALT) { x.m = +(x.m * 1.02).toFixed(4); x.t = (x.t || []).concat([[20270102, x.m]]); x.g = 20270102; } return q.fulfill(J(j)); }
    if (/all\.json/.test(u)) return q.fulfill(J({ k: ['s', 'cl', 'mcap'], asOf: { date: 20261227 }, r: [['شیفته', 28010, 28010 * 24e8]] }));
    if (/BrsApi/i.test(u)) { if (!u.includes('key=' + KEY)) return q.fulfill(J({}, 400)); if (/Index/.test(u)) return q.fulfill(J([{ date: '1405-10-13', index: 12e6, state: 'باز' }]));
      const a = PD.rows.map((r) => ({ l18: r.s, pc: Math.round(price(r) * (r.s === 'آب' ? 0.5 : 1.05)), py: 1, tno: r.s === 'وفیروزه' ? 0 : 5, z: r.sh, id: 1 })); for (let i = 0; i < 120; i++) a.push({ l18: 'پر' + i, pc: 1000, py: 1000, tno: 1, z: 1e9, id: i }); return q.fulfill(J(a)); }
    return q.abort(); }); return c;
}
const HALT = 'وفیروزه';   // held back by the stand-ins, whatever the day's own data says of it
const st = (p) => p.evaluate(() => { const s = window.IPOP.state(); return { ses: s.SES, r: Object.fromEntries(s.R.map((r) => [r.s, { g: r.lastG, k: r.k, w: r.warn }])), txt: document.querySelector('.asof').innerText }; });
const has = (p) => p.evaluate(() => !!localStorage.getItem('ipo.brs.key'));
// letters over letters, text cut by its box, an ellipsis
const look = (p) => p.evaluate(() => { const bad = []; if (document.documentElement.scrollWidth > innerWidth + 1) bad.push('wide'); const root = document.querySelector('.sl.on') || document.querySelector('main');
  root.querySelectorAll('svg').forEach((s) => { const t = [...s.querySelectorAll('text')].map((e) => [e.textContent, e.getBoundingClientRect(), e.getAttribute('transform')]); for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) { const a = t[i][1], b = t[j][1], x = Math.min(a.right, b.right) - Math.max(a.left, b.left), y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); if (x > 3 && y > (t[i][2] ? 3 : a.height * 0.45)) bad.push(t[i][0] + ' / ' + t[j][0]); } });
  root.querySelectorAll('*').forEach((e) => { const c = getComputedStyle(e); if (c.textOverflow === 'ellipsis') bad.push('ellipsis'); if (e.clientWidth && c.overflowX === 'hidden' && e.scrollWidth > e.clientWidth + 1) bad.push('cut ' + e.className); }); if (/…|NaN|undefined|\[object/.test(root.innerText)) bad.push('text'); return bad; });
(async () => {
  let c = await launch(), p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  mode = 'off'; await p.goto(url(F)); await p.waitForTimeout(700); let s = await st(p); ok(s.ses === PD.live.session && /بدون اینترنت/.test(s.txt), 'offline: the figures in the file, and it says so');
  for (const [w, h] of [[1366, 768], [1920, 1080]]) { await p.setViewportSize({ width: w, height: h });
    for (const y of ['all', '1405', '1404']) { await p.click(`[data-ui=y][data-v="${y}"]`); for (const t of ['dash', 'list']) { await p.click(`[data-ui=tab][data-v=${t}]`); await p.waitForTimeout(200); const b = await look(p); ok(!b.length, `${w}×${h} ${t} ${y}: nothing overlaps or is cut ${b.slice(0, 4)}`); await p.screenshot({ path: path.join(SHOTS, `present-${w}-${t}-${y}.png`) }); } }
    await p.click('[data-ui=y][data-v=all]'); let bad = []; for (const r of PD.rows) { await p.evaluate((x) => { document.querySelector(`[data-o="${x}"]`).click(); }, r.s); const b = await look(p); if (b.length) bad.push(r.s + ': ' + b.slice(0, 2)); if (r.s === 'وفیروزه') await p.screenshot({ path: path.join(SHOTS, `present-${w}-record.png`) }); await p.click('#cl'); }
    ok(!bad.length, `${w}×${h}: all ${PD.rows.length} records are clean ${bad.slice(0, 5).join(' | ')}`); }
  await p.click('.c >> nth=0'); await p.keyboard.press('ArrowLeft'); ok(/۲ از ۵۰/.test(await p.innerText('.sh')), 'the arrow key goes to the next record'); await p.keyboard.press('Escape');
  mode = 'on'; seen.length = 0; await p.click('#rf'); await p.waitForFunction(() => window.IPOP.state().SES === 20270102, null, { timeout: 8000 }); s = await st(p);
  ok(!seen.some((u) => /BrsApi/i.test(u)), 'without a key BrsApi is not called; the daily file gives the new session'); ok(s.r[HALT].g === PD.live.rows[HALT].g, 'a halted name keeps its last trade');
  await p.click('#se'); await p.fill('#key', 'wrong'); await p.click('#ks'); await p.waitForFunction(() => /نپذیرفت/.test(document.querySelector('.msg').innerText)); ok(!(await has(p)), 'a refused key is not kept');
  await p.fill('#key', KEY); await p.click('#ks'); await p.waitForFunction(() => /کلید درست است/.test(document.querySelector('.msg').innerText), null, { timeout: 9000 }); s = await st(p);
  ok(s.ses === 20270103 && Math.abs(s.r['شیفته'].k / (PD.live.rows['شیفته'].m * 1.05) - 1) < 1e-3, 'with the key: BrsApi\'s session'); ok(s.r['آب'].w === 20270103 && s.r['آب'].g === 20270102, 'a halved price is not shown as a loss');
  ok(!(await p.content()).includes(KEY) && (await p.inputValue('#key')) === '', 'the key is not on the page');
  const [d] = await Promise.all([p.waitForEvent('download'), p.click('#sv')]), N = path.join(DIR, 'new.html'); await d.saveAs(N); ok(d.suggestedFilename() === 'IPO-1405-10-13.html' && !fs.readFileSync(N, 'utf8').includes(KEY), 'a new copy is saved, without the key'); await c.close();
  c = await launch(); p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); await p.goto(url(F)); ok(await has(p), 'the key is there after the browser is closed and opened');
  fs.mkdirSync(path.join(DIR, 'b')); fs.renameSync(F, path.join(DIR, 'b', 'moved.html')); await p.goto(url(path.join(DIR, 'b', 'moved.html'))); ok(await has(p), 'and after the file is moved (Chromium)');
  await p.waitForTimeout(2500); await p.click('#se'); await p.click('#kd'); ok(!(await has(p)), 'the key is deleted from the settings');
  mode = 'off'; await p.evaluate(() => localStorage.clear()); await p.goto(url(N)); await p.waitForTimeout(600); s = await st(p); ok(s.ses === 20270103 && Math.abs(s.r['شیفته'].k / (PD.live.rows['شیفته'].m * 1.05) - 1) < 1e-3, 'the saved copy opens offline with the new figures');
  ok(errs.length === 0, 'no page errors ' + errs.slice(0, 3)); await c.close(); console.log(fail ? 'FAILED ' + fail : 'ipo present: all passed'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
