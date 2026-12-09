// One-off, read-only probe #2 (2026-12-08, data-foundation thread). Question: does TSETMC's search list instruments that are not in today's
// feed (delisted / suspended), and does the history of such an instrument still load? Compact output, writes nothing to the repo.
const B = 'https://cdn.tsetmc.com/api/';
const get1 = async (p, ms) => { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); try { const r = await fetch(B + p, { signal: c.signal, headers: { 'user-agent': 'Mozilla/5.0', accept: 'application/json' } }); const tx = await r.text(); let j = null; try { j = JSON.parse(tx); } catch (e) {} return { status: r.status, j, bytes: tx.length }; } catch (e) { return { status: 0, j: null, bytes: 0 }; } finally { clearTimeout(t); } };
const get = async (p, ms = 25000, n = 3) => { for (let i = 1; ; i++) { const r = await get1(p, ms); if (r.status || i >= n) return r; await new Promise(z => setTimeout(z, 2000 * i)); } };
const log = (k, o) => console.log('R ' + k + ' ' + JSON.stringify(o));
const all = await get('ClientType/GetClientTypeAll');
const live = new Set(((all.j && all.j.clientTypeAllDto) || []).map(x => String(x.insCode)));
log('live', { status: all.status, n: live.size });
// sweep: Persian letters, plus two-letter combos of the most common letters, collecting every distinct instrument the search returns
const L = 'ابپتثجچحخدذرزسشصضطظعغفقکگلمنوهی'.split('');
const qs = [...L, ...L.slice(0, 30).flatMap(a => 'اوتمنرسبکشفگ'.split('').map(b => a + b))];
const seen = new Map(); let cap = 0, fails = 0;
let idx = 0;
await Promise.all(Array.from({ length: 4 }, async () => { while (idx < qs.length) { const q = qs[idx++]; const r = await get('Instrument/GetInstrumentSearch/' + encodeURIComponent(q), 25000, 2); const l = (r.j && r.j.instrumentSearch) || []; if (!r.status) fails++; if (l.length >= 40) cap++; for (const x of l) if (!seen.has(x.insCode)) seen.set(x.insCode, x); } }));
const arr = [...seen.values()];
const eq = arr.filter(x => (x.flow === 1 || x.flow === 2 || x.flow === 4) && !/^(ح|اختيار|آتي|مرابحه|اجاره|صندوق|گواهي|سلف|وام|اسناد|صکوک|منفعت|مشاركت|قرض)/.test(String(x.lVal30).trim()) && x.cgrValCotTitle !== 'بازار صندوق های قابل معامله');
log('sweep', { queries: qs.length, fails, capHits: cap, distinct: arr.length, inLive: arr.filter(x => live.has(String(x.insCode))).length, notLive: arr.filter(x => !live.has(String(x.insCode))).length, lastDate0: arr.filter(x => x.lastDate === 0).length, equityLike: eq.length, equityNotLive: eq.filter(x => !live.has(String(x.insCode))).length });
const notLiveEq = eq.filter(x => !live.has(String(x.insCode)));
// last close date for every not-live equity-like instrument (600-ish requests, 6 at a time): are any of them actually stopped?
const lastOf = new Map(); let k = 0;
await Promise.all(Array.from({ length: 6 }, async () => { while (k < notLiveEq.length) { const x = notLiveEq[k++]; const c = await get('ClosingPrice/GetClosingPriceDailyList/' + x.insCode + '/0', 25000, 2); const d = ((c.j && c.j.closingPriceDaily) || []).map(r => r.dEven).filter(Boolean).sort(); lastOf.set(x.insCode, { n: d.length, first: d[0] || null, last: d[d.length - 1] || null }); } }));
const stale = notLiveEq.filter(x => { const o = lastOf.get(x.insCode); return o && o.last && o.last < 20261120; });
const none = notLiveEq.filter(x => { const o = lastOf.get(x.insCode); return !o || !o.last; });
log('lastClose', { tested: notLiveEq.length, stale: stale.length, noRows: none.length, staleSample: stale.slice(0, 12).map(x => [x.insCode, x.lVal18AFC, x.lVal30, lastOf.get(x.insCode)]) });
// known merged / delisted names: does search find them, and does their history load?
const names = ['انصار', 'حكمت ايرانيان', 'قوامين', 'مهر اقتصاد', 'كوثر', 'بانك سرمايه', 'بانك دي', 'گروه صنعتي ملي', 'ايران ترانسفو', 'ملي صنايع مس', 'سايپا شيشه', 'نفت ايرانول'];
for (const nm of names) { const r = await get('Instrument/GetInstrumentSearch/' + encodeURIComponent(nm)); const l = ((r.j && r.j.instrumentSearch) || []).filter(x => x.flow === 1 || x.flow === 2).slice(0, 4);
  const out = []; for (const x of l) { const c = await get('ClosingPrice/GetClosingPriceDailyList/' + x.insCode + '/0'); const d = ((c.j && c.j.closingPriceDaily) || []).map(r => r.dEven).filter(Boolean).sort(); out.push([x.insCode, x.lVal18AFC, x.lVal30, d.length, d[0], d[d.length - 1]]); }
  log('named ' + nm, { found: l.length, out }); }
const mw = await get('ClosingPrice/GetMarketWatch?market=0&paperTypes[0]=1&showTraded=false&withBestLimits=false', 60000);
const rows = (mw.j && mw.j.marketwatch) || [];
log('marketwatch', { n: rows.length, withEps: rows.filter(r => r.eps).length, withPe: rows.filter(r => r.pe).length });
