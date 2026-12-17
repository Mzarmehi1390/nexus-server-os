process.env.NEXUS_AGENT_SECRET = 'test-secret';
const { test } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { createApp } = require('../src/app');

function request(server, method, p, body, token) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const addr = server.address();
    const opts = { hostname: '127.0.0.1', port: addr.port, method, path: p, headers: {} };
    if (data) opts.headers['content-type'] = 'application/json';
    if (token) opts.headers['x-nexus-agent-token'] = token;
    const req = http.request(opts, (res) => {
      let chunks = '';
      res.on('data', (c) => (chunks += c));
      res.on('end', () => {
        let json = null;
        try { json = chunks ? JSON.parse(chunks) : null; } catch (e) {}
        resolve({ status: res.statusCode, body: json });
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

test('health is public', async () => {
  const app = createApp();
  const server = app.listen(0);
  await new Promise((r) => server.on('listening', r));
  const res = await request(server, 'GET', '/health');
  assert.strictEqual(res.status, 200);
  server.close();
});

test('protected route rejects missing token', async () => {
  const app = createApp();
  const server = app.listen(0);
  await new Promise((r) => server.on('listening', r));
  const res = await request(server, 'GET', '/status');
  assert.strictEqual(res.status, 401);
  server.close();
});

test('protected route rejects wrong token', async () => {
  const app = createApp();
  const server = app.listen(0);
  await new Promise((r) => server.on('listening', r));
  const res = await request(server, 'GET', '/status', null, 'wrong');
  assert.strictEqual(res.status, 401);
  server.close();
});

test('protected route accepts correct token', async () => {
  const app = createApp();
  const server = app.listen(0);
  await new Promise((r) => server.on('listening', r));
  const res = await request(server, 'GET', '/status', null, 'test-secret');
  assert.strictEqual(res.status, 200);
  server.close();
});

test('exec rejects unauthorized command', async () => {
  const app = createApp();
  const server = app.listen(0);
  await new Promise((r) => server.on('listening', r));
  const res = await request(server, 'POST', '/exec', { cmd: 'rm -rf /' }, 'test-secret');
  assert.strictEqual(res.status, 400);
  server.close();
});

test('exec accepts allowed command', async () => {
  const app = createApp();
  const server = app.listen(0);
  await new Promise((r) => server.on('listening', r));
  const res = await request(server, 'POST', '/exec', { cmd: 'uptime' }, 'test-secret');
  assert.strictEqual(res.status, 200);
  server.close();
});

test('metrics endpoint returns data', async () => {
  const app = createApp();
  const server = app.listen(0);
  await new Promise((r) => server.on('listening', r));
  const res = await request(server, 'GET', '/metrics', null, 'test-secret');
  assert.strictEqual(res.status, 200);
  assert.ok(res.body.cpuCount);
  server.close();
});