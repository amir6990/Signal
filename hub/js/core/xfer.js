/* Finance Hub — fast copy of a large result between the two windows of the desktop application (directive 36).
   A structured copy of the full engine result (≈ 1.5 million small objects: price rows and indicator arrays of every asset) froze the
   receiving page for 6–10 s. Before posting, pack() replaces every large array of numbers by a Float64Array (copied as one block) and
   every large array of flat records (price rows) by one typed column per field; it works in place on the sender and returns restore(),
   which puts the original arrays back right after the post. On the receiving page unpack() installs a getter in place of each packed
   array: an array is rebuilt the first time something reads it (the page reads a few assets, not all 1,000). Values come back exactly:
   numbers (NaN, ±Infinity, −0), null, undefined, missing fields, strings and booleans. Arrays shared by several owners stay shared. */
(function (root) {
  'use strict';
  var Hub = root.Hub = root.Hub || {};
  var MIN = 32, MARK = '__hubpk', NEG0 = {};   // NEG0: −0 as a dictionary key (a Map treats −0 and +0 as one key)
  var hasOwn = Object.prototype.hasOwnProperty, isEnum = Object.prototype.propertyIsEnumerable;
  function plain(o) { if (!o || typeof o !== 'object') return false; var p = Object.getPrototypeOf(o); return p === Object.prototype || p === null; }
  function prim(v) { var t = typeof v; return v === null || t === 'number' || t === 'string' || t === 'boolean' || t === 'undefined'; }
  // a numeric column: values (Float64Array) and, only when needed, a kind per item (0 number, 1 null, 2 undefined, 3 missing)
  function numCol(get, n) { var f = new Float64Array(n), k = null;
    for (var i = 0; i < n; i++) { var g = get(i); if (typeof g.v === 'number') f[i] = g.v; else { if (!k) k = new Uint8Array(n); k[i] = g.miss ? 3 : g.v === null ? 1 : 2; } }
    return k ? { f: f, k: k } : { f: f }; }
  // packs one array, or returns null when it is not worth it / not packable
  function isNumArr(x) { if (!Array.isArray(x)) return false; for (var j = 0; j < x.length; j++) { if (!(j in x)) return false; var v = x[j]; if (!(typeof v === 'number' || v === null || v === undefined)) return false; } return true; }
  // an array of number arrays (a matrix such as per-session feature rows): one flat column plus each row's length
  function packMat(a) { var n = a.length, tot = 0, i, j; for (i = 0; i < n; i++) { if (a[i] === null || a[i] === undefined) continue; if (!isNumArr(a[i])) return null; tot += a[i].length; } if (tot < MIN) return null;
    var len = new Int32Array(n), flat = new Array(tot), p = 0; for (i = 0; i < n; i++) { var r = a[i]; if (r === null) { len[i] = -1; continue; } if (r === undefined) { len[i] = -2; continue; } len[i] = r.length; for (j = 0; j < r.length; j++) flat[p++] = r[j]; }
    return { t: 'm', n: n, len: len, c: numCol(function (q) { return { v: flat[q] }; }, tot) }; }
  function packArr(a) { var n = a.length; if (!n) return null; if (Array.isArray(a[0]) || (n > 1 && Array.isArray(a[1]))) return packMat(a); if (n < MIN) return null;
    var allNum = true, allRec = true, i, x;
    for (i = 0; i < n; i++) { if (!(i in a)) return null; x = a[i]; if (!(typeof x === 'number' || x === null || x === undefined)) allNum = false; if (!plain(x)) allRec = false; if (!allNum && !allRec) return null; }
    if (allNum) { var c = numCol(function (j) { return { v: a[j] }; }, n); return { t: 'n', n: n, c: c }; }
    // records: every field primitive; columns by field (first-seen order)
    var keys = [], seen = {}, kk;
    for (i = 0; i < n; i++) { x = a[i]; for (kk in x) { if (!hasOwn.call(x, kk)) continue; if (!prim(x[kk])) return null; if (!seen[kk]) { seen[kk] = 1; keys.push(kk); if (keys.length > 64) return null; } } }
    var cols = keys.map(function (key) { var num = true; for (var j = 0; j < n; j++) { var r = a[j]; if (hasOwn.call(r, key)) { var v = r[key]; if (!(typeof v === 'number' || v === null || v === undefined)) { num = false; break; } } }
      if (num) return { num: 1, c: numCol(function (j) { var r = a[j]; return hasOwn.call(r, key) ? { v: r[key] } : { v: undefined, miss: true }; }, n) };
      // other columns (text, true/false): one dictionary of distinct values + a typed index per record (copied as one block, not item by item)
      var dict = [], at = new Map(), idx = new Uint32Array(n); for (var q = 0; q < n; q++) { var r2 = a[q], v2 = hasOwn.call(r2, key) ? r2[key] : undefined, mk = Object.is(v2, -0) ? NEG0 : v2, d = at.get(mk); if (d === undefined) { d = dict.length; at.set(mk, d); dict.push(v2); } idx[q] = d; }
      return dict.length <= Math.max(16, n >> 1) ? { num: 0, d: dict, i: idx } : { num: 0, v: a.map(function (r3) { return hasOwn.call(r3, key) ? r3[key] : undefined; }) }; });
    // each record's own field order (usually one or two patterns): kept so a rebuilt record lists its fields exactly as before
    var ords = [], ordOf = {}, oi = new Uint16Array(n), kix = {}; keys.forEach(function (key, j) { kix[key] = j; });
    for (i = 0; i < n; i++) { var lst = []; for (kk in a[i]) if (hasOwn.call(a[i], kk)) lst.push(kix[kk]); var sig = lst.join(','); if (ordOf[sig] === undefined) { if (ords.length >= 65535) return null; ordOf[sig] = ords.length; ords.push(lst); } oi[i] = ordOf[sig]; }
    return { t: 'r', n: n, keys: keys, cols: cols, ords: ords, oi: ords.length > 1 ? oi : null }; }
  /* in place: every packable array reached through enumerable properties is replaced by its packed form; returns restore() */
  function pack(rootObj, opt) { var seen = new Set(), memo = new Map(), undo = [], stats = { arrays: 0, items: 0 };
    (function walk(o) { if (!o || typeof o !== 'object' || seen.has(o)) return; seen.add(o); if (ArrayBuffer.isView(o)) return;
      var ks = Array.isArray(o) ? null : Object.keys(o), len = ks ? ks.length : o.length;
      for (var i = 0; i < len; i++) { var k = ks ? ks[i] : i, v = o[k]; if (!v || typeof v !== 'object') continue;
        if (Array.isArray(v) && ks) {   // arrays held in object fields are packed; arrays inside arrays are left as they are
          var pk = memo.get(v); if (pk === undefined) { pk = packArr(v); memo.set(v, pk); if (pk) { stats.arrays++; stats.items += v.length; } }
          if (pk) { var box = {}; box[MARK] = pk; undo.push([o, k, v]); o[k] = box; continue; } }
        walk(v); } })(rootObj);
    // the same packed array under several owners must stay one array: share the box object itself
    var boxOf = new Map(); undo.forEach(function (u) { var pk = u[0][u[1]][MARK], b = boxOf.get(pk); if (b) u[0][u[1]] = b; else boxOf.set(pk, u[0][u[1]]); });
    /* the typed blocks of every packed array travel separately, in chunks of about 16 MB (each received as its own short task): the packed
       description keeps a reference {__tb: n} and the receiver turns it back into a view over its chunk (no copy) */
    var chunks = [];
    if (opt && opt.chunk) { var pool = [], CH = opt.chunk > 1 ? opt.chunk : 16 * 1048576;
      var ref = function (ta) { pool.push(ta); return { __tb: pool.length - 1 }; };
      boxOf.forEach(function (b, pk) { if (pk.c) { pk.c.f = ref(pk.c.f); if (pk.c.k) pk.c.k = ref(pk.c.k); } if (pk.len) pk.len = ref(pk.len);
        (pk.cols || []).forEach(function (C) { if (C.c) { C.c.f = ref(C.c.f); if (C.c.k) C.c.k = ref(C.c.k); } if (C.i) C.i = ref(C.i); }); if (pk.oi) pk.oi = ref(pk.oi); });
      var cur = [], size = 0, flush = function () { if (!cur.length) return; var buf = new ArrayBuffer(size), u8 = new Uint8Array(buf); cur.forEach(function (e) { u8.set(new Uint8Array(e.ta.buffer, e.ta.byteOffset, e.ta.byteLength), e.o); }); chunks.push(buf); cur = []; size = 0; };
      var where = pool.map(function (ta) { var bl = ta.byteLength; if (size && size + bl > CH) flush(); size = (size + 7) & ~7; var e = { ta: ta, o: size }; cur.push(e); size += bl; return [chunks.length, e.o, ta.length, ta instanceof Float64Array ? 'f' : ta instanceof Uint32Array ? 'u' : ta instanceof Int32Array ? 'i' : ta instanceof Uint16Array ? 'h' : 'b']; });
      flush();
      // the table of blocks and every plain number array described by numbers only (one box → one number), not by small objects
      var W = new Int32Array(where.length * 3), WT = new Uint8Array(where.length), TC = { f: 0, u: 1, i: 2, h: 3, b: 4 }; where.forEach(function (w, j) { W[j * 3] = w[0]; W[j * 3 + 1] = w[1]; W[j * 3 + 2] = w[2]; WT[j] = TC[w[3]]; });
      var NT = [], nb = 0; boxOf.forEach(function (b, pk) { if (pk.t === 'n') { b[MARK] = nb++; NT.push(pk.n, pk.c.f.__tb, pk.c.k ? pk.c.k.__tb : -1); } });
      stats.where = { w: W, t: WT, nt: new Int32Array(NT) }; stats.chunks = chunks.length; }
    return { stats: stats, chunks: chunks, where: stats.where || null, restore: function () { for (var i = undo.length - 1; i >= 0; i--) undo[i][0][undo[i][1]] = undo[i][2]; undo = []; } }; }
  function col(c, i) { if (c.k) { var t = c.k[i]; if (t === 1) return null; if (t === 2 || t === 3) return undefined; } return c.f[i]; }
  function build(pk) { var n = pk.n, out = new Array(n), i;
    if (pk.t === 'n') { for (i = 0; i < n; i++) out[i] = col(pk.c, i); return out; }
    if (pk.t === 'm') { var p = 0; for (i = 0; i < n; i++) { var L = pk.len[i]; if (L === -1) { out[i] = null; continue; } if (L === -2) { out[i] = undefined; continue; } var r = new Array(L); for (var q = 0; q < L; q++) r[q] = col(pk.c, p++); out[i] = r; } return out; }
    var keys = pk.keys, cols = pk.cols;
    var ords = pk.ords, oi = pk.oi;
    for (i = 0; i < n; i++) { var r = {}, L = ords[oi ? oi[i] : 0]; for (var q = 0; q < L.length; q++) { var j = L[q], C = cols[j]; r[keys[j]] = C.num ? col(C.c, i) : C.d ? C.d[C.i[i]] : C.v[i]; }
      out[i] = r; }
    return out; }
  /* receiving side: a getter replaces every packed array; the first read builds it (once per packed array, shared by all its owners) */
  var TL = [Float64Array, Uint32Array, Int32Array, Uint16Array, Uint8Array];
  function binder(chunks, where) { var fixed = new Set(), numPk = {};
    var vref = function (j) { return new TL[where.t[j]](chunks[where.w[j * 3]], where.w[j * 3 + 1], where.w[j * 3 + 2]); };
    var view = function (r) { if (!r || r.__tb === undefined) return r; return vref(r.__tb); };
    var pkOf = function (x) { if (typeof x !== 'number') return x; var p = numPk[x]; if (!p) { var NT = where.nt; p = numPk[x] = { t: 'n', n: NT[x * 3], c: { f: vref(NT[x * 3 + 1]) } }; if (NT[x * 3 + 2] >= 0) p.c.k = vref(NT[x * 3 + 2]); fixed.add(p); } return p; };
    var fix = function (pk) { if (!where || fixed.has(pk)) return pk; fixed.add(pk); if (pk.c) { pk.c.f = view(pk.c.f); pk.c.k = view(pk.c.k); } if (pk.len) pk.len = view(pk.len); if (pk.oi) pk.oi = view(pk.oi);
      (pk.cols || []).forEach(function (C) { if (C.c) { C.c.f = view(C.c.f); C.c.k = view(C.c.k); } if (C.i) C.i = view(C.i); }); return pk; };
    var mat = function (box) { if (!hasOwn.call(box, '__v')) { var pk = where ? fix(pkOf(box[MARK])) : box[MARK]; Object.defineProperty(box, '__v', { value: build(pk), enumerable: false }); } return box.__v; };
    // the packed description is completed only when first read (it may still be under construction when the getter is installed)
    return function install(obj, key, box) { Object.defineProperty(obj, key, { configurable: true, enumerable: true,
      get: function () { var a = mat(box); Object.defineProperty(obj, key, { value: a, writable: true, enumerable: true, configurable: true }); return a; },
      set: function (x) { Object.defineProperty(obj, key, { value: x, writable: true, enumerable: true, configurable: true }); } }); }; }
  function unpack(rootObj, chunks, where) { var seen = new Set(), n = 0, install = binder(chunks || [], where || null);
    (function walk(o) { if (!o || typeof o !== 'object' || seen.has(o)) return; seen.add(o); if (ArrayBuffer.isView(o)) return;
      var ks = Array.isArray(o) ? null : Object.keys(o), len = ks ? ks.length : o.length;
      for (var i = 0; i < len; i++) { var k = ks ? ks[i] : i, v = o[k]; if (!v || typeof v !== 'object') continue;
        if (ks && hasOwn.call(v, MARK)) { n++; install(o, k, v); continue; }
        walk(v); } })(rootObj);
    return n; }

  /* ---------- the object structure itself, as a few typed arrays and one text ----------
     A structured copy rebuilds ≈ 400,000 objects in one go on the receiving page (≈ 1 s here, ≈ 4 s on a slower PC). encode() writes the
     structure as numbers: per object its kind, size and start in «ops»; per entry a key (string id) and a value (tag + payload); numbers in
     one Float64Array; all strings in one text with their lengths. That copies in one block. decodeAsync() rebuilds it in slices of a few
     milliseconds, so the page keeps answering; shared objects stay shared, key order is kept, array holes stay holes. Plain objects and
     arrays only (anything else → encode throws and the caller sends the ordinary way). */
  function grow(T, n) { var a = new T(n); return { a: a, n: 0, push: function (v) { if (this.n === this.a.length) { var b = new T(this.a.length * 2); b.set(this.a); this.a = b; } this.a[this.n++] = v; }, done: function () { return this.a.slice(0, this.n); } }; }
  function encode(rootObj) { var ids = new Map(), objs = [], strs = [], sIdx = new Map(), ops = grow(Int32Array, 1 << 20), nums = grow(Float64Array, 1 << 16);
    var sid = function (x) { var i = sIdx.get(x); if (i === undefined) { i = strs.length; strs.push(x); sIdx.set(x, i); } return i; };
    var oid = function (o) { var i = ids.get(o); if (i === undefined) { if (!(Array.isArray(o) ? Object.getPrototypeOf(o) === Array.prototype : plain(o))) throw new Error('not a plain object'); i = objs.length; ids.set(o, i); objs.push(o); } return i; };
    var val = function (v) { switch (typeof v) { case 'undefined': ops.push(0); ops.push(0); return; case 'boolean': ops.push(v ? 3 : 2); ops.push(0); return; case 'number': ops.push(4); ops.push(nums.n); nums.push(v); return;
      case 'string': ops.push(5); ops.push(sid(v)); return; case 'object': if (v === null) { ops.push(1); ops.push(0); return; } ops.push(6); ops.push(oid(v)); return; default: throw new Error('unsupported ' + typeof v); } };
    oid(rootObj); var kind = grow(Uint8Array, 1 << 16), start = grow(Int32Array, 1 << 16), size = grow(Int32Array, 1 << 16), boxF = grow(Uint8Array, 1 << 16);
    for (var q = 0; q < objs.length; q++) { var o = objs[q], isA = Array.isArray(o); kind.push(isA ? 1 : 0); start.push(ops.n); boxF.push(!isA && hasOwn.call(o, MARK) ? 1 : 0);
      if (isA) { size.push(o.length); for (var i = 0; i < o.length; i++) { if (!(i in o)) { ops.push(7); ops.push(0); continue; } val(o[i]); } }
      else { var ks = Object.keys(o); size.push(ks.length); for (var j = 0; j < ks.length; j++) { ops.push(sid(ks[j])); val(o[ks[j]]); } } }
    var lens = new Uint32Array(strs.length); for (var s2 = 0; s2 < strs.length; s2++) lens[s2] = strs[s2].length;
    return { k: kind.done(), s: start.done(), n: size.done(), b: boxF.done(), ops: ops.done(), nums: nums.done(), text: strs.join(''), lens: lens, objects: objs.length }; }
  var YQ = [], YMC = null; function yieldNow(f) { if (typeof MessageChannel === 'undefined') return setTimeout(f, 0); if (!YMC) { YMC = new MessageChannel(); YMC.port1.onmessage = function () { var g = YQ.shift(); if (g) g(); }; } YQ.push(f); YMC.port2.postMessage(0); }   // yields to the page between slices (faster than setTimeout)
  function decodeAsync(E, chunks, where, budget) { budget = budget || 8; var install = binder(chunks || [], where || null), N = E.k.length, objs = new Array(N), ops = E.ops, nums = E.nums, text = E.text, lens = E.lens;
    var soff = new Uint32Array(lens.length + 1); for (var i = 0; i < lens.length; i++) soff[i + 1] = soff[i] + lens[i]; var scache = new Array(lens.length);
    var str = function (i) { var x = scache[i]; if (x === undefined) x = scache[i] = text.slice(soff[i], soff[i + 1]); return x; };
    var get = function (tag, p) { switch (tag) { case 0: return undefined; case 1: return null; case 2: return false; case 3: return true; case 4: return nums[p]; case 5: return str(p); case 6: return objs[p]; } return undefined; };
    var phase = 0, idx = 0;
    return new Promise(function (res, rej) { (function step() { try { var t0 = Date.now();
      if (phase === 0) { while (idx < N) { objs[idx] = E.k[idx] ? [] : {}; idx++; if ((idx & 4095) === 0 && Date.now() - t0 > budget) return yieldNow(step); } phase = 1; idx = 0; }
      while (idx < N) { var o = objs[idx], p = E.s[idx], n = E.n[idx], j, tag, pay;
        if (E.k[idx]) { for (j = 0; j < n; j++) { tag = ops[p++]; pay = ops[p++]; if (tag === 7) o.length = j + 1; else o.push(get(tag, pay)); } }
        else for (j = 0; j < n; j++) { var key = str(ops[p++]); tag = ops[p++]; pay = ops[p++]; if (tag === 6 && E.b[pay]) install(o, key, objs[pay]); else o[key] = get(tag, pay); }
        idx++; if ((idx & 255) === 0 && Date.now() - t0 > budget) return yieldNow(step); }
      res(objs[0]); } catch (e) { rej(e); } })(); }); }
  Hub.xfer = { pack: pack, unpack: unpack, encode: encode, decodeAsync: decodeAsync, _build: build, _packArr: packArr };
})(typeof window !== 'undefined' ? window : globalThis);
