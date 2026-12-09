// Survivorship-free price and flow history (2026-12-08). The market watch and the flow feed only list instruments that trade today, so every
// share that was delisted, merged or suspended earlier is missing from the stored history. TSETMC's instrument search still returns those
// instruments and ClosingPrice/GetClosingPriceDailyList still serves their full history (probe 2026-12-08: delisted banks such as Ansar and
// Sarmayeh load to their last session). The search returns at most 40 hits per query, so the universe is enumerated by prefix expansion.
//   node scripts/archive/universe-history.mjs [outDir]  →  universe.json.gz, prices-history.jsonl.gz, flows-extra.jsonl.gz, universe-manifest.json
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import crypto from 'node:crypto'; import { fileURLToPath } from 'node:url';

const API = 'https://cdn.tsetmc.com/api/';
export const CAP = 40;
const ALPHA = 'ابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهیآئ0123456789 '.split('');
// instrument types that are not shares: rights issues, options, futures, funds, sukuk, certificates, loans
const NOT_SHARE = /^(ح\s*[\.\s]|اختيار|اختیار|آتي|آتی|مرابحه|اجاره|صندوق|گواهي|گواهی|سلف|وام|اسناد|صکوک|صكوك|منفعت|مشاركت|مشارکت|قرض|س\.\s*صندوق|ETF)/;
export const normalize = s => String(s == null ? '' : s).replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\s+/g, ' ').trim();
export function isShare(x) {
  if (!x || (x.flow !== 1 && x.flow !== 2 && x.flow !== 4)) return false;
  const n = String(x.lVal30 || '').trim();
  if (NOT_SHARE.test(n)) return false;
  if (/صندوق/.test(String(x.cgrValCotTitle || ''))) return false;
  if (/ح$/.test(String(x.lVal18AFC || '').trim()) && /^ح/.test(n)) return false;
  return true;
}
// children of a capped query: append every letter. Pure so it can be tested offline.
export const expand = q => ALPHA.map(a => q + a);
export function summarise(rows) {
  const d = rows.map(r => Number(r.dEven)).filter(v => v > 19000000).sort((a, b) => a - b);
  return { n: d.length, first: d[0] || null, last: d[d.length - 1] || null };
}
export const status = (last, today) => !last ? 'noHistory' : last >= today - 10 ? 'active' : 'stopped';   // today = yyyymmdd; 10 calendar-day slack for holidays

async function get(p, ms = 25000) {
  const r = await fetch(API + p, { signal: AbortSignal.timeout(ms), headers: { 'user-agent': 'Mozilla/5.0', accept: 'application/json' } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
async function retry(fn, tries = 3) { let e; for (let i = 0; i < tries; i++) { try { return await fn(); } catch (x) { e = x; if (i < tries - 1) await new Promise(ok => setTimeout(ok, [2000, 8000][i])); } } throw e; }
async function pool(items, n, fn) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } })); }

async function enumerate(limit, deadline) {
  const seen = new Map(); let queue = ALPHA.filter(a => a !== ' '), q = 0, capped = 0, fails = 0, maxDepth = 0;
  const depthOf = s => s.length;
  while (queue.length && q < limit && Date.now() < deadline) {
    const batch = queue.splice(0, 200), next = [];
    await pool(batch, 8, async s => {
      q++; let list;
      try { list = (await retry(() => get('Instrument/GetInstrumentSearch/' + encodeURIComponent(s)))).instrumentSearch || []; } catch (e) { fails++; return; }
      for (const x of list) if (x && x.insCode != null && !seen.has(String(x.insCode))) seen.set(String(x.insCode), x);
      if (list.length >= CAP && depthOf(s) < 3) { capped++; maxDepth = Math.max(maxDepth, depthOf(s) + 1); next.push(...expand(s)); }
    });
    queue.push(...next);
    console.log('checkpoint queries', q, 'distinct', seen.size, 'shares', [...seen.values()].filter(isShare).length, 'queued', queue.length);
  }
  return { seen, queries: q, capped, fails, unfinished: queue.length, maxDepth };
}

