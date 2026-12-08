/* Hub.modelreg — the production side of the model governance layer (hub-lab/fw). Reads hub/data/model-registry.json, which is
   written offline by `node hub-lab/fw/cli.js export`, and answers one question for the central decision: may this model act?
   A model output may brake an entry only if its cell has a champion that passed the gate, was approved by Amir, and is not
   suspended for drift (registry field actionableCells).
   Cells: '<assetClass>|<asset or *>|<horizon>|direction[:<target>]'.
   Until a registry has been read on this device, ready() is false and the caller keeps the module's own approval (a brake is
   the cautious side). The last registry read is kept in hub.modelreg.v1 (only writer: this file) so decisions are the same
   on the next start, offline included. */
(function (root) {
  'use strict';
  var Hub = root.Hub = root.Hub || {};
  var KEY = 'hub.modelreg.v1', S = { cells: null, asset: null, at: null, err: null };
  function ST() { return Hub.util && Hub.util.store; }
  function index(doc) {
    var cells = {}, asset = {}; (doc && doc.actionableCells || []).forEach(function (c) { cells[c] = 1; var p = c.split('|'); if (p[1] !== '*' && /^direction/.test(p[3])) asset[p[1] + '|' + p[2]] = 1; });
    S.cells = cells; S.asset = asset; S.at = doc && doc.generatedAt || null;
  }
  function adopt(doc) { if (!doc || !Array.isArray(doc.actionableCells)) return false; index(doc); try { var st = ST(); if (st) st.set(KEY, { v: 1, at: S.at, actionableCells: doc.actionableCells }); } catch (e) { S.err = 'store: ' + (e && e.message); } return true; }
  function fromStore() { try { var st = ST(), d = st && st.get(KEY, null); if (d && d.v === 1) index(d); } catch (e) { S.err = 'read: ' + (e && e.message); } }
  function served() { var L = root.location || {}; return /^https?:$/.test(L.protocol || ''); }
  function refresh() {
    if (!served() || !root.fetch) return Promise.resolve(false);
    return root.fetch('data/model-registry.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (d) { var ok = adopt(d); if (ok && root.dispatchEvent && root.CustomEvent) root.dispatchEvent(new root.CustomEvent('hub:modelreg', { detail: { at: S.at } })); return ok; })
      .catch(function (e) { S.err = e && e.message; return false; });
  }
  var ready = function () { return !!S.cells; };
  /* AMMIM family model: fam (e.g. 'stock'), h (sessions), target 'T1'…'T6' */
  function allowsAmmim(fam, h, tg) { return !!(S.cells && S.cells[fam + '|*|' + h + '|direction:' + tg]); }
  /* Model Lab per-asset model: key (e.g. 's:فملی'), h (5 / 20 / 60) */
  function allowsModelLab(key, h) { return !!(S.asset && S.asset[key + '|' + h]); }
  Hub.modelreg = { ready: ready, allowsAmmim: allowsAmmim, allowsModelLab: allowsModelLab, refresh: refresh, adopt: adopt, info: function () { return { at: S.at, n: S.cells ? Object.keys(S.cells).length : 0, err: S.err }; } };
  fromStore(); refresh();
})(typeof window !== 'undefined' ? window : this);
