import React, { useState, useEffect } from 'react';
import api from '../apiClient.js';

const TABS = ['system', 'services', 'deployments', 'backup', 'monitoring', 'users', 'files', 'git', 'tls', 'update', 'nodes'];

export default function Dashboard({ api: apiBase, token, user, onLogout }) {
  const [tab, setTab] = useState('system');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState(null);
  const [services, setServices] = useState([]);
  const [deployments, setDeployments] = useState([]);
  const [backups, setBackups] = useState([]);
  const [metrics, setMetrics] = useState(null);
  const [alertHistory, setAlertHistory] = useState([]);
  const [nodes, setNodes] = useState([]);
  const [updateStatus, setUpdateStatus] = useState(null);
  const [users, setUsers] = useState([]);
  const [files, setFiles] = useState([]);
  const [filePath, setFilePath] = useState('');
  const [newDep, setNewDep] = useState({ name: '', image: '', port: '' });
  const [msg, setMsg] = useState('');

  const run = async (fn) => {
    setLoading(true); setError('');
    try { await fn(); }
    catch (e) { setError(e.message || 'error'); }
    finally { setLoading(false); }
  };

  const loadSystem = () => run(async () => { setStatus(await api.status(token)); });
  const loadServices = () => run(async () => { setServices(await api.services(token)); });
  const loadDeployments = () => run(async () => { setDeployments(await api.deployments(token)); });
  const loadBackups = () => run(async () => { setBackups(await api.backups(token)); });
  const loadMetrics = () => run(async () => { setMetrics(await api.metrics(token)); setAlertHistory(await api.alertHistory(token)); });
  const loadNodes = () => run(async () => { setNodes(await api.nodes(token)); });
  const loadUpdateStatus = () => run(async () => { setUpdateStatus(await api.updateStatus(token)); });
  const loadUsers = () => run(async () => { setUsers(await api.users(token)); });
  const loadFiles = () => run(async () => { setFiles(await api.filesList(token, filePath)); });

  useEffect(() => { loadSystem(); }, []);

  const deploy = (e) => {
    e.preventDefault();
    run(async () => {
      await api.createDeployment(token, { name: newDep.name, image: newDep.image, port: newDep.port ? Number(newDep.port) : undefined });
      setNewDep({ name: '', image: '', port: '' });
      await loadDeployments();
    });
  };

  const removeDep = (id) => run(async () => { await api.deleteDeployment(token, id); await loadDeployments(); });
  const rollbackDep = (id) => run(async () => { await api.rollbackDeployment(token, id); await loadDeployments(); });

  const doBackup = () => run(async () => { await api.createBackup(token); await loadBackups(); setMsg('backup created'); });
  const doRestore = (id) => run(async () => { await api.restoreBackup(token, id); setMsg('restored'); });

  const doMkdir = (p) => run(async () => { await api.filesMkdir(token, p); await loadFiles(); });
  const doClone = (url, dest) => run(async () => { await api.gitClone(token, url, dest); setMsg('cloned'); });
  const doPull = (repo) => run(async () => { await api.gitPull(token, repo); setMsg('pulled'); });

  const doService = (name, action) => run(async () => { await api.serviceAction(token, name, action); await loadServices(); });
  const doTls = (mode, domain, email) => run(async () => { await api.tlsProvision(token, { mode, domain, email }); setMsg('tls updated'); });
  const doUpdate = () => run(async () => { await api.agentUpdate(token); setMsg('update triggered'); });

  const isAdmin = user && user.role === 'admin';

  return (
    <div className="dashboard">
      <header>
        <h1>NEXUS SERVER OS</h1>
        <span>{user?.username} ({user?.role})</span>
        <button onClick={onLogout}>Logout</button>
      </header>
      {error && <p className="error">{error}</p>}
      {msg && <p className="ok">{msg}</p>}
      {loading && <p className="loading">Loading...</p>}
      <nav className="tabs">
        {TABS.map((t) => <button key={t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>{t}</button>)}
      </nav>

      {tab === 'system' && (
        <section>
          <button onClick={loadSystem}>Refresh</button>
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
      )}

      {tab === 'services' && (
        <section>
          <button onClick={loadServices}>Refresh</button>
          <ul>{services.map((s) => (
            <li key={s.name}>
              {s.name} — {s.status}
              {isAdmin && <>
                <button onClick={() => doService(s.name, 'start')}>start</button>
                <button onClick={() => doService(s.name, 'stop')}>stop</button>
                <button onClick={() => doService(s.name, 'restart')}>restart</button>
              </>}
            </li>
          ))}</ul>
        </section>
      )}

      {tab === 'deployments' && (
        <section>
          <button onClick={loadDeployments}>Refresh</button>
          <form onSubmit={deploy}>
            <input value={newDep.name} onChange={(e) => setNewDep({ ...newDep, name: e.target.value })} placeholder="name" required />
            <input value={newDep.image} onChange={(e) => setNewDep({ ...newDep, image: e.target.value })} placeholder="image" required />
            <input value={newDep.port} onChange={(e) => setNewDep({ ...newDep, port: e.target.value })} placeholder="port" />
            <button type="submit">Deploy</button>
          </form>
          <ul>{deployments.map((d) => (
            <li key={d.id}>
              {d.name} ({d.image}) — {d.status}
              <button onClick={() => removeDep(d.id)}>remove</button>
              <button onClick={() => rollbackDep(d.id)}>rollback</button>
            </li>
          ))}</ul>
        </section>
      )}

      {tab === 'backup' && (
        <section>
          <button onClick={loadBackups}>Refresh</button>
          <button onClick={doBackup}>Create backup</button>
          <ul>{backups.map((b) => (
            <li key={b.id}>{b.id} — {b.status} ({b.kind})
              <button onClick={() => doRestore(b.id)}>restore</button>
            </li>
          ))}</ul>
        </section>
      )}

      {tab === 'monitoring' && (
        <section>
          <button onClick={loadMetrics}>Refresh</button>
          {metrics && (
            <div className="card">
              <div>CPU count: {metrics.metrics?.cpuCount}</div>
              <div>Memory used: {metrics.metrics?.memory?.usedPercent}%</div>
              <div>Alerts: {(metrics.alerts || []).join(', ') || 'none'}</div>
          <h3>Alert history</h3>
          <ul>{alertHistory.map((a) => <li key={a.id}>{a.ts} — {a.message} ({a.delivered ? 'delivered' : 'not delivered'})</li>)}</ul>
              <h3>Services</h3>
              <ul>{(metrics.services || []).map((s) => <li key={s.name}>{s.name} — {s.status}</li>)}</ul>
            </div>
          )}
        </section>
      )}

      {tab === 'users' && isAdmin && (
        <section>
          <button onClick={loadUsers}>Refresh</button>
          <UsersPanel token={token} users={users} reload={loadUsers} />
        </section>
      )}

      {tab === 'files' && (
        <section>
          <input value={filePath} onChange={(e) => setFilePath(e.target.value)} placeholder="path" />
          <button onClick={loadFiles}>List</button>
          <button onClick={() => { const p = prompt('new dir'); if (p) doMkdir(p); }}>Mkdir</button>
          <ul>{files.map((f) => <li key={f.name}>{f.name} ({f.type})</li>)}</ul>
        </section>
      )}

      {tab === 'git' && (
        <section>
          <GitPanel clone={doClone} pull={doPull} />
        </section>
      )}

      {tab === 'tls' && isAdmin && (
        <section>
          <TlsPanel provision={doTls} />
        </section>
      )}

      {tab === 'update' && isAdmin && (
        <section>
          <button onClick={loadUpdateStatus}>Refresh status</button>
          <div>Status: {updateStatus?.status || 'unknown'}</div>
          <button onClick={doUpdate}>Trigger OS update</button>
          <button onClick={() => run(async () => { await api.createSnapshot(token); setMsg('snapshot created'); })}>Create snapshot</button>
        </section>
      )}

      {tab === 'nodes' && (
        <section>
          <button onClick={loadNodes}>Refresh</button>
          <ul>{nodes.map((n) => <li key={n.nodeId}>{n.nodeId} ({n.hostname}) — {n.role} — {n.lastSeen}</li>)}</ul>
        </section>
      )}
    </div>
  );
}

function UsersPanel({ token, users, reload }) {
  const [u, setU] = useState({ username: '', password: '', role: 'viewer' });
  const create = async (e) => {
    e.preventDefault();
    await (await fetch(`${import.meta.env.VITE_API_URL || 'http://localhost:8443'}/api/users`, {
      method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(u),
    }));
    setU({ username: '', password: '', role: 'viewer' });
    reload();
  };
  return (
    <div>
      <form onSubmit={create}>
        <input value={u.username} onChange={(e) => setU({ ...u, username: e.target.value })} placeholder="username" />
        <input type="password" value={u.password} onChange={(e) => setU({ ...u, password: e.target.value })} placeholder="password" />
        <select value={u.role} onChange={(e) => setU({ ...u, role: e.target.value })}>
          <option value="viewer">viewer</option>
          <option value="operator">operator</option>
          <option value="admin">admin</option>
        </select>
        <button type="submit">Create user</button>
      </form>
      <ul>{users.map((x) => <li key={x.username}>{x.username} ({x.role})</li>)}</ul>
    </div>
  );
}

function GitPanel({ clone, pull }) {
  const [url, setUrl] = useState('');
  const [dest, setDest] = useState('');
  const [repo, setRepo] = useState('');
  return (
    <div>
      <h3>Clone</h3>
      <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="url" />
      <input value={dest} onChange={(e) => setDest(e.target.value)} placeholder="dest" />
      <button onClick={() => clone(url, dest)}>Clone</button>
      <h3>Pull</h3>
      <input value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="repo path" />
      <button onClick={() => pull(repo)}>Pull</button>
    </div>
  );
}

function TlsPanel({ provision }) {
  const [mode, setMode] = useState('self-signed');
  const [domain, setDomain] = useState('');
  const [email, setEmail] = useState('');
  return (
    <div>
      <select value={mode} onChange={(e) => setMode(e.target.value)}>
        <option value="self-signed">self-signed</option>
        <option value="letsencrypt">letsencrypt</option>
        <option value="custom">custom</option>
      </select>
      <input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="domain" />
      <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email" />
      <button onClick={() => provision(mode, domain, email)}>Provision</button>
    </div>
  );
}