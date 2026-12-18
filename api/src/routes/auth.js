const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const config = require('../config');
const { requireAuth, requireRole } = require('../middleware/auth');
const { body } = require('express-validator');
const { handleValidation } = require('../middleware/validate');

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

  router.post('/login',
    body('username').isString().trim().notEmpty(),
    body('password').isString().notEmpty(),
    handleValidation,
    async (req, res) => {
      const { username, password } = req.body || {};
      const user = await store.getUser(username);
      if (!user || !bcrypt.compareSync(password || '', user.passwordHash)) {
        return res.status(401).json({ error: 'invalid credentials' });
      }
      const token = jwt.sign({ username: user.username, role: user.role }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
      await store.addAudit({ action: 'login', username: user.username });
      res.json({ token, user: { username: user.username, role: user.role } });
    });

  // Register: open in dev, admin-only in production.
  const registerHandlers = [
    body('username').isString().trim().isLength({ min: 3, max: 64 }),
    body('password').isString().custom((v) => passwordPolicyOk(v) || Promise.reject('weak password')),
    body('role').optional().isIn(['admin', 'operator', 'viewer', 'user']),
    handleValidation,
    async (req, res) => {
      const { username, password, role } = req.body || {};
      const desiredRole = role || 'viewer';
      try {
        await store.createUser(username, bcrypt.hashSync(password, 10), desiredRole);
      } catch (e) {
        return res.status(409).json({ error: 'user exists' });
      }
      await store.addAudit({ action: 'register', username, role: desiredRole, by: req.user ? req.user.username : 'open' });
      res.status(201).json({ username, role: desiredRole });
    },
  ];
  if (config.isProd) {
    router.post('/register', requireAuth, requireRole('admin'), ...registerHandlers);
  } else {
    router.post('/register', ...registerHandlers);
  }

  router.post('/change-password', requireAuth,
    body('currentPassword').isString().notEmpty(),
    body('newPassword').isString().custom((v) => passwordPolicyOk(v) || Promise.reject('weak password')),
    handleValidation,
    async (req, res) => {
      const { currentPassword, newPassword } = req.body || {};
      const user = await store.getUser(req.user.username);
      if (!user || !bcrypt.compareSync(currentPassword, user.passwordHash)) {
        return res.status(401).json({ error: 'invalid current password' });
      }
      await store.updateUserPassword(req.user.username, bcrypt.hashSync(newPassword, 10));
      await store.addAudit({ action: 'password-change', username: req.user.username });
      res.json({ ok: true });
    });

  return router;
}

module.exports = makeRouter;
module.exports.makeRouter = makeRouter;