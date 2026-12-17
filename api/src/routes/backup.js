const express = require('express');
const { requireAuth, requireRole } = require('../middleware/auth');

function makeRouter(store) {
  const router = express.Router();

  router.get('/export', requireAuth, requireRole('admin'), async (req, res) => {
    const data = {
      users: [], // do not export password hashes by default
      deployments: await store.listDeployments(),
      audit: await store.listAudit(),
      exportedAt: new Date().toISOString(),
    };
    res.json(data);
  });

  router.post('/import', requireAuth, requireRole('admin'), async (req, res) => {
    const { deployments } = req.body || {};
    if (!Array.isArray(deployments)) return res.status(400).json({ error: 'deployments array required' });
    for (const d of deployments) {
      if (d && d.id) await store.createDeployment(d).catch(() => store.updateDeployment(d));
    }
    await store.addAudit({ action: 'restore', count: deployments.length, by: req.user.username });
    res.json({ restored: deployments.length });
  });

  return router;
}

module.exports = makeRouter;
module.exports.makeRouter = makeRouter;
