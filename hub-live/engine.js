'use strict';
/* Data Aggregation Engine: Connectors -> normalise -> validate -> reconcile -> store -> latest[].
   One place decides "the price" of every asset; every other module reads it from here.
   Nothing is invented: a value without a source, a timestamp basis and a freshness label does not leave this module. */

const { SOURCES, num } = require('./sources');

const DEFAULT_POLICY = {
  iran: { liveMax: 120e3, staleMax: 20 * 60e3, jump: 0.12, tol: 0.03 },
  g:    { liveMax: 15 * 60e3, staleMax: 6 * 3600e3, jump: 0.08, tol: 0.015 },
  crypto: { liveMax: 30e3, staleMax: 5 * 60e3, jump: 0.12, tol: 0.006 },
  world: { liveMax: 20 * 60e3, staleMax: 4 * 3600e3, jump: 0.10, tol: 0.01 }
};

const policyOf = a => /^s:/.test(a) ? 'iran' : /^x:(btc|eth)$/.test(a) ? 'crypto' : /^g:crypto-tether/.test(a) ? 'g' : /^g:ons$|^x:/.test(a) ? 'world' : 'g';

const PRIO = {
  'g:crypto-tether-irr': ['tgju', 'nobitex', 'wallex', 'bitpin'],
  'x:btc': ['kucoin', 'bitget', 'mexc', 'nobitex', 'wallex', 'coingecko'],
  'x:eth': ['kucoin', 'bitget', 'mexc', 'coingecko'],
  'g:ons': ['tgju', 'yahoo'],
  '*': ['tsetmc', 'tgju', 'yahoo']
};

const prioOf = (a, s) => { const l = PRIO[a] || PRIO['*'], i = l.indexOf(s); return i < 0 ? 99 : i; };
const rel = (a, b) => Math.abs(a / b - 1);

const ymdOf = (ms, off) => {
  const d = new Date(ms + (off || 0) * 60000);
  return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
};

class Engine {
  constructor(o) {
    this.store = o.store;
    this.now = o.now || (() => Date.now());
    this.fetchJson = o.fetchJson;
    this.sources = o.sources || SOURCES;
    this.enabled = o.enabled || Object.keys(this.sources);
    this.universe = new Set(o.universe || []);
    this.openAll = !o.universe;
    this.policy = Object.assign({}, DEFAULT_POLICY, o.policy || {});
    this.log = o.log || (() => {});

    this.cand = {};
    this.h = {};
    this.latestMap = {};
    this.pend = {};
    this.iran = { open: null, day: null, state: '', at: null, lastRegime: null };
    this.stats = { rejected: 0, dup: 0, accepted: 0, unmapped: 0, quarantined: 0 };
    this.fallbackOpen = o.fallbackOpen || null;
    this.insCodes = {};
    this.timers = {};
    this.running = false;
    this.listeners = [];

    // Memory management: max candidates per asset
    this.maxCandidatesPerAsset = 10;
    this.maxTotalCandidates = 5000;

    this.store.allHealth().forEach(([s, j]) => {
      this.h[s] = Object.assign({ fails: 0, ok: 0, state: 'unknown' }, j, { fails: 0 });
    });

    this.store.allLatest().forEach(([a, j]) => { this.latestMap[a] = j; });
  }

  on(fn) { this.listeners.push(fn); }
  emit(e) { this.listeners.forEach(f => { try { f(e); } catch (x) { /* ignore */ } }); }

  health(s) {
    return this.h[s] || (this.h[s] = { fails: 0, ok: 0, total: 0, state: 'unknown', lastOk: null, lastErr: null, lastErrAt: null, latency: null, score: 1, mirror: 0, records: 0, rejected: 0 });
  }

