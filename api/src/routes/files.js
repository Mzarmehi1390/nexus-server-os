const express = require('express');
const fs = require('fs');
const path = require('path');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
const ROOT = process.env.NEXUS_FILE_ROOT || '/tmp/nexus-files';

router.get('/list', requireAuth, (req, res) => {
  const dir = req.query.path || '';
  const full = path.join(ROOT, dir);
  if (!fs.existsSync(full)) return res.json([]);
  const entries = fs.readdirSync(full, { withFileTypes: true }).map((e) => ({
    name: e.name,
    type: e.isDirectory() ? 'dir' : 'file',
  }));
  res.json(entries);
});

router.post('/mkdir', requireAuth, (req, res) => {
  const { path: p } = req.body || {};
  if (!p) return res.status(400).json({ error: 'path required' });
  fs.mkdirSync(path.join(ROOT, p), { recursive: true });
  res.status(201).json({ path: p });
});

module.exports = router;
