import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

function ownerFile(directory) {
  const gitDir = execFileSync('git', ['rev-parse', '--absolute-git-dir'], { cwd: directory, encoding: 'utf8' });
  return join(gitDir.trimEnd(), 'aava-editor');
}

export function editor(directory) {
  try {
    return JSON.parse(readFileSync(ownerFile(directory), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

const thread = process.env.CODEX_THREAD_ID || process.env.AAVA_WORKTREE_OWNER || process.env.TERM_SESSION_ID;

export function owns(record, session = thread) {
  return Boolean(session && record?.thread === session);
}

export function requireSession() {
  if (!thread) throw new Error('Outside Codex, set a distinct AAVA_WORKTREE_OWNER for this shell.');
}

// Only the current editor can issue a code. Reissuing or accepting it invalidates the old one.
export function assign(directory, branch, offer = false) {
  const path = ownerFile(directory);
  const record = { branch, thread, code: offer ? randomBytes(6).toString('hex') : undefined };
  writeFileSync(path + '.tmp', JSON.stringify(record), { mode: 0o600, flag: 'wx' });
  renameSync(path + '.tmp', path);
  if (offer) console.log(`Transfer with npm run worktree:resume -- ${branch} --handoff ${record.code}`);
}

export function requireOwner(directory, branch, action, handoff) {
  const record = editor(directory);
  if (record && record.branch !== branch) throw new Error('Checkout branch changed since setup. Inspect it before continuing.');
  if (owns(record) && !handoff) return;
  const code = record ? record.code : 'unclaimed';
  if (handoff && handoff === code) {
    assign(directory, branch);
    return;
  }
  const operation = action === 'finish' ? 'finish' : 'resume';
  if (record) throw new Error(`Existing editor at ${directory}. Get a fresh code from that window with npm run worktree:handoff, then use worktree:${operation} with --handoff CODE.`);
  throw new Error(`Unclaimed checkout at ${directory}. Confirm no other editor is active, then run npm run worktree:${operation} -- ${branch} --handoff unclaimed.`);
}
