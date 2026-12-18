const { test } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { createApp } = require('../src/app');
const { PostgresStore, seed } = require('../src/stores/postgres');
const fs = require('node:fs');
const path = require('node:path');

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
  const sql1 = fs.readFileSync(path.join(__dirname, '..', 'src', 'migrations', '001_init.sql'), 'utf8');
  const sql2 = fs.readFileSync(path.join(__dirname, '..', 'src', 'migrations', '002_metrics_backups.sql'), 'utf8');
  const sql3 = fs.readFileSync(path.join(__dirname, '..', 'src', 'migrations', '003_nodes_alerts.sql'), 'utf8');
  await pool.query(sql1); await pool.query(sql2); await pool.query(sql3);
  await seed(pool);
  return new (require('../src/stores/postgres').PostgresStore)(pool);
}

test('monitoring delivers alert to webhook and records history', async () => {
  const store = await makePgStore();
  const app = createApp(store);
  const server = app.listen(0); await new Promise((r) => server.on('listening', r));
  const login = await request(server, 'POST', '/api/auth/login', { username: 'admin', password: 'nexus' });
  const token = login.body.token;

  // mock webhook
  let received = false;
  const webhook = http.createServer((req, res) => { received = true; res.writeHead(204).end(); });
  await new Promise((r) => webhook.listen(0, r));
  const webhookPort = webhook.address().port;
  await request(server, 'PUT', '/api/monitoring/alerts/config', { webhookUrl: `http://127.0.0.1:${webhookPort}/hook`, thresholds: { memory: 0, loadMultiplier: 0 } }, token);

  // start agent on ephemeral port
  const agentApp = require('../../agent/src/app').createApp();
  const agentPort = 9456;
  process.env.NEXUS_AGENT_PORT = String(agentPort);
  const agentServer = agentApp.listen(agentPort);
  await new Promise((r) => agentServer.on('listening', r));

  const res = await request(server, 'GET', '/api/monitoring/metrics', null, token);
  assert.strictEqual(res.status, 200);
  assert.ok((res.body.alerts || []).length > 0);

  // allow webhook async
  await new Promise((r) => setTimeout(r, 100));
  assert.strictEqual(received, true);

  const history = await request(server, 'GET', '/api/monitoring/alerts/history', null, token);
  assert.ok(Array.isArray(history.body));
  assert.ok(history.body.length >= 1);

  agentServer.close();
  webhook.close();
  server.close();
});