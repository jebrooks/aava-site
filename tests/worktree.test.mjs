import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { previewOrigin, previewPort } from '../scripts/preview-port.mjs';

const script = fileURLToPath(new URL('../scripts/worktree.mjs', import.meta.url));

test('create, resume and retire one preview without touching the primary checkout', async t => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'aava lifecycle-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const primary = join(root, 'primary');
  const linked = join(root, 'primary-worktrees', 'project');
  const branch = 'codex/project';
  const env = {
    ...process.env, PATH: root + ':' + process.env.PATH, npm_config_offline: 'true',
    GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
  };
  // No credentials, network or real GitHub operations.
  writeFileSync(join(root, 'gh'), '#!/bin/sh\nprintf "%s" "$FAKE_PR"\n', { mode: 0o700 });
  mkdirSync(primary);
  const git = (...args) => execFileSync('git', args, { cwd: primary, env, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('init', '-q', '--bare', join(root, 'origin'));
  git('remote', 'add', 'origin', join(root, 'origin'));
  mkdirSync(join(primary, 'scripts'));
  writeFileSync(join(primary, 'scripts/preview-port.mjs'), '// fixture');
  writeFileSync(join(primary, '.gitignore'), '.env\nnode_modules/\n.vercel/\n');
  writeFileSync(join(primary, '.env'), 'PRIVATE_MARKER=local');
  writeFileSync(join(primary, 'package.json'), '{"name":"fixture","version":"1.0.0"}');
  writeFileSync(join(primary, 'package-lock.json'), '{"lockfileVersion":3,"packages":{"":{}}}');
  git('add', '.');
  git('-c', 'user.name=Test', '-c', 'user.email=tests@example.org', 'commit', '-qm', 'fixture');
  git('push', '-q', 'origin', 'main');
  git('switch', '-qc', 'codex/busy');
  writeFileSync(join(primary, 'unsaved'), 'primary');
  const run = (args, failure, cwd = primary) => {
    const result = spawnSync(process.execPath, [script, ...args], { cwd, env, encoding: 'utf8' });
    assert.equal(result.status, failure ? 1 : 0, result.stderr);
    if (failure) assert.match(result.stderr, failure);
    assert.doesNotMatch(result.stdout + result.stderr, /PRIVATE_MARKER/);
    return result.stdout;
  };
  const start = ['start', branch];
  const finish = ['finish', branch];
  run(['setup'], /dedicated checkout/);
  run(['start', 'main'], /feature branch/);
  run(['start', 'codex/busy'], /dedicated checkout/);
  run(['start', '../outside'], /feature branch/);
  const first = run(start);
  assert.ok(first.includes(previewOrigin(linked)));
  assert.equal(git('-C', linked, 'branch', '--show-current'), branch);
  assert.equal(git('-C', linked, 'rev-parse', 'HEAD'), git('rev-parse', 'origin/main'));
  assert.equal(git('-C', linked, 'status', '--porcelain'), '');
  const envPath = join(linked, '.env');
  assert.equal(statSync(envPath).mode & 0o777, 0o600);
  assert.equal(readFileSync(envPath, 'utf8'), 'PRIVATE_MARKER=local');
  const stamp = join(linked, 'node_modules/.aava-install');
  const runtime = readFileSync(stamp, 'utf8');
  writeFileSync(stamp, 'different-architecture');
  run(['setup'], undefined, linked);
  assert.equal(readFileSync(stamp, 'utf8'), runtime);
  writeFileSync(envPath, 'PRIVATE_MARKER=edited');
  writeFileSync(join(linked, 'draft'), 'do not replace');
  assert.ok(run(start).includes(previewOrigin(linked)));
  assert.equal(readFileSync(envPath, 'utf8'), 'PRIVATE_MARKER=edited');
  assert.equal(readFileSync(join(linked, 'draft'), 'utf8'), 'do not replace');
  const headRefOid = git('-C', linked, 'rev-parse', 'HEAD');
  const merged = { state: 'MERGED', headRefOid, headRefName: branch, baseRefName: 'main', isCrossRepository: false };
  env.FAKE_PR = JSON.stringify([merged]);
  run(finish, /local changes/);
  rmSync(join(linked, 'draft'));
  run(finish, /private files/);
  writeFileSync(envPath, 'PRIVATE_MARKER=local');
  mkdirSync(join(linked, '.vercel'));
  writeFileSync(join(linked, '.vercel', '.env.local'), 'private');
  run(finish, /private files/);
  rmSync(join(linked, '.vercel', '.env.local'));
  for (const mismatch of [
    { state: 'OPEN' }, { state: 'CLOSED', headRefOid: 'older' }, { headRefOid: 'older' },
    { headRefName: 'codex/different' }, { baseRefName: 'staging' }, { isCrossRepository: true },
  ]) {
    env.FAKE_PR = JSON.stringify([{ ...merged, ...mismatch }]);
    run(finish, /closed or merged/);
  }
  env.FAKE_PR = JSON.stringify([merged]);
  run(finish, /different checkout/, linked);
  git('worktree', 'lock', linked);
  run(finish, /locked/);
  git('worktree', 'unlock', linked);
  const server = createServer(socket => socket.end());
  await once(server.listen(previewPort(linked), '127.0.0.1'), 'listening');
  try {
    // A second setup on the same runtime reuses dependencies even during a review.
    run(start);
    run(finish, /in use/);
  } finally {
    server.close();
  }
  env.FAKE_PR = JSON.stringify([{ ...merged, state: 'CLOSED' }]);
  run(finish);
  assert.equal(existsSync(linked), false);
  assert.equal(git('rev-parse', branch), headRefOid);
  run(start);
  git('push', '-q', 'origin', branch);
  env.FAKE_PR = JSON.stringify([merged]);
  run(finish);
  assert.equal(existsSync(linked), false);
  assert.equal(git('branch', '--list', branch), '');
  assert.equal(git('rev-parse', `origin/${branch}`), headRefOid);
  assert.ok(git('ls-remote', '--heads', 'origin', branch).startsWith(headRefOid));
  assert.equal(git('branch', '--show-current'), 'codex/busy');
  assert.equal(readFileSync(join(primary, 'unsaved'), 'utf8'), 'primary');
  assert.equal(readFileSync(join(primary, '.env'), 'utf8'), 'PRIVATE_MARKER=local');
});
