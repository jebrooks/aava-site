import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { previewOrigin } from '../scripts/preview-port.mjs';

const script = fileURLToPath(new URL('../scripts/worktree.mjs', import.meta.url));
const exec = promisify(execFile);

function fixture(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'native worktrees-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const primary = join(root, 'primary');
  const env = {
    ...process.env, PATH: root + ':' + process.env.PATH, npm_config_offline: 'true',
    GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', FAKE_PR: '[]',
  };
  writeFileSync(join(root, 'gh'), '#!/bin/sh\nprintf "%s" "$FAKE_PR"\n', { mode: 0o700 });
  mkdirSync(primary);
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.org', ...args],
    { cwd: primary, env, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('init', '-q', '--bare', join(root, 'origin'));
  git('remote', 'add', 'origin', join(root, 'origin'));
  mkdirSync(join(primary, 'scripts'));
  writeFileSync(join(primary, 'scripts/preview-port.mjs'), '// fixture');
  writeFileSync(join(primary, '.gitignore'), 'node_modules/\n.env\n/.worktrees/\n');
  writeFileSync(join(primary, 'package.json'), '{"name":"fixture","version":"1.0.0"}');
  writeFileSync(join(primary, 'package-lock.json'), '{"lockfileVersion":3,"packages":{"":{}}}');
  git('add', '.');
  git('commit', '-qm', 'fixture');
  git('push', '-q', 'origin', 'main');

  function window(name) {
    const cwd = join(root, name);
    const id = randomUUID();
    git('worktree', 'add', '-q', '--detach', cwd, 'main');
    return {
      cwd, branch: () => git('-C', cwd, 'branch', '--show-current'),
      run: (...args) => exec(process.execPath, [script, ...args], { cwd, env: { ...env, CODEX_THREAD_ID: id } }),
    };
  }
  return { git, window, env };
}

test('native start refuses unsafe bases and existing branches, resume checks out an open PR in place', async t => {
  const { git, window, env } = fixture(t);
  const draft = window('draft');
  const path = join(draft.cwd, 'draft.txt');
  writeFileSync(path, 'unsaved');
  await assert.rejects(draft.run('start', 'codex/dirty'));
  assert.equal(readFileSync(path, 'utf8'), 'unsaved');
  git('-C', draft.cwd, 'add', 'draft.txt');
  git('-C', draft.cwd, 'commit', '-qm', 'PR change');
  await assert.rejects(draft.run('start', 'codex/wrong-base'));
  assert.equal(draft.branch(), '');
  assert.equal(git('branch', '--list', 'codex/*'), '');

  const headRefName = 'codex/remote';
  const headRefOid = git('-C', draft.cwd, 'rev-parse', 'HEAD');
  git('push', '-q', 'origin', headRefOid + ':refs/heads/' + headRefName);
  git('branch', 'codex/local');
  const next = window('next');
  await assert.rejects(next.run('start', 'codex/local'));
  await assert.rejects(next.run('start', headRefName));
  assert.equal(next.branch(), '');
  env.FAKE_PR = JSON.stringify([{ state: 'OPEN', headRefName, headRefOid, baseRefName: 'main', isCrossRepository: false }]);
  await next.run('resume', headRefName);
  assert.equal(next.branch(), headRefName);
  assert.equal(git('-C', next.cwd, 'rev-parse', 'HEAD'), headRefOid);
  await assert.rejects(next.run('start', 'codex/unrelated'));
  assert.equal(next.branch(), headRefName);
});

test('two Codex windows can start different branches concurrently but only one can claim a name', async t => {
  const { git, window } = fixture(t);
  // Both windows see an outdated tracking ref. The actual remote main is newer.
  const stale = git('rev-parse', 'origin/main');
  git('commit', '-qm', 'advance main', '--allow-empty');
  git('push', '-q', 'origin', 'main');
  git('update-ref', 'refs/remotes/origin/main', stale);
  const windows = [window('first'), window('second')];
  const branches = ['codex/homepage', 'codex/booking'];
  const results = await Promise.allSettled(windows.map((w, i) => w.run('start', branches[i])));
  for (const [i, result] of results.entries()) {
    assert.equal(result.status, 'fulfilled', result.reason?.message);
    assert.equal(windows[i].branch(), branches[i]);
    assert.equal(git('rev-parse', branches[i]), git('rev-parse', 'main'));
    assert.ok(result.value.stdout.includes(previewOrigin(windows[i].cwd)));
  }
  assert.notEqual(previewOrigin(windows[0].cwd), previewOrigin(windows[1].cwd));

  const race = [window('third'), window('fourth')];
  const attempts = await Promise.allSettled(race.map(w => w.run('start', 'codex/cart')));
  assert.deepEqual(attempts.map(r => r.status).sort(), ['fulfilled', 'rejected']);
  const winner = attempts.findIndex(r => r.status === 'fulfilled');
  assert.equal(race[winner].branch(), 'codex/cart');
  assert.equal(race[1 - winner].branch(), '');
  assert.equal(existsSync(join(race[1 - winner].cwd, 'node_modules/.aava-install')), false);
  assert.equal(git('branch', '--show-current'), 'main');
  assert.equal(git('worktree', 'list', '--porcelain').match(/^worktree /gm).length, 5);
});
