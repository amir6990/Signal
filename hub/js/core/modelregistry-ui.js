/* Model registry & scorecard — the Research & Track Record area's answer to «which models may influence a recommendation, and are they holding up?»
   Reads hub/data/model-registry.json (written by hub-lab/fw/cli.js). Read-only; stores nothing. Registered with Hub.area.provide('research', …),
   or parked on Hub.modelRegistry.area for area.js to adopt. */
(function (root) {
  'use strict';
  var Hub = root.Hub = root.Hub || {}, DOC = null, ERR = null, AT = 0;
  var T = { en: { title: 'Model registry', champ: 'Models allowed to influence decisions', none: 'No model is approved right now.', model: 'Model', cell: 'Scope', appr: 'Approved', live: 'Live check', gate: 'Gate',
      sus: 'Suspended or awaiting approval', live0: 'not enough live outcomes yet', asof: 'as of', cost: 'Costs are not considered (your decision 2026-12-08).', repro: 'reproducible re-run pending', err: 'Registry not available' },
    fa: { title: 'ثبت مدل‌ها', champ: 'مدل‌هایی که اجازهٔ اثر بر تصمیم را دارند', none: 'اکنون هیچ مدلی تأییدشده نیست.', model: 'مدل', cell: 'حوزه', appr: 'تأیید', live: 'پایش زنده', gate: 'دروازه',
      sus: 'معلق یا در انتظار تأیید', live0: 'هنوز نتیجهٔ زندهٔ کافی نیست', asof: 'تا تاریخ', cost: 'هزینه‌ها در نظر گرفته نمی‌شود (تصمیم شما، ۱۴۰۵/۰۹/۱۷).', repro: 'بازاجرای بازتولیدپذیر در انتظار', err: 'ثبت مدل‌ها در دسترس نیست' } };
  function lang() { return Hub.i18n && Hub.i18n.lang && Hub.i18n.lang() === 'fa' ? 'fa' : 'en'; }
  function load() { if (!root.fetch || !/^https?:$/.test((root.location || {}).protocol || '')) return Promise.resolve(null);
    return root.fetch('data/model-registry.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(function (d) { DOC = d; AT = Date.parse(d.generatedAt) || Date.now(); ERR = null; return d; }).catch(function (e) { ERR = e.message; return null; }); }
  function liveFor(cell) { var l = DOC && DOC.live && DOC.live.cells; if (!l) return null; for (var i = 0; i < l.length; i++) if (l[i].cell === cell) return l[i]; return null; }
  function liveText(cell, t) { var l = liveFor(cell); if (!l || l.status === 'not-scored' || !l.n) return t.live0; return l.status + ' · n=' + l.n + ' · ' + (l.liveMean != null ? l.liveMean : '–') + ' / ' + (l.expected != null ? l.expected : '–'); }
  function el(tag, txt, cls) { var e = root.document.createElement(tag); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; }
  function draw(box) { var t = T[lang()]; box.textContent = '';
    if (!DOC) { box.appendChild(el('p', t.err + (ERR ? ' (' + ERR + ')' : ''))); return; }
    var cells = DOC.cells || {}, keys = Object.keys(cells), champs = keys.filter(function (k) { return cells[k].champion && cells[k].champion.actionable; }).sort(),
      off = keys.filter(function (k) { var c = cells[k].champion; return c && !c.actionable; });
    box.appendChild(el('h3', t.title + ' — ' + t.asof + ' ' + String(DOC.generatedAt).slice(0, 10)));
    box.appendChild(el('p', DOC.summary.actionable + ' / ' + DOC.summary.champions + ' · ' + t.cost));
    box.appendChild(el('h4', t.champ + ' (' + champs.length + ')'));
    if (!champs.length) box.appendChild(el('p', t.none)); else { var tb = el('table', null, 'tbl'), hd = el('tr'); [t.model, t.cell, t.appr, t.gate, t.live].forEach(function (h) { hd.appendChild(el('th', h)); }); tb.appendChild(hd);
      champs.forEach(function (k) { var c = cells[k].champion, r = el('tr'); [c.modelId.split('#')[0], k, (c.approvedBy || '') + ' ' + String(c.approvedAt || '').slice(0, 10), c.gate ? c.gate.verdict + (c.reproPending ? ' · ' + t.repro : '') : '–', liveText(k, t)].forEach(function (x) { r.appendChild(el('td', x)); }); tb.appendChild(r); }); box.appendChild(tb); }
    box.appendChild(el('h4', t.sus + ' (' + off.length + ')')); off.slice(0, 30).forEach(function (k) { var c = cells[k].champion; box.appendChild(el('div', c.modelId.split('#')[0] + ' — ' + k + ' — ' + (c.state) + (c.drift ? ' / drift ' + c.drift.status : ''))); }); }
  function attention() { var out = []; if (!DOC) return out; var l = DOC.live && DOC.live.cells || [];
    l.forEach(function (x) { if (x.status === 'degraded') out.push({ type: 'model-degraded', severity: 1, text: { en: 'A production model is degrading against live outcomes: ' + x.cell, fa: 'یک مدل فعال در نتایج زنده افت کرده است: ' + x.cell }, asOf: AT, staleAfter: 3 * 864e5, link: '#area-research' }); });
    return out; }
  var prov = { area: 'research', id: 'model-registry', title: { en: 'Model registry', fa: 'ثبت مدل‌ها' }, order: 20, attention: attention,
    render: function (box) { var live = true; draw(box); load().then(function () { if (!live) return; if (Hub.util && Hub.util.whenIdle) Hub.util.whenIdle('modelregistry', function () { draw(box); }); else draw(box); }); return function () { live = false; }; } };
  load(); if (Hub.area && Hub.area.provide) Hub.area.provide('research', prov); else Hub.modelRegistry = { area: prov };
})(typeof window !== 'undefined' ? window : this);
