// Guards against committing node_modules (or any symbolic link) by mistake:
// a linked worktree symlinks node_modules, and the ignore pattern
// `node_modules/` does not match a symlink.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const staged = execFileSync('git', ['ls-files', '-s'], { encoding: 'utf8' })
  .split('\n')
  .filter(Boolean)
  .map((line) => {
    const [meta, path] = line.split('\t');
    return { mode: meta.split(' ')[0], path };
  });

test('node_modules is not tracked', () => {
  const found = staged.filter(({ path }) => /(^|\/)node_modules(\/|$)/.test(path));
  assert.deepEqual(found, []);
});

test('no tracked file is a symbolic link', () => {
  const links = staged.filter(({ mode }) => mode === '120000');
  assert.deepEqual(links, []);
});
