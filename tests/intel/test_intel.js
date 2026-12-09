/* Economic Intelligence: pure tests (no browser). Run: node tests/intel/test_intel.js
 * Covers the three checks the acceptance suite asks of this feature:
 *   A04.6 every Fact in the brief links to a stored evidence record that has a tier and a date
 *   A04.7 the detectors fire on the pre-registered thresholds (replay on stored history, plus constructed series with known answers)
 *   A04.8 the brief builds with AI off; an AI line is only passed through when it is marked ai:true; no forecast is ever invented */
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
const D = require('../../hub/js/core/intel/detect.js'), B = require('../../hub/js/core/intel/brief.js');
const R = path.resolve(__dirname, '../..');
const J = f => JSON.parse(fs.readFileSync(path.join(R, f), 'utf8'));
const results = []; const t = (n, f) => { try { f(); results.push(['PASS', n]); } catch (e) { results.push(['FAIL', n, e.message]); } };
const bar = (i, c) => [20200106 + 0, c, c, c, c].map((x, k) => k === 0 ? +new Date(Date.UTC(2020, 0, 6 + 7 * i)).toISOString().slice(0, 10).replace(/-/g, '') : x);
const flat = (n, f) => Array.from({ length: n }, (_, i) => bar(i, f(i)));

t('D1 fires on a 3-sigma weekly jump and not on a 2-sigma one', () => {
  const base = i => 100 * Math.exp(0.01 * Math.sin(i * 1.7)), sd = Math.sqrt(Array.from({ length: 52 }, (_, i) => Math.pow(Math.log(base(i + 1) / base(i)), 2)).reduce((a, b) => a + b) / 51);
  const W = flat(60, base), jump = x => W.concat([bar(60, W[59][4] * Math.exp(x))]);
  assert.ok(D.d1(jump(4 * sd)).some(e => e.w === D.wk(bar(60, 1)[0])), 'big jump must fire');
  assert.ok(!D.d1(jump(1.5 * sd)).some(e => e.w === D.wk(bar(60, 1)[0])), 'small jump must not fire');
});
t('D3 fires when a ratio leaves its 52-week range', () => {
  const A = flat(70, i => 100 + (i === 69 ? 60 : Math.sin(i))), Bs = flat(70, () => 100);
  assert.ok(D.d3(A, Bs).length >= 1 && D.d3(A, Bs).slice(-1)[0].dir === 1);
  assert.strictEqual(D.d3(flat(70, i => 100 + Math.sin(i)), Bs).length, 0);
});
t('D4 fires only above the 90th percentile of the previous 104 weeks', () => {
  const calm = flat(120, i => 100 + Math.sin(i * 0.3)), wild = calm.concat(flat(6, i => 100 + (i % 2 ? 15 : -15)).map((b, i) => bar(120 + i, b[4])));
  assert.ok(D.d4(calm).length <= 0.2 * (calm.length - 106), 'a constant-volatility series fires at most about a tenth of weeks'); assert.ok(D.d4(wild).some(e => e.w >= D.wk(bar(120, 1)[0])), 'a volatility burst after calm must fire');
});
t('D6 needs 8 earlier weeks, then Poisson p < 0.01 and 2 outlets', () => {
  assert.strictEqual(D.d6([5, 6, 4], 3), null);
  assert.strictEqual(D.d6([5, 6, 4, 5, 7, 5, 6, 5, 20], 3).fires, true);
  assert.strictEqual(D.d6([5, 6, 4, 5, 7, 5, 6, 5, 20], 1).fires, false, 'one outlet is not enough');
  assert.strictEqual(D.d6([5, 6, 4, 5, 7, 5, 6, 5, 6], 3).fires, false);
  assert.ok(Math.abs(D.poissonTail(3, 2) - 0.3233) < 1e-3);
});
t('D7 needs two different detectors on linked series within 2 weeks', () => {
  const s = [{ det: 'D1', w: 100, d: 1, series: 'USD' }, { det: 'D1', w: 101, d: 2, series: 'USDT' }, { det: 'D3', w: 101, d: 2, series: 'USDT' }];
  assert.strictEqual(D.d7(s, () => true).length, 1); assert.strictEqual(D.d7(s, () => false).length, 0);
});
t('thresholds are the pre-registered ones (docs/intel/preregistration.md v0.1)', () => {
  const p = fs.readFileSync(path.join(R, 'docs/intel/preregistration.md'), 'utf8');
  assert.ok(/2\.5 x sd of the previous 52/.test(p) && D.P.d1Sigma === 2.5 && D.P.d1Win === 52); assert.ok(/abs\(z\) >= 2/.test(p) && D.P.d3Z === 2);
  assert.ok(/90th percentile of the previous 104/.test(p) && D.P.d4Pct === 0.9 && D.P.d4Look === 104); assert.ok(/< 0\.01/.test(p) && D.P.d6P === 0.01 && D.P.d6Base === 8);
});

