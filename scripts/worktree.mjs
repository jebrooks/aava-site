import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { previewOrigin, previewPort } from './preview-port.mjs';
import { assertStopped, stopPreview } from './stop-preview.mjs';

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trimEnd();
const here = git(process.cwd(), 'rev-parse', '--show-toplevel');
const trees = git(here, 'worktree', 'list', '--porcelain', '-z').split('\0\0').filter(Boolean).map(record => {
  const lines = record.split('\0');
  return {
    path: lines[0].slice('worktree '.length),
    ref: lines.find(line => line.startsWith('branch '))?.slice('branch '.length),
    locked: lines.some(line => line === 'locked' || line.startsWith('locked ')),
  };
});
const primary = trees[0].path;

function file(path) {
  const entry = lstatSync(path, { throwIfNoEntry: false });
  if (entry && !entry.isFile()) throw new Error(`Expected a regular file at ${path}.`);
  return entry;
}

async function setup(directory) {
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

function start(branch, current, directory) {
  if (current) {
    console.log(`Reusing ${branch} without changing its files or branch history.`);
    return setup(current.path);
  }

  git(here, 'fetch', 'origin');
  const args = ['worktree', 'add'];
  if (hasRef(`refs/heads/${branch}`)) {
    args.push(directory, branch);
  } else if (hasRef(`refs/remotes/origin/${branch}`)) {
    args.push('--track', '-b', branch, directory, `origin/${branch}`);
  } else {
    args.push('--no-track', '-b', branch, directory, 'origin/main');
  }
  git(here, ...args);
  return setup(directory);
}

function checkFiles(directory) {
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

async function finish(branch, current, directory) {
  if (!current || current.path !== directory || directory === primary || directory === here) {
    throw new Error('Run finish from a different checkout for a branch created by worktree:start.');
  }
  if (current.locked) throw new Error('This worktree is locked. Left it unchanged.');
  const [pr] = JSON.parse(execFileSync('gh', [
    'pr', 'list', '--repo', 'jebrooks/aava-site', '--state', 'all', '--head', branch, '--limit', '1',
    '--json', 'state,headRefOid,headRefName,baseRefName,isCrossRepository',
  ], { cwd: directory, encoding: 'utf8' }));
  if (!['CLOSED', 'MERGED'].includes(pr?.state) || pr.isCrossRepository !== false ||
      pr.baseRefName !== 'main' || pr.headRefName !== branch) {
    throw new Error('Expected a closed or merged PR from this branch into main.');
  }
  function verifyCheckout() {
    if (git(directory, 'symbolic-ref', 'HEAD') !== `refs/heads/${branch}` ||
        git(directory, 'rev-parse', 'HEAD') !== pr.headRefOid) {
      throw new Error('Expected the closed or merged PR to match the worktree branch and commit.');
    }
  }
  verifyCheckout();
  await stopPreview(directory);
  verifyCheckout();
  checkFiles(directory);
  git(here, 'worktree', 'remove', directory);
  console.log(`Removed ${directory}.`);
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

async function main([action, branch, ...extra]) {
  if (action === 'setup' && !branch) return setup(here);
  if (!['start', 'finish'].includes(action) || !branch || extra.length || branch === 'main' ||
      !/^[a-zA-Z0-9][a-zA-Z0-9._/-]*$/.test(branch)) {
    throw new Error('Use worktree:start or worktree:finish with a feature branch such as codex/short-name.');
  }
  git(here, 'check-ref-format', '--branch', branch);
  const current = trees.find(tree => tree.ref === `refs/heads/${branch}`);
  const name = branch.startsWith('codex/') ? branch.slice('codex/'.length) : '+' + branch;
  const directory = join(primary + '-worktrees', name.replaceAll('/', '+'));
  if (action === 'start') return start(branch, current, directory);
  await finish(branch, current, directory);
}

main(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
