const { test } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { createApp } = require('../src/app');

function request(server, method, path, body, token) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const data = body ? JSON.stringify(body) : null;
    const opts = { hostname: '127.0.0.1', port: addr.port, method, path, headers: {} };
    if (data) opts.headers['content-type'] = 'application/json';
    if (token) opts.headers.authorization = `Bearer ${token}`;
    const req = http.request(opts, (res) => {
      let chunks = '';
      res.on('data', (c) => (chunks += c));
      res.on('end', () => {
        let json = null;
        try { json = chunks ? JSON.parse(chunks) : null; } catch (e) {}
        resolve({ status: res.statusCode, body: json, text: chunks });
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

test('health endpoint', async () => {
  const app = createApp();
  const server = app.listen(0);
  await new Promise((r) => server.on('listening', r));
  const res = await request(server, 'GET', '/health');
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.body.status, 'ok');
  server.close();
});

test('login with default admin', async () => {
  const app = createApp();
  const server = app.listen(0);
  await new Promise((r) => server.on('listening', r));
  const res = await request(server, 'POST', '/api/auth/login', { username: 'admin', password: 'nexus' });
  assert.strictEqual(res.status, 200);
  assert.ok(res.body.token);
  server.close();
});

test('invalid login rejected', async () => {
  const app = createApp();
  const server = app.listen(0);
  await new Promise((r) => server.on('listening', r));
  const res = await request(server, 'POST', '/api/auth/login', { username: 'admin', password: 'wrong' });
  assert.strictEqual(res.status, 401);
  server.close();
});

test('protected route requires token', async () => {
  const app = createApp();
  const server = app.listen(0);
  await new Promise((r) => server.on('listening', r));
  const res = await request(server, 'GET', '/api/system/status');
  assert.strictEqual(res.status, 401);
  server.close();
});

test('system status with token', async () => {
  const app = createApp();
  const server = app.listen(0);
  await new Promise((r) => server.on('listening', r));
  const login = await request(server, 'POST', '/api/auth/login', { username: 'admin', password: 'nexus' });
  const res = await request(server, 'GET', '/api/system/status', null, login.body.token);
  assert.strictEqual(res.status, 200);
  assert.ok(res.body.hostname);
  server.close();
});

test('git routes require auth', async () => {
  const app = createApp();
  const server = app.listen(0);
  await new Promise((r) => server.on('listening', r));
  const res = await request(server, 'POST', '/api/git/pull', { repo: '/tmp' });
  assert.strictEqual(res.status, 401);
  server.close();
});

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

test('git clone validation', async () => {
  const app = createApp();
  const server = app.listen(0);
  await new Promise((r) => server.on('listening', r));
  const login = await request(server, 'POST', '/api/auth/login', { username: 'admin', password: 'nexus' });
  const token = login.body.token;
  const res = await request(server, 'POST', '/api/git/clone', {}, token);
  assert.strictEqual(res.status, 400);
  server.close();
});

test('git pull validation', async () => {
  const app = createApp();
  const server = app.listen(0);
  await new Promise((r) => server.on('listening', r));
  const login = await request(server, 'POST', '/api/auth/login', { username: 'admin', password: 'nexus' });
  const token = login.body.token;
  const res = await request(server, 'POST', '/api/git/pull', {}, token);
  assert.strictEqual(res.status, 400);
  server.close();
});

test('git clone and pull local repo', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-git-'));
  const src = path.join(tmp, 'src');
  const clone = path.join(tmp, 'clone');
  fs.mkdirSync(src);
  execFileSync('git', ['init', '-q'], { cwd: src });
  execFileSync('git', ['config', 'user.email', 't@t.com'], { cwd: src });
  execFileSync('git', ['config', 'user.name', 't'], { cwd: src });
  fs.writeFileSync(path.join(src, 'f.txt'), 'hi');
  execFileSync('git', ['add', '.'], { cwd: src });
  execFileSync('git', ['commit', '-q', '-m', 'init'], { cwd: src });

  const app = createApp();
  const server = app.listen(0);
  await new Promise((r) => server.on('listening', r));
  const login = await request(server, 'POST', '/api/auth/login', { username: 'admin', password: 'nexus' });
  const token = login.body.token;
  const c = await request(server, 'POST', '/api/git/clone', { url: src, dest: clone }, token);
  assert.strictEqual(c.status, 200);
  assert.ok(fs.existsSync(path.join(clone, 'f.txt')));
  const p = await request(server, 'POST', '/api/git/pull', { repo: clone }, token);
  assert.strictEqual(p.status, 200);
  server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('git clone injection is literal (no shell)', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-inj-'));
  const dest = path.join(tmp, 'out');
  const app = createApp();
  const server = app.listen(0);
  await new Promise((r) => server.on('listening', r));
  const login = await request(server, 'POST', '/api/auth/login', { username: 'admin', password: 'nexus' });
  const token = login.body.token;
  // Attempt injection via url; should fail as git error, not execute shell.
  const res = await request(server, 'POST', '/api/git/clone', { url: 'x; echo PWNED', dest }, token);
  assert.notStrictEqual(res.status, 200);
  server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('deployment lifecycle', async () => {
  const net = require('node:net');
  const probe = net.createServer((s) => s.end());
  await new Promise((r) => probe.listen(0, r));
  const port = probe.address().port;
  const app = createApp();
  const server = app.listen(0);
  await new Promise((r) => server.on('listening', r));
  const login = await request(server, 'POST', '/api/auth/login', { username: 'admin', password: 'nexus' });
  const token = login.body.token;
  const create = await request(server, 'POST', '/api/deployments', { name: 'web', image: 'nginx:latest', port }, token);
  assert.strictEqual(create.status, 201);
  const id = create.body.id;
  const list = await request(server, 'GET', '/api/deployments', null, token);
  assert.strictEqual(list.status, 200);
  assert.ok(list.body.some((d) => d.id === id));
  const del = await request(server, 'DELETE', `/api/deployments/${id}`, null, token);
  assert.strictEqual(del.status, 204);
  server.close();
  probe.close();
});