const series = J('hub/data/tse.json').stores['hub.longview.v1'].data, map = J('hub/data/intel/transmission-map.json');
const news = fs.readdirSync(path.join(R, 'hub/data/intel')).filter(f => /^news-/.test(f)).flatMap(f => J('hub/data/intel/' + f).items);
const NOW = Date.parse('2026-12-08T12:00:00Z');
t('replay on stored history: the live brief finds detector events and every one maps to bars that exist', () => {
  const ev = B.events(series, 52 * 3); assert.ok(ev.length > 10, 'expected events over three years, got ' + ev.length);
  ev.forEach(e => { assert.ok(series[B.SERIES[e.series]].w.some(b => b[0] === e.d), 'event date is a real bar'); });
});
t('A04.6 every fact has evidence with tier and date; evidence ids resolve', () => {
  const b = B.build({ now: NOW, series, news, map, weeks: 60, backtest: { best: 1.28, required: 1.5 } });
  assert.ok(b.lines.filter(l => l.kind === 'fact').length > 3); assert.strictEqual(B.unsupportedFacts(b).length, 0);
  b.lines.forEach(l => l.evidence.forEach(i => { const r = b.evidence[i]; assert.ok(r && /^[ABC]$/.test(r.tier) && r.date > 0, 'bad evidence ' + i); if (r.type === 'news') assert.ok(r.url && r.title); }));
  const fake = { lines: [{ kind: 'fact', evidence: ['x'] }, { kind: 'fact', evidence: [] }], evidence: { x: { tier: 'B' } } }; assert.strictEqual(B.unsupportedFacts(fake).length, 2, 'the checker itself must catch missing date and empty evidence');
});
t('A05.5 ledger ranges reach the brief as labelled, evidenced forecast lines with no direction probability', () => {
  const f = { id: 'g|h20|20261209', asset: 'g:coin', h: 20, asOf: 20261209, range: { p80: [90, 110], p95: [80, 120] }, confirm: ['close above 110'], invalid: ['close outside 80 to 120'] };
  const b = B.build({ now: NOW, series, news, map, weeks: 6, ai: false, forecasts: { latest: [f, Object.assign({}, f, { h: 5 })] }, scenarios: { by: { 'g:coin': { active: 'bull' } } } });
  const fl = b.lines.filter(l => l.kind === 'forecast'); assert.strictEqual(fl.length, 1, 'only the 20-session range is listed');
  assert.ok(!fl[0].ai && fl[0].evidence.length === 1 && b.evidence[fl[0].evidence[0]].tier === 'A' && b.evidence[fl[0].evidence[0]].date > 0);
  assert.ok(/not a direction/.test(fl[0].text.en) && /bull/.test(fl[0].text.en) && !/probab/i.test(fl[0].text.en)); assert.strictEqual(fl[0].probability, undefined);
  assert.strictEqual(B.unsupportedFacts(b).length, 0);
});
t('A04.8 builds with AI off; no forecast lines; an AI line passes only if marked ai:true; detectors stated as unvalidated', () => {
  const b = B.build({ now: NOW, series, news, map, weeks: 6, ai: false, aiLines: [{ ai: true, kind: 'interp', text: { en: 'x', fa: 'x' }, evidence: [] }] });
  assert.strictEqual(b.status.aiOn, false); assert.ok(!b.lines.some(l => l.ai)); assert.ok(!b.lines.some(l => l.kind === 'forecast'));
  assert.ok(b.lines.some(l => l.kind === 'assumption' && /failed their pre-registered back-test/.test(l.text.en)));
  const c = B.build({ now: NOW, series, news, map, weeks: 6, ai: true, aiLines: [{ ai: true, kind: 'interp', text: { en: 'x', fa: 'x' }, evidence: [] }, { ai: false, kind: 'fact', text: { en: 'sneaky', fa: 's' }, evidence: [] }] });
  assert.strictEqual(c.lines.filter(l => l.ai).length, 1, 'only the line marked ai:true is passed through');
});

