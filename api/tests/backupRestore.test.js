const { test } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { createApp } = require('../src/app');

function request(server, method, p, body, token) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const addr = server.address();
    const opts = { hostname: '127.0.0.1', port: addr.port, method, path: p, headers: {} };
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

async function makePgStore() {
  const { newDb } = require('pg-mem');
  const db = newDb();
  const { Pool } = db.adapters.createPg();
  const pool = new Pool();
  for (const f of ['001_init.sql','002_metrics_backups.sql','003_nodes_alerts.sql']) {
    await pool.query(fs.readFileSync(path.join(__dirname, '..', 'src', 'migrations', f), 'utf8'));
  }
  const { seed, PostgresStore } = require('../src/stores/postgres');
  await seed(pool);
  return new PostgresStore(pool);
}

test('backup create/list/restore', async () => {
  const store = await makePgStore();
  const app = createApp(store);
  const server = app.listen(0); await new Promise((r) => server.on('listening', r));
  const login = await request(server, 'POST', '/api/auth/login', { username: 'admin', password: 'nexus' });
  const token = login.body.token;

  // create deployment
  const net = require('node:net');
  const probe = net.createServer((s) => s.end());
  await new Promise((r) => probe.listen(0, r));
  const port = probe.address().port;
  const dep = await request(server, 'POST', '/api/deployments', { name: 'web', image: 'nginx', port }, token);
  assert.strictEqual(dep.status, 201);

  const created = await request(server, 'POST', '/api/backup/create', null, token);
  assert.strictEqual(created.status, 201);
  const id = created.body.id;

  const list = await request(server, 'GET', '/api/backup/list', null, token);
  assert.ok(list.body.some((b) => b.id === id));

  // delete deployment
  await request(server, 'DELETE', `/api/deployments/${dep.body.id}`, null, token);

  const restored = await request(server, 'POST', '/api/backup/restore', { id }, token);
  assert.ok(restored.status === 200);

  probe.close();
  server.close();
});