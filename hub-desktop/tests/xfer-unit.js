const vm = require('vm'), fs = require('fs'), assert = require('assert'), util = require('util');
globalThis.Hub = {}; vm.runInThisContext(fs.readFileSync('/home/claude/hub/js/core/xfer.js', 'utf8')); const XF = globalThis.Hub.xfer;
(async () => { for (const CH of [0, 64, 1e9]) { console.log('--- chunk', CH);
const N = 50, nums = Array.from({ length: N }, (_, i) => i % 7 === 0 ? null : i % 11 === 0 ? undefined : i === 3 ? NaN : i === 4 ? -0 : i === 5 ? Infinity : i * 1.5);
const rows = Array.from({ length: N }, (_, i) => { const r = { date: 20260000 + i, close: i * 2.5, high: i % 9 ? i * 3 : null, src: i % 2 ? 'tgju' : 'tse', live: i === N - 1 }; if (i % 5 === 0) delete r.high; if (i === 7) r.extra = 'x'; if (i === 8) r.close = undefined; r.mix = i === 9 ? -0 : i === 10 ? 0 : i % 3 ? 'a' : i; r.flag = i % 4 === 0; return r; });
const shared = Array.from({ length: 40 }, (_, i) => i);
const mixed = Array.from({ length: 40 }, (_, i) => i % 2 ? i : { a: 1 });   // not packable
const nested = Array.from({ length: 40 }, (_, i) => ({ a: i, o: { b: 1 } }));  // not packable (nested)
const small = [1, 2, 3];
const mat = Array.from({ length: 20 }, (_, i) => i === 3 ? null : i === 4 ? undefined : Array.from({ length: i % 5 }, (_, j) => j === 1 ? NaN : i * j));
const R = { X: { a: { rows, c: nums, s1: shared, F: mat }, b: { s2: shared }, mixed, nested, small, list: [{ r: rows }], deep: [[1, 2, 3]], tinyMat: [[1], [2]] } };
const before = util.inspect(R, { depth: 20, maxArrayLength: 1e6 });
const P = XF.pack(R, CH ? { chunk: CH } : null); console.log('packed', P.stats.arrays, P.stats.items, 'chunks', P.chunks.length);
assert(['rows','c','F'].every(k => '__hubpk' in R.X.a[k]) && '__hubpk' in R.X.list[0].r, 'packed in place'); assert(R.X.a.s1 === R.X.b.s2, 'shared box');
const copy = structuredClone(R), cks = structuredClone(P.chunks), wh = P.where; P.restore();
assert.strictEqual(util.inspect(R, { depth: 20, maxArrayLength: 1e6 }), before, 'sender restored exactly'); assert(R.X.a.rows === rows && R.X.a.s1 === shared);
const n = XF.unpack(copy, cks, wh); console.log('getters', n);
assert.strictEqual(util.inspect(copy, { depth: 20, maxArrayLength: 1e6, getters: true }).length > 0, true);
// equality, field by field (incl. NaN, -0, undefined vs missing)
const eq = (a, b, p) => { if (Object.is(a, b)) return; assert(typeof a === 'object' && typeof b === 'object' && a && b, p + ' ' + String(a) + ' vs ' + String(b)); assert.strictEqual(Array.isArray(a), Array.isArray(b), p); const ka = Object.keys(a), kb = Object.keys(b); assert.deepStrictEqual(ka, kb, p + ' keys'); ka.forEach(k => eq(a[k], b[k], p + '.' + k)); };
eq(copy, R, 'R'); assert(copy.X.a.s1 === copy.X.b.s2, 'shared after unpack'); assert(Object.is(copy.X.a.c[4], -0) && Number.isNaN(copy.X.a.c[3]) && copy.X.a.c[0] === null && copy.X.a.c[11] === undefined);
assert(!('high' in copy.X.a.rows[0]) && 'close' in copy.X.a.rows[8] && copy.X.a.rows[8].close === undefined && copy.X.a.rows[7].extra === 'x' && !('extra' in copy.X.a.rows[6]));
assert(Object.is(copy.X.a.rows[9].mix, -0) && Object.is(copy.X.a.rows[10].mix, 0) && copy.X.a.rows[12].flag === true && copy.X.a.rows[13].flag === false);
copy.X.a.c = [9]; assert.deepStrictEqual(copy.X.a.c, [9]); assert(copy.X.a.F[3] === null && copy.X.a.F[4] === undefined && Number.isNaN(copy.X.a.F[7][1]) && copy.X.a.F[7][0] === 0 && copy.X.a.F[9][3] === 27); console.log('OK'); }
console.log('ALL OK (pack/unpack)'); })().then(graphTest);

async function graphTest() { for (const CH of [64, 1e9]) {
  const N = 50; const rows = Array.from({ length: N }, (_, i) => ({ date: 20260000 + i, close: i * 2.5, src: i % 2 ? 'a' : 'b' }));
  const shared = { s: 1, arr: [1, 2, 3] }; const holes = [1, , 3]; holes[6] = 7;
  const R = { X: { rows, c: Array.from({ length: 40 }, (_, i) => i === 2 ? NaN : i === 3 ? -0 : i), sh1: shared, list: [shared, { sh: shared }], holes, txt: 'سلام "q" \n', b: [true, false, null, undefined], nested: [[1, { z: 2 }]] }, cards: Array.from({ length: 300 }, (_, i) => ({ k: 'c' + i, v: i / 3, tags: ['x', 'y'], ref: shared })) };
  R.X.self = R.X; R.cards[5].back = R.cards;
  const before = util.inspect(R, { depth: 8, maxArrayLength: 1e6 });
  const P = XF.pack(R, { chunk: CH }); const E = XF.encode(R); P.restore(); assert.strictEqual(util.inspect(R, { depth: 8, maxArrayLength: 1e6 }), before, 'sender restored');
  const E2 = structuredClone(E), ck = structuredClone(P.chunks); const t0 = Date.now(); const C = await XF.decodeAsync(E2, ck, P.where, 1); console.log('graph chunk', CH, 'objects', E.objects, 'ops', E.ops.length, 'decoded in', Date.now() - t0, 'ms');
  const eq = (a, b, p, seen = new Map()) => { if (Object.is(a, b)) return; assert(a && b && typeof a === 'object' && typeof b === 'object', p + ': ' + String(a) + ' vs ' + String(b)); if (seen.has(a)) { assert(seen.get(a) === b, p + ' identity'); return; } seen.set(a, b); assert.strictEqual(Array.isArray(a), Array.isArray(b), p); if (Array.isArray(a)) { assert.strictEqual(a.length, b.length, p + ' len'); for (let i = 0; i < a.length; i++) { assert.strictEqual(i in a, i in b, p + ' hole ' + i); if (i in a) eq(a[i], b[i], p + '[' + i + ']', seen); } return; } assert.deepStrictEqual(Object.keys(a), Object.keys(b), p + ' keys'); Object.keys(a).forEach(k => eq(a[k], b[k], p + '.' + k, seen)); };
  eq(C, R, 'R'); assert(C.X.self === C.X && C.cards[5].back === C.cards && C.X.sh1 === C.X.list[0] && C.cards[0].ref === C.X.sh1 && Object.is(C.X.c[3], -0) && !(1 in C.X.holes) && C.X.holes.length === 7); console.log('graph OK'); }
  // anything not plain refuses (the caller then sends the ordinary way)
  try { XF.encode({ d: new Date() }); assert.fail('date accepted'); } catch (e) { assert(/not a plain object/.test(e.message)); }
  console.log('ALL OK (graph)'); }
