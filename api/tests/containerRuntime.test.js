const { test, before, after, afterEach } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const { createApp } = require('../src/app');
const { isDockerAvailable, runContainer, stopContainer } = require('../src/containerRuntime');

let tmpDir;
let origPath;
let logFile;

const FAKE_DOCKER = `#!/bin/sh
echo "$@" >> "$NEXUS_DOCKER_LOG"
case "$1" in
  info) exit 0 ;;
  run)
    echo "fake-container-123"
    exit 0
    ;;
  rm) exit 0 ;;
  *) exit 0 ;;
esac
`;

before(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-docker-'));
  const dockerPath = path.join(tmpDir, 'docker');
  fs.writeFileSync(dockerPath, FAKE_DOCKER);
  fs.chmodSync(dockerPath, 0o755);
  logFile = path.join(tmpDir, 'docker.log');
  fs.writeFileSync(logFile, '');
  process.env.NEXUS_DOCKER_LOG = logFile;
  origPath = process.env.PATH;
  process.env.PATH = tmpDir + path.delimiter + origPath;
});

after(() => {
  process.env.PATH = origPath;
  delete process.env.NEXUS_DOCKER_LOG;
  if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
});

afterEach(() => {
  delete process.env.NEXUS_CONTAINER_RUNTIME;
  try { fs.writeFileSync(logFile, ''); } catch (e) {}
});

function request(server, method, p, body, token) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const addr = server.address();
    const opts = { hostname: '127.0.0.1', port: addr.port, method, path: p, headers: {} };
    if (data) opts.headers['content-type'] = 'application/json';
    if (token) opts.headers.authorization = `Bearer ${token}`;
    const req = http.request(opts, (res) => {
      let chunks = '';
      res.on('data', (c) => (chunks += c));
      res.on('end', () => {
        let json = null;
        try { json = chunks ? JSON.parse(chunks) : null; } catch (e) {}
        resolve({ status: res.statusCode, body: json });
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

async function login(server) {
  const res = await request(server, 'POST', '/api/auth/login', { username: 'admin', password: 'nexus' });
  return res.body.token;
}

test('isDockerAvailable returns true when docker info succeeds', () => {
  assert.strictEqual(isDockerAvailable(), true);
});

test('runContainer returns trimmed container id', () => {
  const id = runContainer({ image: 'nginx:latest', name: 'dep-1', port: 8080 });
  assert.strictEqual(id, 'fake-container-123');
});

test('stopContainer invokes docker rm', () => {
  stopContainer('fake-container-123');
  const log = fs.readFileSync(logFile, 'utf8');
  assert.match(log, /rm/);
});

test('deployment with docker enabled records containerId and succeeds', async () => {
  process.env.NEXUS_CONTAINER_RUNTIME = 'docker';
  const net = require('node:net');
  const probe = net.createServer((s) => s.end());
  await new Promise((r) => probe.listen(0, r));
  const port = probe.address().port;
  const app = createApp();
  const server = app.listen(0);
  await new Promise((r) => server.on('listening', r));
  try {
    const token = await login(server);
    const create = await request(server, 'POST', '/api/deployments', { name: 'web', image: 'nginx:latest', port }, token);
    assert.strictEqual(create.status, 201);
    assert.strictEqual(create.body.status, 'running');
    assert.strictEqual(create.body.containerId, 'fake-container-123');
    const del = await request(server, 'DELETE', `/api/deployments/${create.body.id}`, null, token);
    assert.strictEqual(del.status, 204);
  } finally {
    server.close();
    probe.close();
  }
});

test('deployment with docker rolls back and stops container on unhealthy health', async () => {
  process.env.NEXUS_CONTAINER_RUNTIME = 'docker';
  const app = createApp();
  const server = app.listen(0);
  await new Promise((r) => server.on('listening', r));
  try {
    const token = await login(server);
    const fail = await request(server, 'POST', '/api/deployments', { name: 'web', image: 'nginx:latest', port: 1 }, token);
    assert.strictEqual(fail.status, 502);
    assert.strictEqual(fail.body.deployment.containerId, 'fake-container-123');
    const log = fs.readFileSync(logFile, 'utf8');
    assert.match(log, /rm/);
  } finally {
    server.close();
  }
});

test('deployment without docker env leaves containerId null', async () => {
  delete process.env.NEXUS_CONTAINER_RUNTIME;
  const net = require('node:net');
  const probe = net.createServer((s) => s.end());
  await new Promise((r) => probe.listen(0, r));
  const port = probe.address().port;
  const app = createApp();
  const server = app.listen(0);
  await new Promise((r) => server.on('listening', r));
  try {
    const token = await login(server);
    const create = await request(server, 'POST', '/api/deployments', { name: 'web', image: 'nginx:latest', port }, token);
    assert.strictEqual(create.status, 201);
    assert.strictEqual(create.body.containerId, null);
  } finally {
    server.close();
    probe.close();
  }
});

test('delete with docker enabled stops the container', async () => {
  process.env.NEXUS_CONTAINER_RUNTIME = 'docker';
  const net = require('node:net');
  const probe = net.createServer((s) => s.end());
  await new Promise((r) => probe.listen(0, r));
  const port = probe.address().port;
  const app = createApp();
  const server = app.listen(0);
  await new Promise((r) => server.on('listening', r));
  try {
    const token = await login(server);
    const create = await request(server, 'POST', '/api/deployments', { name: 'web', image: 'nginx:latest', port }, token);
    assert.strictEqual(create.status, 201);
    fs.writeFileSync(logFile, '');
    const del = await request(server, 'DELETE', `/api/deployments/${create.body.id}`, null, token);
    assert.strictEqual(del.status, 204);
    const log = fs.readFileSync(logFile, 'utf8');
    assert.match(log, /rm/);
  } finally {
    server.close();
    probe.close();
  }
});
