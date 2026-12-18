const express = require('express');
const fs = require('fs');
const path = require('path');
const { requireAuth, requireRole } = require('../middleware/auth');

function makeRouter(store) {
  const router = express.Router();
  const ROOT = process.env.NEXUS_FILE_ROOT || '/tmp/nexus-files';

  function safeJoin(p) {
    const full = path.resolve(ROOT, p || '');
    if (!full.startsWith(path.resolve(ROOT))) throw new Error('path traversal');
    return full;
  }

  router.get('/list', requireAuth, (req, res) => {
    try {
      const full = safeJoin(req.query.path || '');
      if (!fs.existsSync(full)) return res.json([]);
      const entries = fs.readdirSync(full, { withFileTypes: true }).map((e) => ({
        name: e.name,
        type: e.isDirectory() ? 'dir' : 'file',
      }));
      res.json(entries);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  router.post('/mkdir', requireAuth, requireRole(['admin','operator']), (req, res) => {
    const { path: p } = req.body || {};
    if (!p || typeof p !== 'string') return res.status(400).json({ error: 'path required' });
    try {
      fs.mkdirSync(safeJoin(p), { recursive: true });
      res.status(201).json({ path: p });
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

  return router;
}

module.exports = makeRouter;
module.exports.makeRouter = makeRouter;
