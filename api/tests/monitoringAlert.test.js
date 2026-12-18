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
  for (const f of ['001_init.sql', '002_metrics_backups.sql', '003_nodes_alerts.sql']) {
    await pool.query(fs.readFileSync(path.join(__dirname, '..', 'src', 'migrations', f), 'utf8'));
  }
  await seed(pool);
  return new PostgresStore(pool);
}

function listen(server) {
  return new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
}

function close(server) {
  return new Promise((resolve) => {
    if (!server) return resolve();
    if (server.closeAllConnections) server.closeAllConnections();
    server.close(() => resolve());
  });
}

test('monitoring delivers alert to webhook and records history', async () => {
  const store = await makePgStore();
  const app = createApp(store);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.on('listening', r));

  // Mock agent on an ephemeral port.
  let agentRequests = 0;
  const agentServer = http.createServer((req, res) => {
    agentRequests++;
    res.setHeader('content-type', 'application/json');
    if (req.url === '/metrics') {
      res.end(JSON.stringify({ cpuCount: 2, loadavg: [10, 10, 10], memory: { total: 100, free: 1, usedPercent: 99 } }));
    } else if (req.url === '/services') {
      res.end('[]');
    } else {
      res.statusCode = 404;
      res.end('{}');
    }
  });
  await listen(agentServer);

  let received = false;
  let webhookCalls = 0;
  const webhook = http.createServer((req, res) => {
    webhookCalls++;
    let d = '';
    req.on('data', (c) => { d += c; });
    req.on('end', () => { received = true; res.writeHead(204).end(); });
  });
  await listen(webhook);

  const prevPort = process.env.NEXUS_AGENT_PORT;
  process.env.NEXUS_AGENT_PORT = String(agentServer.address().port);
  try {
    const login = await request(server, 'POST', '/api/auth/login', { username: 'admin', password: 'nexus' });
    const token = login.body.token;

    await request(server, 'PUT', '/api/monitoring/alerts/config', { webhookUrl: `http://127.0.0.1:${webhook.address().port}/hook`, thresholds: { memory: 0, loadMultiplier: 0 } }, token);

    const res = await request(server, 'GET', '/api/monitoring/metrics', null, token);
    assert.strictEqual(res.status, 200);
    assert.ok((res.body.alerts || []).length > 0);
    assert.strictEqual(webhookCalls, 1);
    assert.strictEqual(received, true);
    assert.strictEqual(agentRequests, 2);

    const history = await request(server, 'GET', '/api/monitoring/alerts/history', null, token);
    assert.ok(Array.isArray(history.body));
    assert.ok(history.body.length >= 1);
    assert.strictEqual(history.body[0].delivered, true);
  } finally {
    if (prevPort === undefined) delete process.env.NEXUS_AGENT_PORT;
    else process.env.NEXUS_AGENT_PORT = prevPort;
    await close(webhook);
    await close(agentServer);
    await close(server);
  }
});
