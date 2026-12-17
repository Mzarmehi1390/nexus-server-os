const express = require('express');

const ALLOWED = new Set(['uptime', 'df', 'free']);

function createApp() {
  const app = express();
  app.use(express.json());

  app.get('/health', (req, res) => res.json({ status: 'ok', service: 'nexus-agent' }));

  app.get('/status', (req, res) => {
    const os = require('os');
    res.json({ hostname: os.hostname(), uptime: os.uptime(), loadavg: os.loadavg() });
  });

  // Allowlisted command execution for host management.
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
