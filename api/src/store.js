// Simple in-memory store for the management API.
// Replace with PostgreSQL in production.

const users = new Map();
const deployments = new Map();
const audit = [];

function seed() {
  // default admin: admin / nexus (change on first login)
  const bcrypt = require('bcryptjs');
  users.set('admin', { username: 'admin', passwordHash: bcrypt.hashSync('nexus', 10), role: 'admin' });
}
seed();

module.exports = {
  users,
  deployments,
  audit,
  addAudit(entry) { audit.push({ ts: new Date().toISOString(), ...entry }); },
};
