/* IPO Desk: the return since the offering, on today's shares. The page's own functions (ipo-desk/source/app.html) are run on the record data:
 * the offering price is multiplied by TSETMC's reference price ÷ last close of every halted event, so a capital increase or a dividend is
 * not read as a loss. Run: node tests/ipo/test_ipo_return.js */
const fs = require('fs'), path = require('path'), vm = require('vm');
const A = path.resolve(__dirname, '../../ipo-desk');
const src = fs.readFileSync(path.join(A, 'source/app.html'), 'utf8'), page = fs.readFileSync(path.join(A, 'index.html'), 'utf8');
const det = JSON.parse(fs.readFileSync(path.join(A, 'data/ipo-detail.json'), 'utf8')), base = JSON.parse(fs.readFileSync(path.join(A, 'data/ipo-data.json'), 'utf8'));
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } else console.log('ok  ', m); };
const line = (n) => { const l = src.split('\n').find((x) => x.startsWith('function ' + n + '(')); if (!l) throw new Error('no function ' + n); return l; };
const cut = src.slice(src.indexOf('function gday('), src.indexOf('function retNote('));
const C = { LV: { rows: {} }, FA: '۰۱۲۳۴۵۶۷۸۹', Date, Math, isFinite, String }; vm.createContext(C);
vm.runInContext('function isF(x){return typeof x==="number"&&isFinite(x)}function toEn(s){return String(s).replace(/[۰-۹]/g,function(d){return FA.indexOf(d)})}\n' + 'function fa(x){return x}\n' + line('g2j') + '\n' + line('nb') + '\n' + cut, C);
const row = (s, px) => { const b = base.rows.find((r) => r.sym === s); return Object.assign({}, b, { det: det.rows[s], px: px || null }); };
const near = (a, b, e) => Math.abs(a - b) <= e;

ok(page.includes(cut), 'index.html is built from this source');
// the report's returns, rebuilt from the offering price and TSETMC's events
const P = Object.entries(det.rows).filter(([, r]) => r.perf); let n = 0;
for (const [s, r] of P) { const v = C.retOf(row(s, { p: r.perf.pNow, jd: r.perf.asOf })); if (v && !v.warn && near(v.v * 100, r.perf.ret, 0.15)) n++; else ok(false, s + ' return ' + JSON.stringify(v) + ' record ' + r.perf.ret); }
ok(n === 31, 'all 31 offerings of the report: price ÷ adjusted offering price gives the record\'s return');
ok(P.filter(([, r]) => r.perf.retDeck != null).map(([s]) => s).join() === 'لبن' && det.conf['لبن'].some((x) => x.k === 'ret'), 'only لبن differs from the report, and the record says why');
const sh = C.retOf(row('شیفته', { p: 22460, jd: '1405/09/23' })); ok(near(sh.v, 2.048, 0.001) && sh.ev.length === 2 && sh.base === 15514, 'شیفته: 204.8%, not 44.8% (bonus shares 2x and a dividend)');
const ra = C.retOf(row('رهیاب', { p: 9660, jd: '1405/09/23' })); ok(near(ra.v, 1.221, 0.001) && Math.round(ra.adj) === 4350, 'رهیاب: 122.1%; shares sold for cash do not count as bonus');
for (const [s, r] of Object.entries(det.rows)) if (r.adj) { ok(det.src[r.adj.s] && /^1\d{3}\/\d\d\/\d\d$/.test(r.adj.to) || false, s + ' events have a source and an end date'); for (const e of r.adj.ev) if (!(e.p > 0 && e.r > 0 && e.r < e.p && e.d > base.rows.find((x) => x.sym === s).d && e.d <= r.adj.to)) ok(false, s + ' event ' + JSON.stringify(e)); }
ok(C.retOf(row('سلیمان', { p: 20000, g: 20261227, jd: '1405/10/06' })) === null, 'no price history: no return, instead of an unadjusted one');
// a price before an event uses only the events up to its own date
ok(near(C.retOf(row('شیفته', { p: 20500, jd: '1405/04/01' })).v, 20500 / 15514 - 1, 1e-9), 'an older price is not adjusted for a later event');
// something newer than the last known session: the number stays at that session and is marked
const S9 = det.rows['شیفته'].adj, v9 = S9.last / (15514 * S9.ev.reduce((k, e) => k * e.r / e.p, 1)) - 1;
const later = C.retOf(row('شیفته', { p: S9.last / 2, g: 20261230, jd: '1405/10/09' })); ok(later.warn && later.d === S9.to && near(later.v, v9, 1e-9), 'a halved price right after is not shown as a loss');
ok(C.retOf(row('شیفته', { p: S9.last, g: 20261230, jd: '1405/10/09', sh: S9.sh * 2 })).warn, 'a new share count is noticed');
const nx = C.retOf(row('شیفته', { p: S9.last * 1.03, g: 20261230, jd: '1405/10/09' })); ok(!nx.warn && nx.d === '1405/10/09', 'an ordinary later price is used');
// the daily computed file: its growth is the return, and its newer events are applied once
C.LV.rows['شیفته'] = { cloud: { g: 20261230, m: 4.5, ev: [{ g: 20261230, f: 0.5 }], sh: S9.sh * 2 } };
const cl = C.adjOf(row('شیفته')), pc9 = cl.last, r9 = C.retOf(row('شیفته', { p: pc9, g: 20261230, jd: '1405/10/09' }));
ok(near(r9.v, 3.5, 1e-9) && r9.ev.length === S9.ev.length + 1 && !r9.warn, 'the daily file: 4.5 times is a 350% return, with its own event counted once'); C.LV.rows = {};
// TSETMC's daily list, read on the device
const day = (g, c, y, t) => ({ dEven: g, pClosing: c, priceYesterday: y, zTotTran: t == null ? 9 : t });
let o = C.adjFrom([day(20261220, 5200, 5000), day(20260530, 10000, 9000), day(20260531, 10300, 10000), day(20260601, 10300, 10300, 0), day(20260602, 5150, 5150, 0), day(20260603, 5300, 5150), day(20260606, 5300, 5290)], '1405/03/09');
ok(o.adj.ev.length === 2 && o.adj.ev[0].d === '1405/03/13' && o.adj.ev[0].p === 10300 && o.adj.ev[0].r === 5150 && o.adj.ev[1].r === 5000 && o.adj.c0 === 10000, 'daily list: halted steps are events, a step over a weekend is not');
ok(C.adjFrom([day(20261113, 12830, 13180), day(20261114, 13180, 13180)], '1405/08/22').adj.ev.length === 0, 'a jump between two consecutive sessions is not an event');
ok(C.adjFrom([{ dEven: 20260530, pClosing: 10000 }, { dEven: 20260801, pClosing: 5000 }], '1405/03/09').adj === null, 'a list without reference prices gives no factor');
ok(C.adjFrom([day(20260615, 10000, 9000)], '1405/03/09').adj === null, 'a list that starts after the offering gives no factor');
console.log(fail ? 'FAILED ' + fail : 'ipo return: all passed'); process.exit(fail ? 1 : 0);
