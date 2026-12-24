import { describe, expect, test } from 'bun:test';
import { Glob } from 'bun';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import config from '../wxt.config';
import pkg from '../package.json';

// magpie keeps bookmarks on the user's machine. A change to any list here changes where data can go,
// so it also needs a matching change in PRIVACY.md and in the store listing.

const root = join(import.meta.dir, '..');

const hostsInSource = (): string[] => {
  const hosts = new Set<string>();
  for (const file of new Glob('src/**/*.{ts,tsx,html,css}').scanSync(root)) {
    const source = readFileSync(join(root, file), 'utf8');
    for (const [, host] of source.matchAll(/(?:https?|wss?):\/\/([A-Za-z0-9.-]+)/g)) {
      if (host) hosts.add(host);
    }
  }
  return [...hosts].sort();
};

describe('where magpie can send data', () => {
  test('the manifest asks for x.com and nothing else', () => {
    const manifest = config.manifest;
    if (!manifest || typeof manifest === 'function' || manifest instanceof Promise) throw new Error('the manifest must be a plain object');

    expect(manifest.permissions).toEqual(['unlimitedStorage']);
    expect(manifest.host_permissions).toEqual(['https://x.com/*']);
    expect(manifest.optional_permissions).toBeUndefined();
    expect(manifest.optional_host_permissions).toBeUndefined();
    expect(manifest.content_security_policy).toBeUndefined();
  });

  test('the source names only X, the two AI providers and their key pages', () => {
    expect(hostsInSource()).toEqual(['api.openai.com', 'api.x.com', 'platform.claude.com', 'platform.openai.com', 'x.com']);
  });

  test('the only dependency that talks to a server is the Anthropic SDK', () => {
    expect(Object.keys(pkg.dependencies).sort()).toEqual([
      '@anthropic-ai/sdk',
      '@fontsource-variable/inter',
      'dexie',
      'dexie-react-hooks',
      'react',
      'react-dom',
    ]);
  });
});
