#!/usr/bin/env node
/* The reminder that wakes the phone after each session (Amir, 2026-12-25: «موضوع رایانه خاموش را حل کن خودت»).
 * TSETMC does not answer GitHub's runners, but it answers the phone in Iran. This job sends a Web Push to the devices that turned the reminder
 * on (#/relay in Altis); the service worker (market/sw.js) then reads the session on the phone and sends it to the cloud engine. It runs
 * several times after the close (phone-nudge.yml) and stays silent once the session has arrived, so on a normal day one push is sent.
 *
 *   key      Web Push needs a key pair of the sender (VAPID, RFC 8292). The private key is derived with HMAC-SHA256 from the repository's
 *            existing secret TELEGRAM_BOT_TOKEN, so no new secret has to be made; it is never written anywhere. Only the public key is
 *            published (market/data/phone.json). If the bot's token changes, the key changes and Altis renews its subscription when opened.
 *   push     no content is sent (an empty push needs no encryption), so nothing private passes through Apple's or Google's push service.
 *   devices  phone/subs.json on the branch altis-relay-data, written by the page with the owner's token. A device whose push service
 *            answers 404 or 410 is gone and is removed.
 *   status   market/data/phone.json says when the last reminder went out and whether the session arrived; the page and the bot show it.
 *
 * Usage (from the job): node scripts/market/nudge.mjs [--test] [--key-only] */
import fs from 'node:fs'; import crypto from 'node:crypto'; import { fileURLToPath } from 'node:url'; import path from 'node:path'; import { createRequire } from 'node:module';
import { api, BRANCH } from './engine/desk/relay-branch.mjs';
const J = createRequire(import.meta.url)('../../market/jcal.js');

const N = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');   // order of P-256
const b64u = (b) => Buffer.from(b).toString('base64url');
export const PUSH_HOSTS = /^(web\.push\.apple\.com|fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com)$/;
export const OUT = 'market/data/phone.json';
const FROM = 13 * 60 + 5;                                 // minutes after midnight, Tehran: the session's numbers are final

// secret text → P-256 key pair {pub: base64url of the uncompressed point, key: private KeyObject}
export function vapid(secret) {
  if (!secret || String(secret).length < 20) throw new Error('no secret to derive the push key from');
  for (let i = 0; ; i++) {
    const d = crypto.createHmac('sha256', String(secret)).update('altis-phone-push/v1/' + i).digest(), x = BigInt('0x' + d.toString('hex'));
    if (x < 1n || x >= N) continue;
    const e = crypto.createECDH('prime256v1'); e.setPrivateKey(d); const p = e.getPublicKey();
    return { pub: b64u(p), key: crypto.createPrivateKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', d: b64u(d), x: b64u(p.subarray(1, 33)), y: b64u(p.subarray(33, 65)) } }) };
  }
}
export function authHeader(v, endpoint, nowMs) {
  const head = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const body = b64u(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(nowMs / 1000) + 6 * 3600, sub: 'https://amir6990.github.io/Signal/market/' }));
  const sig = crypto.sign('sha256', Buffer.from(head + '.' + body), { key: v.key, dsaEncoding: 'ieee-p1363' });
  return 'vapid t=' + head + '.' + body + '.' + b64u(sig) + ', k=' + v.pub;
}
export const tehran = (ms) => { const d = new Date(ms + 210 * 60e3); return { ymd: d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(), min: d.getUTCHours() * 60 + d.getUTCMinutes() }; };
// the newest session that has reached GitHub: file names of the relay branch and release, and the published desk and home page
export function arrived(names, deskAsOf, dashDate) {
  let s = 0; for (const n of names) { const m = /^relayw?-(\d{8})-/.exec(n); if (m) s = Math.max(s, +m[1]); }
  return Math.max(s, Number(String(deskAsOf || '').replace(/-/g, '')) || 0, Number(dashDate) || 0);
}
/* should a reminder go out now? Only on a trading weekday after 13:05 Tehran while that day's session has not arrived. Public holidays are
 * not known here: the first push of such a day finds no trades and the phone writes phone/closed.json, so no other push follows. */
export function decide(nowMs, have, test, closed) {
  const t = tehran(nowMs); if (test) return { send: true, why: 'test' };
  if (!J.trading(J.gd(t.ymd))) return { send: false, why: 'weekend' };
  if (t.min < FROM) return { send: false, why: 'before-close' };
  if (have >= t.ymd) return { send: false, why: 'arrived' };
  if (closed === t.ymd) return { send: false, why: 'holiday' };
  return { send: true, why: 'missing' };
}
export async function push(fetchFn, v, sub, nowMs) {
  let u; try { u = new URL(sub.endpoint); } catch { return { status: 0, why: 'bad address', gone: true }; }
  if (u.protocol !== 'https:' || !PUSH_HOSTS.test(u.hostname)) return { status: 0, why: 'unknown push service ' + u.hostname, gone: true };
  try {
    const r = await fetchFn(sub.endpoint, { method: 'POST', headers: { Authorization: authHeader(v, sub.endpoint, nowMs), TTL: '5400', Urgency: 'high', Topic: 'altis-data', 'Content-Length': '0' }, signal: AbortSignal.timeout(20000) });
    const why = r.ok ? null : (await r.text().catch(() => '')).slice(0, 120);
    return { status: r.status, why, gone: r.status === 404 || r.status === 410 };
  } catch (e) { return { status: 0, why: String(e.message || e).slice(0, 120), gone: false }; }
}
const rd = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };

