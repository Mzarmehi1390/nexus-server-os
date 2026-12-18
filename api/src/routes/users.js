const express = require('express');
const bcrypt = require('bcryptjs');
const { requireAuth, requireRole } = require('../middleware/auth');
const { body } = require('express-validator');
const { handleValidation } = require('../middleware/validate');
const config = require('../config');

function passwordPolicyOk(password) {
  const p = config.passwordPolicy || {};
  if (typeof password !== 'string') return false;
  if (password.length < (p.minLength || 8)) return false;
  if (p.requireLetter && !/[a-zA-Z]/.test(password)) return false;
  if (p.requireNumber && !/[0-9]/.test(password)) return false;
  return true;
}

function makeRouter(store) {
  const router = express.Router();
  router.use(requireAuth, requireRole('admin'));

  router.get('/', async (req, res) => {
    res.json(await store.listUsers());
  });

  router.post('/',
    body('username').isString().trim().isLength({ min: 3, max: 64 }),
    body('password').isString().custom((v) => passwordPolicyOk(v) || Promise.reject('weak password')),
    body('role').isIn(['admin', 'operator', 'viewer']),
    handleValidation,
    async (req, res) => {
      const { username, password, role } = req.body || {};
      try {
        await store.createUser(username, bcrypt.hashSync(password, 10), role);
      } catch (e) {
        return res.status(409).json({ error: 'user exists' });
      }
      await store.addAudit({ action: 'user-create', username, role, by: req.user.username });
      res.status(201).json({ username, role });
    });

  router.patch('/:username/role',
    body('role').isIn(['admin', 'operator', 'viewer']),
    handleValidation,
    async (req, res) => {
      const ok = await store.updateUserRole(req.params.username, req.body.role);
      if (!ok) return res.status(404).json({ error: 'not found' });
      await store.addAudit({ action: 'user-role-change', username: req.params.username, role: req.body.role, by: req.user.username });
      res.json({ ok: true });
    });

  router.delete('/:username', async (req, res) => {
    const ok = await store.deleteUser(req.params.username);
    if (!ok) return res.status(400).json({ error: 'cannot delete' });
    await store.addAudit({ action: 'user-delete', username: req.params.username, by: req.user.username });
    res.status(204).end();
  });

  return router;
}

module.exports = makeRouter;
module.exports.makeRouter = makeRouter;