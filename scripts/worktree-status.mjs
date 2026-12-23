import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, sep } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { editor, owns } from './worktree-owner.mjs';
import { PRIMARY_PORT, previewId, savedPort } from './preview-port.mjs';

const read = (program, args, cwd) => execFileSync(program, args, {
  cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 4000,
});

// Read process names, working directories and listening sockets only. Command lines
// and environment variables can contain credentials.
function lsof(...args) {
  const result = spawnSync('lsof', ['-nP', ...args, '-Fpcn'], { encoding: 'utf8', timeout: 3000 });
  if (result.status !== 0 && !(result.status === 1 && !result.stderr)) return null;
  const entries = [];
  let pid;
  for (const line of result.stdout.split('\n')) {
    if (line.startsWith('p')) pid = Number(line.slice(1));
    if (line.startsWith('n')) entries.push({ pid, name: line.slice(1) });
  }
  return entries;
}

function processes() {
  const directories = lsof('-a', '-c', 'node', '-d', 'cwd');
  const sockets = lsof('-iTCP', '-sTCP:LISTEN');
  if (!directories?.length || !sockets) return null;
  const nodes = new Map(directories.filter(row => row.pid !== process.pid && row.pid !== process.ppid)
    .map(row => [row.pid, row.name.replace(/ \(deleted\)$/, '')]));
  const listeners = sockets.map(({ pid, name }) => ({
    pid, cwd: nodes.get(pid), port: Number(name.split(':').at(-1)),
    local: /^(127\.0\.0\.1|\*|\[::\]):/.test(name),
  }));
  return { nodes, listeners };
}

function recentPRs(trees) {
  if (!trees.slice(1).some(tree => tree.ref)) return [];
  try {
    const rows = JSON.parse(read('gh', ['pr', 'list', '--repo', 'jebrooks/aava-site',
      '--base', 'main', '--state', 'all', '--limit', '100',
      '--json', 'number,state,headRefName,headRefOid,isCrossRepository']));
    return rows.filter(pr => !pr.isCrossRepository);
  } catch {
    console.log('  Review: GitHub status unavailable. Continuing with local checks.');
    return [];
  }
}

function gitState(tree, primary, prs, info, warn) {
  if (tree.locked) info.push('locked');
  if (tree.prunable) warn('prunable Git registration');
  if (!existsSync(join(tree.path, '.git'))) {
    warn('missing checkout or Git metadata');
    return null;
  }
  try {
    const status = read('git', ['--no-optional-locks', 'status', '--porcelain', '--untracked-files=normal'], tree.path);
    info.push(status ? 'dirty (preserve local changes)' : 'clean');
    if (primary) return PRIMARY_PORT;
    const gitDir = read('git', ['rev-parse', '--absolute-git-dir'], tree.path).trimEnd();
    if (existsSync(join(gitDir, 'aava-start.lock'))) warn('start lock present');
    if (existsSync(join(gitDir, 'index.lock'))) warn('Git index lock present');
    if (existsSync(join(gitDir, 'aava-editor.tmp'))) warn('incomplete editor update');
    if (existsSync(join(gitDir, 'aava-preview-port.tmp'))) warn('incomplete port assignment');
    const record = editor(tree.path);
    if (record) {
      info.push(owns(record) ? 'this editor' : 'another editor');
      if (tree.ref !== 'refs/heads/' + record.branch) warn('editor branch mismatch');
      if (!existsSync(join(tree.path, 'node_modules/.aava-install'))) warn('setup may be incomplete');
    } else if (tree.ref) info.push('no editor record');
    const pr = prs.find(row => 'refs/heads/' + row.headRefName === tree.ref);
    if (pr) {
      info.push(`PR #${pr.number} ${pr.state}`);
      if (pr.headRefOid !== tree.head) warn('PR head differs from local HEAD');
      else if (['CLOSED', 'MERGED'].includes(pr.state)) warn('review cleanup with worktree:finish');
    }
    // previewPort() would allocate a port even in a dormant worktree.
    return savedPort(gitDir);
  } catch {
    warn('cannot read checkout, editor or port metadata');
    return null;
  }
}

