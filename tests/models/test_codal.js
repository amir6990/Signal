// Codal on the computer (hub/js/core/codal.js): the statement page's «var datasource», the basic-EPS row, TTM and the refusals.
// The fixtures below are WRITTEN FOR THIS TEST in the layout codalpy reads (sheets → tables → cells with row, value and period end);
// they are not copies of live Codal pages, which the cloud cannot reach. Offline, no packages. Usage: node tests/models/test_codal.js
const assert = require('assert');
const C = require('../../hub/js/core/codal.js');
let n = 0; const ok = (name, f) => { f(); n++; console.log('PASS ' + name); };

// one income-statement table: a label column and three period columns (current YTD, same YTD last year, last full year)
function cell(row, col, value, end) { return { rowSequence: row, columnSequence: col, value: value, periodEndToDate: end || '' }; }
function page(o) {
  const ends = o.ends || ['۱۴۰۴/۰۶/۳۱', '۱۴۰۳/۰۶/۳۱', '۱۴۰۳/۱۲/۲۹'], cells = [];
  (o.rows || []).forEach((r, i) => { cells.push(cell(i + 1, 1, r[0])); r.slice(1).forEach((v, j) => cells.push(cell(i + 1, j + 2, v, ends[j]))); });
  const ds = { title_Fa: o.title || '', period: o.period == null ? 6 : o.period, periodEndToDate: o.end || ends[0], yearEndToDate: o.yearEnd || '۱۴۰۴/۱۲/۲۹', isConsolidated: !!o.cons, isAudited: false,
    sheets: [{ code: 1, tables: [{ cells: cells }] }] };
  return '<html><script>var x = 1;\n var datasource = ' + JSON.stringify(ds) + ';\n var other = {a:1};</script></html>';
}
const ROWS = [['درآمدهای عملیاتی', '۱۲٬۰۰۰', '۹٬۰۰۰', '۲۰٬۰۰۰'], ['سود (زیان) خالص', '۳٬۰۰۰', '۲٬۰۰۰', '۵٬۰۰۰'],
  ['سود (زیان) پایه هر سهم ناشی از فعالیت‌های عملیاتی', '۲۸۰', '۱۹۰', '۴۷۰'], ['سود (زیان) پایه هر سهم ناشی از فعالیت‌های غیرعملیاتی', '۲۰', '۱۰', '۳۰'],
  ['سود (زیان) پایه هر سهم', '۳۰۰', '۲۰۰', '۵۰۰']];

ok('numbers: Persian digits, thousands marks, (negatives), not-a-number', () => {
  assert.strictEqual(C._num('۱٬۲۳۴'), 1234); assert.strictEqual(C._num('(1,234)'), -1234); assert.strictEqual(C._num('-۵٫۵'), -5.5);
  assert.strictEqual(C._num('سود'), null); assert.strictEqual(C._num(''), null); assert.strictEqual(C._num('12a'), null); });
ok('datasource: the object is cut out of the page, braces inside strings included', () => {
  const ds = C.datasource('var datasource = {"a":"x};{y","b":{"c":[1,2]}};'); assert.deepStrictEqual(ds, { a: 'x};{y', b: { c: [1, 2] } });
  assert.strictEqual(C.datasource('<html>no data</html>'), null); assert.strictEqual(C.datasource('var datasource = {bad json};'), null); });
ok('6-month statement: TTM = 6m + last full year − same 6m a year earlier', () => {
  const E = C.eps(C.datasource(page({ rows: ROWS })));
  assert.ok(E.ok, E.why); assert.strictEqual(E.cur, 300); assert.strictEqual(E.prevSame, 200); assert.strictEqual(E.fullYear, 500); assert.strictEqual(E.ttm, 600);
  assert.strictEqual(E.months, 6); assert.strictEqual(E.end, '1404/6/31'); });
ok('the total row is used, not its operating / non-operating parts or diluted EPS', () => {
  const R = ROWS.concat([['سود (زیان) تقلیل‌یافته (رقیق‌شده) هر سهم', '۲۹۰', '۱۹۵', '۴۹۰']]);
  assert.strictEqual(C.eps(C.datasource(page({ rows: R }))).ttm, 600); });
