// Tests for the Altis data server wrapper (iran-server/altis-server.js). No network: fetch is replaced.
// Usage: node iran-server/test.js
'use strict';
const assert = require('assert'); const fs = require('fs'); const os = require('os'); const path = require('path');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('PASS ' + m); };
const seen = [];
globalThis.fetch = async (url, o) => { seen.push({ url, o }); return { ok: true, status: 200, json: async () => ({}), text: async () => '' }; };
process.env.ALTIS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'altis-'));
const S = require('./altis-server.js');
(async () => {
  await S.serverFetch('https://cdn.tsetmc.com/api/MarketData/GetMarketOverview/1', { headers: { Accept: 'application/json' } });
  ok(/Chrome/.test(seen[0].o.headers['User-Agent']) && seen[0].o.headers.Accept === 'application/json', 'TSETMC is asked with a browser agent, other headers kept');
  await S.serverFetch('https://api.github.com/repos/amir6990/Signal', { headers: { Authorization: 'Bearer x' } });
  ok(!seen[1].o.headers['User-Agent'] && seen[1].o.headers.Authorization === 'Bearer x', 'GitHub is asked as is (no agent added)');
  ok(S.plainSafe.decrypt(S.plainSafe.encrypt('github_pat_abc')) === 'github_pat_abc' && S.plainSafe.available(), 'the token file keeps the token as given');
  // the token command: checked against the repository, kept in DIR/relay/token.bin with mode 600
  const { execFileSync } = require('child_process');
  const tk = 'github_pat_' + 'x'.repeat(30);
  const pre = path.join(process.env.ALTIS_DIR, 'fake.js');
  fs.writeFileSync(pre, "globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({}) });");
  execFileSync(process.execPath, ['-r', pre, path.join(__dirname, 'altis-server.js'), 'token'], { input: tk + '\n', env: process.env });
  const f = path.join(process.env.ALTIS_DIR, 'relay', 'token.bin');
  ok(fs.readFileSync(f, 'utf8') === tk && (fs.statSync(f).mode & 0o777) === 0o600, 'token kept on the server, readable by its user only (600)');
  let refused = false; try { execFileSync(process.execPath, ['-r', pre, path.join(__dirname, 'altis-server.js'), 'token'], { input: 'not-a-token\n', env: process.env, stdio: 'pipe' }); } catch (e) { refused = true; }
  ok(refused && fs.readFileSync(f, 'utf8') === tk, 'text that is not a GitHub token is refused and the kept token stays');
  const st = JSON.parse(execFileSync(process.execPath, [path.join(__dirname, 'altis-server.js'), 'status'], { env: process.env, encoding: 'utf8' }));
  ok(st.token === true && !JSON.stringify(st).includes(tk), 'status says a token is kept, without showing it');
  fs.rmSync(process.env.ALTIS_DIR, { recursive: true, force: true });
  console.log('\nAltis data server: ' + n + ' checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
