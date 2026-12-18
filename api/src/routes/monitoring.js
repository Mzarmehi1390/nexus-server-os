const express = require('express');
const http = require('http');
const https = require('https');
const { requireAuth, requireRole } = require('../middleware/auth');
const { body } = require('express-validator');
const { handleValidation } = require('../middleware/validate');

function agentRequest(path) {
  return new Promise((resolve, reject) => {
    const r = http.request({ hostname: '127.0.0.1', port: process.env.NEXUS_AGENT_PORT || 9443, path, method: 'GET', timeout: 5000, headers: { 'x-nexus-agent-token': process.env.NEXUS_AGENT_SECRET || '' } }, (resp) => {
      let d = ''; resp.on('data', (c) => (d += c)); resp.on('end', () => { try { resolve(JSON.parse(d)); } catch (e) { resolve({ raw: d }); } });
    });
    r.on('timeout', () => r.destroy(new Error('agent timeout')));
    r.on('error', reject); r.end();
  });
}

async function deliverWebhook(url, alert) {
  return new Promise((resolve) => {
    try {
      const u = new URL(url);
      const lib = u.protocol === 'https:' ? https : http;
      const data = JSON.stringify({ alert, ts: new Date().toISOString() });
      const req = lib.request({ hostname: u.hostname, port: u.port || (u.protocol === 'https:' ? 443 : 80), path: u.pathname + u.search, method: 'POST', timeout: 5000, headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } }, (res) => { res.resume(); resolve(res.statusCode >= 200 && res.statusCode < 300); });
      req.on('error', () => resolve(false)); req.on('timeout', () => { req.destroy(); resolve(false); });
      req.write(data); req.end();
    } catch (e) { resolve(false); }
  });
}

function deliverSmtp(email, alert) {
  const { execFileSync } = require('child_process');
  const cmd = process.env.NEXUS_SMTP_COMMAND || 'sendmail';
  try {
    execFileSync(cmd, ['-t'], { input: `To: ${email}\nSubject: NEXUS alert\n\n${alert}\n`, encoding: 'utf8', timeout: 10000 });
    return true;
  } catch (e) {
    return false;
  }
}

async function deliverAlert(cfg, alert) {
  let delivered = false;
  if (cfg.webhookUrl) delivered = delivered || await deliverWebhook(cfg.webhookUrl, alert);
  if (cfg.email) delivered = delivered || deliverSmtp(cfg.email, alert);
  return delivered;
}

function makeRouter(store) {
  const router = express.Router();

  router.get('/metrics', requireAuth, async (req, res) => {
    try {
      const data = await agentRequest('/metrics');
      const cfg = await store.getAlertConfig();
      const thresholds = cfg.thresholds || {};
      const memThreshold = (thresholds.memory == null) ? 90 : thresholds.memory;
      const loadMult = (thresholds.loadMultiplier == null) ? 1 : thresholds.loadMultiplier;
      const alerts = [];
      if (data.memory && data.memory.usedPercent > memThreshold) alerts.push('high memory usage');
      if (data.loadavg && data.cpuCount && data.loadavg[0] > data.cpuCount * loadMult) alerts.push('high load');

      await store.addMetric('agent', data);
      if (alerts.length) {
        const message = alerts.join('; ');
        const delivered = await deliverAlert(cfg, message);
        await store.addAlertHistory({ level: 'warning', message, delivered, channel: cfg.webhookUrl ? 'webhook' : (cfg.email ? 'email' : null) });
      }

      // real service health
      let services = [];
      try { services = await agentRequest('/services'); } catch (e) { services = []; }

      res.json({ metrics: data, alerts, services });
    } catch (e) {
      res.status(502).json({ error: 'agent unreachable' });
    }
  });

  router.get('/metrics/history', requireAuth, async (req, res) => {
    const limit = Math.min(parseInt(req.query.limit || '100', 10), 500);
    res.json(await store.listMetrics(limit));
  });

  router.get('/alerts/history', requireAuth, async (req, res) => {
    const limit = Math.min(parseInt(req.query.limit || '100', 10), 500);
    res.json(await store.listAlertHistory(limit));
  });

  router.get('/alerts/config', requireAuth, requireRole('admin'), async (req, res) => {
    res.json(await store.getAlertConfig());
  });

  router.put('/alerts/config', requireAuth, requireRole('admin'),
    body('webhookUrl').optional().isURL(),
    body('email').optional().isEmail(),
    body('thresholds').optional().isObject(),
    handleValidation,
    async (req, res) => {
      const cfg = await store.setAlertConfig({
        webhookUrl: req.body.webhookUrl,
        email: req.body.email,
        thresholds: req.body.thresholds,
      });
      await store.addAudit({ action: 'alert-config-update', by: req.user.username });
      res.json(cfg);
    });

  return router;
}

module.exports = makeRouter;
module.exports.makeRouter = makeRouter;