ok('12-month statement is its own TTM', () => {
  const E = C.eps(C.datasource(page({ period: 12, ends: ['۱۴۰۳/۱۲/۲۹', '۱۴۰۲/۱۲/۲۹'], rows: [['سود (زیان) پایه هر سهم', '۵۰۰', '۴۰۰']], yearEnd: '۱۴۰۳/۱۲/۲۹' })));
  assert.ok(E.ok); assert.strictEqual(E.ttm, 500); });
ok('fiscal year ending in Shahrivar: a 3-month statement to Azar uses the year that ended in Shahrivar', () => {
  const E = C.eps(C.datasource(page({ period: 3, ends: ['۱۴۰۴/۰۹/۳۰', '۱۴۰۳/۰۹/۳۰', '۱۴۰۴/۰۶/۳۱'], yearEnd: '۱۴۰۵/۰۶/۳۱', rows: [['سود پایه هر سهم', '100', '80', '(40)']] })));
  assert.ok(E.ok, E.why); assert.strictEqual(E.ttm, 100 - 40 - 80); });
ok('a loss: TTM is negative and P/E is not given', () => {
  const E = C.eps(C.datasource(page({ rows: [['سود (زیان) پایه هر سهم', '(50)', '20', '10']] }))); assert.strictEqual(E.ttm, -60); assert.strictEqual(C.pe(5000, E), null);
  assert.strictEqual(C.pe(6000, C.eps(C.datasource(page({ rows: ROWS })))), 10); });
ok('period length from the title when the field is missing', () => {
  const E = C.eps(C.datasource(page({ period: 0, title: 'اطلاعات و صورت‌های مالی میاندوره‌ای دوره ۶ ماهه منتهی به ۱۴۰۴/۰۶/۳۱', rows: ROWS }))); assert.ok(E.ok); assert.strictEqual(E.months, 6); });
ok('refuses, with a reason, instead of guessing', () => {
  const no = o => { const E = C.eps(C.datasource(page(o))); assert.strictEqual(E.ok, false); assert.ok(E.why && E.why.length > 5); return E.why; };
  assert.ok(/پیدا نشد/.test(no({ rows: [['سود (زیان) خالص', '1', '2', '3']] })));
  assert.ok(/سال قبل/.test(no({ ends: ['۱۴۰۴/۰۶/۳۱', '۱۴۰۲/۰۶/۳۱', '۱۴۰۳/۱۲/۲۹'], rows: ROWS })));
  assert.ok(/سال مالی کامل/.test(no({ ends: ['۱۴۰۴/۰۶/۳۱', '۱۴۰۳/۰۶/۳۱', '۱۴۰۲/۱۲/۲۹'], rows: ROWS })));
  assert.ok(/دو عدد/.test(no({ rows: ROWS.concat([['سود پایه هر سهم (تجدید ارائه شده)', '۳۰۰', '۲۱۰', '۵۰۰']]) })));
  assert.ok(/دورهٔ جاری/.test(no({ end: '۱۴۰۴/۰۳/۳۱', rows: ROWS })));
  assert.strictEqual(C.eps(null).ok, false); });
ok('12-month statement with a restated earlier year beside the old figure: its own year is enough', () => {
  const E = C.eps(C.datasource(page({ period: 12, ends: ['۱۴۰۵/۰۶/۳۱', '۱۴۰۴/۰۶/۳۱', '۱۴۰۴/۰۶/۳۱'], yearEnd: '۱۴۰۵/۰۶/۳۱', rows: [['سود (زیان) پایه هر سهم', '900', '700', '650']] })));
  assert.ok(E.ok, E.why); assert.strictEqual(E.ttm, 900);
  const X = C.eps(C.datasource(page({ period: 12, ends: ['۱۴۰۵/۰۶/۳۱', '۱۴۰۵/۰۶/۳۱', '۱۴۰۴/۰۶/۳۱'], yearEnd: '۱۴۰۵/۰۶/۳۱', rows: [['سود (زیان) پایه هر سهم', '900', '700', '650']] }))); assert.ok(!X.ok && /دو عدد/.test(X.why)); });