  /* ---------- Iran market hours (fallback when tsetmc fails) ---------- */
  iranMarketHours(now = this.now()) {
    const d = new Date(now);
    const hour = d.getUTCHours();
    const minute = d.getUTCMinutes();
    const day = d.getUTCDay(); // 0=Sun ... 6=Sat
    // Iran market: Sat-Wed 06:30-10:30 UTC, Thu 06:30-10:00 UTC
    if (day >= 1 && day <= 4) { // Mon-Thu
      const afterOpen = hour > 6 || (hour === 6 && minute >= 30);
      const beforeClose = hour < 10 || (hour === 10 && minute <= 30);
      return afterOpen && beforeClose;
    }
    if (day === 5) { // Fri
      const afterOpen = hour > 6 || (hour === 6 && minute >= 30);
      const beforeClose = hour < 10;
      return afterOpen && beforeClose;
    }
    return false; // Sat-Sun closed
  }

  marketOpen() {
    // 1) Use tsetmc data if fresh (< 30 min)
    if (this.iran.open != null && this.iran.at && this.now() - this.iran.at < 30 * 60e3) {
      return this.iran.open;
    }
    // 2) Fallback to computed Iran market hours
    const computed = this.iranMarketHours();
    if (process.env.HUB_LOG) console.log('[engine] marketOpen fallback:', computed, '(tsetmc data stale/missing)');
    return computed;
  }

  /* ---------- Adaptive polling interval ---------- */
  every(id) {
    const e = this.sources[id].every;
    const open = id === 'tsetmc' ? this.marketOpen() !== false : true;
    const H = this.health(id);
    let base = open ? e.open : e.closed;

    // Exponential backoff for failing sources
    if (H.state === 'down') base *= Math.pow(2, Math.min(H.fails, 6));

    // NEW: Iran market hours optimization
    if (id === 'tsetmc' && !open) {
      const now = new Date();
      const hour = now.getUTCHours();
      // Iran market: ~06:30-10:30 UTC (09:30-13:30 Tehran)
      if (hour < 5 || hour > 12) base = Math.max(base, 600000); // 10 min minimum
    }

    // NEW: Reduce crypto polling when markets are calm (weekends)
    if ((id === 'kucoin' || id === 'mexc' || id === 'bitget') && !open) {
      const day = new Date().getUTCDay();
      if (day === 0 || day === 6) base = Math.max(base, 30000); // 30s on weekends
    }

    return base;
  }

  /* ---------- Fetch one source ---------- */
  async pollSource(id) {
    const S = this.sources[id];
    const H = this.health(id);
    const t0 = this.now();
    let lastErr = null;

    for (let mi = 0; mi < S.mirrors.length; mi++) {
      const m = (mi + H.mirror) % S.mirrors.length;
      const urls = S.mirrors[m];

      try {
        const js = await Promise.all(urls.map(u => this.fetchJson(u, S.timeout || 12000)));
        const out = S.parse(js);
        const lat = this.now() - t0;

        if (H.state === 'down') {
          this.store.event('source_up', id, null, { after: H.fails, mirror: m });
          this.emit({ type: 'source_up', source: id });
          this.pendingBackfill = true;
        }

        if (m !== H.mirror) {
          this.store.event('mirror_switch', id, null, { from: H.mirror, to: m, url: urls[0] });
        }

        Object.assign(H, {
          state: 'up', fails: 0, lastOk: this.now(), latency: lat, mirror: m,
          ok: H.ok + 1, total: (H.total || 0) + 1
        });
        H.score = this.scoreOf(H);

        if (out.meta && out.meta.marketOpen != null && id === 'tsetmc') {
          const was = this.iran.open;
          this.iran = { open: out.meta.marketOpen, day: out.meta.day, state: out.meta.state, at: this.now(), lastRegime: this.iran.lastRegime };
          if (was != null && was !== out.meta.marketOpen) {
            this.store.event('market_state', id, null, { open: out.meta.marketOpen, state: out.meta.state });
          }
          // Update last known regime from index
          if (out.meta.index != null) {
            this.iran.lastRegime = out.meta.index;
          }
        }

        const n = this.ingest(id, out.recs);
        H.records = n;
        this.store.saveHealth(id, H);
        return { ok: true, n };

      } catch (e) { lastErr = e; }
    }

    H.fails++;
    H.total = (H.total || 0) + 1;
    H.lastErr = String(lastErr && lastErr.message).slice(0, 200);
    H.lastErrAt = this.now();
    H.score = this.scoreOf(H);

    if (H.fails === 3 && H.state !== 'down') {
      H.state = 'down';
      this.store.event('source_down', id, null, { error: H.lastErr });
      this.emit({ type: 'source_down', source: id });
      this.reselectAll();
    }

    this.store.saveHealth(id, H);
    return { ok: false, error: H.lastErr };
  }

