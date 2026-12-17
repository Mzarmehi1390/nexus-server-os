const express = require('express');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const ALLOWED = new Set(['uptime', 'df', 'free']);
const AGENT_SECRET = process.env.NEXUS_AGENT_SECRET || '';

function safeCompare(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

function authMiddleware(req, res, next) {
  if (!AGENT_SECRET) return next(); // dev mode only
  const token = req.headers['x-nexus-agent-token'];
  if (!safeCompare(token, AGENT_SECRET)) return res.status(401).json({ error: 'unauthorized' });
  next();
}

function validateBody(req, res, next) {
  if (req.method === 'POST' && req.is('application/json') === false && req.headers['content-length'] !== '0') {
    // allow empty
  }
  next();
}

function createApp() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/health', (req, res) => res.json({ status: 'ok', service: 'nexus-agent' }));

  app.use(authMiddleware);

  app.get('/status', (req, res) => {
    const os = require('os');
    res.json({ hostname: os.hostname(), uptime: os.uptime(), loadavg: os.loadavg() });
  });

  app.get('/metrics', (req, res) => {
    const os = require('os');
    let disk = 'unknown';
    try {
      const out = execFileSync('df', ['-h', '/'], { encoding: 'utf8', timeout: 5000 });
      const lines = out.trim().split('\n');
      disk = lines[lines.length - 1];
    } catch (e) {}
    res.json({
      cpuCount: os.cpus().length,
      loadavg: os.loadavg(),
      memory: { total: os.totalmem(), free: os.freemem(), usedPercent: Math.round((1 - os.freemem()/os.totalmem())*100) },
      uptime: os.uptime(),
      disk,
    });
  });

  app.post('/exec', (req, res) => {
    const { cmd } = req.body || {};
    if (typeof cmd !== 'string' || !ALLOWED.has(cmd)) return res.status(400).json({ error: 'command not allowed' });
    try {
      const out = execFileSync(cmd, [], { encoding: 'utf8', timeout: 5000 });
      res.json({ cmd, output: out });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/update', (req, res) => {
    try {
      const out1 = execFileSync('apt-get', ['update'], { encoding: 'utf8', timeout: 300000 });
      const out2 = execFileSync('apt-get', ['upgrade', '-y'], { encoding: 'utf8', timeout: 600000 });
      res.json({ ok: true, output: out1 + out2 });
    } catch (e) {
      res.status(500).json({ error: e.message, output: e.stdout });
    }
  });

  return app;
}

module.exports = { createApp, ALLOWED };
