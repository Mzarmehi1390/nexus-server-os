const express = require('express');
const os = require('os');
const { requireAuth } = require('../middleware/auth');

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
  // In production, query systemd. Here return known service list.
  const services = ['ssh', 'docker', 'podman', 'nginx', 'postgresql', 'cockpit', 'nexus-agent'];
  res.json(services.map((name) => ({ name, status: 'unknown' })));
});

module.exports = router;
