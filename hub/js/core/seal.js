/* Hub.seal — private data on a public site.
 *
 * The model outputs in hub/data (desk, verdicts, forecasts, research, …) are published encrypted, so people browsing the
 * public repository or the public site see only ciphertext. One passphrase, kept as the repository secret HUB_DATA_PASSPHRASE,
 * opens them: the cloud jobs and the Telegram bot read it from the secret, the desktop app and the iPhone app ask for it once
 * and keep only the derived key (not extractable) in this device's IndexedDB.
 *
 *   hub/data/seal.json     public parameters: {hubseal:1, kdf:"PBKDF2-SHA256", iter, salt, check:<envelope of "hubseal-ok">}
 *   any sealed data file   an envelope: {hubseal:1, alg:"A256GCM", z:"gzip"|"", t:"json"|"text", iv, ct}  (base64)
 *
 * The plain text is gzipped before encryption (ciphertext does not compress). AES-256-GCM, a fresh 96-bit IV per file,
 * key = PBKDF2-SHA256(passphrase, salt, iter). The same file works in a page, in a worker and in Node 22 (scripts/seal/seal.mjs,
 * hub-telegram/hubfeed.js). In a page it also wraps fetch(): a sealed file under …/data/ comes back already opened, so every
 * existing reader (datasync, intel, forecast ledger, model registry …) works unchanged. Price files (stocks*.json) stay plain.
 */
