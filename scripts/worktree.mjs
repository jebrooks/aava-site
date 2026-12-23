import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, rmdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { previewOrigin, previewPort } from './preview-port.mjs';
import { assertStopped, stopPreview } from './stop-preview.mjs';
import { assign, editor, requireOwner, requireSession } from './worktree-owner.mjs';
import { preflight } from './worktree-status.mjs';

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trimEnd();
const here = git(process.cwd(), 'rev-parse', '--show-toplevel');
const worktrees = () => git(here, 'worktree', 'list', '--porcelain', '-z').split('\0\0').filter(Boolean).map(record => {
  const lines = record.split('\0');
  return {
    path: lines[0].slice('worktree '.length),
    ref: lines.find(line => line.startsWith('branch '))?.slice('branch '.length),
    head: lines.find(line => line.startsWith('HEAD '))?.slice('HEAD '.length),
    prunable: lines.some(line => line === 'prunable' || line.startsWith('prunable ')),
    locked: lines.some(line => line === 'locked' || line.startsWith('locked ')),
  };
});

function file(path) {
  const entry = lstatSync(path, { throwIfNoEntry: false });
  if (entry && !entry.isFile()) throw new Error(`Expected a regular file at ${path}.`);
  return entry;
}

async function setup(directory, primary) {
  if (directory === primary) throw new Error('Use worktree:start to create a dedicated checkout.');
  if (!existsSync(join(directory, 'scripts/preview-port.mjs'))) {
    throw new Error(`Update the older branch in ${directory} from main before starting its preview.`);
  }
  const origin = previewOrigin(directory);
  // Native dependencies differ between e.g. Apple Silicon and Intel Node installations.
  const installed = join(directory, 'node_modules/.aava-install');
  const lock = createHash('sha256').update(readFileSync(join(directory, 'package-lock.json'))).digest('hex');
  const runtime = [process.platform, process.arch, process.versions.modules, lock].join('-');
  if (!file(installed) || readFileSync(installed, 'utf8') !== runtime) {
    await assertStopped(previewPort(directory));
    execFileSync('npm', ['ci', '--no-audit', '--no-fund'], { cwd: directory, stdio: 'inherit' });
    mkdirSync(join(directory, 'node_modules'), { recursive: true });
    writeFileSync(installed, runtime);
  }

  const source = join(primary, '.env');
  const target = join(directory, '.env');
  if (!file(target)) {
    if (file(source)) {
      // Neither tracked configuration nor an unignored destination is safe for credentials.
      git(primary, 'check-ignore', '-q', '--', '.env');
      git(directory, 'check-ignore', '-q', '--', '.env');
      writeFileSync(target, readFileSync(source), { flag: 'wx', mode: 0o600 });
      console.log('Initialized an ignored local .env from the primary checkout.');
    } else {
      console.warn('No local .env found. Shopify and email may be unavailable.');
    }
  }
  console.log(`Worktree: ${directory}\nPreview: ${origin}\nRun npm run dev in this directory if the preview is stopped.`);
}

function hasRef(ref) {
  return spawnSync('git', ['show-ref', '--verify', '--quiet', ref], { cwd: here }).status === 0;
}

// Pin the advertised main commit. Concurrent starts never compete to update origin/main.
function freshBase(localRef) {
  const refs = git(here, 'ls-remote', '--heads', 'origin', 'refs/heads/main', localRef)
    .split('\n').map(line => line.split('\t'));
  if (refs.some(([, ref]) => ref === localRef)) {
    throw new Error('Branch already exists on origin. Use worktree:resume for an open PR.');
  }
  const base = refs.find(([, ref]) => ref === 'refs/heads/main')?.[0];
  if (!base) throw new Error('Could not verify main on origin.');
  if (spawnSync('git', ['cat-file', '-e', base + '^{commit}'], { cwd: here }).status !== 0) {
    git(here, 'fetch', '--no-write-fetch-head', '--refmap=', 'origin', base);
  }
  return base;
}

function pullRequest(branch, states) {
  const [pr] = JSON.parse(execFileSync('gh', [
    'pr', 'list', '--repo', 'jebrooks/aava-site', '--state', 'all', '--head', branch, '--limit', '1',
    '--json', 'state,headRefOid,headRefName,baseRefName,isCrossRepository',
  ], { cwd: here, encoding: 'utf8' }));
  if (!states.includes(pr?.state) || pr.isCrossRepository !== false ||
      pr.baseRefName !== 'main' || pr.headRefName !== branch) {
    throw new Error(`Expected a matching ${states.join(' or ').toLowerCase()} PR into main.`);
  }
  return pr;
}

