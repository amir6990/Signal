'use strict';
/* HTTP JSON fetch with timeout. Node >= 24 honours HTTP(S)_PROXY when NODE_USE_ENV_PROXY=1 (needed on PCs that reach the internet only through a proxy/VPN client). */
async function fetchJson(url, timeout) {
  const r = await fetch(url, { signal: AbortSignal.timeout(timeout || 12000), headers: { accept: 'application/json,text/plain,*/*', 'user-agent': 'Mozilla/5.0 FinanceHub-DataCollector/1.0' } });
  if (!r.ok) { const e = new Error('HTTP ' + r.status + ' ' + new URL(url).host); e.status = r.status; throw e; }
  const t = await r.text(); try { return JSON.parse(t); } catch (e) { throw new Error('non-JSON response from ' + new URL(url).host + ' (' + t.slice(0, 40).replace(/\s+/g, ' ') + ')'); }
}
module.exports = { fetchJson };
