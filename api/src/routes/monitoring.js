const express = require('express');
const { requireAuth } = require('../middleware/auth');

function makeRouter(store) {
  const router = express.Router();
  router.get('/metrics', requireAuth, async (req, res) => {
    const http = require('http');
    try {
      const data = await new Promise((resolve, reject) => {
        const r = http.request({ hostname: '127.0.0.1', port: process.env.NEXUS_AGENT_PORT || 9443, path: '/metrics', method: 'GET', headers: { 'x-nexus-agent-token': process.env.NEXUS_AGENT_SECRET || '' } }, (resp) => {
          let d = ''; resp.on('data', (c) => (d += c)); resp.on('end', () => { try { resolve(JSON.parse(d)); } catch (e) { resolve({ raw: d }); } });
        });
        r.on('error', reject); r.end();
      });
      // Simple alert thresholds
      const alerts = [];
      if (data.memory && data.memory.usedPercent > 90) alerts.push('high memory usage');
      if (data.loadavg && data.loadavg[0] > data.cpuCount) alerts.push('high load');
      res.json({ metrics: data, alerts });
    } catch (e) {
      res.status(502).json({ error: 'agent unreachable' });
    }
  });
  return router;
}

module.exports = makeRouter;
module.exports.makeRouter = makeRouter;
