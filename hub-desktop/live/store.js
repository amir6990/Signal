'use strict';
/* Local persistent store (SQLite via node:sqlite — Node >= 22.5). One file; survives restarts and outages. Never re-downloads history it already has. */
const { DatabaseSync } = require('node:sqlite');
const N = v => v === undefined || (typeof v === 'number' && !isFinite(v)) ? null : v;
function open(file) {
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;
  CREATE TABLE IF NOT EXISTS ticks(asset TEXT, source TEXT, ts INTEGER, recv INTEGER, px REAL, bid REAL, ask REAL, vol REAL, value REAL, open REAL, high REAL, low REAL, kind TEXT, quality REAL, delay INTEGER, UNIQUE(asset, source, ts, px));
  CREATE INDEX IF NOT EXISTS ix_ticks ON ticks(asset, ts);
  CREATE TABLE IF NOT EXISTS daily(asset TEXT, day INTEGER, source TEXT, open REAL, high REAL, low REAL, close REAL, vol REAL, value REAL, final INTEGER DEFAULT 0, PRIMARY KEY(asset, day));
  CREATE TABLE IF NOT EXISTS latest(asset TEXT PRIMARY KEY, json TEXT, updated INTEGER);
  CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER, type TEXT, source TEXT, asset TEXT, detail TEXT);
  CREATE TABLE IF NOT EXISTS health(source TEXT PRIMARY KEY, json TEXT, updated INTEGER);
  CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT);`);
  const q = {
    tick: db.prepare('INSERT OR IGNORE INTO ticks(asset,source,ts,recv,px,bid,ask,vol,value,open,high,low,kind,quality,delay) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'),
    day: db.prepare(`INSERT INTO daily(asset,day,source,open,high,low,close,vol,value,final) VALUES(?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(asset,day) DO UPDATE SET source=excluded.source, open=COALESCE(excluded.open,open), high=MAX(COALESCE(high,0),COALESCE(excluded.high,0)), low=CASE WHEN low IS NULL THEN excluded.low WHEN excluded.low IS NULL THEN low ELSE MIN(low,excluded.low) END, close=excluded.close, vol=COALESCE(excluded.vol,vol), value=COALESCE(excluded.value,value), final=MAX(final,excluded.final)`),
    latest: db.prepare('INSERT INTO latest(asset,json,updated) VALUES(?,?,?) ON CONFLICT(asset) DO UPDATE SET json=excluded.json, updated=excluded.updated'),
    ev: db.prepare('INSERT INTO events(at,type,source,asset,detail) VALUES(?,?,?,?,?)'), health: db.prepare('INSERT INTO health(source,json,updated) VALUES(?,?,?) ON CONFLICT(source) DO UPDATE SET json=excluded.json, updated=excluded.updated'),
    meta: db.prepare('INSERT INTO meta(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v') };
  return {
    db, tick: r => q.tick.run(N(r.asset), N(r.source), N(r.ts), N(r.recv), N(r.px), N(r.bid), N(r.ask), N(r.vol), N(r.value), N(r.open), N(r.high), N(r.low), N(r.kind), N(r.quality), N(r.delay)).changes,   // 1 = new, 0 = duplicate ignored
    day: (a, d, s, o, h, l, c, v, val, f) => q.day.run(a, d, s, N(o), N(h), N(l), N(c), N(v), N(val), f ? 1 : 0), saveLatest: (a, o) => q.latest.run(a, JSON.stringify(o), Date.now()),
    event: (type, source, asset, detail) => q.ev.run(Date.now(), type, source || null, asset || null, detail ? JSON.stringify(detail) : null), saveHealth: (s, o) => q.health.run(s, JSON.stringify(o), Date.now()),
    setMeta: (k, v) => q.meta.run(k, String(v)), getMeta: k => { const r = db.prepare('SELECT v FROM meta WHERE k=?').get(k); return r ? r.v : null; },
    allLatest: () => db.prepare('SELECT asset,json FROM latest').all().map(r => [r.asset, JSON.parse(r.json)]), allHealth: () => db.prepare('SELECT source,json FROM health').all().map(r => [r.source, JSON.parse(r.json)]),
    events: n => db.prepare('SELECT * FROM events ORDER BY id DESC LIMIT ?').all(n || 100).map(e => Object.assign(e, { detail: e.detail ? JSON.parse(e.detail) : null })),
    history: (asset, n) => db.prepare('SELECT day,open,high,low,close,vol,value,source,final FROM daily WHERE asset=? ORDER BY day DESC LIMIT ?').all(asset, n || 400).reverse(),
    ticks: (asset, n) => db.prepare('SELECT * FROM ticks WHERE asset=? ORDER BY ts DESC LIMIT ?').all(asset, n || 200).reverse(),
    counts: () => ({ ticks: db.prepare('SELECT COUNT(*) c FROM ticks').get().c, daily: db.prepare('SELECT COUNT(*) c FROM daily').get().c, assets: db.prepare('SELECT COUNT(*) c FROM latest').get().c }),
    lastDay: asset => { const r = db.prepare('SELECT MAX(day) d FROM daily WHERE asset=?').get(asset); return r && r.d; }, close: () => db.close() };
}
module.exports = { open };