// Since 2026-12-26 the page can be read from BrsApi during and after the session (market-live.yml, market-engine.yml), so its date alone no longer says that a
// file for the desk has come. final(): the session of a page read after the close from another source. building(): BrsApi brought today's session (market/data/brs.json), so the desk
// is being built without the phone; the reminder of 13:10 waits, and the one of 14:10 goes out if the desk is still not of today.
export function final(dash) {
  const a = dash && dash.asOf; if (!a || a.open || a.src === 'BrsApi') return 0; const t = a.read ? tehran(Date.parse(a.read)) : null;
  return !t || t.ymd > a.date || (t.ymd === a.date && t.min >= 13 * 60) ? a.date : 0;
}

export function building(brs, nowMs) { const t = tehran(nowMs); return !!(brs && brs.ok && brs.session === t.ymd && t.min < 13 * 60 + 45); }

export async function run(o) {
  const { gh, fetchFn, nowMs, secret, names, test, prev, desk, dash } = o, v = vapid(secret);
  const out = Object.assign({ v: 1 }, prev || {}, { key: v.pub }); delete out.err;
  const have = arrived(names, desk && desk.deskAsOf, final(dash)), t = tehran(nowMs);
  out.have = have || null;
  if (o.keyOnly) return out;
  const f = await gh('GET', 'contents/phone/subs.json?ref=' + BRANCH); let subs = [], sha = null;
  if (f.ok) { const j = await f.json(); sha = j.sha; try { subs = JSON.parse(Buffer.from(j.content || '', 'base64').toString()).subs || []; } catch { subs = []; } }
  else if (f.status !== 404) throw new Error('phone/subs.json HTTP ' + f.status);
  let closed = null; const c = await gh('GET', 'contents/phone/closed.json?ref=' + BRANCH); if (c.ok) { try { closed = JSON.parse(Buffer.from((await c.json()).content || '', 'base64').toString()).day; } catch { closed = null; } }
  let d = decide(nowMs, have, test, closed); let ok = 0; if (d.why === 'missing' && building(o.brs, nowMs)) d = { send: false, why: 'brsapi' };
  const gone = [], errs = [];
  if (d.send) for (const s of subs.slice(0, 6)) { const r = await push(fetchFn, v, s, nowMs); if (r.status >= 200 && r.status < 300) ok++; else errs.push(r.status + ' ' + (r.why || '')); if (r.gone) gone.push(s.endpoint); }
  if (gone.length && sha) {
    const left = subs.filter((s) => !gone.includes(s.endpoint));
    await gh('PUT', 'contents/phone/subs.json', { message: 'data: a device that left the reminder list [skip ci]', content: Buffer.from(JSON.stringify({ v: 1, subs: left }, null, 1)).toString('base64'), branch: BRANCH, sha });
    subs = left;
  }
  out.devices = subs.length;
  if (!test) out.day = { date: t.ymd, why: d.why, arrived: have >= t.ymd, at: new Date(nowMs).toISOString() };
  if (d.send) out.last = { at: new Date(nowMs).toISOString(), test: !!test || undefined, sent: ok, failed: errs.length, err: errs[0] || undefined };
  return out;
}

async function main() {
  const test = process.argv.includes('--test'), keyOnly = process.argv.includes('--key-only');
  const secret = process.env.TELEGRAM_BOT_TOKEN; if (!secret) { console.log('::notice::TELEGRAM_BOT_TOKEN is not set: no reminder can be sent'); return; }
  const gh = api(fetch, process.env.GITHUB_REPOSITORY, process.env.GH_TOKEN), names = [];
  const a = await gh('GET', 'contents/relay?ref=' + BRANCH); if (a.ok) for (const f of await a.json()) names.push(f.name);
  const b = await gh('GET', 'releases/tags/altis-relay'); if (b.ok) for (const f of (await b.json()).assets || []) names.push(f.name);
  const out = await run({ gh, fetchFn: fetch, nowMs: Date.now(), secret, names, test, keyOnly, prev: rd(OUT), desk: rd('market/data/engine/desk-status.json'), dash: rd('market/data/dash.json'), brs: rd('market/data/brs.json') });
  fs.writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n');
  console.log('phone reminder: ' + JSON.stringify({ day: out.day, last: out.last, devices: out.devices, have: out.have }));
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error('phone reminder: ' + (e.message || e)); process.exit(1); });
