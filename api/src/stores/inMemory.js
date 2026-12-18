const bcrypt = require('bcryptjs');

class InMemoryStore {
  constructor() {
    this.users = new Map();
    this.deployments = new Map();
    this.audit = [];
    this.metrics = [];
    this.backups = [];
    this.alertConfig = { webhookUrl: null, email: null, thresholds: { memory: 90, loadMultiplier: 1 } };
    this.alertHistory = [];
    this.nodes = new Map();
    this.users.set('admin', { username: 'admin', passwordHash: bcrypt.hashSync('nexus', 10), role: 'admin' });
  }
  async getUser(username) { return this.users.get(username) || null; }
  async createUser(username, passwordHash, role = 'user') {
    if (this.users.has(username)) throw new Error('user exists');
    const u = { username, passwordHash, role };
    this.users.set(username, u);
    return u;
  }
  async updateUserPassword(username, passwordHash) {
    const u = this.users.get(username);
    if (!u) return false;
    u.passwordHash = passwordHash;
    this.users.set(username, u);
    return true;
  }
  async updateUserRole(username, role) {
    const u = this.users.get(username);
    if (!u) return false;
    u.role = role;
    this.users.set(username, u);
    return true;
  }
  async deleteUser(username) {
    if (username === 'admin') return false;
    return this.users.delete(username);
  }
  async listUsers() {
    return Array.from(this.users.values()).map((u) => ({ username: u.username, role: u.role }));
  }
  async listDeployments() { return Array.from(this.deployments.values()); }
  async getDeployment(id) { return this.deployments.get(id) || null; }
  async createDeployment(dep) { this.deployments.set(dep.id, dep); return dep; }
  async updateDeployment(dep) { this.deployments.set(dep.id, dep); return dep; }
  async deleteDeployment(id) { return this.deployments.delete(id); }
  async addAudit(entry) { this.audit.push({ ts: new Date().toISOString(), ...entry }); }
  async listAudit() { return this.audit; }
  async addMetric(source, payload) { this.metrics.push({ ts: new Date().toISOString(), source, payload }); if (this.metrics.length > 1000) this.metrics.shift(); }
  async listMetrics(limit = 100) { return this.metrics.slice(-limit); }
  async addBackup(b) { this.backups.push(b); return b; }
  async listBackups() { return this.backups; }
  async getBackup(id) { return this.backups.find((b) => b.id === id) || null; }
  async getAlertConfig() { return this.alertConfig; }
  async setAlertConfig(cfg) { this.alertConfig = { ...this.alertConfig, ...cfg }; return this.alertConfig; }
  async registerNode(node) {
    const n = { nodeId: node.nodeId, hostname: node.hostname || node.nodeId, role: node.role || 'worker', arch: node.arch || null, lastSeen: new Date().toISOString(), metrics: node.metrics || {} };
    this.nodes.set(n.nodeId, n);
    return n;
  }
  async listNodes() { return Array.from(this.nodes.values()); }
  async getNode(id) { return this.nodes.get(id) || null; }
  async removeNode(id) { return this.nodes.delete(id); }
  async addAlertHistory(entry) {
    const e = { id: this.alertHistory.length + 1, ts: new Date().toISOString(), level: entry.level || 'warning', message: entry.message, delivered: !!entry.delivered, channel: entry.channel || null };
    this.alertHistory.push(e);
    if (this.alertHistory.length > 1000) this.alertHistory.shift();
    return e;
  }
  async listAlertHistory(limit = 100) { return this.alertHistory.slice(-limit).reverse(); }
}

module.exports = InMemoryStore;
