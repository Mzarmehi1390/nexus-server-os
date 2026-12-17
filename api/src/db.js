const { Pool } = require('pg');

let pool = null;

function getPool() {
  if (pool) return pool;
  if (!process.env.DATABASE_URL) return null;
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
  return pool;
}

async function migrate() {
  const p = getPool();
  if (!p) return false;
  const fs = require('fs');
  const path = require('path');
  const sql = fs.readFileSync(path.join(__dirname, 'migrations', '001_init.sql'), 'utf8');
  await p.query(sql);
  const { seed } = require('./stores/postgres');
  await seed(p);
  return true;
}

module.exports = { getPool, migrate };
