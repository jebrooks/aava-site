import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { previewId, previewOrigin, previewPort } from '../scripts/preview-port.mjs';
import { stopPreview } from '../scripts/stop-preview.mjs';

test('stop only the verified PR preview and leave unrelated listeners running', async t => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'preview stop-')));
  const primary = join(root, 'main');
  const linked = join(root, 'linked');
  const other = join(root, 'other');
  const children = [];
  t.after(async () => {
    for (const child of children) {
      if (child.exitCode !== null || child.signalCode !== null) continue;
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
    rmSync(root, { recursive: true, force: true });
  });

  const git = (...args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], { cwd: root });
  git('init', '-q', primary);
  git('-C', primary, '-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '-qm', 'fixture', '--allow-empty', '--no-gpg-sign');
  for (const dir of [linked, other]) {
    git('-C', primary, 'worktree', 'add', '-q', '--detach', dir);
    mkdirSync(join(dir, '.astro'));
  }

  async function listen(dir, cwd) {
    const child = spawn(process.execPath, ['-e', `
      require('node:http').createServer((req, res) => {
        res.setHeader('X-AAVA-Preview', process.argv[2]);
        res.end();
      }).listen(Number(process.argv[1]), '127.0.0.1', () => process.send('ready'));
    `, String(previewPort(dir)), previewId(dir)], { cwd, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
    children.push(child);
    await once(child, 'message', { signal: AbortSignal.timeout(5000) });
    return child;
  }
  function lock(dir, pid) {
    writeFileSync(join(dir, '.astro/dev.json'), JSON.stringify({
      pid, port: previewPort(dir), url: previewOrigin(dir), background: true, startedAt: new Date().toISOString(),
    }));
  }

  await assert.rejects(stopPreview(primary), /primary/);
  const preview = await listen(linked, linked);
  const unrelated = await listen(other, linked);
  const script = fileURLToPath(new URL('../scripts/worktree.mjs', import.meta.url));
  const status = () => execFileSync(process.execPath, [script, 'status'], { cwd: primary, encoding: 'utf8' });
  lock(other, unrelated.pid); // Correct header and listener PID, but wrong working directory.
  await assert.rejects(stopPreview(other));
  lock(linked, unrelated.pid); // Correct cwd, but this PID listens on a different port.
  const mismatch = status();
  assert.match(mismatch, /unverified listener/);
  assert.match(mismatch, /unexpected port/);
  await assert.rejects(stopPreview(linked));
  assert.equal((await fetch(previewOrigin(linked), { method: 'HEAD' })).status, 200);

  lock(linked, preview.pid);
  assert.ok(status().includes(`Node PID ${preview.pid} listening | responsive`));
  const exited = once(preview, 'exit', { signal: AbortSignal.timeout(10000) });
  await stopPreview(linked);
  assert.equal((await exited)[1], 'SIGTERM');
  const probe = createServer();
  await once(probe.listen(previewPort(linked), '127.0.0.1'), 'listening');
  probe.close();
  assert.equal((await fetch(previewOrigin(other), { method: 'HEAD' })).status, 200);
});
