const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const config = require('../config');

function makeRouter(store) {
  const router = express.Router();

  router.post('/login', async (req, res) => {
    const { username, password } = req.body || {};
    if (typeof username !== 'string' || typeof password !== 'string') return res.status(400).json({ error: 'invalid input' });
    const user = await store.getUser(username);
    if (!user || !bcrypt.compareSync(password || '', user.passwordHash)) {
      return res.status(401).json({ error: 'invalid credentials' });
    }
    const token = jwt.sign({ username: user.username, role: user.role }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
    await store.addAudit({ action: 'login', username: user.username });
    res.json({ token, user: { username: user.username, role: user.role } });
  });

  router.post('/register', async (req, res) => {
    const { username, password, role } = req.body || {};
    if (!username || !password || typeof username !== 'string' || typeof password !== 'string') return res.status(400).json({ error: 'username and password required' });
    try {
      await store.createUser(username, bcrypt.hashSync(password, 10), role || 'user');
    } catch (e) {
      return res.status(409).json({ error: 'user exists' });
    }
    res.status(201).json({ username, role: role || 'user' });
  });

  return router;
}

module.exports = makeRouter;
module.exports.makeRouter = makeRouter;
