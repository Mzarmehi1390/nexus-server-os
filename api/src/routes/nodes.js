const express = require('express');
const crypto = require('crypto');
const { requireAuth, requireRole } = require('../middleware/auth');
const { verifyAgentToken } = require('../agentClient');

function agentOrAdmin(req, res, next) {
  const token = req.headers['x-nexus-agent-token'];
  if (verifyAgentToken(token)) { req.isAgent = true; return next(); }
  return requireAuth(req, res, () => requireRole(['admin', 'operator'])(req, res, next));
}

function makeRouter(store) {
  const router = express.Router();

  router.get('/', requireAuth, async (req, res) => {
    res.json(await store.listNodes());
  });

  router.post('/heartbeat', agentOrAdmin, async (req, res) => {
    const { nodeId, hostname, role, arch, metrics } = req.body || {};
    if (!nodeId || typeof nodeId !== 'string') return res.status(400).json({ error: 'nodeId required' });
    const node = await store.registerNode({ nodeId, hostname, role, arch, metrics });
    res.json(node);
  });

  router.delete('/:nodeId', requireAuth, requireRole('admin'), async (req, res) => {
    const ok = await store.removeNode(req.params.nodeId);
    if (!ok) return res.status(404).json({ error: 'not found' });
    res.status(204).end();
  });

  return router;
}

module.exports = makeRouter;
module.exports.makeRouter = makeRouter;