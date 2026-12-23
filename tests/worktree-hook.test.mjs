import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('Codex guard distinguishes the primary checkout from linked PR worktrees', t => {
  const temp = realpathSync(mkdtempSync(join(tmpdir(), 'worktree-guard-')));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const main = join(temp, 'main');
  const linked = join(temp, 'main linked');
  const nested = join(main, '.worktrees', 'nested');
  const git = (...args) => execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...args], { cwd: temp });
  git('init', '-q', main);
  git('-C', main, '-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '-qm', 'fixture', '--allow-empty', '--no-gpg-sign');
  git('-C', main, 'worktree', 'add', '-q', '--detach', linked);
  git('-C', main, 'worktree', 'add', '-q', '--detach', nested);
  for (const dir of [main, linked]) {
    mkdirSync(join(dir, '.codex'));
    mkdirSync(join(dir, 'scripts'));
    mkdirSync(join(dir, 'src'));
    copyFileSync(new URL('../scripts/worktree-owner.mjs', import.meta.url), join(dir, 'scripts/worktree-owner.mjs'));
    copyFileSync(new URL('../.codex/guard-worktree.mjs', import.meta.url), join(dir, '.codex/guard-worktree.mjs'));
  }
  symlinkSync(main, join(linked, 'alias'));
  function claim(dir, thread) {
    const metadata = git('-C', dir, 'rev-parse', '--absolute-git-dir').toString().trim();
    writeFileSync(join(metadata, 'aava-editor'), JSON.stringify({ thread }));
  }
  claim(linked, 'first');
  const config = JSON.parse(readFileSync(new URL('../.codex/hooks.json', import.meta.url), 'utf8'));
  const [group] = config.hooks.PreToolUse;
  function denied(cwd, tool_name, command, workdir) {
    assert.match(tool_name, new RegExp(group.matcher));
    const input = JSON.stringify({ cwd, tool_name, tool_input: { command, workdir } });
    const output = execFileSync('sh', ['-c', group.hooks[0].command], {
      cwd, input, encoding: 'utf8', env: { ...process.env, CODEX_THREAD_ID: 'first' },
    });
    if (!output) return false;
    const { hookSpecificOutput } = JSON.parse(output);
    assert.equal(hookSpecificOutput.hookEventName, 'PreToolUse');
    assert.equal(hookSpecificOutput.permissionDecision, 'deny');
    assert.match(hookSpecificOutput.permissionDecisionReason, /worktree:start/);
    return true;
  }

  assert.ok(denied(join(main, 'src'), 'apply_patch', '*** Add File: test.md'));
  assert.ok(denied(linked, 'apply_patch', '*** Delete File: ' + join(main, 'old.md')));
  assert.ok(denied(linked, 'apply_patch', '*** Update File: ok.md\n*** Move to: ../main/new.md'));
  assert.ok(denied(linked, 'apply_patch', '*** Add File: alias/new/folder/file.md'));
  assert.ok(!denied(main, 'apply_patch', '*** Add File: ' + join(linked, 'new/file.md')));
  assert.ok(!denied(linked, 'apply_patch', '*** Update File: local.md'));

  for (const command of ['git switch feature', 'gh pr checkout 42', 'echo text >> src/page', 'sed -i s/a/b/ src/page', 'touch src/page']) {
    assert.ok(denied(main, 'Bash', command), command);
    assert.ok(!denied(linked, 'Bash', command), command);
  }
  assert.ok(denied(linked, 'Bash', 'git -C ../main checkout branch'));
  assert.ok(denied(linked, 'Bash', 'cp file ../main/src/page'));
  assert.ok(!denied(main, 'Bash', 'touch page', linked));
  assert.ok(!denied(main, 'Bash', 'cd "' + linked + '" && touch page'));
  assert.ok(!denied(main, 'Bash', 'git status && npm run worktree:start -- codex/example'));
  assert.ok(!denied(main, 'Bash', 'npm run check && git worktree list > /dev/null'));
  assert.ok(!denied(main, 'Bash', 'echo "git switch branch"'));
  assert.ok(!denied(main, 'Bash', 'git switch --help'));
  assert.ok(!denied(main, 'Bash', 'tee "' + linked + '/page" > /dev/null'));
  const edit = '*** Add File: ' + join(nested, 'page.md');
  assert.ok(denied(main, 'apply_patch', edit));
  claim(nested, 'first');
  assert.ok(!denied(main, 'apply_patch', edit));
  claim(nested, 'second');
  assert.ok(denied(main, 'apply_patch', edit));
  assert.ok(denied(main, 'Bash', 'git commit -m stale', nested));
  assert.ok(denied(main, 'Bash', 'npm run dev -- stop', nested));
  assert.ok(!denied(main, 'Bash', 'git status -sb', nested));
});
