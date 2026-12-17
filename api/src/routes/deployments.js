const express = require('express');
const { requireAuth } = require('../middleware/auth');
const store = require('../store');

const router = express.Router();

router.get('/', requireAuth, (req, res) => {
  res.json(Array.from(store.deployments.values()));
});

router.post('/', requireAuth, (req, res) => {
  const { name, image, port } = req.body || {};
  if (!name || !image) return res.status(400).json({ error: 'name and image required' });
  const id = `dep-${Date.now()}`;
  const dep = { id, name, image, port: port || 8080, status: 'pending', createdAt: new Date().toISOString() };
  store.deployments.set(id, dep);
  store.addAudit({ action: 'deploy', name, image, by: req.user.username });
  res.status(201).json(dep);
});

router.delete('/:id', requireAuth, (req, res) => {
  if (!store.deployments.has(req.params.id)) return res.status(404).json({ error: 'not found' });
  store.deployments.delete(req.params.id);
  store.addAudit({ action: 'undeploy', id: req.params.id, by: req.user.username });
  res.status(204).end();
});

module.exports = router;
