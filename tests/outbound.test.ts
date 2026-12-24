import { describe, expect, test } from 'bun:test';
import { Glob } from 'bun';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import config from '../wxt.config';
import pkg from '../package.json';

// magpie keeps bookmarks on the user's machine. A change to any list here changes where data can go,
// so it also needs a matching change in PRIVACY.md and in the store listing.

const HOSTS = new Set(['x.com', 'api.x.com', 'api.openai.com', 'platform.claude.com', 'platform.openai.com']);
const PACKAGES = ['@anthropic-ai/sdk', '@fontsource-variable/inter', 'dexie', 'dexie-react-hooks', 'react', 'react-dom', 'tailwindcss'];
const BINARY = /\.(png|jpe?g|webp|gif|ico|woff2?)$/i;

const root = join(import.meta.dir, '..');

const shipped = ['src', 'public'].flatMap((dir) =>
  [...new Glob(`${dir}/**/*`).scanSync({ cwd: root, dot: true })]
    .flatMap((file) => (BINARY.test(file) ? [] : { file, lines: readFileSync(join(root, file), 'utf8').split('\n') })),
);

const found = (pattern: RegExp, pick: (match: RegExpMatchArray) => string | undefined): string[] =>
  shipped.flatMap(({ file, lines }) =>
    lines.flatMap((line, i) => [...line.matchAll(pattern)].flatMap((match) => pick(match) ?? []).map((value) => `${file}:${i + 1} ${value}`)),
  );

const packageOf = (specifier: string): string => specifier.split('/').slice(0, specifier.startsWith('@') ? 2 : 1).join('/');

describe('where magpie can send data', () => {
  test('the manifest asks for x.com and nothing else', () => {
    expect(config.manifest).toEqual({
      name: 'magpie',
      description: pkg.description,
      permissions: ['unlimitedStorage'],
      host_permissions: ['https://x.com/*'],
      action: { default_title: 'Open magpie' },
    });
  });

  test('nothing rewrites the manifest during the build', () => {
    expect(config.modules).toEqual(['@wxt-dev/module-react']);
    expect(config.hooks).toBeUndefined();
  });

  test('content scripts run on x.com only', () => {
    const matches = found(/matches\s*:\s*(\[[^\]]*\]|[^,\n]+)/g, (match) => match[1]);

    expect(matches).toHaveLength(2);
    expect(matches.filter((match) => !match.endsWith(" ['https://x.com/*']"))).toEqual([]);
    expect(found(/<all_urls>|\*:\/\//g, (match) => match[0])).toEqual([]);
  });

  test('the shipped files name only X, the two AI providers and their key pages', () => {
    const strangers = found(/(?:(?:https?|wss?):|['"`])\/\/([^\s/'"`?#\\)]+)/gi, (match) => {
      const host = match[1]?.split('@').pop()?.split(':')[0]?.toLowerCase();
      return host && !HOSTS.has(host) ? host : undefined;
    });

    expect(strangers).toEqual([]);
  });

  test('the source imports only the packages on the list', () => {
    const imported = found(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g, (match) => match[1])
      .flatMap((entry) => {
        const specifier = entry.slice(entry.indexOf(' ') + 1);
        return specifier.startsWith('.') || specifier.startsWith('@/') ? [] : packageOf(specifier);
      });

    expect([...new Set(imported)].sort()).toEqual(PACKAGES);
  });

  test('every package comes from the registry', () => {
    const versions = Object.entries({ ...pkg.dependencies, ...pkg.devDependencies });

    expect(versions.filter(([, version]) => !/^[~^]?\d/.test(version))).toEqual([]);
  });
});
