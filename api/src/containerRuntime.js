const { execFileSync } = require('child_process');

function isDockerAvailable() {
  try {
    execFileSync('docker', ['info'], { stdio: 'ignore', timeout: 5000 });
    return true;
  } catch (e) {
    return false;
  }
}

function runContainer({ image, name, port }) {
  const args = ['run', '-d', '--name', name];
  if (port) args.push('-p', `${port}:${port}`);
  args.push(image);
  const out = execFileSync('docker', args, { encoding: 'utf8', timeout: 120000 });
  return (out || '').trim();
}

function stopContainer(id) {
  if (!id) return;
  try { execFileSync('docker', ['rm', '-f', id], { stdio: 'ignore', timeout: 30000 }); } catch (e) {}
}

module.exports = { isDockerAvailable, runContainer, stopContainer };