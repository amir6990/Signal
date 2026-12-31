/* The parties of each offering (ipo-desk/source/parties.js): every cell of the shipped data splits into known firm names, spellings of
 * one firm meet in one name, a name with «و» inside stays whole, and what the reader types or brings from another device is kept and
 * joined safely. Run: node tests/ipo/test_ipo_parties.js */
const fs = require('fs'), path = require('path');
const R = path.resolve(__dirname, '../../ipo-desk');
const det = JSON.parse(fs.readFileSync(path.join(R, 'data/ipo-detail.json'), 'utf8')), src = fs.readFileSync(path.join(R, 'source/parties.js'), 'utf8');
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } else console.log('ok  ', m); };
const make = (store) => new Function('ls', 'isF', src + '\nreturn IPO_PT')((k, v) => { if (v === undefined) return store[k] ? JSON.parse(store[k]) : null; store[k] = JSON.stringify(v); }, (x) => typeof x === 'number' && isFinite(x));
const store = {}, P = make(store), names = (t) => P.split(t).p.map((x) => x.n);
const eq = (t, want) => ok(JSON.stringify(names(t)) === JSON.stringify(want), t + ' -> ' + names(t).join(' | '));

// every shipped cell: a firm type in front (an auditor has none), no list left inside a name, and one spelling per firm
const TYPE = /^(تأمین سرمایه|کارگزاری|بازارگردانی|مشاور سرمایه‌گذاری) \S/, WHOLE = ['بازارگردانی صباگستر نفت و گاز تأمین', 'بازارگردانی نماد صنعت و معدن', 'کارگزاری بانک صنعت و معدن'];
const by = {}, bad = []; let n = 0;
for (const [s, r] of Object.entries(det.rows)) for (const [k] of P.ROLES) { const c = r.f[k]; if (!c) continue; n++; const a = names(c.v);
  if (!a.length) bad.push(s + '.' + k + ' empty');
  for (const x of a) { if (k !== 'aud' && !TYPE.test(x)) bad.push(s + '.' + k + ': ' + x); if (/،|\(|\)| و /.test(x) && !WHOLE.includes(x)) bad.push(s + '.' + k + ' looks like a list: ' + x);
    const q = P.k0(x); if (by[q] && by[q] !== x) bad.push('two spellings: ' + by[q] + ' / ' + x); by[q] = x; } }
ok(n > 180 && !bad.length, n + ' cells, ' + Object.keys(by).length + ' firms' + (bad.length ? ': ' + bad.join('; ') : ''));
const cov = (k) => Object.values(det.rows).filter((r) => r.f[k]).length;
ok(cov('uw') === 50 && cov('adv') >= 49 && cov('appr') >= 46 && cov('mm') >= 43, 'offerings with a sourced name: ' + ['uw', 'adv', 'appr', 'mm'].map((k) => k + ' ' + cov(k)).join(', '));
for (const k of ['appr', 'uw', 'adv', 'mm', 'adm', 'aud']) for (const r of Object.values(det.rows)) if (r.f[k] && !det.src[r.f[k].s]) ok(false, 'source of ' + r.f[k].v);

eq('شرکت تامين سرمايه اميد (تا ۵۰٪ سهام عرضه)', ['تأمین سرمایه امید']);
ok(P.split('شرکت تأمین سرمایه امید (تا ۵۰٪ سهام عرضه)').note === 'تا ۵۰٪ سهام عرضه', 'the note in brackets is kept');
eq('تأمین سرمایه دماوند، تأمین سرمایه خلیج فارس و تأمین سرمایه کیمیا', ['تأمین سرمایه دماوند', 'تأمین سرمایه خلیج فارس', 'تأمین سرمایه کیمیا']);
eq('صندوق سرمایه‌گذاری اختصاصی بازارگردانی صبا گستر نفت و گاز تامین', ['بازارگردانی صباگستر نفت و گاز تأمین']);
eq('صندوق سرمایه‌گذاری اختصاصی فخر رضوی', ['بازارگردانی فخر رضوی']);
eq('کارگزاری لقمان و کارگزاری بانک صنعت و معدن', ['کارگزاری لقمان', 'کارگزاری بانک صنعت و معدن']);
eq('کارگزاری مفید، کارگزاری مفید', ['کارگزاری مفید']);
ok(names('کارگزاری آرمان بورس')[0] !== names('کارگزاری آرمون بورس')[0], 'two spellings no source joins stay apart');

// the reader's own entries
P.setOwn('درپاد', 'appr', '  تأمین سرمایه امین '); ok(P.mine('درپاد', 'appr') === 'تأمین سرمایه امین' && P.mine('درپاد', 'uw') === null, 'an entry is kept');
ok(make(store).mine('درپاد', 'appr') === 'تأمین سرمایه امین', 'and is there the next time');
const file = P.pack(), other = {}, Q = make(other);
Q.setOwn('داترا', 'mm', 'بازارگردانی مفید');
ok(Q.merge('\uFEFF' + file) === 1 && Q.mine('درپاد', 'appr') === 'تأمین سرمایه امین' && Q.mine('داترا', 'mm') === 'بازارگردانی مفید', 'a file from another device is joined to what is here');
ok(Q.merge(file) === 0, 'the same file again changes nothing');
const old = JSON.parse(file); old.set['درپاد'].appr = { t: 'قدیمی', at: 5 }; Q.merge(JSON.stringify(old)); ok(Q.mine('درپاد', 'appr') === 'تأمین سرمایه امین', 'an older entry does not replace a newer one');
for (const t of ['hello', '{"a":1}', '[]', JSON.stringify({ format: 'ipo-desk-companies', co: {} })]) { let e = ''; try { Q.merge(t); } catch (x) { e = x; } ok(typeof e === 'string' && e.length > 10, 'refused: ' + t.slice(0, 40)); }
Q.merge(JSON.stringify({ format: 'ipo-desk-parties', set: { 'درپاد': { zz: { t: 'x', at: 9e15 }, uw: 'x', adv: { t: 5 } }, 'x': [] }, alias: { a: 5, 'ب': 'ب' } })); ok(Q.mine('درپاد', 'uw') === null && Q.mine('درپاد', 'zz') === null, 'fields it does not know are dropped');
Q.merge(JSON.stringify({ format: 'ipo-desk-parties', alias: { 'کارگزاری آرمان بورس': 'کارگزاری آرمون بورس' } })); ok(Q.split('کارگزاری آرمان بورس').p[0].n === 'کارگزاری آرمون بورس', 'a joining of two names travels too');
Q.merge(JSON.stringify({ format: 'ipo-desk-parties', alias: { 'کارگزاری آرمون بورس': 'کارگزاری آرمان بورس' } })); ok(Q.split('کارگزاری آرمون بورس').p[0].n === 'کارگزاری آرمون بورس', 'and cannot run in a circle');
P.setOwn('درپاد', 'appr', ''); ok(P.mine('درپاد', 'appr') === null && !/درپاد/.test(store['ipo.parties.v1']), 'an emptied field goes back to the source');
console.log(fail ? 'FAILED ' + fail : 'ipo parties: all passed'); process.exit(fail ? 1 : 0);
