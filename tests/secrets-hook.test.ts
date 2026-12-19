import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const hooks = resolve(import.meta.dir, '..', '.githooks');
const hasGitleaks = Bun.which('gitleaks') !== null;

// Built at run time so this file never holds something a scanner would flag.
const fakeKey = Array.from(crypto.getRandomValues(new Uint8Array(30)), (byte) =>
  byte.toString(16).padStart(2, '0'),
).join('');

let repo = '';

const git = (...args: string[]) => {
  const result = Bun.spawnSync(['git', ...args], { cwd: repo, stdout: 'pipe', stderr: 'pipe' });
  return { code: result.exitCode, output: result.stdout.toString() + result.stderr.toString() };
};

describe.skipIf(!hasGitleaks)('pre-commit secret scan', () => {
  beforeAll(() => {
    repo = mkdtempSync(join(tmpdir(), 'magpie-hook-'));
    git('init', '--quiet');
    git('config', 'user.name', 'test');
    git('config', 'user.email', 'test@example.com');
    git('config', 'commit.gpgsign', 'false');
    git('config', 'core.hooksPath', hooks);
  });

  afterAll(() => {
    rmSync(repo, { recursive: true, force: true });
  });

  test('lets a clean commit through', () => {
    writeFileSync(join(repo, 'clean.ts'), 'export const greeting = "hello";\n');
    git('add', 'clean.ts');

    expect(git('commit', '--quiet', '-m', 'clean').code).toBe(0);
  });

  test('refuses a commit that adds a key, without printing it', () => {
    writeFileSync(join(repo, 'config.ts'), `export const apiKey = "${fakeKey}";\n`);
    git('add', 'config.ts');

    const commit = git('commit', '--quiet', '-m', 'adds a key');

    expect(commit.code).not.toBe(0);
    expect(commit.output).toContain('leaks found');
    expect(commit.output).not.toContain(fakeKey);
    expect(git('log', '--oneline').output).not.toContain('adds a key');
  });
});
