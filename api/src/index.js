const { createApp } = require('./app');
const config = require('./config');
const { migrate } = require('./db');
const { createStore } = require('./storeFactory');

async function main() {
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
