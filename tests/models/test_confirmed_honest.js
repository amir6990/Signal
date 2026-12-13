/* Honest market reading (2026-12-09, «zero valid opportunities / everything neutral»):
 * - a forecast without a direction model is «nodir», never «neutral» (flat): every market's counts add up and «flat» only holds real flat readings
 * - Hub.unified.confirmed(): only structurally confirmed items on live plans; the valid ones are exactly opps(); every other one names the gate it failed
 * - Hub.unified.blockers(): every tradable asset is counted once (valid or by its first failed gate)
 * - the retest warning follows the validated refit cadence (35 days), and the empty-opportunities message states the real cause
 * - Telegram /signals lists only confirmed items
 * Uses the bundled hub/data snapshot (offline). Run: node tests/models/test_confirmed_honest.js */
'use strict';
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const HF = require(path.join(ROOT, 'hub-telegram', 'hubfeed.js')), M = require(path.join(ROOT, 'hub-telegram', 'messages.js'));
let fails = 0;
function ok(name, c, info) { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + name + (info ? ': ' + info : '')); }
(async () => {
  const H = await HF.refresh({ hubCore: path.join(ROOT, 'hub/js/core'), dataSource: { type: 'dir', dir: path.join(ROOT, 'hub/data') } });
  const U = H.unified, all = U.all(), ov = U.overview();
  ok('module exports', typeof U.confirmed === 'function' && typeof U.blockers === 'function' && U.RETEST_DAYS === 35);
  // 1 direction buckets
  ov.forEach(g => ok('counts add up: ' + g.id, g.up + g.down + g.flat + g.nodir + g.nofc === g.n, JSON.stringify([g.n, g.up, g.down, g.flat, g.nodir, g.nofc])));
  const live = f => f && f.state !== 'expired';
  let flat = 0, nodir = 0; all.forEach(v => { if (!ov.some(g => g.id === v.market)) return; const hz = live(v.fc.M) && v.fc.M.dir ? 'M' : live(v.fc.S) && v.fc.S.dir ? 'S' : null, f = hz ? v.fc[hz] : (v.fc.M || v.fc.S);
    if (hz && f.dir === 'flat') flat++; if (!hz && f && f.state !== 'expired') nodir++; });
  ok('«neutral» counts only real flat readings', flat === ov.reduce((s, g) => s + g.flat, 0), flat);
  ok('forecasts without a direction model are «nodir»', nodir === ov.reduce((s, g) => s + g.nodir, 0) && nodir > 0, nodir);
  // 2 confirmed
  const C = U.confirmed(), O = U.opps(), ck = {}; C.forEach(x => { ck[x.v.key] = x; });
  ok('every confirmed item is structurally confirmed / in progress', C.every(x => x.v.opp && (x.v.opp.stage === 'confirmed' || x.v.opp.stage === 'progress')));
  ok('valid confirmed items == valid opportunities', O.every(v => ck[v.key] && ck[v.key].valid) && C.filter(x => x.valid).length === O.length);
  ok('every unvalidated item names a failed gate', C.filter(x => !x.valid).every(x => x.gate && x.gate.code !== 'ok' && x.gate.fa));
  ok('no cancelled / expired plan is listed', C.every(x => { const r = H.central.get().by[x.v.key]; return r.st !== 'exp' && r.st !== 'nodata' && !(r.lv && r.lv.cx); }));
  // 3 blockers
  const B = U.blockers(); ok('blockers: every tradable asset counted once', B.valid + B.rows.reduce((s, r) => s + r.n, 0) === B.n, JSON.stringify({ n: B.n, valid: B.valid }));
  // 4 retest rule
  const D = U.datesInfo(); ok('retest follows the 35-day refit cadence', D.testGapDays == null || D.needRetest === (D.testGapDays > 35), String(D.testGapDays));
  // 5 Telegram
  const S = HF.snapshot(H), sig = M.confList(S, []), lines = sig.split('\n').filter(l => /^(✅|🟡)/.test(l));
  ok('/signals lists only confirmed items', lines.length === Math.min(S.confirmed.length, 12) && !/نزدیک/.test(sig), lines.length + ' of ' + S.confirmed.length);
  const mk = M.market(S); ok('/market separates «no direction model» from neutral', /بدون مدل جهت/.test(mk) && /خنثی نیست/.test(mk));
  if (!S.opps.length) { const op = M.oppList(S, []); ok('NO ACTION states the real cause', /علت/.test(op) && /آزمون مستقل|دادهٔ کافی/.test(op)); }
  // 6 synthetic: a stale model (refit 40 days before the data) is flagged; 6 days is not
  const L = H.util.store.getRO('hub.ammim.v1'), keep = L.dataTo; const back = n => { const d = new Date(Date.UTC(+String(D.lastData).slice(0, 4), +String(D.lastData).slice(4, 6) - 1, +String(D.lastData).slice(6, 8) - n)); return d.getUTCFullYear() * 1e4 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(); };
  if (D.lastData) { L.dataTo = back(40); const D40 = U.datesInfo(); L.dataTo = back(6); const D6 = U.datesInfo(); L.dataTo = keep; ok('40 days past refit → retest warning; 6 days → none', D40.needRetest && /بازبرازش/.test(D40.warn || '') && !D6.needRetest && !D6.warn); }
  console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
