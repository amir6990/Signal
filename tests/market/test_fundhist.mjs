// Codal history, end to end without the network: market-desktop/history.js reads a fake Codal and saves its .ndjson.gz,
// then scripts/market/fundhist.mjs turns that file into point-in-time trailing EPS. The fake pages are written for this test in
// the layout Finance Hub's codal.js reads; they are not live Codal answers. Usage: node tests/market/test_fundhist.mjs
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const F = await import(path.join(ROOT, 'scripts', 'market', 'fundhist.mjs'));
const C = require(path.join(ROOT, 'market-desktop', 'codal.js'));
const H = require(path.join(ROOT, 'market-desktop', 'history.js'));
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('PASS ' + m); };

ok(JSON.stringify(F.pubDate('۱۴۰۴/۰۷/۲۹ ۱۸:۰۰:۰۰')) === JSON.stringify({ d: 20251021, t: '18:00', use: 20251022 }), 'publish date: 1404/07/29 18:00 is 2025-10-21, usable from the next day');

// one company, two letters: a 6-month statement (1404/06/31) and the year before it (1403/12/30)
const page = (ends, eps, period) => {
  const cells = [{ rowSequence: 1, columnSequence: 1, value: 'سود (زیان) پایه هر سهم' }];
  ends.forEach((e, j) => cells.push({ rowSequence: 1, columnSequence: j + 2, value: eps[j], periodEndToDate: e }));
  cells.push({ rowSequence: 2, columnSequence: 1, value: 'سود (زیان) خالص' }, { rowSequence: 2, columnSequence: 2, value: '۹۹۹', periodEndToDate: ends[0] });
  return '<script>var datasource = ' + JSON.stringify({ period, periodEndToDate: ends[0], yearEndToDate: period === 12 ? ends[0] : '۱۴۰۴/۱۲/۲۹', isConsolidated: false, sheets: [{ tables: [{ cells }] }] }) + ';</script>';
};
const PAGES = {
  s11: page(['۱۴۰۴/۰۶/۳۱', '۱۴۰۳/۰۶/۳۱', '۱۴۰۳/۱۲/۳۰'], ['۳۰۰', '۲۰۰', '۵۰۰'], 6),
  s10: page(['۱۴۰۳/۱۲/۳۰', '۱۴۰۲/۱۲/۲۹'], ['۵۰۰', '۴۰۰'], 12),
  s12: '<html>no table</html>'
};
const L = (tn, title, pub) => ({ Symbol: 'فولاد', TracingNo: tn, Title: title, PublishDateTime: pub, Url: '/Reports/Decision.aspx?LetterSerial=s' + tn });
const fake = (url) => { const u = new URL(url);
  const res = (b) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(b), text: () => Promise.resolve(typeof b === 'string' ? b : JSON.stringify(b)) });
  if (u.hostname === 'amir6990.github.io') return res({ k: ['s', 'ind', 'mcap'], r: [['فولاد', 'فلزات اساسی', 1]] });
  if (u.hostname === 'search.codal.ir') return res({ Page: 1, Letters: [
    L(12, 'صورت‌های مالی میاندوره‌ای ۳ ماهه منتهی به ۱۴۰۴/۰۳/۳۱', '1404/04/30 17:00:00'),
    L(11, 'صورت‌های مالی میاندوره‌ای ۶ ماهه منتهی به ۱۴۰۴/۰۶/۳۱', '1404/07/29 18:00:00'),
    L(10, 'صورت‌های مالی سال مالی منتهی به ۱۴۰۳/۱۲/۳۰ (حسابرسی شده)', '1404/03/01 10:00:00')] });
  return res(PAGES[u.searchParams.get('LetterSerial')]);
};
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fh-'));
const Cx = C.create({ fetch: fake, store: { get: (k, d) => d, set: () => true, flush: () => {} }, gap: 0, pace: { even: false } });
const Hx = H.create({ req: Cx.req, fetch: fake, codal: Cx._codal, dir, version: 'test' });
Hx._state().phase = 'list';
for (let i = 0; i < 20 && Hx._state().phase !== 'done'; i++) await Hx._step();
const gz = path.join(dir, 'h.ndjson.gz'); Hx.export(gz);

const { head, recs } = F.readFiles([gz, gz]);
ok(head.length === 2 && recs.length === 3, 'two copies of the same file merge to 3 letters');
const { by, sum } = F.build(recs, F.hubCodal());
const S = by['فولاد'];
ok(sum.opened === 2 && sum.noPage === 1 && sum.eps === 2 && sum.appDisagree === 0, 'EPS worked out again from the stored rows; matches what the app worked out');
ok(S.length === 2 && S[0].d === 20250522 && S[0].ttm === 500 && S[0].m === 12, 'the year to 1403/12/30, published 2025-05-22: TTM 500');
ok(S[1].ttm === 600 && S[1].cur === 300 && S[1].end === 14040631, 'six months to 1404/06/31: TTM 300 + 500 − 200 = 600');
ok(F.knownOn(S, 20251021) === S[0] && F.knownOn(S, 20251022) === S[1] && F.knownOn(S, 20250522) === null, 'known on a day: nothing on the publish day itself, the new figure from the next day');
console.log(n + ' checks passed');
