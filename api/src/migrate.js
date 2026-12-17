const { migrate } = require('./db');
migrate().then((ok) => {
  console.log(ok ? 'Migrations applied.' : 'No DATABASE_URL; skipping (in-memory mode).');
  process.exit(0);
}).catch((e) => { console.error(e); process.exit(1); });
