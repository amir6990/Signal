// Private data (hub/js/core/seal.js): round trip, wrong passphrase, and the page fetch() wrapper that opens sealed files under …/data/.
import vm from 'node:vm';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const src = fs.readFileSync(new URL('../../hub/js/core/seal.js', import.meta.url), 'utf8');
const PASS = 'test passphrase for seal';
function load(win) { const ctx = vm.createContext(Object.assign(win, { TextEncoder, TextDecoder, Blob, Response, CompressionStream, DecompressionStream, URL, btoa, atob, Event, CustomEvent: class extends Event { constructor(n, o) { super(n); this.detail = o && o.detail; } }, crypto: globalThis.crypto, setTimeout, console, dispatchEvent() {} })); ctx.window = ctx; vm.runInContext(src, ctx); return ctx; }

let n = 0; const ok = (m) => { n++; console.log('ok', n, m); };
const W = load({}); const S = W.HubSeal;
const P = await S.makeParams(PASS, 1000);
const k = await S.derive(PASS, P); await S.verify(P, k); ok('passphrase verifies against seal.json check');
const bad = await S.derive('wrong one', P); await assert.rejects(S.verify(P, bad)); ok('wrong passphrase is refused');
const text = JSON.stringify({ stores: { 'hub.actiondesk.v1': { items: [{ sym: 'گشان', prob: 0.43 }] } } });
const E = await S.close(text, k); assert.equal(E.hubseal, 1); assert.ok(!E.ct.includes('گشان')); assert.equal(await S.open(E, k), text); ok('round trip, ciphertext hides the content');
assert.ok(S.looksSealed(JSON.stringify(E))); assert.ok(!S.looksSealed(text)); ok('sealed files are recognised');
assert.ok(!S.sealable('stocks-3.json') && !S.sealable('stocks-base-12.json') && !S.sealable('alert-status.json') && S.sealable('central.json') && S.sealable('intel/feed.json') && S.sealable('desk-forecast-log.csv')); ok('price shards stay plain, model outputs are sealed');

// the page: fetch() of a sealed file comes back opened once the passphrase is given; plain and price files pass through untouched
const files = { 'https://x.io/hub/data/seal.json': JSON.stringify(P), 'https://x.io/hub/data/actiondesk.json': JSON.stringify(E), 'https://x.io/hub/data/stocks.json': '{"plain":1}', 'https://x.io/hub/data/tse.json': '{"old":"plain"}' };
const P2 = load({ location: { href: 'https://x.io/hub/m/' }, fetch: async (u) => { const key = new URL(String(u), 'https://x.io/hub/m/').href.split('?')[0]; return key in files ? new Response(files[key], { status: 200 }) : new Response('nf', { status: 404 }); } });
P2.HubSeal.ui = false; P2.HubSeal.wrapFetch();
assert.deepEqual(await (await P2.fetch('../data/stocks.json')).json(), { plain: 1 }); ok('price file passes through');
assert.deepEqual(await (await P2.fetch('../data/tse.json?t=1')).json(), { old: 'plain' }); ok('a file not sealed yet still reads (switch-over day)');
const pend = P2.fetch('../data/actiondesk.json?t=2');
assert.equal(await P2.HubSeal.unlock('wrong one', 'https://x.io/hub/data/'), false); ok('lock screen: wrong passphrase says no');
assert.equal(await P2.HubSeal.unlock(PASS, 'https://x.io/hub/data/'), true);
assert.equal(await (await pend).text(), text); ok('sealed file waits for the passphrase, then arrives opened');
assert.equal((await (await P2.fetch('https://x.io/hub/data/actiondesk.json')).json()).stores['hub.actiondesk.v1'].items[0].sym, 'گشان'); ok('later reads open without asking');
assert.equal((await P2.fetch('../data/missing.json')).status, 404); ok('errors pass through');
console.log('seal tests:', n, 'passed');
