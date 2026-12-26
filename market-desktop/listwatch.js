/* Altis: is the list of the session here? One Windows notice when it is late, with the one step that helps.
 *
 * Why (Amir, 2026-12-26): a session's list was missing for hours and nothing said so. This module compares what the page serves
 * (forecast.json, chain.json) with the session whose list is due (vendor/chain.js, late()): at 18:00, and from 07:30 before the next open.
 * When this computer itself cannot read the session (the usual cause: a VPN), it says so earlier, after the third failed try.
 * Each notice is shown once per session and hour; it reads two published files and sends nothing. */
'use strict';
const fs = require('fs');
const Chain = require('./vendor/chain.js');
const BASE = 'https://amir6990.github.io/Signal/market/data/';

/* o = {fetch, brief() → relay.brief(), notify({id, title, body}), file: where the shown ids are kept, now} */
function create(o) {
  const now = o.now || (() => Date.now()); let timer = null, seen = {}; try { seen = JSON.parse(fs.readFileSync(o.file, 'utf8')) || {}; } catch (e) { /* first run */ }
  const get = async (f) => { const ac = new AbortController(), t = setTimeout(() => ac.abort(), 60e3); try { const r = await o.fetch(BASE + f + '?t=' + now(), { signal: ac.signal, cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); } finally { clearTimeout(t); } };
  function once(id, title, body) {
    if (seen[id]) return false; seen[id] = now(); const k = Object.keys(seen).sort((a, b) => seen[b] - seen[a]).slice(0, 60), s = {}; k.forEach((x) => { s[x] = seen[x]; }); seen = s;
    try { fs.writeFileSync(o.file, JSON.stringify(seen)); } catch (e) { /* shown again after a restart at worst */ }
    o.notify({ id, title, body }); return true;
  }
  // the outcome of each quick read (relay.js onQuick): the third failure in a row after the close is said at once
  function onQuick(q) {
    const b = o.brief(), t = Chain.tn(now()), k = Chain.due({ now: now(), closed: b.closed }); if (q.fails < 3 || k !== t.jdn) return false;
    return once('read:' + t.ymd, 'Altis · قیمت‌های امروز خوانده نشد', q.why + '\nتا خوانده نشود فهرست تازه ساخته نمی‌شود. Altis هر چند دقیقه خودش دوباره تلاش می‌کند.');
  }
  async function look() {
    const n = now(), t = Chain.tn(n), hour = t.min >= 18 * 60 || (t.min >= 450 && t.min < 540); if (!hour) return null;
    const k = Chain.due({ now: n, closed: o.brief().closed }), id = 'late:' + k + ':' + (t.min >= 18 * 60 ? 'eve' : 'morn'); if (seen[id]) return null;
    const F = await get('forecast.json'); let C = null; try { C = await get('chain.json'); } catch (e) { /* not written yet */ }
    const L = Chain.late({ now: n, cal: F.cal, chain: C, desk: F.src && F.src.desk && F.src.desk.asOf, app: o.brief() }); if (!L) return null;
    once('late:' + L.k + ':' + L.slot, 'Altis · فهرست ' + (L.slot === 'eve' ? 'امروز هنوز آماده نیست' : 'جلسهٔ قبل هنوز آماده نیست'), L.t + (L.act ? '\n' + L.act : '')); return L;
  }
  function start() { stop(); timer = setInterval(() => look().catch(() => {}), 10 * 60e3); }
  function stop() { clearInterval(timer); timer = null; }
  return { start, stop, look, onQuick };
}
module.exports = { create };
