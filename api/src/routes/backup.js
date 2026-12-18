const express = require('express');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { requireAuth, requireRole } = require('../middleware/auth');
const config = require('../config');

function backupDir() {
  const d = config.backup.dir;
  try { fs.mkdirSync(d, { recursive: true }); return d; } catch (e) {}
  const fallback = path.join(os.tmpdir(), 'nexus-backups');
  try { fs.mkdirSync(fallback, { recursive: true }); } catch (e) {}
  return fallback;
}

function runPgDump(dest) {
  const url = process.env.DATABASE_URL;
  if (!url) return false;
  try {
    execFileSync('pg_dump', [url, '-f', dest], { timeout: 300000 });
    return true;
  } catch (e) {
    return false;
  }
}

function runPgRestore(src) {
  const url = process.env.DATABASE_URL;
  if (!url) return false;
  try {
    execFileSync('pg_restore', ['--clean', '--if-exists', '-d', url, src], { timeout: 300000 });
    return true;
  } catch (e) {
    return false;
  }
}

function makeRouter(store) {
  const router = express.Router();
  router.use(requireAuth, requireRole('admin'));

  router.get('/export', async (req, res) => {
    const data = {
      users: await store.listUsers(),
      deployments: await store.listDeployments(),
      audit: await store.listAudit(),
      metrics: await store.listMetrics(500),
      exportedAt: new Date().toISOString(),
    };
    res.json(data);
  });

  router.post('/create', async (req, res) => {
    const id = `backup-${Date.now()}`;
    const dir = backupDir();
    const jsonPath = path.join(dir, `${id}.json`);
    const data = {
      users: await store.listUsers(),
      deployments: await store.listDeployments(),
      audit: await store.listAudit(),
      metrics: await store.listMetrics(5000),
      exportedAt: new Date().toISOString(),
    };
    fs.writeFileSync(jsonPath, JSON.stringify(data, null, 2));
    let size = fs.statSync(jsonPath).size;
    let kind = 'json';
    let pgPath = null;
    if (process.env.DATABASE_URL) {
      pgPath = path.join(dir, `${id}.dump`);
      if (runPgDump(pgPath)) { kind = 'json+pg'; size += fs.statSync(pgPath).size; }
      else { try { fs.unlinkSync(pgPath); } catch (e) {} pgPath = null; }
    }
    let uploaded = false;
    if (config.backup.s3Target) {
      const { execFileSync } = require('child_process');
      const cmd = process.env.NEXUS_BACKUP_UPLOAD_COMMAND || 'aws';
      const args = process.env.NEXUS_BACKUP_UPLOAD_COMMAND
        ? [jsonPath, config.backup.s3Target]
        : ['s3', 'cp', jsonPath, config.backup.s3Target];
      try { execFileSync(cmd, args, { timeout: 300000 }); uploaded = true; if (pgPath) execFileSync(cmd, process.env.NEXUS_BACKUP_UPLOAD_COMMAND ? [pgPath, config.backup.s3Target] : ['s3', 'cp', pgPath, config.backup.s3Target], { timeout: 300000 }); } catch (e) { uploaded = false; }
    }
    const rec = { id, kind, path: jsonPath, sizeBytes: size, status: 'ok', target: config.backup.s3Target || null, uploaded, createdAt: new Date().toISOString() };
    await store.addBackup(rec);
    // retention
    const all = await store.listBackups();
    const keep = config.backup.retention || 7;
    if (all.length > keep) {
      const toRemove = all.slice(keep);
      for (const b of toRemove) {
        try { if (b.path) fs.unlinkSync(b.path); } catch (e) {}
      }
    }
    await store.addAudit({ action: 'backup-create', id, by: req.user.username });
    res.status(201).json(rec);
  });

  router.get('/list', async (req, res) => {
    res.json(await store.listBackups());
  });

  router.post('/restore', async (req, res) => {
    const { id, deployments } = req.body || {};
    if (deployments && Array.isArray(deployments)) {
      for (const d of deployments) {
        if (d && d.id) await store.createDeployment(d).catch(() => store.updateDeployment(d));
      }
      await store.addAudit({ action: 'restore', count: deployments.length, by: req.user.username });
      return res.json({ restored: deployments.length });
    }
    if (id) {
      const b = await store.getBackup(id);
      if (!b) return res.status(404).json({ error: 'backup not found' });
      // pg_restore if dump exists
      const dumpPath = b.path.replace(/\.json$/, '.dump');
      if (fs.existsSync(dumpPath)) runPgRestore(dumpPath);
      // JSON restore of deployments
      try {
        const data = JSON.parse(fs.readFileSync(b.path, 'utf8'));
        let count = 0;
        for (const d of data.deployments || []) {
          if (d && d.id) { await store.createDeployment(d).catch(() => store.updateDeployment(d)); count++; }
        }
        await store.addAudit({ action: 'restore', id, count, by: req.user.username });
        return res.json({ restored: count });
      } catch (e) {
        return res.status(500).json({ error: e.message });
      }
    }
    return res.status(400).json({ error: 'id or deployments required' });
  });

  router.post('/import', async (req, res) => {
    const { deployments } = req.body || {};
    if (!Array.isArray(deployments)) return res.status(400).json({ error: 'deployments array required' });
    for (const d of deployments) {
      if (d && d.id) await store.createDeployment(d).catch(() => store.updateDeployment(d));
    }
    await store.addAudit({ action: 'restore', count: deployments.length, by: req.user.username });
    res.json({ restored: deployments.length });
  });

  return router;
}

module.exports = makeRouter;
module.exports.makeRouter = makeRouter;