ok('which letters are statements, and their order', () => {
  const L = [{ title: 'توضیحات در خصوص اطلاعات و صورت های مالی منتشر شده', t: '9', url: 'u', code: 'ن-۲۶' }, { title: 'افشای اطلاعات بااهمیت - (صورتهای مالی حسابرسی شده شرکت های وابسته)', t: '8', url: 'u', code: 'ن-۲۰' },
    { title: 'صورت‌های مالی دوره ۶ ماهه منتهی به ۱۴۰۵/۰۳/۳۱ (اصلاحیه)', t: '1405/09/20', url: 'a', code: 'ن-۱۰' }, { title: 'صورت‌های مالی سال مالی منتهی به  ۱۴۰۵/۰۶/۳۱', t: '1405/08/20', url: 'b', code: 'ن-۱۰' }];
  assert.deepStrictEqual(C._statements(L).map(x => x.url), ['b', 'a']); });
ok('keys are read without regard to case or «_» (snake_case page)', () => {
  const ds = { period: 12, period_end_to_date: '1403/12/29', year_end_to_date: '1403/12/29', sheets: [{ tables: [{ cells: [
    { row_sequence: 1, value: 'سود پایه هر سهم' }, { row_sequence: 1, value: '700', period_end_to_date: '1403/12/29' }] }] }] };
  assert.strictEqual(C.eps(ds).ttm, 700); });
ok('letters: search answer → list; statements picked by title; sheet 1 on codal.ir', () => {
  const j = { Total: 3, Page: 1, Letters: [
    { Symbol: 'فولاد', Title: 'اطلاعات و صورت‌های مالی میاندوره‌ای دوره ۶ ماهه منتهی به ۱۴۰۴/۰۶/۳۱ (حسابرسی نشده)', PublishDateTime: '۱۴۰۴/۰۷/۲۹ ۱۸:۲۲:۰۱', Url: '/Reports/Decision.aspx?LetterSerial=abc&rt=0&let=6&ct=0&ft=-1', LetterCode: 'ن-۱۰' },
    { Symbol: 'فولاد', Title: 'زمان‌بندی پرداخت سود سهامداران', PublishDateTime: '۱۴۰۴/۰۵/۰۱', Url: '/Reports/Decision.aspx?LetterSerial=def', LetterCode: 'ن-۵۸' },
    { Symbol: 'فولاژ', Title: 'صورت‌های مالی سال مالی', PublishDateTime: '۱۴۰۴/۰۵/۰۱', Url: '/x' }] };
  const L = C._parseLetters(j, 'فولاد'); assert.strictEqual(L.length, 2); assert.strictEqual(L[0].t, '1404/07/29 18:22:01'); assert.ok(/^https:\/\/codal\.ir\/Reports\//.test(L[0].url));
  assert.deepStrictEqual(L.map(C._isStatement), [true, false]);
  const u = new URL(C._sheetUrl('https://www.codal.ir/Reports/Decision.aspx?LetterSerial=abc&SheetId=0')); assert.strictEqual(u.hostname, 'codal.ir'); assert.strictEqual(u.searchParams.get('SheetId'), '1');
  assert.throws(() => C._parseLetters({ nope: 1 }), /قالب/); });
ok('the P/E rows in the technical-analysis section use Codal when it is there, and say why when not', () => {
  const TA = require('../../hub/js/core/symta.js');
  const T = { ok: true, px: 6000, d: 20261213 }, E = C.eps(C.datasource(page({ rows: ROWS }))); E.title = 'صورت مالی ۶ ماهه';
  const sec = X => TA.lines(T, X).find(s => s.h === 'ارزش‌گذاری (P/E)');
  const a = sec({ codal: { eps: E } }); const pr = a.rows.find(r => r[0] === 'P/E چهار فصل اخیر (کدال)'); assert.ok(pr, 'TTM P/E row'); assert.ok(/^(10|۱۰)([.٫](0|۰))?$/.test(pr[1]), pr[1]);
  assert.ok(/افزایش سرمایه/.test(a.note));
  const b = sec({ codalWhy: 'کدال روی این رایانه در دسترس نبود: HTTP 403.' }); assert.ok(!b.rows.some(r => /کدال/.test(r[0]))); assert.ok(/HTTP 403/.test(b.note)); });
console.log('codal: ' + n + ' checks passed');