  scoreOf(H) {
    const t = Math.max(1, H.total || 1);
    return Math.max(0, Math.min(1, (H.ok || 0) / t * (H.state === 'down' ? 0.3 : 1) - Math.min(0.3, (H.rejected || 0) / 500)));
  }

  /* ---------- Ingest with memory limits ---------- */
  ingest(source, recs) {
    const recv = this.now();
    let n = 0;
    const H = this.health(source);

    for (const r of recs) {
      if (!this.openAll && !this.universe.has(r.asset)) { this.stats.unmapped++; continue; }

      const v = this.validate(source, r, recv);
      if (!v.ok) {
        this.stats.rejected++;
        H.rejected = (H.rejected || 0) + 1;
        if (v.event) this.store.event(v.event, source, r.asset, v.detail);
        continue;
      }

      const x = v.rec;
      const pc = this.cand[x.asset] && this.cand[x.asset][source];
      const same = x.tsApprox && pc && pc.px === x.px && pc.bid === x.bid && pc.ask === x.ask;

      const added = same ? 0 : this.store.tick({
        asset: x.asset, source, ts: x.ts, recv, px: x.px, bid: x.bid, ask: x.ask,
        vol: x.vol, value: x.value, open: x.open, high: x.high, low: x.low,
        kind: x.kind, quality: x.quality, delay: x.delay
      });

      if (!added) this.stats.dup++; else this.stats.accepted++; n++;

      if (r.insCode) this.insCodes[x.asset] = r.insCode;

      // Memory management: limit candidates per asset
      if (!this.cand[x.asset]) this.cand[x.asset] = {};
      this.cand[x.asset][source] = Object.assign({}, x, { recv, source });

      // Enforce per-asset limit
      const assetSources = Object.keys(this.cand[x.asset]);
      if (assetSources.length > this.maxCandidatesPerAsset) {
        // Remove oldest
        assetSources.sort((a, b) => this.cand[x.asset][a].ts - this.cand[x.asset][b].ts);
        delete this.cand[x.asset][assetSources[0]];
      }

      // Enforce total limit
      if (Object.keys(this.cand).length > this.maxTotalCandidates) {
        // Find globally oldest candidate
        let oldestAsset = null, oldestSource = null, oldestTs = Infinity;
        for (const [asset, sources] of Object.entries(this.cand)) {
          for (const [src, cand] of Object.entries(sources)) {
            if (cand.ts < oldestTs) {
              oldestTs = cand.ts;
              oldestAsset = asset;
              oldestSource = src;
            }
          }
        }
        if (oldestAsset && oldestSource) delete this.cand[oldestAsset][oldestSource];
        if (Object.keys(this.cand[oldestAsset]).length === 0) delete this.cand[oldestAsset];
      }

      this.dailyBar(x, source);
      this.select(x.asset);
    }
    return n;
  }

