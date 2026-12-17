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
    const r = await this.pool.query('SELECT id,name,image,port,status,created_at FROM deployments ORDER BY created_at DESC');
    return r.rows.map((row) => ({ id: row.id, name: row.name, image: row.image, port: row.port, status: row.status, createdAt: row.created_at }));
  }
  async getDeployment(id) {
    const r = await this.pool.query('SELECT id,name,image,port,status,created_at FROM deployments WHERE id=$1', [id]);
    if (!r.rows.length) return null;
    const row = r.rows[0];
    return { id: row.id, name: row.name, image: row.image, port: row.port, status: row.status, createdAt: row.created_at };
  }
  async createDeployment(dep) {
    await this.pool.query('INSERT INTO deployments (id,name,image,port,status,created_at) VALUES ($1,$2,$3,$4,$5,$6)',
      [dep.id, dep.name, dep.image, dep.port, dep.status, dep.createdAt]);
    return dep;
  }
  async updateDeployment(dep) {
    await this.pool.query('UPDATE deployments SET name=$2,image=$3,port=$4,status=$5 WHERE id=$1',
      [dep.id, dep.name, dep.image, dep.port, dep.status]);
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
