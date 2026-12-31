// Reads the public news feeds of Persian outlets and writes one file with their titles of the last three days. It does not sort or judge them.
//   node feeds.mjs OUT.json [--key CODE.txt] [--from DIR] [--more LIST.json] [--every MINUTES] [--max N]     --key: write it encrypted · --from: saved copies instead of the network · --more: further feeds, same shape as FEEDS
import fs from 'fs'; import path from 'path'; import zlib from 'zlib'; import { fileURLToPath } from 'url';
export const FEEDS = [['ایرنا', 0, 'https://www.irna.ir/rss/tp/5'], ['ایسنا', 0, 'https://www.isna.ir/rss/tp/14'], ['مهر', 0, 'https://www.mehrnews.com/rss/tp/8'], ['خبرآنلاین', 0, 'https://www.khabaronline.ir/rss'], ['عصر ایران', 0, 'https://www.asriran.com/fa/rss/allnews'], ['تابناک', 0, 'https://www.tabnak.ir/fa/rss/allnews'], ['باشگاه خبرنگاران', 0, 'https://www.yjc.ir/fa/rss/allnews']];
const ent = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', zwnj: '\u200c', laquo: '«', raquo: '»' };
const un = (s) => { let t = s.replace(/<!\[CDATA\[|\]\]>/g, ''); for (let i = 0; i < 2; i++) t = t.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, k) => k[0] === '#' ? String.fromCodePoint(k[1].toLowerCase() === 'x' ? parseInt(k.slice(2), 16) : +k.slice(1)) : ent[k.toLowerCase()] ?? m); return t.replace(/<!\[CDATA\[|\]\]>|<[^>]+>/g, '').replace(/\s+/g, ' ').trim(); };
const tag = (x, t) => (new RegExp(`<${t}\\b[^>]*>([\\s\\S]*?)</${t}>`, 'i').exec(x) || [])[1];
export function parse(xml, outlet, side, now = Date.now()) {
  const out = [];
  for (const x of xml.match(/<item\b[\s\S]*?<\/item>/gi) || []) {
    const t = un(tag(x, 'title') || ''), u = (un(tag(x, 'link') || '') || (/(?:^|>|\s)(https:\/\/[^\s<]+)/.exec(x.replace(/<(enclosure|media:[a-z]+)[^>]*>/gi, '')) || [])[1] || '').replace(/^http:/, 'https:'), d = Date.parse(un(tag(x, 'pubDate') || ''));
    if (!/^https:\/\/[^\s"<>]+$/.test(u) || t.length < 12 || t.length > 200 || !d || d > now + 36e5 || now - d > 72 * 36e5) continue;
    out.push({ o: outlet, side, t, u: u.replace(/&amp;/g, '&').replace(/[?&](utm_|maca|at_|traffic)[^&]*/g, ''), d: new Date(d).toISOString().slice(0, 16) + 'Z' });
  }
  return out;
}
async function main() {
  const a = process.argv.slice(2), opt = (k) => a.includes(k) ? a[a.indexOf(k) + 1] : null, dir = opt('--from'), list = FEEDS.concat(opt('--more') ? JSON.parse(fs.readFileSync(opt('--more'), 'utf8')) : []), src = {}, all = [];
  if (opt('--every') && fs.existsSync(a[0])) { const at = Date.parse((JSON.parse(fs.readFileSync(a[0], 'utf8')).at || '').replace('Z', ':00Z')); if (Date.now() - at < opt('--every') * 6e4) { console.log('read ' + Math.round((Date.now() - at) / 6e4) + ' minutes ago; nothing to do'); return; } }
  const saved = dir ? Object.fromEntries(fs.readdirSync(dir).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))).map((j) => [j.u, j.text])) : null;
  await Promise.all(list.map(async ([o, side, u]) => {
    try { let x; if (saved) { x = saved[u]; if (!x) throw new Error('no copy'); } else { const r = await fetch(u, { headers: { 'user-agent': 'Mozilla/5.0 (feed reader)' }, signal: AbortSignal.timeout(25000) }); if (!r.ok) throw new Error(r.status); x = await r.text(); } const n = parse(x, o, side); src[o] = { ok: true, n: n.length }; all.push(...n); } catch (e) { src[o] = { ok: false, e: String(e.message || e).slice(0, 60) }; }
  }));
  const ok = Object.values(src).filter((s) => s.ok).length; console.log(ok + ' of ' + list.length + ' feeds,', all.length, 'titles', JSON.stringify(src));
  if (ok < 3 || all.length < 15) { console.error('too little answered; the last file stays'); process.exit(1); }
  const seen = new Set(), items = all.sort((x, y) => x.d < y.d ? 1 : -1).filter((x) => !seen.has(x.u) && seen.add(x.u)).slice(0, +(opt('--max') || 700)), o = { at: new Date().toISOString().slice(0, 16) + 'Z', src, items };
  let s = JSON.stringify(o); if (opt('--key')) { const { BK } = await import('./lock.mjs'); s = JSON.stringify(Object.assign({ at: o.at }, await BK.seal(BK.parseCode(fs.readFileSync(opt('--key'), 'utf8')), zlib.gzipSync(JSON.stringify(o), { level: 9 })))); } fs.writeFileSync(a[0], s);
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) main();
