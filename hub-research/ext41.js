// directive 41: forecasts for assets with 300–749 sessions (outside the 750-session validation panel). The family models and selections are the validated ones;
// these assets are scored only (never part of the evidence): every entry carries ext:1 and the app caps it at «trial».
const fs = require('fs'); process.env.MINROWS = process.env.MINROWS || '300'; const FL = require('./famlib.js'); const AM = Hub.ammim, AL = Hub.ammimlab;
const DD = process.env.AMMIM_DIR || require('path').join(__dirname, '..', 'hub', 'data'), SNAP = JSON.parse(fs.readFileSync(DD + '/ammim.json')), store = SNAP.stores['hub.ammim.v1'], now = SNAP.stores['hub.ammimnow.v1'];
const FAMS = (process.env.FAM || 'stock,eqfund,cfund').split(','), add = {}; let nAdd = 0;
for (const f of FAMS) { const meta = store.fam[f]; if (!meta) { console.log(f, 'no published family'); continue; } const F = FL.family(f), P = AL.build(f, F.A, F.ext); const base = new Set(meta.keys.map(k => k[0]));
  const ext = P.A.map((x, i) => [x, i]).filter(([x]) => !base.has(x.a.key)); console.log(f, 'panel', P.A.length, 'validated', base.size, 'extension', ext.length);
  for (const h of Object.keys(meta.h)) { const H = meta.h[h]; if (!Object.values(H.t).some(x => x.st === 'approved' || x.st === 'trial')) continue; const fn = AL.finalNow(P, +h); if (!fn) continue;
    ext.forEach(([x, ai]) => { const t = x.n - 1; if (!AM.isF(x.F.m60[t])) return; const o = add[x.a.key] = add[x.a.key] || { fam: f, sym: x.a.sym, ext: 1, n: x.n, h: {} }, e = o.h[h] = { d: x.a.d[t], px: x.a.c[t], s: Math.round(x.O.sd20(t) * Math.sqrt(+h) * 1e5) / 1e5, g: x.rg[t], p: {}, b0: {}, ext: 1 };
      Object.keys(H.t).forEach(tg => { const s = H.t[tg]; if (s.st !== 'approved' && s.st !== 'trial') return; try { e.p[tg] = AL.selPred(P, fn.M, s.sel, tg, ai, t, H.adp[tg], H.W[tg]).map(v => Math.round(v * 1e4) / 1e4); e.b0[tg] = AL.selPred(P, fn.M, 'B0', tg, ai, t).map(v => Math.round(v * 1e4) / 1e4); } catch (er) { /* skip target */ } }); }); console.log(f, 'h' + h, 'extension scored so far', Object.keys(add).length); } }
Object.keys(add).forEach(k => { if (!now.by[k]) { now.by[k] = add[k]; nAdd++; } });
fs.copyFileSync(DD + '/ammim.json', DD + '/ammim.pre-ext41.json.bak'); now.ext41 = { at: Date.now(), n: nAdd, min: +process.env.MINROWS }; fs.writeFileSync(DD + '/ammim.json', JSON.stringify(SNAP)); console.log('added', nAdd, 'assets');
