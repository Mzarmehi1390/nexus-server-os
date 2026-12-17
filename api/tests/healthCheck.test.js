const { test } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const net = require('node:net');
const { healthCheck, tcpConnect, httpProbe } = require('../src/healthCheck');

test('tcpConnect succeeds on listening port', async () => {
  const server = net.createServer((s) => s.end());
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  const ok = await tcpConnect('127.0.0.1', port, 1000);
  assert.strictEqual(ok, true);
  server.close();
});

test('tcpConnect fails on closed port', async () => {
  const ok = await tcpConnect('127.0.0.1', 1, 500);
  assert.strictEqual(ok, false);
});

test('httpProbe succeeds on 2xx', async () => {
  const server = http.createServer((req, res) => res.writeHead(200).end('ok'));
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  const ok = await httpProbe(`http://127.0.0.1:${port}/health`, 1000);
  assert.strictEqual(ok, true);
  server.close();
});

test('httpProbe fails on connection refused', async () => {
  const ok = await httpProbe('http://127.0.0.1:1/health', 500);
  assert.strictEqual(ok, false);
});

test('healthCheck uses httpProbe when healthUrl set', async () => {
  const server = http.createServer((req, res) => res.writeHead(500).end());
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  const ok = await healthCheck({ healthUrl: `http://127.0.0.1:${port}/health` });
  assert.strictEqual(ok, false);
  server.close();
});

test('healthCheck uses tcpConnect when no healthUrl', async () => {
  const server = net.createServer((s) => s.end());
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  const ok = await healthCheck({ port });
  assert.strictEqual(ok, true);
  server.close();
});