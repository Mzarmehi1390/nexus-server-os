const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const config = require('../config');
const store = require('../store');

const router = express.Router();

router.post('/login', (req, res) => {
  const { username, password } = req.body || {};
  const user = store.users.get(username);
  if (!user || !bcrypt.compareSync(password || '', user.passwordHash)) {
    return res.status(401).json({ error: 'invalid credentials' });
  }
  const token = jwt.sign({ username: user.username, role: user.role }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
  store.addAudit({ action: 'login', username: user.username });
  res.json({ token, user: { username: user.username, role: user.role } });
});

router.post('/register', (req, res) => {
  const { username, password, role } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: 'username and password required' });
  if (store.users.has(username)) return res.status(409).json({ error: 'user exists' });
  const bcrypt = require('bcryptjs');
  store.users.set(username, { username, passwordHash: bcrypt.hashSync(password, 10), role: role || 'user' });
  res.status(201).json({ username, role: role || 'user' });
});

module.exports = router;
