const InMemoryStore = require('./stores/inMemory');
const { PostgresStore } = require('./stores/postgres');
const { getPool } = require('./db');

function createStore() {
  const pool = getPool();
  if (pool) return new PostgresStore(pool);
  return new InMemoryStore();
}

module.exports = { createStore };
