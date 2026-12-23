import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmdirSync, writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PRIMARY_PORT = 4330;
const portFile = 'aava-preview-port';

export function savedPort(directory) {
  const path = join(directory, portFile);
  let value;
  try {
    value = Number(readFileSync(path, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  }
  if (!Number.isInteger(value) || value <= PRIMARY_PORT || value > 65535) {
    throw new Error(`Invalid preview port in ${path}.`);
  }
  return value;
}

// Astro loads its configuration synchronously. Probe the actual loopback binding
// in a child process, only when assigning a new port.
function available(port) {
  const status = execFileSync(process.execPath, ['-e', `
    const server = require('node:net').createServer();
    server.on('error', error => {
      if (error.code !== 'EADDRINUSE') throw error;
      console.log('busy');
    });
    server.listen(Number(process.argv[1]), '127.0.0.1', () => server.close());
  `, String(port)], { encoding: 'utf8' });
  return !status;
}

export function previewPort(directory = process.cwd()) {
  let gitDir, common;
  try {
    [gitDir, common] = execFileSync('git', [
      'rev-parse', '--path-format=absolute', '--git-dir', '--git-common-dir',
    ], { cwd: directory, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trimEnd().split('\n');
  } catch (error) {
    // A source archive or deployment can run without Git metadata.
    if (!existsSync(join(directory, '.git')) && (error.code === 'ENOENT' || error.status === 128)) {
      return PRIMARY_PORT;
    }
    throw error;
  }
  if (gitDir === common) return PRIMARY_PORT;
  const saved = savedPort(gitDir);
  if (saved) return saved;

  // Serialize allocation across worktrees, including those with stopped servers.
  // Git removes the assignment automatically with the worktree's metadata.
  const lock = join(common, 'aava-preview-ports.lock');
  const deadline = Date.now() + 5000;
  while (true) {
    try {
      mkdirSync(lock);
      break;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      if (Date.now() >= deadline) throw new Error(`Check for running setup commands before removing a stale lock at ${lock}.`);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 30);
    }
  }
  try {
    const existing = savedPort(gitDir);
    if (existing) return existing;
    const worktrees = join(common, 'worktrees');
    const taken = new Set(readdirSync(worktrees, { withFileTypes: true })
      .filter(entry => entry.isDirectory())
      .map(entry => savedPort(join(worktrees, entry.name))));
    for (let port = PRIMARY_PORT + 1; port <= 65535; port++) {
      if (taken.has(port) || !available(port)) continue;
      const path = join(gitDir, portFile);
      writeFileSync(`${path}.tmp`, `${port}\n`);
      renameSync(`${path}.tmp`, path);
      return port;
    }
    throw new Error('No local preview port available.');
  } finally {
    rmdirSync(lock);
  }
}

export function previewOrigin(directory = process.cwd()) {
  return `http://127.0.0.1:${previewPort(directory)}`;
}

// Identify the checkout without sending its filesystem path to the browser.
export function previewId(directory = process.cwd()) {
  return createHash('sha256').update(realpathSync(directory)).digest('hex').slice(0, 16);
}

export function verifyPreview(response) {
  if (response.headers.get('X-AAVA-Preview') !== previewId()) {
    throw new Error("This server does not match the current worktree. Check the local preview port.");
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(previewOrigin());
}
