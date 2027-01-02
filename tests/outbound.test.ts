import { beforeAll, describe, expect, test } from 'bun:test';
import { Glob } from 'bun';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import pkg from '../package.json';

// magpie keeps bookmarks on the user's machine. A change to any list here changes where data can go,
// so it also needs a matching change in PRIVACY.md and in the store listing.

// us.i.posthog.com receives error reports only: src/lib/report.ts builds them and tests/report.test.ts pins what they carry.
const HOSTS = new Set(['x.com', 'api.x.com', 'api.openai.com', 'platform.claude.com', 'platform.openai.com', 'us.i.posthog.com']);
const PACKAGES = new Set(['@anthropic-ai/sdk', '@fontsource-variable/inter', 'dexie', 'dexie-react-hooks', 'react', 'react-dom', 'tailwindcss']);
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

const IMPORTS = [
  /(?:^\s*(?:import|export)\b[^'"`]*?|^\s*\}\s*)from\s*['"`]([^'"`]+)/g,
  /^\s*@?(?:import|plugin)\s*['"`]([^'"`]+)/g,
  /(?:import|require)\s*\(\s*['"`]([^'"`]+)/g,
];

const packageOf = (specifier: string): string => specifier.split('/').slice(0, specifier.startsWith('@') ? 2 : 1).join('/');

describe('where magpie can send data', () => {
  beforeAll(() => {
    const build = Bun.spawnSync(['bun', 'run', 'build'], { cwd: root, stdout: 'ignore', stderr: 'pipe' });
    if (build.exitCode !== 0) throw new Error(build.stderr.toString());
  }, 120_000);

  test('the built manifest asks for x.com and nothing else', () => {
    const manifest: unknown = JSON.parse(readFileSync(join(root, '.output/chrome-mv3/manifest.json'), 'utf8'));

    expect(manifest).toEqual({
      manifest_version: 3,
      name: 'magpie',
      description: pkg.description,
      version: pkg.version,
      icons: { 16: 'icon/16.png', 32: 'icon/32.png', 48: 'icon/48.png', 128: 'icon/128.png' },
      permissions: ['unlimitedStorage'],
      host_permissions: ['https://x.com/*'],
      action: { default_title: 'Open magpie' },
      background: { service_worker: 'background.js' },
      content_scripts: [
        { matches: ['https://x.com/*'], run_at: 'document_start', js: ['content-scripts/bridge.js'] },
        { matches: ['https://x.com/*'], run_at: 'document_start', js: ['content-scripts/interceptor.js'], world: 'MAIN' },
      ],
    });
  });

  test('files under src and public name only X, the two AI providers, their key pages and the error report address', () => {
    const strangers = found(/(?:(?:https?|wss?):|['"`])\/\/([^\s/'"`?#\\)]+)/gi, (match) => {
      const host = match[1]?.split('@').pop()?.split(':')[0]?.toLowerCase();
      return host && !HOSTS.has(host) ? host : undefined;
    });

    expect(strangers).toEqual([]);
  });

  test('files under src import only the packages on the list', () => {
    const strangers = IMPORTS.flatMap((pattern) =>
      found(pattern, (match) => {
        const specifier = match[1] ?? '';
        return specifier.startsWith('.') || specifier.startsWith('@/') || PACKAGES.has(packageOf(specifier)) ? undefined : specifier;
      }),
    );

    expect(strangers).toEqual([]);
  });
});
