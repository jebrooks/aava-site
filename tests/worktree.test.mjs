import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { previewOrigin, previewPort } from '../scripts/preview-port.mjs';

const script = fileURLToPath(new URL('../scripts/worktree.mjs', import.meta.url));

function fixture(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'aava lifecycle-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const primary = join(root, 'primary');
  const env = {
    ...process.env, PATH: root + ':' + process.env.PATH, npm_config_offline: 'true',
    GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
    CODEX_THREAD_ID: 'thread-a', FAKE_PR: '[]',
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
  writeFileSync(join(primary, '.gitignore'), '/.worktrees/\n.env\nnode_modules/\n.vercel/\n.astro/\n');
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
    return failure ? result.stderr : result.stdout;
  };
  return { primary, git, env, run };
}

test('status reports dirty, locked and missing worktrees without claiming, allocating or pruning', t => {
  const { primary, git, env, run } = fixture(t);
  for (const key of ['CODEX_THREAD_ID', 'AAVA_WORKTREE_OWNER', 'TERM_SESSION_ID']) delete env[key];
  const draft = join(primary, '.worktrees', 'draft');
  const missing = join(primary, '.worktrees', 'gone');
  git('worktree', 'add', '-q', '-b', 'codex/draft', draft, 'origin/main');
  git('worktree', 'add', '-q', '-b', 'codex/gone', missing, 'origin/main');
  const metadata = git('-C', draft, 'rev-parse', '--absolute-git-dir');
  writeFileSync(join(draft, 'PRIVATE_MARKER-notes'), 'PRIVATE_MARKER=unfinished');
  git('worktree', 'lock', '--reason', 'PRIVATE_MARKER-editor', draft);
  renameSync(missing, join(primary, '..', 'moved'));
  const before = git('worktree', 'list', '--porcelain');

  const report = run(['status']);
  assert.match(report, /worktree preflight/i);
  assert.match(report, /codex\/draft/);
  assert.match(report, /dirty|local changes|uncommitted|untracked/i);
  assert.match(report, /locked/i);
  assert.match(report, /codex\/gone/);
  assert.match(report, /missing|prunable/i);
  assert.equal(git('worktree', 'list', '--porcelain'), before);
  assert.equal(existsSync(join(metadata, 'aava-preview-port')), false);
  assert.equal(existsSync(join(metadata, 'aava-editor')), false);
  assert.equal(existsSync(join(draft, 'node_modules')), false);
  assert.equal(readFileSync(join(draft, 'PRIVATE_MARKER-notes'), 'utf8'), 'PRIVATE_MARKER=unfinished');
});

test('start reports a merged PR and stale preview before setup and preserves the old checkout', t => {
  const { primary, git, env, run } = fixture(t);
  const branch = 'codex/previous';
  const previous = join(primary, '.worktrees', 'previous');
  run(['start', branch, '--local']);
  const port = previewPort(previous);
  const metadata = git('-C', previous, 'rev-parse', '--absolute-git-dir');
  const owner = JSON.stringify({ branch, thread: 'PRIVATE_MARKER-thread', code: 'af8ebadca11e' });
  writeFileSync(join(metadata, 'aava-editor'), owner);
  const lock = JSON.stringify({ pid: 2147483647, port, url: previewOrigin(previous), background: true });
  mkdirSync(join(previous, '.astro'));
  writeFileSync(join(previous, '.astro/dev.json'), lock);
  const headRefOid = git('rev-parse', branch);
  env.FAKE_PR = JSON.stringify([{
    number: 42, state: 'MERGED', headRefName: branch, headRefOid, baseRefName: 'main', isCrossRepository: false,
  }]);

  const report = run(['start', 'codex/next', '--local']);
  assert.match(report, /worktree preflight/i);
  assert.match(report, /codex\/previous/);
  assert.match(report, /merged/i);
  assert.match(report, /stale|dead pid|no listener|not running/i);
  assert.ok(report.indexOf('codex/previous') < report.lastIndexOf('Worktree:'));
  assert.doesNotMatch(report, /af8ebadca11e/);
  assert.equal(git('-C', join(primary, '.worktrees', 'next'), 'branch', '--show-current'), 'codex/next');
  assert.equal(git('rev-parse', branch), headRefOid);
  assert.equal(readFileSync(join(metadata, 'aava-editor'), 'utf8'), owner);
  assert.equal(readFileSync(join(previous, '.astro/dev.json'), 'utf8'), lock);
  assert.equal(readFileSync(join(metadata, 'aava-preview-port'), 'utf8').trim(), String(port));
});

