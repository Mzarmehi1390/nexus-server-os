const express = require('express');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const http = require('http');

const ALLOWED = new Set(['uptime', 'df', 'free']);
const AGENT_SECRET = process.env.NEXUS_AGENT_SECRET || '';
const AUDIT_LOG = process.env.NEXUS_AGENT_AUDIT_LOG || '/var/log/nexus/agent-audit.log';
const MAX_LOG_BYTES = 5 * 1024 * 1024;

function safeCompare(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

function audit(action, details) {
  try {
    const dir = path.dirname(AUDIT_LOG);
    try { fs.mkdirSync(dir, { recursive: true }); } catch (e) {}
    // rotation
    try {
      const st = fs.statSync(AUDIT_LOG);
      if (st.size >= MAX_LOG_BYTES) {
        try { fs.renameSync(AUDIT_LOG, AUDIT_LOG + '.1'); } catch (e) {}
      }
    } catch (e) {}
    const line = JSON.stringify({ ts: new Date().toISOString(), action, ...details }) + '\n';
    fs.appendFileSync(AUDIT_LOG, line);
  } catch (e) {}
}

function verifySignedToken(token) {
  if (!AGENT_SECRET || typeof token !== 'string' || !token) return false;
  if (token.length === AGENT_SECRET.length) {
    try {
      const a = Buffer.from(token); const b = Buffer.from(AGENT_SECRET);
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) return true;
    } catch (e) {}
  }
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [ts, sig] = parts;
  const tsNum = Number(ts);
  if (!Number.isFinite(tsNum) || Math.abs(Date.now() - tsNum) > 5 * 60 * 1000) return false;
  const expected = crypto.createHmac('sha256', AGENT_SECRET).update(ts).digest('hex');
  if (sig.length !== expected.length) return false;
  try { return crypto.timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expected, 'hex')); } catch (e) { return false; }
}

function authMiddleware(req, res, next) {
  if (!AGENT_SECRET) {
    if (process.env.NODE_ENV === 'production') return res.status(503).json({ error: 'agent secret not configured' });
    return next(); // dev mode only
  }
  const token = req.headers['x-nexus-agent-token'];
  if (!verifySignedToken(token)) {
    audit('auth-failure', { ip: req.ip, path: req.path });
    return res.status(401).json({ error: 'unauthorized' });
  }
  next();
}

const SERVICES = ['ssh', 'docker', 'podman', 'nginx', 'postgresql', 'cockpit', 'nexus-agent', 'avahi-daemon', 'smbd', 'nfs-server'];

function serviceStatus(name) {
  try {
    return execFileSync('systemctl', ['is-active', name], { encoding: 'utf8', timeout: 5000 }).trim() || 'unknown';
  } catch (e) {
    const msg = (e.stdout || '').toString().trim();
    return msg || (e.code === 'ENOENT' ? 'unavailable' : 'unknown');
  }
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

  app.get('/services', (req, res) => {
    res.json(SERVICES.map((name) => ({ name, status: serviceStatus(name) })));
  });

  app.post('/exec', (req, res) => {
    const { cmd } = req.body || {};
    if (typeof cmd !== 'string' || !ALLOWED.has(cmd)) {
      audit('exec-denied', { cmd });
      return res.status(400).json({ error: 'command not allowed' });
    }
    try {
      const out = execFileSync(cmd, [], { encoding: 'utf8', timeout: 5000 });
      audit('exec', { cmd, by: 'api' });
      res.json({ cmd, output: out });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/update/status', (req, res) => {
    const f = '/var/lib/nexus/update-status';
    let status = 'unknown';
    try { status = fs.readFileSync(f, 'utf8').trim(); } catch (e) {}
    res.json({ status });
  });

  app.post('/update', (req, res) => {
    audit('update-start', {});
    // Snapshot before update when btrfs is available.
    try {
      if (fs.existsSync('/.snapshots') === false) fs.mkdirSync('/.snapshots', { recursive: true });
    } catch (e) {}
    try {
      execFileSync('sudo', ['-n', 'btrfs', 'subvolume', 'snapshot', '/', `/.snapshots/nexus-pre-update-${Date.now()}`], { encoding: 'utf8', timeout: 60000 });
    } catch (e) {}
    try {
      const out1 = execFileSync('sudo', ['apt-get', 'update'], { encoding: 'utf8', timeout: 300000 });
      const out2 = execFileSync('sudo', ['apt-get', 'upgrade', '-y'], { encoding: 'utf8', timeout: 600000 });
      try { fs.writeFileSync('/var/lib/nexus/update-status', 'success'); } catch (e) {}
      audit('update-ok', {});
      res.json({ ok: true, output: out1 + out2 });
    } catch (e) {
      try { fs.writeFileSync('/var/lib/nexus/update-status', 'failed'); } catch (err) {}
      audit('update-fail', { error: e.message });
      res.status(500).json({ error: e.message, output: e.stdout });
    }
  });

  return app;
}

module.exports = { createApp, ALLOWED };