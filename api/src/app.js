const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const { rateLimit } = require('express-rate-limit');
const { body, validationResult } = require('express-validator');

const authFactory = require('./routes/auth');
const systemRoutes = require('./routes/system');
const deploymentFactory = require('./routes/deployments');
const fileRoutes = require('./routes/files');
const gitRoutes = require('./routes/git');
const agentRoutes = require('./routes/agent');
const backupRoutes = require('./routes/backup');
const monitoringRoutes = require('./routes/monitoring');

function loadRoutes(mod, store) {
  return typeof mod === 'function' ? mod(store) : mod;
}

function createApp(store) {
  if (!store) {
    const { createStore } = require('./storeFactory');
    store = createStore();
  }
  const app = express();
  app.locals.store = store;

  app.use(cors({ origin: process.env.CORS_ORIGIN || '*' }));
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });
  app.use(express.json({ limit: '1mb' }));
  app.use(morgan('dev'));

  // Rate limiting
  const limiter = rateLimit({ windowMs: 60 * 1000, max: 100, standardHeaders: true, legacyHeaders: false });
  app.use('/api', limiter);

  app.get('/health', (req, res) => res.json({ status: 'ok', service: 'nexus-api' }));

  app.use('/api/auth', loadRoutes(authFactory, store));
  app.use('/api/system', loadRoutes(systemRoutes, store));
  app.use('/api/deployments', loadRoutes(deploymentFactory, store));
  app.use('/api/files', loadRoutes(fileRoutes, store));
  app.use('/api/git', loadRoutes(gitRoutes, store));
  app.use('/api/agent', loadRoutes(agentRoutes, store));
  app.use('/api/backup', loadRoutes(backupRoutes, store));
  app.use('/api/monitoring', loadRoutes(monitoringRoutes, store));

  app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).json({ error: 'internal error' });
  });

  return app;
}

module.exports = { createApp };
