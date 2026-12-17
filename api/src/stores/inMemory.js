const bcrypt = require('bcryptjs');

class InMemoryStore {
  constructor() {
    this.users = new Map();
    this.deployments = new Map();
    this.audit = [];
    this.users.set('admin', { username: 'admin', passwordHash: bcrypt.hashSync('nexus', 10), role: 'admin' });
  }
  async getUser(username) { return this.users.get(username) || null; }
  async createUser(username, passwordHash, role = 'user') {
    if (this.users.has(username)) throw new Error('user exists');
    const u = { username, passwordHash, role };
    this.users.set(username, u);
    return u;
  }
  async listDeployments() { return Array.from(this.deployments.values()); }
  async getDeployment(id) { return this.deployments.get(id) || null; }
  async createDeployment(dep) { this.deployments.set(dep.id, dep); return dep; }
  async updateDeployment(dep) { this.deployments.set(dep.id, dep); return dep; }
  async deleteDeployment(id) { return this.deployments.delete(id); }
  async addAudit(entry) { this.audit.push({ ts: new Date().toISOString(), ...entry }); }
  async listAudit() { return this.audit; }
}

module.exports = InMemoryStore;
