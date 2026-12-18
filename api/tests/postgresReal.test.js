const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');
const { PostgresStore, seed } = require('../src/stores/postgres');

const DATABASE_URL = process.env.DATABASE_URL;
const skip = !DATABASE_URL;

test('real postgres store roundtrip', { skip }, async () => {
  const pool = new Pool({ connectionString: DATABASE_URL });
  try {
    for (const f of ['001_init.sql', '002_metrics_backups.sql', '003_nodes_alerts.sql']) {
      await pool.query(fs.readFileSync(path.join(__dirname, '..', 'src', 'migrations', f), 'utf8'));
    }
    await seed(pool);
    const store = new PostgresStore(pool);

    const admin = await store.getUser('admin');
    assert.ok(admin);
    assert.strictEqual(admin.role, 'admin');

    const id = `dep-real-${Date.now()}`;
    const dep = { id, name: 'real-web', image: 'nginx', port: 80, status: 'running', healthUrl: null, previousId: null, containerId: null, createdAt: new Date().toISOString() };
    await store.createDeployment(dep);
    assert.strictEqual((await store.getDeployment(id)).status, 'running');
    await store.updateDeployment({ ...dep, status: 'stopped' });
    assert.strictEqual((await store.getDeployment(id)).status, 'stopped');
    assert.strictEqual(await store.deleteDeployment(id), true);

    await store.setAlertConfig({ webhookUrl: 'http://127.0.0.1:1/hook', thresholds: { memory: 0 } });
    const cfg = await store.getAlertConfig();
    assert.strictEqual(cfg.thresholds.memory, 0);
    assert.strictEqual(cfg.thresholds.loadMultiplier, 1);

    const nodeId = `node-real-${Date.now()}`;
    await store.registerNode({ nodeId, hostname: 'node-real', arch: 'x64', metrics: { ok: true } });
    assert.ok((await store.listNodes()).some((n) => n.nodeId === nodeId));
    assert.strictEqual(await store.removeNode(nodeId), true);

    const alert = await store.addAlertHistory({ level: 'warning', message: 'real test', delivered: true, channel: 'webhook' });
    assert.ok(alert.id);
    assert.ok((await store.listAlertHistory(5)).some((a) => a.id === alert.id));
  } finally {
    await pool.end();
  }
});