const brief = () => B.build({ now: NOW, series, news, map, weeks: 60, backtest: { best: 1.28, required: 1.5 } });
const anyEv = b => Object.keys(b.evidence).filter(k => b.evidence[k].type === 'price')[0];
t('analyst request: contains the rules, the 8 questions, the evidence ids, and no secrets', () => {
  const b = brief(), p = B.prompt(b); assert.ok(/REPLY WITH JSON ONLY/.test(p) && /1 what happened/.test(p) && /8 what evidence would confirm or invalidate/.test(p));
  assert.ok(p.includes(anyEv(b))); assert.ok(!/sk-ant|api[_-]?key|passphrase/i.test(p)); assert.ok(p.length < 60000, 'size ' + p.length);
});
t('analyst answer: a good answer is accepted, marked AI, and keeps its sources', () => {
  const b = brief(), id = anyEv(b), v = B.validate({ developments: [{ title: { en: 'Gold break', fa: 'گسست طلا' }, lines: [
    { kind: 'fact', text: { en: 'f', fa: 'ف' }, evidence: [id, 'ai:1'] }, { kind: 'interp', text: { en: 'i' }, evidence: [id] },
    { kind: 'forecast', text: { en: 'fc' }, horizon: '2-6 weeks', basis: 'judgment', probability: 0.9, confirm: ['coin +3%'], invalidate: ['ounce reverses'], evidence: [] }] }],
    newEvidence: [{ id: 'ai:1', url: 'https://example.com/a', title: 'T', date: '2026-12-01', src: 'example.com' }] }, b, NOW);
  assert.strictEqual(v.rejected.length, 0, JSON.stringify(v.rejected)); assert.ok(v.lines.every(l => l.ai === true)); assert.ok(v.evidence['ai:1'].unverified && v.evidence['ai:1'].tier === 'C');
  assert.strictEqual(v.lines[2].probability, undefined, 'a judgment forecast may not carry a probability');
  const merged = { lines: v.lines, evidence: Object.assign({}, b.evidence, v.evidence) }; assert.strictEqual(B.unsupportedFacts(merged).length, 0);
});
t('analyst answer: invented sources, bare facts and incomplete forecasts are rejected', () => {
  const b = brief(), id = anyEv(b), bad = [
    { kind: 'fact', text: { en: 'x' }, evidence: [] }, { kind: 'fact', text: { en: 'x' }, evidence: ['px:NOPE:20260101'] },
    { kind: 'fact', text: { en: 'x' }, evidence: ['ai:2'] }, { kind: 'forecast', text: { en: 'x' }, horizon: '1w', basis: 'judgment', confirm: ['a'], invalidate: [] },
    { kind: 'forecast', text: { en: 'x' }, basis: 'judgment', confirm: ['a'], invalidate: ['b'] }, { kind: 'prophecy', text: { en: 'x' } }, { kind: 'interp', text: {}, evidence: [id] }];
  const v = B.validate({ developments: [{ title: 'T', lines: bad }], newEvidence: [{ id: 'ai:2', url: 'http://insecure.example', title: 'x', date: '2026-12-01' }, { id: 'ai:3', url: 'https://x.example', title: 'x', date: '2030-01-01' }, { id: 'evil', url: 'https://x.example', title: 'x', date: '2026-12-01' }] }, b, NOW);
  assert.strictEqual(v.lines.length, 0, 'accepted: ' + JSON.stringify(v.lines)); assert.strictEqual(v.rejected.length, bad.length + 3); assert.deepStrictEqual(Object.keys(v.evidence), []);
});
t('analyst answer: garbage in, nothing out, no crash', () => { const b = brief(); [null, {}, { developments: 'x' }, { developments: [null, {}] }].forEach(a => assert.doesNotThrow(() => B.validate(a, b, NOW))); });
t('news intensity is not computed without 63 days of archive and says so', () => {
  const b = B.build({ now: NOW, series, news, map, weeks: 2 }); assert.ok(b.lines.some(l => /No intensity test yet/.test(l.text.en)));
});
t('the transmission map file is well formed', () => {
  assert.ok(map.events.length >= 25); map.events.forEach(e => { assert.ok(e.id && e.name.en && e.name.fa && e.effects.length && e.confirm.length, e.id); });
});
const L = require('../../hub/js/core/intel/ledger.js');
t('ledger: horizons parse, unparseable horizon has no due date', () => {
  const at = Date.UTC(2026, 11, 8);
  assert.strictEqual(L.parseHorizon('2 weeks', at), at + 14 * 864e5); assert.strictEqual(L.parseHorizon('by 2027-03-01', at), Date.UTC(2027, 2, 1));
  assert.strictEqual(L.parseHorizon('3 months', at), at + 90 * 864e5); assert.strictEqual(L.parseHorizon('soon', at), null); assert.strictEqual(L.parseHorizon('2020-01-01', at), null);
});
t('ledger: only forecasts register, ids stable, no duplicates, grading is by status only', () => {
  const rec = { at: NOW, lines: [{ kind: 'fact', text: { en: 'a' } }, { kind: 'forecast', dev: 'D', text: { en: 'f', fa: 'f' }, horizon: '1 week', basis: 'judgment', confirm: ['c'], invalidate: ['i'], evidence: [], ai: true }] };
  let led = L.add([], L.fromAnswer(rec)); assert.strictEqual(led.length, 1); assert.strictEqual(led[0].status, 'open'); assert.ok(led[0].due > NOW);
  assert.strictEqual(L.add(led, L.fromAnswer(rec)).length, 1);
  assert.strictEqual(L.dueNow(led, NOW).length, 0); assert.strictEqual(L.dueNow(led, NOW + 8 * 864e5).length, 1);
  assert.strictEqual(L.grade(led, led[0].id, 'maybe', NOW), null); assert.strictEqual(L.grade(led, 'nope', 'confirmed', NOW), null);
  led = L.grade(led, led[0].id, 'confirmed', NOW + 1, 'ok'); assert.strictEqual(led[0].status, 'confirmed'); assert.strictEqual(L.dueNow(led, NOW + 9e9).length, 0);
});
t('ledger: score, Wilson interval, Brier only with probabilities, small-sample note', () => {
  const mk = (st, p) => ({ status: st, basis: 'frequency', probability: p });
  const s = L.score([mk('confirmed', 0.8), mk('invalidated', 0.8), mk('confirmed'), mk('open'), mk('expired')]);
  assert.strictEqual(s.graded, 3); assert.strictEqual(s.confirmed, 2); assert.strictEqual(s.open, 1); assert.strictEqual(s.expired, 1);
  assert.ok(s.ci[0] < 2 / 3 && s.ci[1] > 2 / 3); assert.strictEqual(s.brierN, 2); assert.ok(Math.abs(s.brier - 0.34) < 1e-9); assert.ok(s.note);
  assert.strictEqual(L.score([]).rate, null);
});
t('feed for the portfolio alerts: tags, never alert severity, never tier A/B, stale items dropped', () => {
  const ev = [{ det: 'D1', series: 'USD', d: 20261201, w: 1 }, { det: 'D3', series: 'COIN', ratio: 'COIN/(OUNCE×USD)', d: 20261203, w: 1 }, { det: 'D1', series: 'USD', d: 20260101, w: 0 }];
  const conf = [{ det: 'D7', series: 'COIN', d: 20261203, with: ['D1:USD', 'D3:COIN'] }];
  const f = B.feed(ev, conf, Date.UTC(2026, 11, 8));
  assert.strictEqual(f.length, 2, 'old flag dropped; the flag inside a confluence is not repeated'); f.forEach(x => { assert.ok(['watch', 'elevated'].includes(x.severity)); assert.strictEqual(x.tier, 'C'); assert.ok(x.id && x.text.en && x.text.fa && x.asOf > 0 && /^#/.test(x.link)); assert.ok(Array.isArray(x.assets) && Array.isArray(x.classes) && Array.isArray(x.sectors)); });
  const c = f.find(x => x.severity === 'elevated'); assert.deepStrictEqual(c.classes.sort(), ['fx_ir', 'gold_ir']); assert.ok(c.assets.includes(B.SERIES.USD) && c.assets.includes(B.SERIES.COIN));
  assert.deepStrictEqual(B.feed([], [], NOW), []);
});
results.forEach(r => console.log(r.join(' | ').slice(0, 300))); const bad = results.filter(r => r[0] !== 'PASS'); console.log(`\n${results.length - bad.length}/${results.length} passed`); process.exit(bad.length ? 1 : 0);
