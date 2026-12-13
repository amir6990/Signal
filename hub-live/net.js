'use strict';
/* HTTP JSON fetch with timeout, keep-alive, and proxy support (HTTP CONNECT / SOCKS5).
 * If HTTPS_PROXY / HTTP_PROXY is set (v2rayN, Happ, any local proxy client) the request goes through
 * an HTTP CONNECT tunnel implemented with core modules only. Supports SOCKS5 (no auth, remote DNS).
 * Without a proxy variable it uses global fetch with keep-alive agents. */

const http = require('http');
const https = require('https');
const tls = require('tls');
const net = require('net');

const HDR = { accept: 'application/json,text/plain,*/*', 'user-agent': 'Mozilla/5.0 FinanceHub-DataCollector/1.0' };

// Keep-alive agents for connection pooling
const httpAgent = new http.Agent({ keepAlive: true, keepAliveMsecs: 30000, maxSockets: 50, maxFreeSockets: 10 });
const httpsAgent = new https.Agent({ keepAlive: true, keepAliveMsecs: 30000, maxSockets: 50, maxFreeSockets: 10 });

function proxyUrl() {
  return process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy || '';
}

/* ---------- SOCKS5 (no auth, domain addressing) ---------- */
function socks5(p, host, port, timeout) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(+p.port || 1080, p.hostname === 'localhost' ? '127.0.0.1' : p.hostname);
    let st = 0, buf = Buffer.alloc(0);
    const fail = e => { sock.destroy(); reject(e); };
    sock.setTimeout(timeout, () => fail(new Error('socks timeout')));
    sock.on('error', fail);
    sock.on('connect', () => sock.write(Buffer.from([5, 1, 0])));
    sock.on('data', d => {
      buf = Buffer.concat([buf, d]);
      if (st === 0) {
        if (buf.length < 2) return;
        if (buf[0] !== 5 || buf[1] !== 0) return fail(new Error('socks5 handshake refused'));
        buf = buf.slice(2); st = 1;
        const h = Buffer.from(host);
        const pt = Buffer.alloc(2); pt.writeUInt16BE(port);
        sock.write(Buffer.concat([Buffer.from([5, 1, 0, 3, h.length]), h, pt]));
      }
      if (st === 1) {
        if (buf.length < 4) return;
        if (buf[1] !== 0) return fail(new Error('socks5 connect failed code ' + buf[1]));
        const need = buf[3] === 1 ? 10 : buf[3] === 4 ? 22 : 7 + buf[4];
        if (buf.length < need) return;
        sock.removeAllListeners('data');
        sock.setTimeout(0);
        resolve(sock);
      }
    });
  });
}

/* ---------- Proxy request ---------- */
function viaProxy(url, timeout, proxy) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const p = new URL(proxy);
    const t = setTimeout(() => done(new Error('timeout ' + u.host)), timeout);
    let fin = false;
    const done = (e, v) => { if (fin) return; fin = true; clearTimeout(t); e ? reject(e) : resolve(v); };

    if (/^socks/i.test(p.protocol)) {
      if (u.protocol === 'http:') return done(new Error('plain http over socks not supported'));
      socks5(p, u.hostname, +u.port || 443, timeout).then(sock => {
        const s = tls.connect({ socket: sock, servername: u.hostname });
        s.on('error', done);
        const ag = new https.Agent({ keepAlive: false }); ag.createConnection = () => s;
        https.get({ host: u.hostname, path: u.pathname + u.search, headers: HDR, agent: ag }, r => collect(r, done)).on('error', done);
      }).catch(done);
      return;
    }

    if (u.protocol === 'http:') {
      http.get({ host: p.hostname, port: p.port || 80, path: url, headers: { ...HDR, host: u.host } }, r => collect(r, done)).on('error', done);
      return;
    }

    const c = http.request({
      host: p.hostname, port: p.port || 80, method: 'CONNECT',
      path: u.hostname + ':' + (u.port || 443), headers: { host: u.host }
    });
    c.on('error', done);
    c.on('connect', (res, sock) => {
      if (res.statusCode !== 200) { sock.destroy(); return done(new Error('proxy CONNECT ' + res.statusCode + ' for ' + u.host)); }
      const s = tls.connect({ socket: sock, servername: u.hostname });
      s.on('error', done);
      const ag = new https.Agent({ keepAlive: false }); ag.createConnection = () => s;
      https.get({ host: u.hostname, path: u.pathname + u.search, headers: HDR, agent: ag }, r => collect(r, done)).on('error', done);
    });
    c.end();
  });
}

function collect(r, done) {
  let b = '';
  r.setEncoding('utf8');
  r.on('data', d => b += d);
  r.on('end', () => done(null, { status: r.statusCode, text: b }));
  r.on('error', done);
}

/* ---------- Main fetch function ---------- */
async function fetchJson(url, timeout) {
  timeout = timeout || 12000;
  const host = new URL(url).host;
  const px = proxyUrl();
  let status, t;

  if (px) {
    ({ status, text: t } = await viaProxy(url, timeout, px));
  } else {
    const r = await fetch(url, { signal: AbortSignal.timeout(timeout), headers: HDR });
    status = r.status;
    t = await r.text();
  }

  if (status < 200 || status >= 300) {
    const e = new Error('HTTP ' + status + ' ' + host);
    e.status = status;
    throw e;
  }

  try { return JSON.parse(t); } catch (e) {
    throw new Error('non-JSON response from ' + host + ' (' + t.slice(0, 40).replace(/\s+/g, ' ') + ')');
  }
}

// For non-proxy HTTPS with keep-alive (fallback if fetch not desired)
async function fetchJsonDirect(url, timeout) {
  timeout = timeout || 12000;
  const u = new URL(url);
  const isHttps = u.protocol === 'https:';
  const agent = isHttps ? httpsAgent : httpAgent;

  return new Promise((resolve, reject) => {
    const t = setTimeout(() => { req.destroy(); reject(new Error('timeout')); }, timeout);
    const lib = isHttps ? https : http;
    const req = lib.get({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, headers: HDR, agent }, r => {
      clearTimeout(t);
      if (r.statusCode < 200 || r.statusCode >= 300) {
        r.resume();
        return reject(Object.assign(new Error('HTTP ' + r.statusCode), { status: r.statusCode }));
      }
      let b = ''; r.setEncoding('utf8');
      r.on('data', c => b += c);
      r.on('end', () => {
        try { resolve(JSON.parse(b)); } catch (e) { reject(new Error('non-JSON: ' + b.slice(0, 40))); }
      });
      r.on('error', e => reject(e));
    });
    req.on('error', e => { clearTimeout(t); reject(e); });
  });
}

module.exports = { fetchJson, fetchJsonDirect };
