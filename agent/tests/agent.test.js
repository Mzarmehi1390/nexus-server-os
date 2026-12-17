const { test } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { createApp } = require('../src/app');

function request(server, method, path, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const addr = server.address();
    const opts = { hostname: '127.0.0.1', port: addr.port, method, path, headers: {} };
    if (data) opts.headers['content-type'] = 'application/json';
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

test('health', async () => {
  const app = createApp();
  const server = app.listen(0);
  await new Promise((r) => server.on('listening', r));
  const res = await request(server, 'GET', '/health');
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.body.service, 'nexus-agent');
  server.close();
});

test('exec allowed', async () => {
  const app = createApp();
  const server = app.listen(0);
  await new Promise((r) => server.on('listening', r));
  const res = await request(server, 'POST', '/exec', { cmd: 'uptime' });
  assert.strictEqual(res.status, 200);
  assert.ok(res.body.output);
  server.close();
});

test('exec disallowed', async () => {
  const app = createApp();
  const server = app.listen(0);
  await new Promise((r) => server.on('listening', r));
  const res = await request(server, 'POST', '/exec', { cmd: 'rm' });
  assert.strictEqual(res.status, 400);
  server.close();
});
