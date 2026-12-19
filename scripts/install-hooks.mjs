// Points git at the hooks in .githooks. Runs on `bun install`.
// It never fails the install, and never replaces hooks you already set up.
import { spawnSync } from 'node:child_process';

const git = (...args) => {
  const result = spawnSync('git', args, { encoding: 'utf8' });
  return { ok: result.status === 0, out: (result.stdout ?? '').trim() };
};

const wanted = '.githooks';

if (git('rev-parse', '--git-dir').ok) {
  const current = git('config', '--get', 'core.hooksPath').out;

  if (current === '') {
    git('config', '--local', 'core.hooksPath', wanted);
  } else if (current !== wanted) {
    process.stderr.write(
      `magpie: git already uses hooks from "${current}", so the secret scan hook was not installed.\n` +
        `To use it, run: git config --local core.hooksPath ${wanted}\n`,
    );
  }
}
