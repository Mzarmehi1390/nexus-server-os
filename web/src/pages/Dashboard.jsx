import React, { useState, useEffect } from 'react';

export default function Dashboard({ api, token, user, onLogout }) {
  const [status, setStatus] = useState(null);
  const [services, setServices] = useState([]);
  const [deployments, setDeployments] = useState([]);
  const [newDep, setNewDep] = useState({ name: '', image: '' });

  const headers = { authorization: `Bearer ${token}` };

  const load = async () => {
    const [s, sv, d] = await Promise.all([
      fetch(`${api}/api/system/status`, { headers }).then((r) => r.json()),
      fetch(`${api}/api/system/services`, { headers }).then((r) => r.json()),
      fetch(`${api}/api/deployments`, { headers }).then((r) => r.json()),
    ]);
    setStatus(s);
    setServices(sv);
    setDeployments(d);
  };

  useEffect(() => { load(); }, []);

  const deploy = async (e) => {
    e.preventDefault();
    await fetch(`${api}/api/deployments`, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify(newDep),
    });
    setNewDep({ name: '', image: '' });
    load();
  };

  const remove = async (id) => {
    await fetch(`${api}/api/deployments/${id}`, { method: 'DELETE', headers });
    load();
  };

  return (
    <div className="dashboard">
      <header>
        <h1>NEXUS SERVER OS</h1>
        <span>{user?.username}</span>
        <button onClick={onLogout}>Logout</button>
      </header>
      <section>
        <h2>System</h2>
        {status && (
          <div className="card">
            <div>Host: {status.hostname}</div>
            <div>Arch: {status.arch}</div>
            <div>Uptime: {Math.round(status.uptime)}s</div>
            <div>CPUs: {status.cpus}</div>
            <div>Memory free: {Math.round(status.memory.free / 1024 / 1024)} MB</div>
          </div>
        )}
      </section>
      <section>
        <h2>Services</h2>
        <ul>{services.map((s) => <li key={s.name}>{s.name} — {s.status}</li>)}</ul>
      </section>
      <section>
        <h2>Deployments</h2>
        <form onSubmit={deploy}>
          <input value={newDep.name} onChange={(e) => setNewDep({ ...newDep, name: e.target.value })} placeholder="name" />
          <input value={newDep.image} onChange={(e) => setNewDep({ ...newDep, image: e.target.value })} placeholder="image" />
          <button type="submit">Deploy</button>
        </form>
        <ul>
          {deployments.map((d) => (
            <li key={d.id}>{d.name} ({d.image}) — {d.status} <button onClick={() => remove(d.id)}>remove</button></li>
          ))}
        </ul>
      </section>
    </div>
  );
}
