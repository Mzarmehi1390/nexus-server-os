const { test } = require('node:test');
const assert = require('node:assert');
const { newDb } = require('pg-mem');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { createApp } = require('../src/app');
const { PostgresStore, seed } = require('../src/stores/postgres');

function request(server, method, p, body, token) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const addr = server.address();
    const opts = { hostname: '127.0.0.1', port: addr.port, method, path: p, headers: {} };
    if (data) opts.headers['content-type'] = 'application/json';
    if (token) opts.headers.authorization = `Bearer ${token}`;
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

async function makePgStore() {
  const db = newDb();
  const { Pool } = db.adapters.createPg();
  const pool = new Pool();
  const sql = fs.readFileSync(path.join(__dirname, '..', 'src', 'migrations', '001_init.sql'), 'utf8');
  await pool.query(sql);
  await seed(pool);
  return new PostgresStore(pool);
}

test('postgres store persists users and deployments', async () => {
  const store = await makePgStore();
  const u = await store.getUser('admin');
  assert.ok(u);
  assert.strictEqual(u.role, 'admin');

  const dep = { id: 'dep-1', name: 'web', image: 'nginx', port: 80, status: 'running', createdAt: new Date().toISOString() };
  await store.createDeployment(dep);
  const list = await store.listDeployments();
  assert.ok(list.some((d) => d.id === 'dep-1'));

  await store.updateDeployment({ ...dep, status: 'stopped' });
  const got = await store.getDeployment('dep-1');
  assert.strictEqual(got.status, 'stopped');

  await store.deleteDeployment('dep-1');
  assert.strictEqual(await store.getDeployment('dep-1'), null);

  await store.addAudit({ action: 'test' });
  const audits = await store.listAudit();
  assert.ok(audits.length >= 1);
});

test('api auth flow with postgres store', async () => {
  const store = await makePgStore();
  const app = createApp(store);
  const server = app.listen(0);
  await new Promise((r) => server.on('listening', r));
  const login = await request(server, 'POST', '/api/auth/login', { username: 'admin', password: 'nexus' });
  assert.strictEqual(login.status, 200);
  assert.ok(login.body.token);
  const status = await request(server, 'GET', '/api/system/status', null, login.body.token);
  assert.strictEqual(status.status, 200);
  server.close();
});

test('deployment health check and rollback', async () => {
  const net = require('node:net');
  const store = await makePgStore();
  const app = createApp(store);
  const server = app.listen(0);
  await new Promise((r) => server.on('listening', r));
  const login = await request(server, 'POST', '/api/auth/login', { username: 'admin', password: 'nexus' });
  const token = login.body.token;

  // Healthy target: a listening TCP port.
  const probe = net.createServer((s) => s.end());
  await new Promise((r) => probe.listen(0, r));
  const healthyPort = probe.address().port;

  const ok = await request(server, 'POST', '/api/deployments', { name: 'web', image: 'nginx:latest', port: healthyPort }, token);
  assert.strictEqual(ok.status, 201);
  assert.strictEqual(ok.body.status, 'running');

  // Unhealthy target: closed port.
  const fail = await request(server, 'POST', '/api/deployments', { name: 'web', image: 'nginx:latest', port: 1 }, token);
  assert.strictEqual(fail.status, 502);

  const list = await request(server, 'GET', '/api/deployments', null, token);
  const running = list.body.filter((d) => d.status === 'running');
  assert.ok(running.length >= 1);

  probe.close();
  server.close();
});

test('monitoring metrics endpoint requires auth', async () => {
  const store = await makePgStore();
  const app = createApp(store);
  const server = app.listen(0);
  await new Promise((r) => server.on('listening', r));
  const res = await request(server, 'GET', '/api/monitoring/metrics');
  assert.strictEqual(res.status, 401);
  server.close();
});