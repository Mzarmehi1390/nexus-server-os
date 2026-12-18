const { createApp } = require('./app');
const app = createApp();
const port = process.env.PORT || 9443;
app.listen(port, () => console.log(`NEXUS agent listening on ${port}`));

const API_URL = process.env.NEXUS_API_URL;
const AGENT_SECRET = process.env.NEXUS_AGENT_SECRET || '';
const NODE_ID = process.env.NEXUS_NODE_ID || require('os').hostname();
if (API_URL && AGENT_SECRET) {
  const crypto = require('crypto');
  function signedToken() {
    const ts = Date.now().toString();
    const sig = crypto.createHmac('sha256', AGENT_SECRET).update(ts).digest('hex');
    return `${ts}.${sig}`;
  }
  async function heartbeat() {
    try {
      const os = require('os');
      await fetch(`${API_URL}/api/nodes/heartbeat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-nexus-agent-token': signedToken() },
        body: JSON.stringify({ nodeId: NODE_ID, hostname: os.hostname(), arch: os.arch(), metrics: { loadavg: os.loadavg(), memory: { free: os.freemem(), total: os.totalmem() } } }),
      });
    } catch (e) {}
  }
  setInterval(heartbeat, 30000);
  heartbeat();
}