test('startup blocks a stale target before creating a branch and leaves the lock intact', t => {
  const { primary, git, run } = fixture(t);
  const target = join(primary, '.worktrees', 'target');
  git('worktree', 'add', '-q', '--detach', target, 'origin/main');
  const lock = join(target, '.astro/dev.json');
  mkdirSync(join(target, '.astro'));
  writeFileSync(lock, '{PRIVATE_MARKER');
  run(['start', 'codex/example'], /target worktree warnings/, target);
  assert.equal(git('branch', '--list', 'codex/example'), '');
  assert.equal(readFileSync(lock, 'utf8'), '{PRIVATE_MARKER');
});

test('a stuck shared port lock prevents a half-created worktree', t => {
  const { primary, git, run } = fixture(t);
  const lock = join(primary, '.git', 'aava-preview-ports.lock');
  mkdirSync(lock);
  assert.match(run(['status']), /operation lock aava-preview-ports\.lock/);
  run(['start', 'codex/blocked', '--local'], /shared preview lock/);
  assert.equal(existsSync(lock), true);
  assert.equal(git('branch', '--list', 'codex/blocked'), '');
  assert.equal(existsSync(join(primary, '.worktrees', 'blocked')), false);
});

test('local fallback is explicit and start refuses registered, local and remote branches', t => {
  const { primary, git, run } = fixture(t);
  run(['setup'], /dedicated|primary|linked|worktree/i);
  run(['start', 'main', '--local'], /feature branch|main/i);
  run(['start', '../outside', '--local'], /feature branch|invalid/i);
  run(['start', 'codex/new'], /--local|detached|worktree/i);
  assert.equal(git('branch', '--list', 'codex/new'), '');
  git('branch', 'codex/local-only');
  git('push', '-q', 'origin', 'HEAD:refs/heads/codex/remote-only');
  git('update-ref', '-d', 'refs/remotes/origin/codex/remote-only');
  for (const branch of ['codex/busy', 'codex/local-only', 'codex/remote-only']) {
    run(['start', branch, '--local'], /exist|active|resume|already|checked out|primary/i);
  }
  assert.equal(git('branch', '--list', 'codex/remote-only'), '');
  assert.equal(git('worktree', 'list', '--porcelain').split('\n').filter(line => line.startsWith('worktree ')).length, 1);
  assert.equal(existsSync(join(primary, '.env')), true);
  assert.equal(git('status', '--porcelain'), '?? unsaved');
});

test('the fallback requires an ignored directory inside the primary workspace', t => {
  const { primary, git, run } = fixture(t);
  const start = ['start', 'codex/example', '--local'];
  const ignore = join(primary, '.gitignore');
  const original = readFileSync(ignore);
  writeFileSync(ignore, '.env\n');
  run(start, /must ignore/);
  writeFileSync(ignore, original);
  symlinkSync(join(primary, '..'), join(primary, '.worktrees'));
  run(start, /unused path/);
  assert.equal(git('branch', '--list', 'codex/example'), '');
  assert.equal(existsSync(join(primary, '..', 'example')), false);
});

test('handoff transfers a checkout once and preserves its port, edits and private settings', t => {
  const { primary, git, env, run } = fixture(t);
  const branch = 'codex/project';
  const linked = join(primary, '.worktrees', 'project');
  const start = ['start', branch, '--local'];
  const resume = ['resume', branch];
  const first = run(start);
  const origin = previewOrigin(linked);
  assert.ok(first.includes(origin));
  assert.equal(git('status', '--porcelain'), '?? unsaved');
  assert.equal(git('-C', linked, 'branch', '--show-current'), branch);
  const headRefOid = git('-C', linked, 'rev-parse', 'HEAD');
  assert.equal(headRefOid, git('rev-parse', 'origin/main'));
  assert.equal(git('-C', linked, 'status', '--porcelain'), '');
  git('push', '-q', 'origin', branch);
  env.FAKE_PR = JSON.stringify([{ state: 'OPEN', headRefOid, headRefName: branch, baseRefName: 'main', isCrossRepository: false }]);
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
  run(start, /exist|active|resume|already|checked out/i);
  assert.ok(run(resume).includes(origin));

  env.CODEX_THREAD_ID = 'thread-b';
  run(['setup'], /owner|window|thread|handoff|resume/i, linked);
  run(['handoff'], /handoff/, linked);
  run([...resume, '--handoff', 'unclaimed'], /handoff/);
  const refusal = run(resume, /worktree:handoff/);
  assert.doesNotMatch(refusal, /--handoff [a-f0-9]{12}\b/);
  env.CODEX_THREAD_ID = 'thread-a';
  const issue = () => run(['handoff'], undefined, linked).match(/--handoff ([a-f0-9]{12})\b/)[1];
  const expired = issue();
  const key = issue();
  env.CODEX_THREAD_ID = 'thread-b';
  run([...resume, '--handoff', expired], /handoff/);
  assert.ok(run([...resume, '--handoff', key]).includes(origin));
  run(['setup'], undefined, linked);
  env.CODEX_THREAD_ID = 'thread-a';
  run([...resume, '--handoff', key], /handoff|stale|invalid/i);
  run(['setup'], /owner|window|thread|handoff|resume/i, linked);
  assert.equal(previewOrigin(linked), origin);
  assert.equal(readFileSync(envPath, 'utf8'), 'PRIVATE_MARKER=edited');
  assert.equal(readFileSync(join(linked, 'draft'), 'utf8'), 'do not replace');
  assert.equal(git('-C', linked, 'rev-parse', 'HEAD'), headRefOid);
});

