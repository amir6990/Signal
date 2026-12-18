// Altis progress window (relay-progress.js) against a tiny fake page: no Electron, no browser.
// The statuses are WRITTEN FOR THIS TEST in the shape relay.js status() returns.
// Usage: node tests/progress.test.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('PASS ' + m); };

function node(tag) {
  return { tag, className: '', textContent: '', style: {}, kids: [], onclick: null,
    append(...k) { this.kids.push(...k); }, replaceChildren(...k) { this.kids = k; },
    text() { return [this.textContent].concat(this.kids.map((k) => k.text())).join(' '); } };
}
async function render(status) {
  const ids = { now: node('p'), market: node('div'), back: node('div'), close: node('button') };
  const ctx = { document: { getElementById: (i) => ids[i], createElement: node }, window: { altisProgress: { get: async () => status }, close() {} },
    Intl, Date, Math, Number, String, isFinite, setInterval: () => 0, console };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'relay-progress.js'), 'utf8'), ctx);
  await new Promise((r) => setImmediate(r));
  const bars = []; (function walk(x) { if (x.tag === 'i') bars.push(x.style.width); x.kids.forEach(walk); })(ids.market);
  return { market: ids.market.text(), back: ids.back.text(), now: ids.now.text(), bars };
}
const fa = (x) => Number(x).toLocaleString('fa-IR');
(async () => {
  const t = Date.now();
  let r = await render({ busy: true, progress: { market: { step: 'names', session: '20261217', of: 800, kept: 200, done: 400, failed: 3, depth: 6, panelLast: '20261216', startedAt: t - 60000 } } });
  ok(r.market.includes(fa(50) + '٪'), 'market: percent of names read');
  ok(r.bars[0] === '50%', 'market: the bar is half full');
  ok(r.market.includes(fa(400) + ' از ' + fa(800)), 'market: read out of all');
  ok(r.market.includes(fa(400) + ' نماد'), 'market: names left');
  ok(r.market.includes(fa(200) + ' نماد') && r.market.includes('نگه داشته شد'), 'market: names kept from the earlier read of the same session');
  ok(r.market.includes('فقط داده‌های تازه') && r.market.includes(fa(6) + ' جلسهٔ آخر'), 'market: only the sessions after Altis\'s last one are read');
  ok(/دقیقه/.test(r.market), 'market: an estimate of the time left from the speed so far');
  ok(r.now.includes('در حال کار'), 'header: busy');

  r = await render({ busy: false, progress: { market: { step: 'sent', session: '20261217', of: 800, done: 800, kept: 0, depth: 6, panelLast: '20261216', finishedAt: t } } });
  ok(r.market.includes(fa(100) + '٪') && r.market.includes('فرستاده شد'), 'market: done and sent');

  r = await render({ busy: false, read: { session: '20261216', ok: 790, asked: 800 }, sent: { session: '20261216' }, progress: {} });
  ok(r.market.includes(fa(790) + ' از ' + fa(800)) && r.market.includes('آخرین فرستادن'), 'idle: the last read and send');

  r = await render({ busy: true, progress: { back: { step: 'rows', done: 30, of: 120, full: 20, recent: 100, held: { contracts: 900, rows: 40000 } } } });
  ok(r.back.includes(fa(25) + '٪') && r.back.includes(fa(30) + ' از ' + fa(120)), 'options history: rows read out of all');
  ok(r.back.includes(fa(90)), 'options history: left');
  ok(r.back.includes(fa(900) + ' قرارداد'), 'options history: what was held before');

  r = await render({ busy: true, progress: { back: { step: 'search', done: 0, of: 0 } } });
  ok(r.back.includes('۳۰ روز'), 'options history: no series searched again within 30 days');

  r = await render({ busy: false, back: { done: false, left: 5, contracts: 900, rows: 41000, added: { contracts: 2, rows: 900 } }, progress: { back: { step: 'paused', done: 115, of: 120 } } });
  ok(r.back.includes('اضافه‌شده در این نوبت') && r.back.includes(fa(900) + ' ردیف'), 'options history: rows added this run');

  r = await render({ busy: false, progress: { market: { step: 'error', why: 'net::ERR_CONNECTION_RESET', finishedAt: t } } });
  ok(r.market.includes('خطا') && r.market.includes('ERR_CONNECTION_RESET'), 'market: the error is shown');

  const html = fs.readFileSync(path.join(__dirname, '..', 'relay-progress.html'), 'utf8');
  ok(/default-src 'none'/.test(html) && /script-src 'self'/.test(html), 'page: no outside content');
  ok(!/amber|#f5a|#ffb|#fc0|orange/i.test(html), 'page: midnight colours, no amber');
  const pre = fs.readFileSync(path.join(__dirname, '..', 'relay-preload.js'), 'utf8');
  ok(/relay-progress\\\.html\$/.test(pre) && /relay:progress/.test(pre), 'preload: only the progress page gets the status');
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  ok(pkg.build.files.includes('relay-progress.html') && pkg.build.files.includes('relay-progress.js'), 'package: both files ship');
  console.log('\n' + n + ' checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
