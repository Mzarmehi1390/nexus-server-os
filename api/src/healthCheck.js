const net = require('net');
const http = require('http');
const https = require('https');

function tcpConnect(host, port, timeoutMs) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      try { socket.destroy(); } catch (e) {}
      resolve(ok);
    };
    socket.setTimeout(timeoutMs || 2000);
    socket.on('connect', () => finish(true));
    socket.on('timeout', () => finish(false));
    socket.on('error', () => finish(false));
    try { socket.connect(port, host); } catch (e) { finish(false); }
  });
}

function httpProbe(url, timeoutMs) {
  return new Promise((resolve) => {
    let parsed;
    try { parsed = new URL(url); } catch (e) { resolve(false); return; }
    const lib = parsed.protocol === 'https:' ? https : http;
    const req = lib.request({ hostname: parsed.hostname, port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80), path: parsed.pathname + parsed.search, method: 'GET', timeout: timeoutMs || 3000 }, (res) => {
      resolve(res.statusCode >= 200 && res.statusCode < 400);
      res.resume();
    });
    req.on('timeout', () => { req.destroy(); resolve(false); });
    req.on('error', () => resolve(false));
    req.end();
  });
}

async function healthCheck(dep) {
  if (!dep) return false;
  if (dep.healthUrl) return httpProbe(dep.healthUrl);
  const port = dep.port || 8080;
  const host = dep.host || '127.0.0.1';
  return tcpConnect(host, port);
}

module.exports = { healthCheck, tcpConnect, httpProbe };