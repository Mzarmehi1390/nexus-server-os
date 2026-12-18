const express = require('express');
const { execFileSync } = require('child_process');
const { requireAuth, requireRole } = require('../middleware/auth');
const { body } = require('express-validator');
const { handleValidation } = require('../middleware/validate');
const fs = require('fs');

function makeRouter(store) {
  const router = express.Router();
  router.get('/status', requireAuth, (req, res) => {
    const hasCert = fs.existsSync('/etc/nexus/tls/server.crt');
    const hasKey = fs.existsSync('/etc/nexus/tls/server.key');
    res.json({ hasCert, hasKey, certPath: '/etc/nexus/tls/server.crt' });
  });

  router.post('/provision', requireAuth, requireRole('admin'),
    body('mode').isIn(['self-signed', 'letsencrypt', 'custom']),
    body('domain').optional().isString(),
    body('email').optional().isEmail(),
    handleValidation,
    (req, res) => {
      const { mode, domain, email } = req.body || {};
      const args = ['/usr/local/bin/nexus-tls.sh', mode];
      if (mode === 'letsencrypt') { args.push(domain || '', email || ''); }
      try {
        const out = execFileSync('sudo', ['-n', 'bash', ...args], { encoding: 'utf8', timeout: 300000, env: { ...process.env, CERT_FILE: req.body.certFile, KEY_FILE: req.body.keyFile } });
        store.addAudit({ action: 'tls-provision', mode, by: req.user.username });
        res.json({ ok: true, output: out });
      } catch (e) {
        res.status(502).json({ error: e.message, output: e.stdout });
      }
    });

  return router;
}

module.exports = makeRouter;
module.exports.makeRouter = makeRouter;