import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { createConnection } from 'node:net';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { previewId, previewPort } from './preview-port.mjs';

function listening(port) {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ port, host: '127.0.0.1' });
    socket.on('error', error => error.code === 'ECONNREFUSED' ? resolve(false) : reject(error));
    socket.on('connect', () => {
      socket.destroy();
      resolve(true);
    });
  });
}

export async function assertStopped(port) {
  if (await listening(port)) throw new Error(`Port ${port} is in use. Verify the preview and stop it from its worktree first.`);
}

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (error.code === 'ESRCH') return false;
    throw error;
  }
}

// A stale Astro lock can point at a recycled PID. Match the checkout and the actual
// listening process before sending one graceful signal to that PID alone.
export async function stopPreview(directory) {
  const port = previewPort(directory);
  if (port === 4330) throw new Error('Refusing to stop the primary preview.');
  const path = join(directory, '.astro/dev.json');
  if (!existsSync(path)) return assertStopped(port);

  const lock = JSON.parse(readFileSync(path, 'utf8'));
  const { pid } = lock;
  const origin = `http://127.0.0.1:${port}`;
  if (!Number.isSafeInteger(pid) || pid <= 1 || lock.port !== port || lock.url !== origin) {
    throw new Error('Astro lock does not match the assigned preview.');
  }
  if (!alive(pid)) return assertStopped(port);

  const response = await fetch(origin, { method: 'HEAD', redirect: 'error', signal: AbortSignal.timeout(10000) });
  if (response.headers.get('X-AAVA-Preview') !== previewId(directory)) {
    throw new Error('Unexpected preview identity. Left the server running.');
  }
  const lsof = (...args) => execFileSync('lsof', ['-nP', '-a', '-p', String(pid), ...args], { encoding: 'utf8' }).trimEnd();
  const cwd = lsof('-d', 'cwd', '-Fn').split('\n').find(line => line.startsWith('n'))?.slice(1);
  if (cwd !== realpathSync(directory) || lsof(`-iTCP:${port}`, '-sTCP:LISTEN', '-t') !== String(pid)) {
    throw new Error('Preview process does not match the worktree. Left it running.');
  }

  process.kill(pid, 'SIGTERM');
  for (let i = 0; i < 100 && alive(pid); i++) await delay(100);
  if (alive(pid)) throw new Error(`Preview process ${pid} did not exit. Kept the checkout.`);
  await assertStopped(port);
  console.log(`Stopped preview PID ${pid} on port ${port}.`);
}
