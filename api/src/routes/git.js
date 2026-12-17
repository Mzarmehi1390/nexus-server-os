const express = require('express');
const { execSync } = require('child_process');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.post('/clone', requireAuth, (req, res) => {
  const { url, dest } = req.body || {};
  if (!url || !dest) return res.status(400).json({ error: 'url and dest required' });
  try {
    const out = execSync(`git clone ${JSON.stringify(url)} ${JSON.stringify(dest)}`, { encoding: 'utf8', timeout: 60000 });
    res.json({ ok: true, output: out });
  } catch (e) {
    res.status(500).json({ error: e.message, output: e.stdout });
  }
});

router.post('/pull', requireAuth, (req, res) => {
  const { repo } = req.body || {};
  if (!repo) return res.status(400).json({ error: 'repo required' });
  try {
    const out = execSync('git -C ' + JSON.stringify(repo) + ' pull', { encoding: 'utf8', timeout: 60000 });
    res.json({ ok: true, output: out });
  } catch (e) {
    res.status(500).json({ error: e.message, output: e.stdout });
  }
});

module.exports = router;