test('retire a preview safely and only restore a matching open PR', async t => {
  const { primary, git, env, run } = fixture(t);
  const branch = 'codex/project';
  const linked = join(primary, '.worktrees', 'project');
  const start = ['start', branch, '--local'];
  const resume = ['resume', branch, '--local'];
  const finish = ['finish', branch];
  run(start);
  git('push', '-q', 'origin', branch);
  const envPath = join(linked, '.env');
  writeFileSync(envPath, 'PRIVATE_MARKER=edited');
  writeFileSync(join(linked, 'draft'), 'do not replace');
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
    run(finish, /closed or merged|match|commit|head/i);
  }
  env.FAKE_PR = JSON.stringify([merged]);
  run(finish, /different checkout|another checkout|current worktree/i, linked);
  git('worktree', 'lock', linked);
  run(finish, /locked/);
  git('worktree', 'unlock', linked);
  const server = createServer(socket => socket.end());
  await once(server.listen(previewPort(linked), '127.0.0.1'), 'listening');
  try {
    // A second setup on the same runtime reuses dependencies even during a review.
    run(['setup'], undefined, linked);
    run(finish, /in use/);
  } finally {
    server.close();
  }
  env.FAKE_PR = JSON.stringify([{ ...merged, state: 'CLOSED' }]);
  run(finish);
  assert.equal(existsSync(linked), false);
  assert.equal(git('rev-parse', branch), headRefOid);
  run(start, /exist|already|resume/i);
  for (const mismatch of [
    { state: 'CLOSED' }, { state: 'MERGED' }, { headRefOid: '0'.repeat(40) },
    { headRefName: 'codex/different' }, { baseRefName: 'staging' }, { isCrossRepository: true },
  ]) {
    env.FAKE_PR = JSON.stringify([{ ...merged, state: 'OPEN', ...mismatch }]);
    run(resume, /open|match|commit|head|PR/i);
    assert.equal(existsSync(linked), false);
  }
  env.FAKE_PR = JSON.stringify([{ ...merged, state: 'OPEN' }]);
  // The local tracking ref survives a deletion made directly in the fake remote.
  git('--git-dir', join(primary, '..', 'origin'), 'update-ref', '-d', 'refs/heads/' + branch);
  run(resume, /remote ref|fetch/);
  assert.equal(existsSync(linked), false);
  git('push', '-q', 'origin', branch);
  run(resume);
  assert.equal(git('-C', linked, 'rev-parse', 'HEAD'), headRefOid);
  env.CODEX_THREAD_ID = 'thread-b';
  env.FAKE_PR = JSON.stringify([merged]);
  run(finish, /owner|window|thread|handoff|resume/i);
  assert.ok(existsSync(linked));
  env.CODEX_THREAD_ID = 'thread-a';
  run(finish);
  assert.equal(existsSync(linked), false);
  assert.equal(git('branch', '--list', branch), '');
  assert.equal(git('rev-parse', `origin/${branch}`), headRefOid);
  assert.ok(git('ls-remote', '--heads', 'origin', branch).startsWith(headRefOid));
  assert.equal(git('branch', '--show-current'), 'codex/busy');
  assert.equal(readFileSync(join(primary, 'unsaved'), 'utf8'), 'primary');
  assert.equal(readFileSync(join(primary, '.env'), 'utf8'), 'PRIVATE_MARKER=local');
});
