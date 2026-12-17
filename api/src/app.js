const express = require('express');
const cors = require('cors');
const morgan = require('morgan');

const authRoutes = require('./routes/auth');
const systemRoutes = require('./routes/system');
const deploymentRoutes = require('./routes/deployments');
const fileRoutes = require('./routes/files');
const gitRoutes = require('./routes/git');

function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json());
  app.use(morgan('dev'));

  app.get('/health', (req, res) => res.json({ status: 'ok', service: 'nexus-api' }));

  app.use('/api/auth', authRoutes);
  app.use('/api/system', systemRoutes);
  app.use('/api/deployments', deploymentRoutes);
  app.use('/api/files', fileRoutes);
  app.use('/api/git', gitRoutes);

  // error handler
  app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).json({ error: 'internal error' });
  });

  return app;
}

module.exports = { createApp };
