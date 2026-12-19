import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { accessSync, constants, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dir, '..');
const installer = join(root, 'scripts', 'install-hooks.mjs');

let dir = '';

const run = (command: string[]) => {
  const result = Bun.spawnSync(command, {
    cwd: dir,
    stdout: 'pipe',
    stderr: 'pipe',
    // The developer's own global git settings must not change the result.
    env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null' },
  });
  return { code: result.exitCode, output: result.stdout.toString() + result.stderr.toString() };
};

const hooksPath = () => run(['git', 'config', '--local', '--get', 'core.hooksPath']).output.trim();

describe('hook installer', () => {
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'magpie-install-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  test('points a fresh clone at .githooks', () => {
    run(['git', 'init', '--quiet']);

    expect(run(['bun', installer]).code).toBe(0);
    expect(hooksPath()).toBe('.githooks');
  });

  test('leaves an existing hooks path alone and says so', () => {
    run(['git', 'init', '--quiet']);
    run(['git', 'config', 'core.hooksPath', '.husky']);

    const install = run(['bun', installer]);

    expect(install.code).toBe(0);
    expect(install.output).toContain('.husky');
    expect(hooksPath()).toBe('.husky');
  });

  test('does not fail outside a git repository', () => {
    expect(run(['bun', installer]).code).toBe(0);
  });

  test('the hook it installs exists and is executable', () => {
    expect(() => accessSync(join(root, '.githooks', 'pre-commit'), constants.X_OK)).not.toThrow();
  });

  test('bun install runs it', async () => {
    const scripts = (await Bun.file(join(root, 'package.json')).json()).scripts;

    expect(scripts.prepare).toBe('bun scripts/install-hooks.mjs');
  });
});
