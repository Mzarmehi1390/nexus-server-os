const API = import.meta.env.VITE_API_URL || 'http://localhost:8443';

export async function login(username, password) {
  const res = await fetch(`${API}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) throw new Error((await res.json()).error || 'login failed');
  return res.json();
}

export async function getStatus(token) {
  const res = await fetch(`${API}/api/system/status`, { headers: { authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error('status failed');
  return res.json();
}

export async function listDeployments(token) {
  const res = await fetch(`${API}/api/deployments`, { headers: { authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error('list failed');
  return res.json();
}

export async function createDeployment(token, dep) {
  const res = await fetch(`${API}/api/deployments`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(dep),
  });
  if (!res.ok) throw new Error('deploy failed');
  return res.json();
}

export async function deleteDeployment(token, id) {
  const res = await fetch(`${API}/api/deployments/${id}`, { method: 'DELETE', headers: { authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error('delete failed');
}
