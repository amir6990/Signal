/* Shared helpers for the acceptance suite.
 * HUB_ROOT: the repository checkout under test (default: this repository). Results go to tests/acceptance/results/<area>.json. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const REPO = path.resolve(process.env.HUB_ROOT || path.join(__dirname, '../..'));
const HUB = path.join(REPO, 'hub');
const DATA = path.join(HUB, 'data');
const OUT = path.resolve(process.env.ACC_OUT || path.join(__dirname, 'results'));
const NOW = process.env.ACC_NOW ? Date.parse(process.env.ACC_NOW) : Date.now();

/* status values, the same in every area:
 *   PASS      the behaviour works and was measured
 *   PARTIAL   works in part, or works but a stated criterion is missed
 *   FAIL      measured and wrong
 *   NOTBUILT  the capability has no code yet
 *   COLLECTING the capability is built and its collector/grader runs by itself, but the check needs elapsed time or new sessions (it names what fills it and
 *             when). Only allowed when the mechanism itself was verified in this run; if the mechanism is broken the status is FAIL, not COLLECTING.
 *   SKIP      could not be measured in this run (reason in evidence) */
function recorder(area, title) {
  const rows = [];
  const rec = {
    add(id, status, criterion, evidence, metric) {
      rows.push({ id, status, criterion, evidence, metric: metric === undefined ? null : metric });
      const tag = status.padEnd(8);
      console.log(`${tag}| ${id} | ${criterion}${evidence ? '\n          ' + String(evidence).slice(0, 400) : ''}`);
    },
    // wraps a check so a crash in the check itself is a FAIL of that check, not of the whole area
    async check(id, criterion, fn) {
      try { const r = await fn(); if (r) rec.add(id, r.status, criterion, r.evidence, r.metric); }
      catch (e) { rec.add(id, 'FAIL', criterion, 'check crashed: ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e)); }
    },
    save() {
      fs.mkdirSync(OUT, { recursive: true });
      const sum = {}; rows.forEach(r => { sum[r.status] = (sum[r.status] || 0) + 1; });
      const doc = { area, title, at: new Date().toISOString(), hubRoot: REPO, commit: gitHead(), summary: sum, checks: rows };
      fs.writeFileSync(path.join(OUT, area + '.json'), JSON.stringify(doc, null, 1));
      console.log(`\n${area} ${title}: ` + Object.entries(sum).map(([k, v]) => `${k} ${v}`).join(', '));
      return doc;
    },
    rows,
  };
  return rec;
}

function gitHead() { try { return require('child_process').execSync('git rev-parse --short HEAD', { cwd: REPO }).toString().trim(); } catch (e) { return null; } }

function readJSON(name) { return JSON.parse(fs.readFileSync(path.join(DATA, name), 'utf8')); }

/* Loads hub scripts that only need `window` into one sandbox (pure modules such as histmerge.js, alerts.js). */
function sandbox(files, extra) {
  const store = {};
  const win = Object.assign({
    console, Date, Math, JSON, Promise, setTimeout, clearTimeout,
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; }, key: i => Object.keys(store)[i], get length() { return Object.keys(store).length; } },
  }, extra || {});
  win.window = win; win.globalThis = win; win.self = win;
  const ctx = vm.createContext(win);
  files.forEach(f => vm.runInContext(fs.readFileSync(path.join(HUB, f), 'utf8'), ctx, { filename: f }));
  return win;
}

/* Iranian exchange sessions: Saturday–Wednesday (Thursday and Friday closed). Holidays are not modelled: a holiday shows as a stale
 * day, which the freshness check reports with the date so it can be judged. */
function lastTradingDay(ms) {
  const d = new Date(ms + 3.5 * 3600e3);              // Tehran time (UTC+3:30, no DST since 2022)
  let t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const close = d.getUTCHours() * 60 + d.getUTCMinutes() >= 12 * 60 + 30;  // after 12:30 the day's closing prices exist
  if (!close) t -= 864e5;
  for (;;) { const wd = new Date(t).getUTCDay(); if (wd !== 4 && wd !== 5) break; t -= 864e5; }
  const x = new Date(t); return x.getUTCFullYear() * 10000 + (x.getUTCMonth() + 1) * 100 + x.getUTCDate();
}
function ymdToMs(d) { return Date.UTC(Math.floor(d / 10000), Math.floor(d / 100) % 100 - 1, d % 100); }
function tradingDaysBetween(a, b) {   // a < b, yyyymmdd; Sat–Wed sessions strictly after a and up to b
  let n = 0; for (let t = ymdToMs(a) + 864e5; t <= ymdToMs(b); t += 864e5) { const wd = new Date(t).getUTCDay(); if (wd !== 4 && wd !== 5) n++; } return n;
}
function q(a, p) { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; }

module.exports = { REPO, HUB, DATA, OUT, NOW, recorder, readJSON, sandbox, lastTradingDay, ymdToMs, tradingDaysBetween, q, gitHead };
