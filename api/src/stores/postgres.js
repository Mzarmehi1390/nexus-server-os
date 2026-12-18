const bcrypt = require('bcryptjs');

class PostgresStore {
  constructor(pool) { this.pool = pool; }

  async getUser(username) {
    const r = await this.pool.query('SELECT username, password_hash, role FROM users WHERE username=$1', [username]);
    if (!r.rows.length) return null;
    const row = r.rows[0];
    return { username: row.username, passwordHash: row.password_hash, role: row.role };
  }
  async createUser(username, passwordHash, role = 'user') {
    await this.pool.query('INSERT INTO users (username, password_hash, role) VALUES ($1,$2,$3)', [username, passwordHash, role]);
    return { username, passwordHash, role };
  }
  async updateUserPassword(username, passwordHash) {
    const r = await this.pool.query('UPDATE users SET password_hash=$2 WHERE username=$1', [username, passwordHash]);
    return r.rowCount > 0;
  }
  async updateUserRole(username, role) {
    const r = await this.pool.query('UPDATE users SET role=$2 WHERE username=$1', [username, role]);
    return r.rowCount > 0;
  }
  async deleteUser(username) {
    if (username === 'admin') return false;
    const r = await this.pool.query('DELETE FROM users WHERE username=$1', [username]);
    return r.rowCount > 0;
  }
  async listUsers() {
    const r = await this.pool.query('SELECT username, role FROM users ORDER BY username');
    return r.rows.map((row) => ({ username: row.username, role: row.role }));
  }
  async listDeployments() {
    const r = await this.pool.query('SELECT id,name,image,port,status,health_url,previous_id,container_id,created_at FROM deployments ORDER BY created_at DESC');
    return r.rows.map((row) => this._map(row));
  }
  async getDeployment(id) {
    const r = await this.pool.query('SELECT id,name,image,port,status,health_url,previous_id,container_id,created_at FROM deployments WHERE id=$1', [id]);
    if (!r.rows.length) return null;
    return this._map(r.rows[0]);
  }
  _map(row) {
    return {
      id: row.id,
      name: row.name,
      image: row.image,
      port: row.port,
      status: row.status,
      healthUrl: row.health_url,
      previousId: row.previous_id,
      containerId: row.container_id,
      createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
    };
  }
  async createDeployment(dep) {
    await this.pool.query('INSERT INTO deployments (id,name,image,port,status,health_url,previous_id,container_id,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [dep.id, dep.name, dep.image, dep.port, dep.status, dep.healthUrl || null, dep.previousId || null, dep.containerId || null, dep.createdAt]);
    return dep;
  }
  async updateDeployment(dep) {
    await this.pool.query('UPDATE deployments SET name=$2,image=$3,port=$4,status=$5,health_url=$6,previous_id=$7,container_id=$8 WHERE id=$1',
      [dep.id, dep.name, dep.image, dep.port, dep.status, dep.healthUrl || null, dep.previousId || null, dep.containerId || null]);
    return dep;
  }
  async deleteDeployment(id) {
    const r = await this.pool.query('DELETE FROM deployments WHERE id=$1', [id]);
    return r.rowCount > 0;
  }
  async addAudit(entry) {
    await this.pool.query('INSERT INTO audit_log (action, details) VALUES ($1,$2)', [entry.action || 'event', entry]);
  }
  async listAudit() {
    const r = await this.pool.query('SELECT ts, details FROM audit_log ORDER BY id DESC LIMIT 100');
    return r.rows.map((row) => ({ ts: row.ts, ...row.details }));
  }
  async addMetric(source, payload) {
    await this.pool.query('INSERT INTO metrics (source, payload) VALUES ($1,$2)', [source, payload]);
  }
  async listMetrics(limit = 100) {
    const r = await this.pool.query('SELECT ts, source, payload FROM metrics ORDER BY id DESC LIMIT $1', [limit]);
    return r.rows.map((row) => ({ ts: row.ts, source: row.source, payload: row.payload }));
  }
  async addBackup(b) {
    await this.pool.query('INSERT INTO backups (id, kind, path, size_bytes, status, target) VALUES ($1,$2,$3,$4,$5,$6)',
      [b.id, b.kind || 'json', b.path || null, b.sizeBytes || null, b.status || 'ok', b.target || null]);
    return b;
  }
  async listBackups() {
    const r = await this.pool.query('SELECT id, created_at, kind, path, size_bytes, status, target FROM backups ORDER BY created_at DESC');
    return r.rows.map((row) => ({ id: row.id, createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at, kind: row.kind, path: row.path, sizeBytes: row.size_bytes, status: row.status, target: row.target }));
  }
  async getBackup(id) {
    const r = await this.pool.query('SELECT id, created_at, kind, path, size_bytes, status, target FROM backups WHERE id=$1', [id]);
    if (!r.rows.length) return null;
    const row = r.rows[0];
    return { id: row.id, createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at, kind: row.kind, path: row.path, sizeBytes: row.size_bytes, status: row.status, target: row.target };
  }
  async getAlertConfig() {
    const r = await this.pool.query('SELECT webhook_url, email, thresholds FROM alert_config ORDER BY id DESC LIMIT 1');
    if (!r.rows.length) return { webhookUrl: null, email: null, thresholds: { memory: 90, loadMultiplier: 1 } };
    const row = r.rows[0];
    return { webhookUrl: row.webhook_url, email: row.email, thresholds: row.thresholds || {} };
  }
  async setAlertConfig(cfg) {
    const cur = await this.getAlertConfig();
    const merged = {
      webhookUrl: cfg.webhookUrl !== undefined ? cfg.webhookUrl : cur.webhookUrl,
      email: cfg.email !== undefined ? cfg.email : cur.email,
      thresholds: { ...(cur.thresholds || {}), ...(cfg.thresholds || {}) },
    };
    await this.pool.query('INSERT INTO alert_config (webhook_url, email, thresholds) VALUES ($1,$2,$3)', [merged.webhookUrl || null, merged.email || null, merged.thresholds || {}]);
    return this.getAlertConfig();
  }
  async registerNode(node) {
    await this.pool.query(
      `INSERT INTO nodes (node_id, hostname, role, arch, last_seen, metrics)
       VALUES ($1,$2,$3,$4,now(),$5)
       ON CONFLICT (node_id) DO UPDATE SET hostname=$2, role=$3, arch=$4, last_seen=now(), metrics=$5`,
      [node.nodeId, node.hostname || node.nodeId, node.role || 'worker', node.arch || null, node.metrics || {}]
    );
    return this.getNode(node.nodeId);
  }
  async getNode(id) {
    const r = await this.pool.query('SELECT node_id, hostname, role, arch, last_seen, metrics FROM nodes WHERE node_id=$1', [id]);
    if (!r.rows.length) return null;
    const row = r.rows[0];
    return { nodeId: row.node_id, hostname: row.hostname, role: row.role, arch: row.arch, lastSeen: row.last_seen instanceof Date ? row.last_seen.toISOString() : row.last_seen, metrics: row.metrics };
  }
  async listNodes() {
    const r = await this.pool.query('SELECT node_id, hostname, role, arch, last_seen, metrics FROM nodes ORDER BY last_seen DESC');
    return r.rows.map((row) => ({ nodeId: row.node_id, hostname: row.hostname, role: row.role, arch: row.arch, lastSeen: row.last_seen instanceof Date ? row.last_seen.toISOString() : row.last_seen, metrics: row.metrics }));
  }
  async removeNode(id) {
    const r = await this.pool.query('DELETE FROM nodes WHERE node_id=$1', [id]);
    return r.rowCount > 0;
  }
  async addAlertHistory(entry) {
    const r = await this.pool.query('INSERT INTO alert_history (level, message, delivered, channel) VALUES ($1,$2,$3,$4) RETURNING id, ts', [entry.level || 'warning', entry.message, !!entry.delivered, entry.channel || null]);
    return { id: r.rows[0].id, ts: r.rows[0].ts instanceof Date ? r.rows[0].ts.toISOString() : r.rows[0].ts, level: entry.level || 'warning', message: entry.message, delivered: !!entry.delivered, channel: entry.channel || null };
  }
  async listAlertHistory(limit = 100) {
    const r = await this.pool.query('SELECT id, ts, level, message, delivered, channel FROM alert_history ORDER BY id DESC LIMIT $1', [limit]);
    return r.rows.map((row) => ({ id: row.id, ts: row.ts instanceof Date ? row.ts.toISOString() : row.ts, level: row.level, message: row.message, delivered: row.delivered, channel: row.channel }));
  }
}

async function seed(pool) {
  const r = await pool.query("SELECT 1 FROM users WHERE username='admin'");
  if (!r.rows.length) {
    await pool.query('INSERT INTO users (username, password_hash, role) VALUES ($1,$2,$3)',
      ['admin', bcrypt.hashSync('nexus', 10), 'admin']);
  }
}

module.exports = { PostgresStore, seed };