  validate(source, r, recv) {
    const S = this.sources[source];
    const pol = this.policy[policyOf(r.asset)];
    const flags = [];
    let { px, ts } = r;

    if (!(px > 0) || !isFinite(px)) return { ok: false, event: 'bad_price', detail: { px: r.px } };

    let tsApprox = false;
    if (ts == null || !isFinite(ts)) { ts = recv; tsApprox = true; flags.push('ts=receive'); }
    else if (ts > recv + 120e3) { flags.push('ts_future'); ts = recv; tsApprox = true; }

    const prev = this.cand[r.asset] && this.cand[r.asset][source];
    if (prev && prev.ts > ts && !tsApprox) return { ok: false }; // out-of-order

    let bid = r.bid > 0 ? r.bid : null, ask = r.ask > 0 ? r.ask : null;
    if (bid && ask && bid > ask) { flags.push('crossed_book'); bid = ask = null; }

    const vol = r.vol >= 0 ? r.vol : null, value = r.value >= 0 ? r.value : null;

    // Jump check against reconciled price
    const L = this.latestMap[r.asset];
    const pk = r.asset + '|' + source;

    if (L && L.px > 0 && rel(px, L.px) > pol.jump && (this.now() - (L.recv || 0)) < 6 * 3600e3) {
      const others = Object.keys(this.cand[r.asset] || {}).filter(s =>
        s !== source && this.fresh(this.cand[r.asset][s], pol, recv));
      const agree = others.some(s => rel(px, this.cand[r.asset][s].px) <= pol.tol);
      const p = this.pend[pk];
      const iranLimit = /^s:/.test(r.asset) && r.upper > 0 && r.lower > 0 && px <= r.upper * 1.001 && px >= r.lower * 0.999;

      if (!agree && !(p && rel(p, px) < 1e-9) && !iranLimit) {
        this.pend[pk] = px;
        this.stats.quarantined++;
        return { ok: false, event: 'outlier_quarantined', detail: { px, last: L.px, jump: +rel(px, L.px).toFixed(4) } };
      }
      flags.push(agree ? 'jump_confirmed_by_source' : iranLimit ? 'jump_within_exchange_limits' : 'jump_repeated');
    }
    delete this.pend[pk];

    const delay = tsApprox ? null : Math.max(0, recv - ts);
    const quality = Math.max(0.2, 1 - 0.15 * flags.filter(f =>
      f !== 'jump_confirmed_by_source' && f !== 'jump_within_exchange_limits').length - (tsApprox ? 0.1 : 0));

    const kind = S.nominal === 'delayed' ? 'delayed' : 'live';
    return { ok: true, rec: Object.assign({}, r, { px, ts, bid, ask, vol, value, flags, tsApprox, delay, quality, kind }) };
  }

  fresh(c, pol, now) { return c && (now - c.ts) <= pol.staleMax; }

  dailyBar(x, source) {
    const off = /^s:|^g:/.test(x.asset) ? 210 : 0;
    const day = x.ymd || ymdOf(x.ts, off);
    const closed = /^s:/.test(x.asset) && this.iran.open === false && this.iran.day === day;
    this.store.day(x.asset, day, source, x.open, x.high || x.px, x.low || x.px,
      x.close > 0 && closed ? x.close : x.px, x.vol, x.value, closed);
  }

