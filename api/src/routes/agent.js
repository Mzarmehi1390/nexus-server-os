const express = require('express');
const { requireAuth, requireRole } = require('../middleware/auth');
const { agentRequest, agentPost } = require('../agentClient');

function makeRouter(store) {
  const router = express.Router();
  router.post('/update', requireAuth, requireRole('admin'), async (req, res) => {
    try {
      const result = await agentPost('/update', {});
      res.status(result.status || 200).json(result.body || {});
    } catch (e) {
      res.status(502).json({ error: 'agent unreachable' });
    }
  });

  router.get('/status', requireAuth, async (req, res) => {
    try {
      const data = await agentRequest('/status');
      res.json(data);
    } catch (e) {
      res.status(502).json({ error: 'agent unreachable' });
    }
  });

  router.get('/update/status', requireAuth, async (req, res) => {
    try {
      const data = await agentRequest('/update/status');
      res.json(data);
    } catch (e) {
      res.status(502).json({ error: 'agent unreachable' });
    }
  });
  return router;
}

module.exports = makeRouter;
module.exports.makeRouter = makeRouter;
