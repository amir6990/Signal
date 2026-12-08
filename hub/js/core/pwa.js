/* =====================================================================
 * ONE INSTALLABLE APP — every module page belongs to the same app (manifest.webmanifest, scope ./, start ./ → the Overview).
 * Registers the one service worker (sw.js) so the app opens offline and updates itself; shows a small bar for
 * «new version ready», offline and back online. Restored 2026-12-08: the page shells lost these lines on 2026-12-04.
 * ===================================================================== */
(function (root) {
  'use strict';
  var nav = root.navigator;
  if (!nav || !('serviceWorker' in nav) || !/^https?:$/.test(root.location.protocol)) return;
  var bar, msg, btn, asked = false;
  function ensure() { if (bar) return; bar = document.createElement('div'); bar.id = 'pwa-bar'; bar.setAttribute('role', 'status');
    bar.style.cssText = 'position:fixed;inset-inline:12px;bottom:12px;z-index:60;display:none;gap:10px;align-items:center;justify-content:space-between;padding:10px 14px;border-radius:8px;background:var(--panel-2);color:var(--fg);border:1px solid var(--line-strong);box-shadow:0 4px 18px rgba(0,0,0,.25);font-size:14px';
    msg = document.createElement('span'); btn = document.createElement('button'); btn.type = 'button'; btn.className = 'btn btn-sm'; btn.textContent = 'به‌روزرسانی';
    bar.appendChild(msg); bar.appendChild(btn); bar.setAttribute('data-notr', '1'); document.body.appendChild(bar); }
  function show(t, withBtn) { ensure(); msg.textContent = t; btn.style.display = withBtn ? '' : 'none'; bar.style.display = 'flex'; if (!withBtn) setTimeout(function () { bar.style.display = 'none'; }, 4000); }
  function start() {
    nav.serviceWorker.register('sw.js').then(function (reg) {
      function waiting(w) { show('نسخهٔ جدید برنامه آماده است.', true); btn.onclick = function () { asked = true; w.postMessage('skip'); }; }
      if (reg.waiting && nav.serviceWorker.controller) waiting(reg.waiting);
      reg.addEventListener('updatefound', function () { var w = reg.installing; if (w) w.addEventListener('statechange', function () { if (w.state === 'installed' && nav.serviceWorker.controller) waiting(w); }); });
      var check = function () { reg.update().catch(function () {}); }; setInterval(check, 30 * 60e3); document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
    }).catch(function () { /* no offline support on this browser */ });
    var reloaded = false, had = !!nav.serviceWorker.controller;   // reload only for an update, not on the very first install
    /* 2026-12-08: a new version activates by itself (sw.js skips waiting), so this fired on its own, often right when the person came back
       to the app (an update check runs on every return) — and reloaded the page under a half-typed entry. Now the page reloads only when
       the person pressed «به‌روزرسانی» here; otherwise the bar offers the reload and the open page keeps working on the version it loaded. */
    nav.serviceWorker.addEventListener('controllerchange', function () { if (!had) { had = true; return; } if (reloaded) return;
      if (asked) { reloaded = true; root.location.reload(); return; }
      show('نسخهٔ جدید برنامه فعال شد؛ هر وقت آماده بودید صفحه را تازه کنید.', true); btn.textContent = 'تازه کردن صفحه'; btn.onclick = function () { reloaded = true; root.location.reload(); }; });
    root.addEventListener('offline', function () { show('آفلاین هستید: برنامه با آخرین داده‌های ذخیره‌شده کار می‌کند.'); });
    root.addEventListener('online', function () { show('اتصال برقرار شد؛ می‌توانید داده‌ها را به‌روز کنید.'); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(typeof window !== 'undefined' ? window : this);