  /* ---------- Reconcile ---------- */
  select(asset) {
    const now = this.now();
    const pol = this.policy[policyOf(asset)];
    const C = this.cand[asset] || {};

    let cs = Object.keys(C).map(s => ({
      s, c: C[s], age: now - C[s].ts, h: this.health(s), pr: prioOf(asset, s)
    }));

    const up = cs.filter(x => x.h.state !== 'down');
    if (up.length) cs = up;
    if (!cs.length) {
      const prev = this.latestMap[asset];
      return prev ? this.setLatest(asset, Object.assign({}, prev, {
        status: this.statusOf(prev, pol, now), statusAt: now
      })) : null;
    }

    const fresh = cs.filter(x => x.age <= pol.staleMax);
    const pool = fresh.length ? fresh : cs;

    pool.sort((a, b) =>
      (Math.min(a.age, pol.staleMax * 2) > pol.liveMax ? 1 : 0) -
      (Math.min(b.age, pol.staleMax * 2) > pol.liveMax ? 1 : 0) ||
      a.pr - b.pr || a.age - b.age);

    const best = pool[0];
    let conflict = null;
    const others = fresh.filter(x => x.s !== best.s);
    others.forEach(o => {
      const d = rel(o.c.px, best.c.px);
      if (d > pol.tol && !conflict) conflict = { source: o.s, px: o.c.px, diff: +d.toFixed(4) };
    });

    const prev = this.latestMap[asset];
    const c = best.c;

    // For Iranian stocks: if market closed, use last known regime for market score
    const iran = /^s:/.test(asset);
    let marketBias = 0;
    if (iran && !this.marketOpen() && this.iran.lastRegime != null) {
      // Use last known index as regime bias
      marketBias = this.iran.lastRegime > 0 ? 1 : -1;
    }

    const L = {
      asset, sym: c.sym, px: c.px, bid: c.bid, ask: c.ask, basis: c.basis,
      ts: c.ts, recv: c.recv, tsApprox: c.tsApprox, delay: c.delay,
      source: best.s, kind: c.kind, quality: +(c.quality * (conflict ? 0.5 : 1)).toFixed(2),
      flags: c.flags, est: !!c.est,
      alt: others.map(o => ({ source: o.s, px: o.c.px, ts: o.c.ts })),
      conflict, vol: c.vol, high: c.high, low: c.low,
      upper: c.upper, lower: c.lower, day: c.day || null,
      marketBias // NEW: pass regime bias to scoring
    };

    L.status = this.statusOf(L, pol, now);
    L.statusAt = now;

    if (prev && prev.source !== L.source) {
      this.store.event('source_switch', L.source, asset, { from: prev.source, to: L.source, reason: prev.status + '->' + L.status });
      this.emit({ type: 'source_switch', asset, from: prev.source, to: L.source });
    }

    if (conflict && !(prev && prev.conflict && prev.conflict.source === conflict.source && now - (prev.conflictAt || 0) < 600e3)) {
      this.store.event('source_conflict', best.s, asset, conflict);
      L.conflictAt = now;
    } else if (prev && prev.conflictAt && conflict) L.conflictAt = prev.conflictAt;

    return this.setLatest(asset, L);
  }

  statusOf(L, pol, now) {
    if (!L) return 'Offline';
    if (L.est) return 'Estimated';
    const age = now - L.ts;
    const iran = /^s:/.test(L.asset);
    const open = iran ? this.marketOpen() : null;

    if (iran && open === false && age < 4 * 86400e3) return 'Closed';

    if (L.kind === 'delayed') return age <= pol.staleMax ? 'Delayed' : 'Stale';
    if (age <= pol.liveMax && !(L.tsApprox && L.source && this.health(L.source).state === 'down')) return 'Live';
    if (age <= pol.staleMax) return 'Delayed';

    const alive = Object.keys(this.h).some(s =>
      this.h[s].state === 'up' && (this.sources[s].markets || []).length);
    return age > 7 * 86400e3 || !alive ? 'Offline' : 'Stale';
  }

  setLatest(a, L) {
    const prev = this.latestMap[a];
    this.latestMap[a] = L;
    if (!prev || prev.px !== L.px || prev.status !== L.status || prev.ts !== L.ts) {
      this.store.saveLatest(a, L);
      this.emit({ type: 'price', asset: a, px: L.px, ts: L.ts, status: L.status, source: L.source });
    }
    return L;
  }

  reselectAll() {
    Object.keys(this.cand).forEach(a => this.select(a));
    Object.keys(this.latestMap).forEach(a => { if (!this.cand[a]) this.select(a); });
  }

  /* ---------- Views ---------- */
  latest(asset) { return asset ? this.latestMap[asset] || null : this.latestMap; }

