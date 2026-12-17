const express = require('express');
const { requireAuth, requireRole } = require('../middleware/auth');
const { agentRequest } = require('../agentClient');

function makeRouter(store) {
  const router = express.Router();
  router.post('/update', requireAuth, requireRole('admin'), async (req, res) => {
    const http = require('http');
    const data = await new Promise((resolve, reject) => {
      const r = http.request({ hostname: '127.0.0.1', port: process.env.NEXUS_AGENT_PORT || 9443, path: '/update', method: 'POST', headers: { 'x-nexus-agent-token': process.env.NEXUS_AGENT_SECRET || '' } }, (resp) => {
        let d = ''; resp.on('data', (c) => (d += c)); resp.on('end', () => resolve(d));
      });
      r.on('error', reject); r.end();
    });
    res.json({ result: data });
  });

  router.get('/status', requireAuth, async (req, res) => {
    try {
      const data = await agentRequest('/status', process.env.NEXUS_AGENT_SECRET);
      res.json(data);
    } catch (e) {
      res.status(502).json({ error: 'agent unreachable' });
    }
  });
  return router;
}

module.exports = makeRouter;
module.exports.makeRouter = makeRouter;
