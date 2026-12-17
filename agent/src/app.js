const express = require('express');

const ALLOWED = new Set(['uptime', 'df', 'free']);
const AGENT_SECRET = process.env.NEXUS_AGENT_SECRET || '';

function authMiddleware(req, res, next) {
  if (!AGENT_SECRET) return next(); // dev mode
  const token = req.headers['x-nexus-agent-token'];
  if (token !== AGENT_SECRET) return res.status(401).json({ error: 'unauthorized' });
  next();
}

function createApp() {
  const app = express();
  app.use(express.json());

  app.get('/health', (req, res) => res.json({ status: 'ok', service: 'nexus-agent' }));

  app.use(authMiddleware);

  app.get('/metrics', (req, res) => {
    const os = require('os');
    const { execSync } = require('child_process');
    let disk = 'unknown';
    try { disk = execSync("df -h / | tail -1", { encoding: 'utf8' }).trim(); } catch (e) {}
    res.json({
      cpuCount: os.cpus().length,
      loadavg: os.loadavg(),
      memory: { total: os.totalmem(), free: os.freemem(), usedPercent: Math.round((1 - os.freemem()/os.totalmem())*100) },
      uptime: os.uptime(),
      disk,
    });
  });

  app.get('/status', (req, res) => {
    const os = require('os');
    res.json({ hostname: os.hostname(), uptime: os.uptime(), loadavg: os.loadavg() });
  });

  app.post('/update', (req, res) => {
    const { execSync } = require('child_process');
    try {
      const out = execSync('apt-get update && apt-get upgrade -y', { encoding: 'utf8', timeout: 300000 });
      res.json({ ok: true, output: out });
    } catch (e) {
      res.status(500).json({ error: e.message, output: e.stdout });
    }
  });

  app.post('/exec', (req, res) => {
    const { cmd } = req.body || {};
    if (!ALLOWED.has(cmd)) return res.status(400).json({ error: 'command not allowed' });
    const { execSync } = require('child_process');
    try {
      const out = execSync(cmd, { encoding: 'utf8', timeout: 5000 });
      res.json({ cmd, output: out });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  return app;
}

module.exports = { createApp, ALLOWED };
