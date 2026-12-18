process.env.NEXUS_AGENT_SECRET = 'signed-secret';
const { test } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const crypto = require('node:crypto');
const { createApp } = require('../src/app');

function request(server, method, p, body, token) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const addr = server.address();
    const opts = { hostname: '127.0.0.1', port: addr.port, method, path: p, headers: {} };
    if (data) opts.headers['content-type'] = 'application/json';
    if (token) opts.headers['x-nexus-agent-token'] = token;
    const req = http.request(opts, (res) => {
      let chunks = ''; res.on('data', (c) => (chunks += c)); res.on('end', () => {
        let json = null; try { json = chunks ? JSON.parse(chunks) : null; } catch (e) {}
        resolve({ status: res.statusCode, body: json });
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

function signedToken() {
  const ts = Date.now().toString();
  const sig = crypto.createHmac('sha256', 'signed-secret').update(ts).digest('hex');
  return `${ts}.${sig}`;
}

test('agent accepts signed token', async () => {
  const app = createApp(); const server = app.listen(0); await new Promise((r) => server.on('listening', r));
  const res = await request(server, 'GET', '/status', null, signedToken());
  assert.strictEqual(res.status, 200);
  server.close();
});

test('agent rejects expired signed token', async () => {
  const app = createApp(); const server = app.listen(0); await new Promise((r) => server.on('listening', r));
  const ts = (Date.now() - 10 * 60 * 1000).toString();
  const sig = crypto.createHmac('sha256', 'signed-secret').update(ts).digest('hex');
  const res = await request(server, 'GET', '/status', null, `${ts}.${sig}`);
  assert.strictEqual(res.status, 401);
  server.close();
});