(function (root, factory) {
  var S = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = S;
  else { root.HubSeal = S; if (root.Hub) root.Hub.seal = S; }
})(typeof window !== 'undefined' ? window : typeof self !== 'undefined' ? self : globalThis, function (root) {
  'use strict';
  var subtle = root.crypto && root.crypto.subtle, TE = new TextEncoder(), TD = new TextDecoder();
  var CHECK = 'hubseal-ok', DB = 'hubseal', ST = 'k';
  /* files that stay plain: share prices (public market data, ≈ 180 MB), the bot's delivery counts, the probe, the parameters */
  var PLAIN = /(^|\/)(stocks(-base)?(-\d+)?\.json|alert-status\.json|cloud-probe\.json|seal\.json)$/;

  function b64(u8) { var s = '', i, C = 0x8000; for (i = 0; i < u8.length; i += C) s += String.fromCharCode.apply(null, u8.subarray(i, i + C)); return btoa(s); }
  function unb64(s) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  function pipe(u8, T) { return new Response(new Blob([u8]).stream().pipeThrough(T)).arrayBuffer().then(function (a) { return new Uint8Array(a); }); }
  var gz = function (u8) { return pipe(u8, new CompressionStream('gzip')); }, gunz = function (u8) { return pipe(u8, new DecompressionStream('gzip')); };

  function isEnv(o) { return !!(o && typeof o === 'object' && o.hubseal === 1 && typeof o.ct === 'string' && typeof o.iv === 'string'); }
  function looksSealed(text) { return typeof text === 'string' && /^\s*\{\s*"hubseal"\s*:\s*1\s*,\s*"alg"/.test(text.slice(0, 40)); }
  function sealable(path) { return !PLAIN.test(String(path).split('?')[0]); }

  function derive(pass, P, usable) {
    if (!P || !P.salt || !P.iter) return Promise.reject(new Error('seal parameters missing'));
    return subtle.importKey('raw', TE.encode(String(pass).normalize('NFC')), 'PBKDF2', false, ['deriveKey']).then(function (base) {
      return subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(P.salt), iterations: P.iter }, base, { name: 'AES-GCM', length: 256 }, !!usable, ['encrypt', 'decrypt']); });
  }
  function close(text, key, t) {
    var iv = root.crypto.getRandomValues(new Uint8Array(12));
    return gz(TE.encode(text)).then(function (z) { return subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, z); })
      .then(function (ct) { return { hubseal: 1, alg: 'A256GCM', z: 'gzip', t: t || 'json', iv: b64(iv), ct: b64(new Uint8Array(ct)) }; });
  }
  function closeText(text, key, t) { return close(text, key, t).then(function (E) { return JSON.stringify(E); }); }
  function open(E, key) {
    if (!isEnv(E)) return Promise.reject(new Error('not a sealed file'));
    return subtle.decrypt({ name: 'AES-GCM', iv: unb64(E.iv) }, key, unb64(E.ct)).then(function (p) { p = new Uint8Array(p); return E.z === 'gzip' ? gunz(p) : p; })
      .then(function (u) { return TD.decode(u); });
  }
  function verify(P, key) { return P && isEnv(P.check) ? open(P.check, key).then(function (t) { if (t !== CHECK) throw new Error('bad'); return true; }) : Promise.resolve(true); }
  function makeParams(pass, iter) {
    var P = { hubseal: 1, kdf: 'PBKDF2-SHA256', iter: iter || 600000, salt: b64(root.crypto.getRandomValues(new Uint8Array(16))) };
    return derive(pass, P).then(function (k) { return close(CHECK, k, 'text'); }).then(function (c) { P.check = c; return P; });
  }

  /* ---------- the key on this device (pages only) ---------- */
  function idb() { return new Promise(function (res, rej) { if (!root.indexedDB) return rej(new Error('no IndexedDB')); var r = root.indexedDB.open(DB, 1);
    r.onupgradeneeded = function () { r.result.createObjectStore(ST); }; r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }
  function idbDo(mode, fn) { return idb().then(function (db) { return new Promise(function (res, rej) { var tx = db.transaction(ST, mode), q = fn(tx.objectStore(ST)); tx.oncomplete = function () { res(q && q.result); }; tx.onerror = function () { rej(tx.error); }; }); }); }
  var KEY = null, KEYP = null, WAIT = [], PARAMS = {};
  function stored(base) { return idbDo('readonly', function (s) { return s.get(base); }).catch(function () { return null; }); }
  function keyFor(base) {
    if (KEY && KEY.base === base) return Promise.resolve(KEY.key);
    return stored(base).then(function (k) { if (k) { KEY = { base: base, key: k }; return k; } return null; });
  }
  function params(base) {
    if (PARAMS[base]) return PARAMS[base];
    return (PARAMS[base] = rawFetch(base + 'seal.json?t=' + Math.floor(Date.now() / 6e5), { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .catch(function (e) { delete PARAMS[base]; throw e; }));
  }
  /* unlock(passphrase): checks it against seal.json and keeps the key on this device. Resolves true, or false for a wrong one. */
  function unlock(pass, base) {
    base = base || S.base;
    return params(base).then(function (P) { return derive(pass, P).then(function (k) { return verify(P, k).then(function () { return k; }); }); })
      .then(function (k) { KEY = { base: base, key: k }; return idbDo('readwrite', function (s) { return s.put(k, base); }).catch(function () {}).then(function () {
        var w = WAIT; WAIT = []; w.forEach(function (f) { f(k); }); try { root.dispatchEvent(new Event('hubseal:unlocked')); } catch (e) {} return true; }); },
      function (e) { if (e && e.message === 'bad' || e && e.name === 'OperationError') return false; throw e; });
  }
  function forget() { KEY = null; return idbDo('readwrite', function (s) { return s.clear(); }).catch(function () {}); }
  function needKey(base) {
    return keyFor(base).then(function (k) { if (k) return k;
      if (!S.base) S.base = base;
      return new Promise(function (res) { WAIT.push(res); if (WAIT.length === 1) { try { root.dispatchEvent(new CustomEvent('hubseal:locked', { detail: { base: base } })); } catch (e) {} if (S.ui !== false && root.document) setTimeout(lockScreen, 0); } }); });
  }
  function isUnlocked(base) { return keyFor(base || S.base).then(function (k) { return !!k; }); }

  /* ---------- fetch(): sealed files under …/data/ arrive opened ---------- */
  var rawFetch = root.fetch ? root.fetch.bind(root) : null;
  function baseOf(url) { var m = /^(.*\/data\/)/.exec(url); return m ? m[1] : null; }
  function wrapFetch() {
    if (!rawFetch || root.__hubsealFetch) return; root.__hubsealFetch = true;
    root.fetch = function (input, init) {
      var url = typeof input === 'string' ? input : input && input.url || String(input), abs;
      try { abs = new URL(url, root.location && root.location.href).href; } catch (e) { abs = url; }
      var base = baseOf(abs.split('?')[0]);
      if (!base || !sealable(abs.split(base)[1] || '')) return rawFetch(input, init);
      return rawFetch(input, init).then(function (r) {
        if (!r.ok) return r;
        return r.text().then(function (text) {
          var hdr = { 'content-type': r.headers.get('content-type') || 'application/json' };
          if (!looksSealed(text)) return new Response(text, { status: r.status, statusText: r.statusText, headers: hdr });
          var E = JSON.parse(text);
          return needKey(base).then(function (k) { return open(E, k).catch(function (e) { return forget().then(function () { throw new Error('رمز داده‌ها عوض شده است؛ دوباره وارد کنید'); }); }); })
            .then(function (plain) { return new Response(plain, { status: 200, statusText: 'OK', headers: hdr }); });
        });
      });
    };
  }

  /* ---------- the default lock screen (the iPhone app draws its own: HubSeal.ui = false) ---------- */
  function lockScreen() {
    var d = root.document; if (!d || d.getElementById('hubseal-lock') || !WAIT.length) return;
    var w = d.createElement('div'); w.id = 'hubseal-lock'; w.setAttribute('dir', 'rtl');
    w.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(8,12,22,.86);display:flex;align-items:center;justify-content:center;font:15px/1.8 -apple-system,Tahoma,sans-serif;color:#e7ecf5;padding:20px';
    w.innerHTML = '<form style="background:#111a2b;border:1px solid #22304a;border-radius:16px;padding:22px;max-width:380px;width:100%;text-align:center">' +
      '<div style="font-weight:700;font-size:17px;margin-bottom:6px">رمز داده‌ها</div>' +
      '<div style="color:#8b98b0;font-size:13px">داده‌های منتشرشده رمزدار است. همان رمزی را که در GitHub با نام HUB_DATA_PASSPHRASE ذخیره کرده‌اید وارد کنید؛ روی همین دستگاه می‌ماند.</div>' +
      '<input type="password" autocomplete="current-password" style="width:100%;box-sizing:border-box;margin-top:14px;padding:11px;border-radius:10px;border:1px solid #22304a;background:#16213a;color:#e7ecf5;font-size:16px;direction:ltr;text-align:center">' +
      '<div class="m" style="min-height:22px;color:#e5564e;font-size:13px;margin-top:6px"></div>' +
      '<button style="width:100%;padding:11px;border:0;border-radius:10px;background:#c8a15a;color:#141005;font-weight:700;font-size:15px">باز کردن</button></form>';
    d.body.appendChild(w);
    var f = w.querySelector('form'), inp = w.querySelector('input'), m = w.querySelector('.m'), b = w.querySelector('button');
    setTimeout(function () { inp.focus(); }, 50);
    f.onsubmit = function (ev) { ev.preventDefault(); if (!inp.value) return; b.disabled = true; m.textContent = 'در حال بررسی…'; m.style.color = '#8b98b0';
      unlock(inp.value).then(function (ok) { if (ok) { w.remove(); return; } m.style.color = '#e5564e'; m.textContent = 'رمز درست نیست.'; b.disabled = false; inp.select(); },
        function (e) { m.style.color = '#e5564e'; m.textContent = 'بررسی ممکن نشد: ' + (e && e.message || e); b.disabled = false; }); };
  }

  var S = { isEnv: isEnv, looksSealed: looksSealed, sealable: sealable, derive: derive, open: open, close: close, closeText: closeText, verify: verify, makeParams: makeParams,
    unlock: unlock, forget: forget, needKey: needKey, isUnlocked: isUnlocked, params: params, wrapFetch: wrapFetch, base: null, ui: true, CHECK: CHECK };
  if (root.document && rawFetch) wrapFetch();
  return S;
});
