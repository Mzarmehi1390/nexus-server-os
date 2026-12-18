const express = require('express');
const os = require('os');
const { execFileSync } = require('child_process');
const { requireAuth, requireRole } = require('../middleware/auth');
const config = require('../config');

const SERVICES = ['ssh', 'docker', 'podman', 'nginx', 'postgresql', 'cockpit', 'nexus-agent', 'avahi-daemon', 'smbd', 'nfs-server'];

function systemctlStatus(name) {
  try {
    const out = execFileSync('systemctl', ['is-active', name], { encoding: 'utf8', timeout: 5000 }).trim();
    return out || 'unknown';
  } catch (e) {
    // systemctl returns non-zero for inactive; stdout may contain state
    const msg = (e.stdout || '').toString().trim();
    if (msg) return msg;
    // systemctl not available or service unknown
    if (e.code === 'ENOENT') return 'unavailable';
    return 'unknown';
  }
}

function makeRouter(store) {
  const router = express.Router();
  router.get('/status', requireAuth, (req, res) => {
    res.json({
      hostname: os.hostname(),
      platform: os.platform(),
      arch: os.arch(),
      uptime: os.uptime(),
      loadavg: os.loadavg(),
      memory: { total: os.totalmem(), free: os.freemem() },
      cpus: os.cpus().length,
    });
  });

  router.get('/services', requireAuth, (req, res) => {
    const statuses = SERVICES.map((name) => ({ name, status: systemctlStatus(name) }));
    res.json(statuses);
  });

  // Update status reporting
  router.get('/update/status', requireAuth, (req, res) => {
    const fs = require('fs');
    let status = 'unknown';
    try { status = fs.readFileSync('/var/lib/nexus/update-status', 'utf8').trim(); } catch (e) {}
    res.json({ status });
  });

  router.post('/update/apply', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const { agentPost } = require('../agentClient');
      const result = await agentPost('/update', {});
      res.status(result.status || 200).json(result.body || {});
    } catch (e) {
      // Fallback to local script
      try {
        const out = execFileSync('sudo', ['-n', '/usr/local/bin/nexus-update.sh'], { encoding: 'utf8', timeout: 600000 });
        res.json({ ok: true, output: out });
      } catch (err) {
        res.status(502).json({ error: err.message, output: err.stdout });
      }
    }
  });

  router.post('/snapshot', requireAuth, requireRole('admin'), (req, res) => {
    const name = `nexus-${Date.now()}`;
    try {
      execFileSync('sudo', ['-n', 'btrfs', 'subvolume', 'snapshot', '/', `/.snapshots/${name}`], { encoding: 'utf8', timeout: 60000 });
      return res.json({ ok: true, snapshot: name });
    } catch (e) {}
    res.status(501).json({ error: 'btrfs snapshots not available on this host' });
  });

  router.get('/snapshots', requireAuth, (req, res) => {
    const fs = require('fs');
    let entries = [];
    try { entries = fs.readdirSync('/.snapshots'); } catch (e) {}
    res.json(entries);
  });

  // Service control (admin/operator)
  router.post('/services/:name/:action', requireAuth, requireRole(['admin', 'operator']),
    (req, res) => {
      const { name, action } = req.params;
      if (!SERVICES.includes(name)) return res.status(400).json({ error: 'unknown service' });
      if (!['start', 'stop', 'restart', 'enable'].includes(action)) return res.status(400).json({ error: 'invalid action' });
      try {
        execFileSync('sudo', ['-n', 'systemctl', action, name], { encoding: 'utf8', timeout: 30000 });
        res.json({ name, action, status: systemctlStatus(name) });
      } catch (e) {
        res.status(502).json({ error: e.message, output: e.stdout });
      }
    });

  return router;
}

module.exports = makeRouter;
module.exports.makeRouter = makeRouter;