const { createApp } = require('./app');
const config = require('./config');
const { migrate } = require('./db');
const { createStore } = require('./storeFactory');

async function main() {
  const config = require('./config');
  if (config.isProd && !process.env.JWT_SECRET) {
    console.error('JWT_SECRET must be set in production'); process.exit(1);
  }
  await migrate();
  const store = createStore();
  const app = createApp(store);
  const server = app.listen(config.port, () => {
    console.log(`NEXUS API listening on port ${config.port}`);
  });

  const shutdown = () => {
    console.log('Shutting down...');
    server.close(() => process.exit(0));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
main().catch((e) => { console.error(e); process.exit(1); });