function verifyCheckout(directory, branch, commit) {
  if (git(directory, 'symbolic-ref', 'HEAD') !== `refs/heads/${branch}` ||
      git(directory, 'rev-parse', 'HEAD') !== commit) {
    throw new Error('The PR must match the worktree branch and commit.');
  }
}

function checkFallback(primary, directory) {
  const parent = join(primary, '.worktrees');
  if (lstatSync(parent, { throwIfNoEntry: false })?.isSymbolicLink() ||
      lstatSync(directory, { throwIfNoEntry: false })) {
    throw new Error('Expected an unused path inside the project’s .worktrees directory.');
  }
  if (spawnSync('git', ['check-ignore', '-q', '--', '.worktrees/'], { cwd: primary }).status !== 0) {
    throw new Error('The primary checkout must ignore /.worktrees/ before local setup.');
  }
}

// A native Codex worktree starts detached. Never repurpose a named or dirty checkout.
async function openBranch({ action, branch, current, primary, directory, local, handoff }) {
  const fresh = action === 'start';
  const localRef = `refs/heads/${branch}`;
  const remoteRef = `refs/remotes/origin/${branch}`;
  const exists = hasRef(localRef);
  if (fresh && (current || exists || hasRef(remoteRef))) {
    throw new Error('Branch already exists. Choose a fresh name or use worktree:resume for an open PR.');
  }
  if (current && (current.path === primary || current.locked)) {
    throw new Error('Cannot resume the primary checkout or a locked worktree.');
  }
  if (current && local && current.path !== directory) {
    throw new Error('The PR already has a different worktree. Verify its attachment and use resume without --local.');
  }
  if (!current) {
    if (handoff) throw new Error('No active checkout to hand off.');
    if (local) {
      if (here !== primary) throw new Error('Use --local only from the primary checkout.');
      checkFallback(primary, directory);
    } else if (here === primary || git(here, 'branch', '--show-current') || editor(here) ||
        git(here, 'status', '--porcelain')) {
      throw new Error('Use a clean, detached Codex worktree or explicitly use --local from the primary checkout.');
    }
  }

  const pr = fresh ? null : pullRequest(branch, ['OPEN']);
  const startPoint = fresh ? freshBase(localRef) : remoteRef;
  if (pr) {
    // Fetch this exact live branch. A stale remote-tracking ref alone proves nothing.
    git(here, 'fetch', '--no-write-fetch-head', 'origin', `${localRef}:${remoteRef}`);
    if (git(here, 'rev-parse', remoteRef) !== pr.headRefOid ||
        (exists && git(here, 'rev-parse', localRef) !== pr.headRefOid)) {
      throw new Error('Local and remote branch tips must match the open PR. Inspect divergent history first.');
    }
  }
  if (current) {
    verifyCheckout(current.path, branch, pr.headRefOid);
    requireOwner(current.path, branch, action, handoff);
    return setup(current.path, primary);
  }

  const options = exists ? [] : [fresh ? '--no-track' : '--track'];
  if (local) {
    const target = exists ? [directory, branch] : ['-b', branch, directory, startPoint];
    git(primary, 'worktree', 'add', ...options, ...target);
  } else {
    const head = git(here, 'rev-parse', 'HEAD');
    if (head !== pr?.headRefOid && head !== (fresh ? startPoint : git(here, 'rev-parse', 'refs/remotes/origin/main'))) {
      throw new Error('Start the Codex worktree at the current origin/main or the matching PR head.');
    }
    if (git(here, 'branch', '--show-current') || git(here, 'status', '--porcelain')) {
      throw new Error('The detached worktree changed during setup.');
    }
    const target = exists ? [branch] : ['-c', branch, startPoint];
    git(here, 'switch', '--no-overwrite-ignore', ...options, ...target);
  }
  const checkout = local ? directory : here;
  if (pr) verifyCheckout(checkout, branch, pr.headRefOid);
  assign(checkout, branch);
  return setup(checkout, primary);
}

function checkFiles(directory, primary) {
  // Git permits removal of ignored files. Preserve local settings, exports and any unknown files.
  if (git(directory, 'status', '--porcelain', '--untracked-files=normal')) {
    throw new Error('Preserve local changes before removing this worktree.');
  }
  const ignored = git(directory, 'ls-files', '--others', '--ignored', '--exclude-standard', '-z',
    '--', '.', ':!node_modules', ':!.astro', ':!.vercel/output', ':!dist');
  for (const path of ignored.split('\0').filter(Boolean)) {
    if (path === '.env') {
      const local = join(directory, '.env');
      const source = join(primary, '.env');
      if (file(local) && file(source) && readFileSync(local).equals(readFileSync(source))) continue;
    }
    throw new Error('Preserve private files or changed local settings before removing this worktree.');
  }
}

