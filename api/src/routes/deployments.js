const express = require('express');

const { healthCheck } = require('../healthCheck');
const { runContainer, stopContainer, isDockerAvailable } = require('../containerRuntime');

function makeRouter(store) {
  const router = express.Router();
  const { requireAuth, requireRole } = require('../middleware/auth');
  const OP = requireRole(['admin', 'operator']);

  router.get('/', requireAuth, async (req, res) => {
    res.json(await store.listDeployments());
  });

  router.post('/', requireAuth, OP, async (req, res) => {
    const { name, image, port, healthUrl } = req.body || {};
    if (!name || !image || typeof name !== 'string' || typeof image !== 'string') return res.status(400).json({ error: 'name and image required' });
    if (port !== undefined && (typeof port !== 'number' || port < 1 || port > 65535)) return res.status(400).json({ error: 'invalid port' });

    const existing = (await store.listDeployments()).filter((d) => d.name === name && d.status === 'running');
    const previousId = existing.length ? existing[existing.length - 1].id : null;

    const id = `dep-${Date.now()}`;
    const dep = { id, name, image, port: port || 8080, healthUrl: healthUrl || null, status: 'deploying', previousId, createdAt: new Date().toISOString(), containerId: null };
    await store.createDeployment(dep);

    // Optional container runtime integration (enabled via NEXUS_CONTAINER_RUNTIME=docker).
    if (process.env.NEXUS_CONTAINER_RUNTIME === 'docker' && isDockerAvailable()) {
      try {
        dep.containerId = runContainer({ image, name: id, port: dep.port });
        await store.updateDeployment(dep);
      } catch (e) {
        dep.status = 'failed';
        await store.updateDeployment(dep);
        await store.addAudit({ action: 'deploy', name, image, by: req.user.username, result: 'container-start-failed' });
        return res.status(502).json({ error: 'container start failed', details: e.message });
      }
    }

    const healthy = await healthCheck(dep);
    if (healthy) {
      dep.status = 'running';
      await store.updateDeployment(dep);
      await store.addAudit({ action: 'deploy', name, image, by: req.user.username, result: 'healthy' });
      return res.status(201).json(dep);
    }

    // rollback
    if (dep.containerId) stopContainer(dep.containerId);
    dep.status = 'failed';
    await store.updateDeployment(dep);
    if (previousId) {
      const prev = await store.getDeployment(previousId);
      if (prev) {
        prev.status = 'running';
        await store.updateDeployment(prev);
      }
    }
    await store.addAudit({ action: 'deploy', name, image, by: req.user.username, result: 'failed-rolled-back' });
    res.status(502).json({ error: 'health check failed; rolled back', deployment: dep });
  });

  router.post('/:id/rollback', requireAuth, OP, async (req, res) => {
    const dep = await store.getDeployment(req.params.id);
    if (!dep) return res.status(404).json({ error: 'not found' });
    if (dep.containerId) stopContainer(dep.containerId);
    if (!dep.previousId) return res.status(400).json({ error: 'no previous version' });
    const prev = await store.getDeployment(dep.previousId);
    if (!prev) return res.status(404).json({ error: 'previous not found' });
    dep.status = 'rolled-back';
    prev.status = 'running';
    await store.updateDeployment(dep);
    await store.updateDeployment(prev);
    await store.addAudit({ action: 'rollback', id: dep.id, to: prev.id, by: req.user.username });
    res.json({ rolledBack: dep.id, restored: prev.id });
  });

  router.delete('/:id', requireAuth, OP, async (req, res) => {
    const dep = await store.getDeployment(req.params.id);
    if (dep && dep.containerId) stopContainer(dep.containerId);
    const ok = await store.deleteDeployment(req.params.id);
    if (!ok) return res.status(404).json({ error: 'not found' });
    await store.addAudit({ action: 'undeploy', id: req.params.id, by: req.user.username });
    res.status(204).end();
  });

  return router;
}

module.exports = makeRouter;
module.exports.makeRouter = makeRouter;
