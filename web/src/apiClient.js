const API = import.meta.env.VITE_API_URL || 'http://localhost:8443';

async function req(path, opts = {}) {
  const res = await fetch(`${API}${path}`, opts);
  if (!res.ok) {
    let msg = 'request failed';
    try { const d = await res.json(); msg = d.error || msg; } catch (e) {}
    throw new Error(msg);
  }
  if (res.status === 204) return null;
  return res.json();
}

export const api = {
  login: (u, p) => req('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: u, password: p }) }),
  status: (t) => req('/api/system/status', { headers: { authorization: `Bearer ${t}` } }),
  services: (t) => req('/api/system/services', { headers: { authorization: `Bearer ${t}` } }),
  serviceAction: (t, name, action) => req(`/api/system/services/${name}/${action}`, { method: 'POST', headers: { authorization: `Bearer ${t}` } }),
  tlsStatus: (t) => req('/api/tls/status', { headers: { authorization: `Bearer ${t}` } }),
  tlsProvision: (t, body) => req('/api/tls/provision', { method: 'POST', headers: { authorization: `Bearer ${t}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  deployments: (t) => req('/api/deployments', { headers: { authorization: `Bearer ${t}` } }),
  createDeployment: (t, dep) => req('/api/deployments', { method: 'POST', headers: { authorization: `Bearer ${t}`, 'content-type': 'application/json' }, body: JSON.stringify(dep) }),
  deleteDeployment: (t, id) => req(`/api/deployments/${id}`, { method: 'DELETE', headers: { authorization: `Bearer ${t}` } }),
  rollbackDeployment: (t, id) => req(`/api/deployments/${id}/rollback`, { method: 'POST', headers: { authorization: `Bearer ${t}` } }),
  users: (t) => req('/api/users', { headers: { authorization: `Bearer ${t}` } }),
  createUser: (t, u) => req('/api/users', { method: 'POST', headers: { authorization: `Bearer ${t}`, 'content-type': 'application/json' }, body: JSON.stringify(u) }),
  deleteUser: (t, u) => req(`/api/users/${u}`, { method: 'DELETE', headers: { authorization: `Bearer ${t}` } }),
  changePassword: (t, body) => req('/api/auth/change-password', { method: 'POST', headers: { authorization: `Bearer ${t}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  backups: (t) => req('/api/backup/list', { headers: { authorization: `Bearer ${t}` } }),
  createBackup: (t) => req('/api/backup/create', { method: 'POST', headers: { authorization: `Bearer ${t}` } }),
  restoreBackup: (t, id) => req('/api/backup/restore', { method: 'POST', headers: { authorization: `Bearer ${t}`, 'content-type': 'application/json' }, body: JSON.stringify({ id }) }),
  exportBackup: (t) => req('/api/backup/export', { headers: { authorization: `Bearer ${t}` } }),
  metrics: (t) => req('/api/monitoring/metrics', { headers: { authorization: `Bearer ${t}` } }),
  metricsHistory: (t) => req('/api/monitoring/metrics/history', { headers: { authorization: `Bearer ${t}` } }),
  alertConfig: (t) => req('/api/monitoring/alerts/config', { headers: { authorization: `Bearer ${t}` } }),
  updateAlertConfig: (t, body) => req('/api/monitoring/alerts/config', { method: 'PUT', headers: { authorization: `Bearer ${t}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  filesList: (t, p) => req(`/api/files/list?path=${encodeURIComponent(p || '')}`, { headers: { authorization: `Bearer ${t}` } }),
  filesMkdir: (t, p) => req('/api/files/mkdir', { method: 'POST', headers: { authorization: `Bearer ${t}`, 'content-type': 'application/json' }, body: JSON.stringify({ path: p }) }),
  gitClone: (t, url, dest) => req('/api/git/clone', { method: 'POST', headers: { authorization: `Bearer ${t}`, 'content-type': 'application/json' }, body: JSON.stringify({ url, dest }) }),
  gitPull: (t, repo) => req('/api/git/pull', { method: 'POST', headers: { authorization: `Bearer ${t}`, 'content-type': 'application/json' }, body: JSON.stringify({ repo }) }),
  agentUpdate: (t) => req('/api/agent/update', { method: 'POST', headers: { authorization: `Bearer ${t}` } }),
  nodes: (t) => req('/api/nodes', { headers: { authorization: `Bearer ${t}` } }),
  nodeHeartbeat: (t, body) => req('/api/nodes/heartbeat', { method: 'POST', headers: { authorization: `Bearer ${t}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  deleteNode: (t, id) => req(`/api/nodes/${id}`, { method: 'DELETE', headers: { authorization: `Bearer ${t}` } }),
  alertHistory: (t) => req('/api/monitoring/alerts/history', { headers: { authorization: `Bearer ${t}` } }),
  updateStatus: (t) => req('/api/system/update/status', { headers: { authorization: `Bearer ${t}` } }),
  applyUpdate: (t) => req('/api/system/update/apply', { method: 'POST', headers: { authorization: `Bearer ${t}` } }),
  createSnapshot: (t) => req('/api/system/snapshot', { method: 'POST', headers: { authorization: `Bearer ${t}` } }),
  listSnapshots: (t) => req('/api/system/snapshots', { headers: { authorization: `Bearer ${t}` } }),
  tlsStatus: (t) => req('/api/tls/status', { headers: { authorization: `Bearer ${t}` } }),
};

export default api;