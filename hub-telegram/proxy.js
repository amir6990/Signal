'use strict';
/* Optional proxy for Telegram (api.telegram.org is blocked in Iran): set HTTPS_PROXY=socks5://127.0.0.1:<port> (or http://127.0.0.1:<port>) — Happ / v2rayN / any local client.
   Core modules only. Returns an https.Agent, or undefined when no proxy is configured. */
const https = require('https'), http = require('http'), tls = require('tls'), net = require('net');
const proxyUrl = () => process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy || '';
function socks5(p, host, port, timeout) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(+p.port || 1080, p.hostname === 'localhost' ? '127.0.0.1' : p.hostname); let st = 0, buf = Buffer.alloc(0);
    const fail = e => { sock.destroy(); reject(e); }; sock.setTimeout(timeout, () => fail(new Error('socks timeout'))); sock.on('error', fail);
    sock.on('connect', () => sock.write(Buffer.from([5, 1, 0])));
    sock.on('data', d => { buf = Buffer.concat([buf, d]);
      if (st === 0) { if (buf.length < 2) return; if (buf[0] !== 5 || buf[1] !== 0) return fail(new Error('socks5 handshake refused (is this a SOCKS5 port?)')); buf = buf.slice(2); st = 1;
        const h = Buffer.from(host), pt = Buffer.alloc(2); pt.writeUInt16BE(port); sock.write(Buffer.concat([Buffer.from([5, 1, 0, 3, h.length]), h, pt])); }
      if (st === 1) { if (buf.length < 4) return; if (buf[1] !== 0) return fail(new Error('socks5 connect failed code ' + buf[1]));
        const need = buf[3] === 1 ? 10 : buf[3] === 4 ? 22 : 7 + buf[4]; if (buf.length < need) return; sock.removeAllListeners('data'); sock.setTimeout(0); resolve(sock); } });
  });
}
function connectTunnel(p, host, port, timeout) {
  return new Promise((resolve, reject) => {
    const c = http.request({ host: p.hostname, port: p.port || 80, method: 'CONNECT', path: host + ':' + port, headers: { host: host + ':' + port }, timeout });
    c.on('error', reject); c.on('timeout', () => c.destroy(new Error('proxy timeout')));
    c.on('connect', (res, sock) => { if (res.statusCode !== 200) { sock.destroy(); return reject(new Error('proxy CONNECT ' + res.statusCode)); } resolve(sock); }); c.end();
  });
}
function agentFor() {
  const px = proxyUrl(); if (!px) return undefined; const p = new URL(px);
  const ag = new https.Agent({ keepAlive: false });
  ag.createConnection = (o, cb) => { const host = o.host || o.hostname, port = +o.port || 443;
    (/^socks/i.test(p.protocol) ? socks5(p, host, port, 20000) : connectTunnel(p, host, port, 20000)).then(sock => cb(null, tls.connect({ socket: sock, servername: host }))).catch(cb); };
  return ag;
}
module.exports = { agentFor, proxyUrl };
