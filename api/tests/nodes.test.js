const { test } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { createApp } = require('../src/app');

function request(server, method, p, body, token, headers = {}) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const addr = server.address();
    const opts = { hostname: '127.0.0.1', port: addr.port, method, path: p, headers: { ...headers } };
    if (data) opts.headers['content-type'] = 'application/json';
    if (token) opts.headers.authorization = `Bearer ${token}`;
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

test('nodes list requires auth', async () => {
  const app = createApp(); const server = app.listen(0); await new Promise((r) => server.on('listening', r));
  const res = await request(server, 'GET', '/api/nodes');
  assert.strictEqual(res.status, 401);
  server.close();
});

test('agent heartbeat registers node', async () => {
  process.env.NEXUS_AGENT_SECRET = 'node-secret';
  const app = createApp(); const server = app.listen(0); await new Promise((r) => server.on('listening', r));
  // signed token
  const crypto = require('node:crypto');
  const ts = Date.now().toString();
  const sig = crypto.createHmac('sha256', 'node-secret').update(ts).digest('hex');
  const token = `${ts}.${sig}`;
  const hb = await request(server, 'POST', '/api/nodes/heartbeat', { nodeId: 'node-1', hostname: 'host1' }, null, { 'x-nexus-agent-token': token });
  assert.strictEqual(hb.status, 200);
  const login = await request(server, 'POST', '/api/auth/login', { username: 'admin', password: 'nexus' });
  const list = await request(server, 'GET', '/api/nodes', null, login.body.token);
  assert.ok(list.body.some((n) => n.nodeId === 'node-1'));
  server.close();
  delete process.env.NEXUS_AGENT_SECRET;
});