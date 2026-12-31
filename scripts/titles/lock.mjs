// Encrypts a file for the owner's public key code (BK1.…). No password here: only the owner's password opens the result.
//   node lock.mjs CODE.txt IN OUT.json
import fs from 'fs'; import zlib from 'zlib'; import { fileURLToPath } from 'url';
export const BK = (() => {
  const S = globalThis.crypto.subtle, te = new TextEncoder(), b64 = (a) => Buffer.from(a).toString('base64'), un = (s) => new Uint8Array(Buffer.from(s, 'base64')), rnd = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n)), EC = { name: 'ECDH', namedCurve: 'P-256' };
  function parseCode(code) { const m = /BK1\.([A-Za-z0-9+/=]+)/.exec(code.replace(/\s+/g, '')); if (!m) throw new Error('code'); const o = JSON.parse(Buffer.from(m[1], 'base64').toString()); if (o.v !== 1 || !o.p || !o.w) throw new Error('code'); return o; }
  async function hk(shared, salt) { const b = await S.importKey('raw', shared, 'HKDF', false, ['deriveKey']); return S.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: te.encode('bond-lock-v1') }, b, { name: 'AES-GCM', length: 256 }, false, ['encrypt']); }
  async function seal(k, bytes) { const pub = await S.importKey('raw', un(k.p), EC, false, []), e = await S.generateKey(EC, true, ['deriveBits']), sh = await S.deriveBits({ name: 'ECDH', public: pub }, e.privateKey, 256), h = rnd(16), iv = rnd(12), c = await S.encrypt({ name: 'AES-GCM', iv }, await hk(sh, h), bytes); return { v: 1, k: { w: k.w, s: k.s, i: k.i, n: k.n }, e: b64(await S.exportKey('raw', e.publicKey)), h: b64(h), iv: b64(iv), c: b64(c) }; }
  return { parseCode, seal };
})();
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) { const [, , k, i, o] = process.argv; fs.writeFileSync(o, JSON.stringify(await BK.seal(BK.parseCode(fs.readFileSync(k, 'utf8')), zlib.gzipSync(fs.readFileSync(i), { level: 9 })))); }
