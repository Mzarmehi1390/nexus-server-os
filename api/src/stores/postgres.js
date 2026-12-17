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
}

async function seed(pool) {
  const r = await pool.query("SELECT 1 FROM users WHERE username='admin'");
  if (!r.rows.length) {
    await pool.query('INSERT INTO users (username, password_hash, role) VALUES ($1,$2,$3)',
      ['admin', bcrypt.hashSync('nexus', 10), 'admin']);
  }
}

module.exports = { PostgresStore, seed };