async function finish({ branch, current, primary, directory, legacy, handoff }) {
  if (!current || current.path === primary || current.path === here) {
    throw new Error('Run finish from a different checkout for an existing linked worktree.');
  }
  if (current.locked) throw new Error('This worktree is locked. Left it unchanged.');
  const managed = current.path !== directory && current.path !== legacy;
  if (managed && !editor(current.path)) throw new Error('Unknown checkout. Left it unchanged.');
  const pr = pullRequest(branch, ['CLOSED', 'MERGED']);
  verifyCheckout(current.path, branch, pr.headRefOid);
  requireOwner(current.path, branch, 'finish', handoff);
  await stopPreview(current.path);
  verifyCheckout(current.path, branch, pr.headRefOid);
  checkFiles(current.path, primary);
  if (managed) {
    throw new Error('Preview stopped. Complete cleanup through Codex worktree controls and verify the local branch.');
  }
  git(here, 'worktree', 'remove', current.path);
  console.log(`Removed ${current.path}.`);
  if (pr.state === 'CLOSED') {
    console.log(`PR closed without merging. Kept local branch ${branch}.`);
    return;
  }
  // A squash merge need not contain the original commit. Require GitHub's MERGED
  // state and recheck the exact local tip before deleting the local branch.
  if (git(here, 'rev-parse', `refs/heads/${branch}`) !== pr.headRefOid) {
    throw new Error(`Local branch ${branch} changed during cleanup. Kept it.`);
  }
  git(here, 'branch', '-D', '--', branch);
  console.log(`Deleted merged local branch ${branch}.`);
}

// Lock only the requested branch or detached checkout. Other windows can set up in parallel.
async function exclusive(path, run) {
  try {
    mkdirSync(path);
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error(`Worktree operation already in progress. Check ${path}.`);
    throw error;
  }
  try {
    return await run();
  } finally {
    rmdirSync(path);
  }
}

async function main([action, input, ...extra]) {
  const common = git(here, 'rev-parse', '--path-format=absolute', '--git-common-dir');
  if (action === 'status' && !input) return preflight(worktrees(), common);
  requireSession();
  const local = extra.length === 1 && extra[0] === '--local' && ['start', 'resume'].includes(action);
  const handoff = extra.length === 2 && extra[0] === '--handoff' && ['resume', 'finish'].includes(action)
    ? extra[1] : undefined;
  const inPlace = ['setup', 'handoff'].includes(action);
  const branch = inPlace ? git(here, 'branch', '--show-current') : input;
  if ((!inPlace && !['start', 'resume', 'finish'].includes(action)) || (inPlace && input) ||
      !branch || (extra.length && !local && !handoff) || branch === 'main' ||
      !/^[a-zA-Z0-9][a-zA-Z0-9._/-]*$/.test(branch)) {
    throw new Error('Use worktree:start, worktree:resume or worktree:finish with a feature branch such as codex/short-name.');
  }
  git(here, 'check-ref-format', '--branch', branch);
  // Inspect before creating a lock or checkout. Refresh the snapshot under the branch lock.
  if (action === 'start') await preflight(worktrees(), common, here);
  const id = createHash('sha256').update(branch).digest('hex');
  return exclusive(join(common, 'aava-' + id + '.lock'), async () => {
    const trees = worktrees();
    const primary = trees[0].path;
    const current = trees.find(tree => tree.ref === `refs/heads/${branch}`);
    if (inPlace) {
      if (here === primary || current?.path !== here || current.locked) throw new Error('Use your own unlocked linked worktree.');
      requireOwner(here, branch, action);
      if (action === 'handoff') return assign(here, branch, true);
      return setup(here, primary);
    }
    const name = (branch.startsWith('codex/') ? branch.slice('codex/'.length) : '+' + branch).replaceAll('/', '+');
    const directory = join(primary, '.worktrees', name);
    const context = { action, branch, current, primary, directory, local, handoff };
    if (action === 'finish') return finish({ ...context, legacy: join(primary + '-worktrees', name) });
    if (!current && !local && here !== primary) {
      if (trees.find(tree => tree.path === here)?.locked) throw new Error('This worktree is locked.');
      return exclusive(join(git(here, 'rev-parse', '--absolute-git-dir'), 'aava-start.lock'), () => openBranch(context));
    }
    return openBranch(context);
  });
}

main(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
