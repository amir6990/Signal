// Altis AMMIM: the Finance Hub AMMIM models (directive 34) run on Altis's own data. The model code is the vendored Hub code in this
// folder (cycles, modellab, ammim, ammimlab), unchanged; this file only builds each family's assets from Altis's stores:
//   hist store (hist/store.mjs): TGJU gold / FX, world markets, crypto, commodities, the two TSE indices, funds' TSETMC rows
//   shares file (shares.mjs export of the engine's panel): every share's TSETMC trading days
// family(f) returns { A, ext } in exactly the shape the Hub research harness built (research/refit/famlib.js), so the frozen
// pre-registered study applies unchanged (checked by tests/test_ammim_family.mjs).
const fs = require('fs'), path = require('path'), zlib = require('zlib');
globalThis.Hub = globalThis.Hub || {}; Hub.util = Hub.util || { store: { get: (k, d) => d, set: () => {} } };
['cycles', 'modellab', 'ammim', 'ammimlab'].forEach((m) => require(path.join(__dirname, m + '.js')));
const AM = Hub.ammim, AL = Hub.ammimlab;

const isF = (x) => typeof x === 'number' && isFinite(x), sgn = (x) => (x > 0 ? 1 : x < 0 ? -1 : 0);
function readJson(file) { let b = fs.readFileSync(file); if (b[0] === 0x1f && b[1] === 0x8b) b = zlib.gunzipSync(b); return JSON.parse(b.toString('utf8')); }
// split-adjusted daily series of one TSETMC instrument (the Hub's l27 prep: back-adjust by yclose / previous close)
function prep(rows) {
  const n = rows.length; let f = 1; const X = { d: [], o: [], h: [], l: [], c: [], v: [], val: [], lock: [] }, tmp = new Array(n);
  for (let i = n - 1; i >= 0; i--) {
    const r = rows[i], o = isF(r.open) && r.open > 0 ? r.open : r.close;
    tmp[i] = { d: r.date, o: o * f, h: (r.high || r.close) * f, l: (r.low || r.close) * f, c: r.close * f, v: r.vol || 0, val: r.val || 0, lock: r.high === r.low && r.yclose > 0 ? sgn(r.close - r.yclose) : 0 };
    if (i > 0 && r.yclose > 0 && rows[i - 1].close > 0 && Math.abs(r.yclose / rows[i - 1].close - 1) > 0.002) f *= r.yclose / rows[i - 1].close;
  }
  tmp.forEach((x) => ['d', 'o', 'h', 'l', 'c', 'v', 'val', 'lock'].forEach((k) => X[k].push(x[k]))); X.n = n; return X;
}
const tseRow = (r) => ({ date: r[0], open: r[1], high: r[2], low: r[3], close: r[4], yclose: r[5], vol: r[6], val: r[7] });
const NAMES = { mesghal: 'مثقال طلا', geram18: 'طلای ۱۸ عیار', geram24: 'طلای ۲۴ عیار', sekee: 'سکهٔ امامی', sekeb: 'سکهٔ بهار آزادی', nim: 'نیم‌سکه', rob: 'ربع‌سکه', gerami: 'سکهٔ گرمی', ons: 'انس جهانی طلا', price_dollar_rl: 'دلار آزاد', price_eur: 'یورو', price_aed: 'درهم', 'crypto-tether-irr': 'تتر (ریالی)', btc: 'بیت‌کوین', eth: 'اتریوم', brent: 'نفت برنت', wti: 'نفت WTI', ng: 'گاز طبیعی', ust10: 'بازده اوراق ۱۰ سالهٔ آمریکا', copper: 'مس', alu: 'آلومینیوم', 'i:tot': 'شاخص کل بورس', 'i:eqw': 'شاخص هم‌وزن بورس' };
const FAMILIES = ['gold', 'fx', 'crypto', 'cmdty', 'world', 'index', 'stock', 'eqfund', 'cfund', 'fixed'];

function open(o) {
  const S = o.hist && typeof o.hist === 'object' ? o.hist : readJson(o.hist), shares = o.shares;
  const px = (k) => { const s = S.series[k]; if (!s || !s.rows.length) throw new Error('history store has no ' + k); return s.rows; };
  const ser = (rows) => ({ d: rows.map((r) => r[0]), c: rows.map((r) => r[4]), h: rows.map((r) => (r[2] > 0 ? r[2] : r[4])), l: rows.map((r) => (r[3] > 0 ? r[3] : r[4])) });
  const mkA = (key, sym, rows) => Object.assign({ key, sym }, ser(rows)), g = (k) => mkA('g:' + k, NAMES[k] || k, px(k)), x = (k) => mkA('x:' + k, NAMES[k] || k, px(k));
  const tse = (list, sectorOf) => list.filter((s) => s.rows.length >= 750).map((s) => { const X = prep(s.rows.map(tseRow)); return { key: 's:' + s.sym, sym: s.sym, d: X.d, c: X.c, h: X.h, l: X.l, v: X.v, val: X.val, lock: X.lock, o: X.o, sector: sectorOf(s) || '-' }; });
  function family(f) {
    const usd = ser(px('price_dollar_rl')), ons = ser(px('ons'));
    if (f === 'gold') return { A: ['mesghal', 'geram18', 'geram24', 'sekee', 'sekeb', 'nim', 'rob', 'gerami'].map(g), ext: { usd, ons } };
    if (f === 'fx') return { A: ['price_dollar_rl', 'price_eur', 'price_aed', 'crypto-tether-irr'].map(g), ext: { usd, ons, teth: ser(px('crypto-tether-irr')) } };
    if (f === 'crypto') return { A: ['btc', 'eth'].map(x), ext: { btc: ser(px('btc')), eth: ser(px('eth')), ons } };
    if (f === 'cmdty') return { A: ['brent', 'wti', 'ng', 'copper', 'alu'].map(x), ext: { brent: ser(px('brent')), ons } };
    if (f === 'world') return { A: [g('ons'), x('ust10')], ext: { brent: ser(px('brent')) } };
    if (f === 'index') { const t = px('i:tot'), e = px('i:eqw'); return { A: [mkA('i:tot', NAMES['i:tot'], t), mkA('i:eqw', NAMES['i:eqw'], e)], ext: { usd, ons, tot: ser(t), eqw: ser(e) } }; }
    if (f === 'stock') {
      if (!shares) throw new Error('the stock family needs the shares file');
      const L = Array.isArray(shares) ? shares : readJson(shares);
      return { A: tse(L, (s) => S.sectors[String(s.ins)]), ext: { usd } };
    }
    const re = f === 'eqfund' ? /^(equity|mixed|index|sector|lev)$/ : f === 'cfund' ? /^(commodity|gold)$/ : f === 'fixed' ? /^fixed$/ : null;
    if (!re) throw new Error('unknown family ' + f);
    const L = Object.entries(S.funds).filter(([, m]) => re.test(m.ftype || '')).map(([sym, m]) => ({ sym, m, rows: (S.series['f:' + sym] || { rows: [] }).rows }));
    return { A: tse(L, (s) => s.m.sector), ext: f === 'cfund' ? { usd, ons, gold: ser(px('mesghal')) } : { usd } };
  }
  return { S, family };
}
module.exports = { AM, AL, open, prep, NAMES, FAMILIES, readJson };
