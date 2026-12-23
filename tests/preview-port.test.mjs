import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { previewId, previewOrigin, previewPort, verifyPreview } from '../scripts/preview-port.mjs';

const helper = fileURLToPath(new URL('../scripts/preview-port.mjs', import.meta.url));

test('linked checkouts reserve distinct stable ports, even during concurrent setup', async t => {
  const root = mkdtempSync(join(tmpdir(), 'preview-ports-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const main = join(root, 'main');
  const first = join(root, 'first worktree');
  const second = join(root, 'second');
  const git = (...args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], { cwd: root });
  git('init', '-q', main);
  git('-C', main, '-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '-qm', 'fixture', '--allow-empty', '--no-gpg-sign');
  for (const directory of [first, second]) git('-C', main, 'worktree', 'add', '-q', '--detach', directory);
  assert.equal(previewPort(root), 4330);
  assert.equal(previewOrigin(main), 'http://127.0.0.1:4330');

  // Check busy-port avoidance whether or not a real preview is already running.
  const busy = createServer();
  try {
    await once(busy.listen(4331, '127.0.0.1'), 'listening');
    t.after(() => busy.close());
  } catch (error) {
    if (error.code !== 'EADDRINUSE') throw error;
  }
  const allocate = async cwd => (await promisify(execFile)(process.execPath, [helper], {
    cwd, env: { ...process.env, CI: 'true' },
  })).stdout.trim();
  const [one, two, repeated] = await Promise.all([allocate(first), allocate(second), allocate(first)]);
  assert.equal(one, repeated);
  assert.equal(previewOrigin(first), one);
  assert.equal(previewOrigin(second), two);
  assert.notEqual(one, two);
  assert.ok(previewPort(first) > 4331 && previewPort(second) > 4331);
  assert.notEqual(previewId(first), previewId(second));

  git('-C', main, 'worktree', 'remove', first);
  assert.equal(previewOrigin(second), two);
  git('-C', main, 'worktree', 'add', '-q', '--detach', first);
  assert.equal(previewOrigin(first), one);
});

test('default checks reject a different worktree or unrelated server', () => {
  const response = id => new Response(null, { headers: { 'X-AAVA-Preview': id } });
  assert.doesNotThrow(() => verifyPreview(response(previewId())));
  assert.throws(() => verifyPreview(response('another-tree')), /current worktree/);
  assert.throws(() => verifyPreview(new Response()), /current worktree/);
});
