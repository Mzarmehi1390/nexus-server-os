const http = require('http');

function agentRequest(path, secret) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port: process.env.NEXUS_AGENT_PORT || 9443,
      path,
      method: 'GET',
      headers: { 'x-nexus-agent-token': secret || process.env.NEXUS_AGENT_SECRET || '' },
    }, (res) => {
      let d = '';
      res.on('data', (c) => (d += c));
      res.on('end', () => {
        try { resolve(JSON.parse(d)); } catch (e) { resolve({ raw: d }); }
      });
    });
    req.on('error', reject);
    req.end();
  });
}

module.exports = { agentRequest };
