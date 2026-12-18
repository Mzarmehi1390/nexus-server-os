const express = require('express');
const { execFileSync } = require('child_process');
const { requireAuth, requireRole } = require('../middleware/auth');

function makeRouter(store) {
  const router = express.Router();

  router.post('/clone', requireAuth, requireRole(['admin','operator']), (req, res) => {
    const { url, dest } = req.body || {};
    if (!url || !dest || typeof url !== 'string' || typeof dest !== 'string') return res.status(400).json({ error: 'url and dest required' });
    try {
      const out = execFileSync('git', ['clone', url, dest], { encoding: 'utf8', timeout: 60000 });
      res.json({ ok: true, output: out });
    } catch (e) {
      res.status(500).json({ error: e.message, output: e.stdout });
    }
  });

  router.post('/pull', requireAuth, requireRole(['admin','operator']), (req, res) => {
    const { repo } = req.body || {};
    if (!repo || typeof repo !== 'string') return res.status(400).json({ error: 'repo required' });
    try {
      const out = execFileSync('git', ['-C', repo, 'pull'], { encoding: 'utf8', timeout: 60000 });
      res.json({ ok: true, output: out });
    } catch (e) {
      res.status(500).json({ error: e.message, output: e.stdout });
    }
  });

  return router;
}

module.exports = makeRouter;
module.exports.makeRouter = makeRouter;
