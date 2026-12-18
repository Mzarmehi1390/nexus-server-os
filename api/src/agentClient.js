const http = require('http');
const crypto = require('crypto');

function agentSecret() {
  return process.env.NEXUS_AGENT_SECRET || '';
}

function signedToken() {
  const secret = agentSecret();
  if (!secret) return '';
  const ts = Date.now().toString();
  const sig = crypto.createHmac('sha256', secret).update(ts).digest('hex');
  return `${ts}.${sig}`;
}

function agentHeaders(extra = {}) {
  const token = signedToken() || agentSecret();
  return { 'x-nexus-agent-token': token, ...extra };
}

function agentRequest(path, secret) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port: process.env.NEXUS_AGENT_PORT || 9443,
      path,
      method: 'GET',
      headers: agentHeaders(),
    }, (res) => {
      let d = '';
      res.on('data', (c) => (d += c));
      res.on('end', () => {
        try { resolve(JSON.parse(d)); } catch (e) { resolve({ raw: d }); }
      });
    });
    req.on('error', reject);
    req.end();
  });
}

function agentPost(path, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : '';
    const req = http.request({
      hostname: '127.0.0.1',
      port: process.env.NEXUS_AGENT_PORT || 9443,
      path,
      method: 'POST',
      headers: { ...agentHeaders(), 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) },
    }, (res) => {
      let d = '';
      res.on('data', (c) => (d += c));
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: d ? JSON.parse(d) : null }); } catch (e) { resolve({ status: res.statusCode, body: { raw: d } }); }
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

function verifyAgentToken(token) {
  const secret = agentSecret();
  if (!secret) return process.env.NODE_ENV !== 'production';
  if (typeof token !== 'string' || !token) return false;
  // Legacy shared secret (timing-safe).
  if (token.length === secret.length) {
    try {
      const a = Buffer.from(token); const b = Buffer.from(secret);
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) return true;
    } catch (e) {}
  }
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [ts, sig] = parts;
  const tsNum = Number(ts);
  if (!Number.isFinite(tsNum) || Math.abs(Date.now() - tsNum) > 5 * 60 * 1000) return false;
  const expected = crypto.createHmac('sha256', secret).update(ts).digest('hex');
  if (sig.length !== expected.length) return false;
  try { return crypto.timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expected, 'hex')); } catch (e) { return false; }
}

module.exports = { agentRequest, agentPost, signedToken, verifyAgentToken };