export async function main(out) {
  fs.mkdirSync(out, { recursive: true });
  const started = Date.now(), deadline = started + 70 * 60e3, today = Number(new Date(Date.now() + 3.5 * 3600e3).toISOString().slice(0, 10).replace(/-/g, ''));
  const en = await enumerate(30000, deadline);
  console.log('enumerated', en.seen.size, 'instruments in', en.queries, 'queries;', en.capped, 'capped;', en.fails, 'failed;', en.unfinished, 'queued');
  const shares = [...en.seen.values()].filter(isShare);
  // flow feed membership: those already have their flow history in the flows-history release
  let live = new Set(); try { live = new Set(((await retry(() => get('ClientType/GetClientTypeAll'))).clientTypeAllDto || []).map(c => String(c.insCode))); } catch (e) { console.log('flow feed unavailable', e.message); }
  const prices = zlib.createGzip({ level: 9 }), flows = zlib.createGzip({ level: 9 });
  const pw = fs.createWriteStream(path.join(out, 'prices-history.jsonl.gz')), fw = fs.createWriteStream(path.join(out, 'flows-extra.jsonl.gz'));
  prices.pipe(pw); flows.pipe(fw);
  const meta = [], keysSeen = new Set(); let pRows = 0, fRows = 0, failed = 0;
  await pool(shares, 6, async x => {
    const id = String(x.insCode), m = { insCode: id, sym: normalize(x.lVal18AFC), name: normalize(x.lVal30), flow: x.flow, board: normalize(x.cgrValCotTitle), inFlowFeed: live.has(id) };
    try {
      const c = await retry(() => get('ClosingPrice/GetClosingPriceDailyList/' + id + '/0')), rows = c.closingPriceDaily || [];
      Object.assign(m, summarise(rows)); m.status = status(m.last, today);
      if (rows[0]) Object.keys(rows[0]).forEach(k => keysSeen.add(k));
      prices.write(JSON.stringify({ insCode: id, rows: rows.map(r => { const o = { ...r }; delete o.insCode; return o; }) }) + '\n'); pRows += rows.length;
      if (!m.inFlowFeed && rows.length) {   // the flow history of instruments outside today's flow feed (the delisted ones)
        try { const f = await retry(() => get('ClientType/GetClientTypeHistory/' + id)), fr = f.clientType || []; m.flowRows = fr.length; if (fr.length) { flows.write(JSON.stringify({ insCode: id, rows: fr }) + '\n'); fRows += fr.length; } } catch (e) { m.flowErr = String(e.message || e); }
      }
      try { const s = await retry(() => get('Instrument/GetInstrumentShareChange/' + id)); m.shareChanges = (s.instrumentShareChange || []); } catch (e) { m.shareChangeErr = String(e.message || e); }
    } catch (e) { m.err = String(e.message || e); failed++; }
    meta.push(m);
  });
  await new Promise(ok => { prices.end(); flows.end(); let n = 0; const d = () => { if (++n === 2) ok(); }; pw.on('close', d); fw.on('close', d); });
  meta.sort((a, b) => a.insCode.localeCompare(b.insCode));
  fs.writeFileSync(path.join(out, 'universe.json.gz'), zlib.gzipSync(JSON.stringify(meta)));
  const by = s => meta.filter(m => m.status === s).length, sha = f => crypto.createHash('sha256').update(fs.readFileSync(path.join(out, f))).digest('hex');
  const manifest = { at: new Date().toISOString(), today, searchQueries: en.queries, cappedQueries: en.capped, searchFailures: en.fails, unfinishedQueries: en.unfinished, distinctInstruments: en.seen.size, shares: shares.length,
    active: by('active'), stopped: by('stopped'), noHistory: by('noHistory'), failed, priceRows: pRows, flowRows: fRows, inFlowFeed: meta.filter(m => m.inFlowFeed).length, priceRowKeys: [...keysSeen].sort(),
    stoppedLastDateRange: [Math.min(...meta.filter(m => m.status === 'stopped').map(m => m.last)), Math.max(...meta.filter(m => m.status === 'stopped').map(m => m.last))],
    files: Object.fromEntries(['universe.json.gz', 'prices-history.jsonl.gz', 'flows-extra.jsonl.gz'].map(f => [f, { bytes: fs.statSync(path.join(out, f)).size, sha256: sha(f) }])) };
  fs.writeFileSync(path.join(out, 'universe-manifest.json'), JSON.stringify(manifest, null, 1));
  console.log(JSON.stringify(manifest));
  if (en.fails > en.queries * 0.02 || failed > shares.length * 0.05) { console.error('incomplete enumeration or too many failures'); process.exitCode = 2; }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv[2] || 'out/universe');
