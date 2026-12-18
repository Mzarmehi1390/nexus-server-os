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
  const dir = path.join(__dirname, 'migrations');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  for (const f of files) {
    const sql = fs.readFileSync(path.join(dir, f), 'utf8');
    await p.query(sql);
  }
  const { seed } = require('./stores/postgres');
  await seed(p);
  return true;
}

module.exports = { getPool, migrate };