async function previewState(tree, primary, port, snapshot, info, warn) {
  let lock;
  const file = join(tree.path, '.astro/dev.json');
  if (existsSync(file)) {
    try {
      lock = JSON.parse(readFileSync(file, 'utf8'));
      if (!Number.isSafeInteger(lock?.pid) || lock.pid <= 1 || !port ||
          lock.port !== port || lock.url !== `http://127.0.0.1:${port}`) {
        warn('Astro metadata does not match the assigned port');
        lock = undefined;
      }
    } catch {
      warn('unreadable Astro metadata');
    }
  }
  info.push(port === null ? 'reservation unknown' : port ? `port ${port}` : 'no reserved port');
  if (!snapshot) return;
  const { nodes, listeners } = snapshot;
  const other = [...nodes].filter(([pid, cwd]) =>
    cwd === tree.path && !listeners.some(row => row.pid === pid));
  if (other.length) info.push('other Node PIDs without TCP listeners ' + other.map(([pid]) => pid).join(', '));
  for (const row of listeners) {
    if (row.cwd === tree.path && row.port !== port) warn(`Node PID ${row.pid} listening on unexpected port ${row.port}`);
  }
  if (!port) return;
  const live = listeners.filter(row => row.local && row.port === port);
  if (!live.length) {
    if (lock) warn(`stale Astro PID ${lock.pid} (no listener)`);
    else info.push('stopped');
    return;
  }
  const match = live.find(row => row.cwd === tree.path && row.pid === lock?.pid);
  if (!match || live.some(row => row.pid !== match.pid)) {
    warn(`unverified listener PID ${live.map(row => row.pid).join(', ')} (check Astro PID and directory)`);
    return;
  }
  info.push(`Node PID ${match.pid} listening`);
  try {
    const response = await fetch(`http://127.0.0.1:${port}/robots.txt`, {
      method: 'HEAD', redirect: 'error', signal: AbortSignal.timeout(2500),
    });
    const id = response.headers.get('X-AAVA-Preview');
    // Older primary checkouts predate the worktree header.
    if ((!primary || id) && id !== previewId(tree.path)) warn('preview identity mismatch');
    else if (response.status >= 500) warn(`preview returned HTTP ${response.status}`);
    else info.push('responsive');
  } catch {
    warn('preview did not respond to the local health check');
  }
}

export async function preflight(trees, common, target) {
  console.log('Worktree preflight (read-only)');
  const primary = trees[0].path;
  const snapshot = processes();
  if (!snapshot) console.log('  Review: Node and listener inspection unavailable. Check lsof and process permissions.');
  const prs = recentPRs(trees);
  const reserved = new Map();
  const reports = await Promise.all(trees.map(async tree => {
    const info = [tree.ref?.slice('refs/heads/'.length) || 'detached', tree.path];
    if (tree.path === primary) info.push('primary');
    const warnings = [];
    const warn = message => warnings.push(message);
    const port = gitState(tree, tree.path === primary, prs, info, warn);
    if (port) {
      const other = reserved.get(port);
      if (other) {
        warn(`port also assigned to ${other.path}`);
        other.warn(`port also assigned to ${tree.path}`);
      }
      reserved.set(port, { path: tree.path, warn });
    }
    await previewState(tree, tree.path === primary, port, snapshot, info, warn);
    if (tree.path === target && tree.path !== primary && snapshot?.listeners.some(row => row.cwd === target)) {
      warn('a Node server is already running in this target checkout');
    }
    return { tree, info, warnings };
  }));
  for (const { info, warnings } of reports) {
    console.log('  ' + info.join(' | '));
    for (const message of warnings) console.log('    Review: ' + message);
  }
  for (const { cwd, pid, port } of snapshot?.listeners ?? []) {
    if (!cwd || trees.some(tree => tree.path === cwd)) continue;
    if (cwd.startsWith(join(primary, '.worktrees') + sep) || cwd.startsWith(primary + '-worktrees' + sep)) {
      console.log(`  Review: Node PID ${pid} listening on ${port} in unregistered checkout ${cwd}`);
    }
  }
  for (const name of readdirSync(common)) {
    if (/^aava-(?:preview-ports|[a-f0-9]{64})\.lock$/.test(name)) {
      console.log(`  Review: operation lock ${name}. Check for a running command before recovery.`);
    }
  }
  // Let a concurrent allocation finish. A stuck shared lock would otherwise leave
  // a new branch half set up when the port allocator times out.
  if (target) {
    const lock = join(common, 'aava-preview-ports.lock');
    const deadline = Date.now() + 5000;
    while (existsSync(lock)) {
      if (Date.now() >= deadline) throw new Error(`Check the shared preview lock before starting: ${lock}`);
      await delay(50);
    }
  }
  if (reports.some(({ tree, warnings }) => tree.path === target && tree.path !== primary && warnings.length)) {
    throw new Error('Inspect the target worktree warnings before starting a branch here.');
  }
}
