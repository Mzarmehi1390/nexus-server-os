const { createApp } = require('./app');
const config = require('./config');
const { migrate } = require('./db');
const { createStore } = require('./storeFactory');

async function main() {
  await migrate();
  const store = createStore();
  const app = createApp(store);
  app.listen(config.port, () => {
    console.log(`NEXUS API listening on port ${config.port}`);
  });
}
main().catch((e) => { console.error(e); process.exit(1); });