  monitor() {
    const now = this.now();
    const by = {};
    Object.keys(this.latestMap).forEach(a => {
      const L = this.latestMap[a];
      const st = this.statusOf(L, this.policy[policyOf(a)], now);
      by[st] = (by[st] || 0) + 1;
    });

    const src = Object.keys(this.sources).filter(s => this.enabled.includes(s)).map(s => {
      const H = this.health(s);
      return {
        id: s, name: this.sources[s].name, state: H.state, nominal: this.sources[s].nominal,
        lastOk: H.lastOk, ageSec: H.lastOk ? Math.round((now - H.lastOk) / 1000) : null,
        latencyMs: H.latency, fails: H.fails, lastErr: H.lastErr,
        score: +(H.score == null ? 1 : H.score).toFixed(2),
        records: H.records, rejected: H.rejected || 0,
        verified: this.sources[s].verified, license: this.sources[s].license
      };
    });

    const uni = this.openAll ? Object.keys(this.latestMap) : [...this.universe];
    const noLive = uni.filter(a => !this.latestMap[a] || ['Stale', 'Offline'].includes(this.latestMap[a].status));
    const backup = Object.keys(this.latestMap).filter(a =>
      this.latestMap[a] && (PRIO[a] || []).length && this.latestMap[a].source !== (PRIO[a] || [])[0]);
    const conf = Object.keys(this.latestMap).filter(a => this.latestMap[a].conflict);

    return {
      at: now,
      market: { iranOpen: this.marketOpen(), state: this.iran.state, lastRegime: this.iran.lastRegime },
      assets: {
        tracked: Object.keys(this.latestMap).length,
        universe: this.openAll ? null : this.universe.size,
        byStatus: by,
        withoutLive: noLive.length,
        withoutLiveList: noLive.slice(0, 50),
        onBackup: backup,
        conflicts: conf.map(a => ({ asset: a, ...this.latestMap[a].conflict })).slice(0, 30),
        coverage: this.openAll ? null : +(1 - noLive.length / Math.max(1, uni.length)).toFixed(4)
      },
      sources: src,
      stats: this.stats,
      store: this.store.counts(),
      events: this.store.events(30),
      alerts: this.alerts(src, noLive, conf)
    };
  }

  alerts(src, noLive, conf) {
    const A = [];
    const now = this.now();

    src.forEach(s => {
      if (s.state === 'down') A.push({ t: 'disconnect', source: s.id, text: s.name + ' قطع است: ' + (s.lastErr || '') });
      else if (s.ageSec != null && s.ageSec > 600) A.push({ t: 'halt', source: s.id, text: s.name + ': ' + s.ageSec + ' ثانیه بدون دادهٔ جدید' });
      if (s.latencyMs > 8000) A.push({ t: 'latency', source: s.id, text: s.name + ': تأخیر پاسخ ' + s.latencyMs + 'ms' });
      if (s.score < 0.7 && s.state !== 'unknown') A.push({ t: 'quality', source: s.id, text: s.name + ': امتیاز کیفیت ' + s.score });
    });

    if (conf.length) A.push({ t: 'conflict', text: conf.length + ' دارایی با اختلاف قیمت بین منابع' });

    const imp = ['g:geram18', 'g:price_dollar_rl', 'x:btc', 'g:sekee'].filter(a =>
      this.latestMap[a] == null || ['Stale', 'Offline'].includes(this.latestMap[a].status));
    if (imp.length) A.push({ t: 'important_missing', text: 'بدون داده زنده: ' + imp.join(', ') });

    return A;
  }

  /* Status ages with the clock even when nothing arrives */
  sweep() {
    const now = this.now();
    let n = 0;
    Object.keys(this.latestMap).forEach(a => {
      const L = this.latestMap[a];
      const st = this.statusOf(L, this.policy[policyOf(a)], now);
      if (st !== L.status) {
        L.status = st;
        L.statusAt = now;
        this.store.saveLatest(a, L);
        this.emit({ type: 'price', asset: a, px: L.px, ts: L.ts, status: st, source: L.source });
        n++;
      }
    });
    return n;
  }

  /* ---------- Scheduler ---------- */
  start() {
    this.running = true;
    this.sweepT = setInterval(() => this.sweep(), 5000);

    this.enabled.forEach(id => {
      const loop = async () => {
        if (!this.running) return;
        try { await this.pollSource(id); } catch (e) { this.log('poll error', id, e.message); }
        if (this.running) this.timers[id] = setTimeout(loop, this.every(id));
      };
      this.timers[id] = setTimeout(loop, 50 + Math.random() * 500);
    });
  }

  stop() {
    this.running = false;
    clearInterval(this.sweepT);
    Object.values(this.timers).forEach(clearTimeout);
  }
}

module.exports = { Engine, DEFAULT_POLICY, policyOf, PRIO, prioOf };
