const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');

test('build scripts exist and are executable', () => {
  for (const f of ['build/scripts/build-iso.sh', 'build/scripts/build-image.sh', 'build/scripts/generate-lock.sh', 'build/scripts/boot-iso.sh', 'build/scripts/boot-image.sh']) {
    const full = path.join(ROOT, f);
    assert.ok(fs.existsSync(full), `${f} missing`);
    const mode = fs.statSync(full).mode;
    assert.ok(mode & 0o111, `${f} not executable`);
  }
});

test('build scripts pass bash syntax check', () => {
  for (const f of ['build/scripts/build-iso.sh', 'build/scripts/build-image.sh', 'build/scripts/generate-lock.sh', 'build/scripts/boot-iso.sh', 'build/scripts/boot-image.sh', 'os/overlay/usr/local/bin/nexus-firstboot.sh', 'os/overlay/usr/local/bin/nexus-secrets.sh', 'os/overlay/usr/local/bin/nexus-smoke-test.sh']) {
    execFileSync('bash', ['-n', path.join(ROOT, f)]);
  }
});

test('overlay contains required files', () => {
  const required = [
    'os/overlay/etc/systemd/system/nexus-agent.service',
    'os/overlay/etc/systemd/system/nexus-api.service',
    'os/overlay/etc/systemd/system/nexus-smoke-test.service',
    'os/overlay/usr/local/bin/nexus-smoke-test.sh',
    'os/overlay/etc/sudoers.d/nexus',
    'os/overlay/etc/sudoers.d/nexus-agent',
    'os/overlay/etc/ssh/sshd_config.d/10-nexus-hardening.conf',
    'os/overlay/usr/local/bin/nexus-agent',
  ];
  for (const f of required) assert.ok(fs.existsSync(path.join(ROOT, f)), `${f} missing`);
});

test('versions.lock exists', () => {
  assert.ok(fs.existsSync(path.join(ROOT, 'os/packages/versions.lock')));
});

test('package lists are non-empty', () => {
  for (const f of ['os/packages/common.list.chroot', 'os/packages/server.list.chroot', 'os/packages/desktop.list.chroot']) {
    const content = fs.readFileSync(path.join(ROOT, f), 'utf8');
    const lines = content.split('\n').filter((l) => l.trim() && !l.trim().startsWith('#'));
    assert.ok(lines.length > 0, `${f} empty`);
  }
});

test('ISO build includes both server and desktop profiles', () => {
  const s = fs.readFileSync(path.join(ROOT, 'build/scripts/build-iso.sh'), 'utf8');
  assert.match(s, /common server desktop/);
});
