import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { editor, owns } from '../scripts/worktree-owner.mjs';

const { cwd, tool_name, tool_input, session_id } = JSON.parse(readFileSync(0, 'utf8'));
const command = tool_input.command;
if (typeof command !== 'string') process.exit(0);
const directory = resolve(cwd, tool_input.workdir || '.');
const roots = execFileSync('git', ['worktree', 'list', '--porcelain', '-z'], { cwd, encoding: 'utf8' })
  .split('\0').filter(line => line.startsWith('worktree ')).map(line => line.slice('worktree '.length));
// Git always lists the primary checkout first. Prefer nested worktrees for paths inside them.
const primary = roots[0];
roots.sort((a, b) => b.length - a.length);

const allowed = new Map([[primary, false]]);
function protectedPath(base, path) {
  // Resolve the nearest existing parent for new files and symlinked directories.
  let target = resolve(base, path);
  while (!existsSync(target) && dirname(target) !== target) target = dirname(target);
  target = realpathSync(target);
  const root = roots.find(root => target === root || target.startsWith(root + sep));
  if (!root) return false;
  if (!allowed.has(root)) allowed.set(root, owns(editor(root), process.env.CODEX_THREAD_ID || session_id));
  return !allowed.get(root);
}

function patchBlocked() {
  const targets = command.matchAll(/^\*\*\* (?:(?:Add|Update|Delete) File|Move to): (.+)$/gm);
  return Array.from(targets).some(([, path]) => protectedPath(directory, path));
}

// Only inspect common direct shell operations with literal paths. Never evaluate shell input.
function shellBlocked() {
  let base = directory;
  for (const line of command.split('\n')) {
    const statements = line.match(/(?:'[^']*'|"[^"]*"|[^'";&|])+/g) || [];
    for (const statement of statements) {
      const tokens = statement.match(/'[^']*'|"[^"]*"|>>?|[^\s>]+/g) || [];
      const words = tokens.map(token => token.replace(/^(['"])(.*)\1$/, '$2'));
      const [program, ...args] = words;
      const writes = path => !/^[$~]/.test(path) && protectedPath(base, path);
      for (const [i, token] of tokens.entries()) {
        if (['>', '>>'].includes(token) && words[i + 1] && writes(words[i + 1])) return true;
      }
      if (program === 'cd' && args[0]) base = resolve(base, args[0]);
      if (program === 'git' && !args.includes('--help') && !args.includes('-h')) {
        const dir = args[0] === '-C' ? args[1] : '.';
        const operation = args[0] === '-C' ? args[2] : args[0];
        if (['switch', 'checkout', 'restore', 'add', 'commit', 'reset', 'merge', 'rebase', 'cherry-pick', 'clean'].includes(operation) && writes(dir)) return true;
      }
      if (program === 'npm' && args[0] === 'run' && ['dev', 'build'].includes(args[1]) &&
          base !== primary && writes('.')) return true;
      if (program === 'gh' && args[0] === 'pr' && args[1] === 'checkout' && writes('.')) return true;
      if (['touch', 'tee', 'mkdir', 'rm', 'mv'].includes(program)) {
        if (args.some(arg => !/^(?:-|>|\d+$)/.test(arg) && writes(arg))) return true;
      }
      if (program === 'cp' && args.length > 1 && writes(args.at(-1))) return true;
      if (program === 'sed' && args.some(arg => arg.startsWith('-i')) && writes(args.at(-1))) return true;
    }
    if (line.includes('<<')) break; // A here-document body is data.
  }
  return false;
}

if ((tool_name === 'apply_patch' && patchBlocked()) || (tool_name === 'Bash' && shellBlocked())) {
  console.log(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: 'Use your assigned worktree. Run npm run worktree:start for a new change or worktree:resume for an open PR. Confirm handoff before taking over another window.',
    },
  }));
}
