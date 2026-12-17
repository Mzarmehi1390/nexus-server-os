const { test } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { createApp } = require('../src/app');

function request(server, origin) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const req = http.request({ hostname: '127.0.0.1', port: addr.port, method: 'GET', path: '/health', headers: origin ? { origin } : {} }, (res) => {
      let chunks = ''; res.on('data', (c) => (chunks += c)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers }));
    });
    req.on('error', reject); req.end();
  });
}

test('CORS allows configured origin', async () => {
  process.env.CORS_ORIGIN = 'http://allowed.example';
  process.env.NODE_ENV = 'production';
  const app = createApp();
  const server = app.listen(0);
  await new Promise((r) => server.on('listening', r));
  const res = await request(server, 'http://allowed.example');
  assert.strictEqual(res.headers['access-control-allow-origin'], 'http://allowed.example');
  server.close();
});

test('CORS blocks unconfigured origin in production', async () => {
  process.env.CORS_ORIGIN = 'http://allowed.example';
  process.env.NODE_ENV = 'production';
  const app = createApp();
  const server = app.listen(0);
  await new Promise((r) => server.on('listening', r));
  const res = await request(server, 'http://evil.example');
  assert.notStrictEqual(res.headers['access-control-allow-origin'], 'http://evil.example');
  server.close();
});

test('CORS wildcard allowed in dev', async () => {
  delete process.env.CORS_ORIGIN;
  process.env.NODE_ENV = 'development';
  const app = createApp();
  const server = app.listen(0);
  await new Promise((r) => server.on('listening', r));
  const res = await request(server, 'http://any.example');
  assert.ok(res.headers['access-control-allow-origin']);
  server.close();
});

test('CORS no wildcard in production when unset', async () => {
  delete process.env.CORS_ORIGIN;
  process.env.NODE_ENV = 'production';
  const app = createApp();
  const server = app.listen(0);
  await new Promise((r) => server.on('listening', r));
  const res = await request(server, 'http://any.example');
  assert.strictEqual(res.headers['access-control-allow-origin'], undefined);
  server.close();
});