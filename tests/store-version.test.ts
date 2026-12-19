import { afterEach, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dir, '..');
const script = join(root, 'scripts', 'store-version.mjs');

type Store = { stop: () => void; url: string };

let store: Store | undefined;

// A stand-in for Chrome's update service, answering the way it does for a published extension.
const storeWith = (body: string, status = 200): Store => {
  const server = Bun.serve({ port: 0, fetch: () => new Response(body, { status }) });
  store = { stop: () => void server.stop(true), url: `http://localhost:${server.port}/` };
  return store;
};

const answer = (inside: string, appid = 'cmpjnlgenjgmbodjohafgnppddpbhcja') =>
  `<?xml version="1.0" encoding="UTF-8"?><gupdate xmlns="http://www.google.com/update2/response" protocol="2.0">` +
  `<app appid="${appid}" status="ok">${inside}</app></gupdate>`;

const entry = (version: string) =>
  `<updatecheck codebase="https://example.invalid/x.crx" status="ok" version="${version}"/>`;

const published = (version: string) => answer(entry(version));

const packageJson = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
  scripts: Record<string, string>;
  version: string;
};

const check = async (local: string | string[], url: string) => {
  const child = Bun.spawn(['bun', script, ...[local].flat()], {
    cwd: root,
    stdout: 'pipe',
    stderr: 'pipe',
    env: { ...process.env, MAGPIE_STORE_UPDATE_URL: url },
  });
  const [out, err, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { code, output: out + err };
};

describe('store version check', () => {
  afterEach(() => {
    store?.stop();
    store = undefined;
  });

  test('passes when the package is newer than the store', async () => {
    const result = await check('0.2.2', storeWith(published('0.2.1')).url);

    expect(result.code).toBe(0);
    expect(result.output).toContain('0.2.1');
    expect(result.output).toContain('0.2.2');
  });

  test('stops when the store already has this version', async () => {
    const result = await check('0.2.1', storeWith(published('0.2.1')).url);

    expect(result.code).toBe(1);
    expect(result.output).toContain('already has 0.2.1');
    expect(result.output).toContain('package.json');
  });

  test('stops when the store is ahead of the package', async () => {
    const result = await check('0.2.1', storeWith(published('0.3.0')).url);

    expect(result.code).toBe(1);
  });

  test('compares each part as a number, not as text', async () => {
    const older = await check('0.9.0', storeWith(published('0.10.0')).url);
    expect(older.code).toBe(1);
    store?.stop();

    const newer = await check('0.10.0', storeWith(published('0.9.0')).url);
    expect(newer.code).toBe(0);
  });

  test('treats a missing part as zero', async () => {
    const result = await check('1.0', storeWith(published('1.0.0')).url);

    expect(result.code).toBe(1);
  });

  test('does not pass when the store answers with an error', async () => {
    const result = await check('0.2.2', storeWith(published('0.2.1'), 500).url);

    expect(result.code).toBe(2);
    expect(result.output).toContain('Could not read');
  });

  test('does not pass when the answer has no version', async () => {
    const unknown = '<gupdate><app appid="x" status="error-unknownApplication"/></gupdate>';
    const result = await check('0.2.2', storeWith(unknown).url);

    expect(result.code).toBe(2);
    expect(result.output).toContain('Could not read');
  });

  test('does not pass when the store cannot be reached', async () => {
    const { url } = storeWith(published('0.2.1'));
    store?.stop();

    const result = await check('0.2.2', url);

    expect(result.code).toBe(2);
    expect(result.output).toContain('Could not read');
  });

  test('does not pass when the answer lists two versions', async () => {
    const result = await check('0.3.0', storeWith(answer(entry('0.2.1') + entry('0.5.0'))).url);

    expect(result.code).toBe(2);
    expect(result.output).toContain('Could not read');
  });

  test('does not pass when the answer is about another extension', async () => {
    const other = answer(entry('0.0.1'), 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
    const result = await check('0.2.1', storeWith(other).url);

    expect(result.code).toBe(2);
  });

  test('does not pass when the store says there is no published version', async () => {
    const none = answer('<updatecheck status="noupdate" min-version="0.0.1"/>');
    const result = await check('0.2.2', storeWith(none).url);

    expect(result.code).toBe(2);
  });

  test('reads the version attribute, not one whose name ends in version', async () => {
    const both = answer('<updatecheck version="0.2.1" min-version="0.0.1" status="ok"/>');
    const result = await check('0.2.1', storeWith(both).url);

    expect(result.code).toBe(1);
    expect(result.output).toContain('already has 0.2.1');
  });

  test('ignores an entry inside a comment', async () => {
    const commented = answer(`<!-- ${entry('0.0.1')} -->${entry('0.2.1')}`);
    const result = await check('0.2.1', storeWith(commented).url);

    expect(result.code).toBe(1);
    expect(result.output).toContain('already has 0.2.1');
  });

  test('reads single quotes and spaces around the equals sign', async () => {
    const quoted = answer("<updatecheck status = 'ok' version = '0.2.1'/>");
    const result = await check('0.2.2', storeWith(quoted).url);

    expect(result.code).toBe(0);
    expect(result.output).toContain('0.2.1');
  });

  test('does not pass when the published version is one Chrome would refuse', async () => {
    const result = await check('0.3.0', storeWith(published('0.2.65536')).url);

    expect(result.code).toBe(2);
  });

  test.each(['0.2.x', 'v0.2.2', '0.02.2', '00.2.2', '0.2.65536', '0.2.99999999999999999999', '1.2.3.4.5', ''])(
    'refuses %p, which Chrome does not accept as a version',
    async (version) => {
      const result = await check(version, storeWith(published('0.2.1')).url);

      expect(result.code).toBe(1);
      expect(result.output).toContain('is not a version');
    },
  );

  test('accepts the largest number Chrome allows', async () => {
    const result = await check('0.2.65535', storeWith(published('0.2.1')).url);

    expect(result.code).toBe(0);
  });

  test('refuses more than one argument', async () => {
    const result = await check(['0.2.2', 'junk'], storeWith(published('0.2.1')).url);

    expect(result.code).toBe(1);
  });

  test('checks the version in package.json when none is given', async () => {
    const older = await check([], storeWith(published('0.0.1')).url);
    expect(older.code).toBe(0);
    expect(older.output).toContain(`this package is ${packageJson.version}`);
    store?.stop();

    const same = await check([], storeWith(published(packageJson.version)).url);
    expect(same.code).toBe(1);
  });

  test('says when it is not asking the Chrome Web Store', async () => {
    const { url } = storeWith(published('0.2.1'));
    const result = await check('0.2.2', url);

    expect(result.output).toContain(url);
  });

  test('runs before the package is built', () => {
    expect(packageJson.scripts.zip).toMatch(/^bun scripts\/store-version\.mjs && wxt zip$/);
  });
});
