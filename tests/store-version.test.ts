import { afterEach, describe, expect, test } from 'bun:test';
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

const published = (version: string) =>
  `<?xml version="1.0" encoding="UTF-8"?><gupdate xmlns="http://www.google.com/update2/response" protocol="2.0">` +
  `<app appid="cmpjnlgenjgmbodjohafgnppddpbhcja" status="ok">` +
  `<updatecheck codebase="https://example.invalid/x.crx" status="ok" version="${version}"/></app></gupdate>`;

const check = async (local: string, url: string) => {
  const child = Bun.spawn(['bun', script, local], {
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
    const result = await check('0.2.2', storeWith('nope', 500).url);

    expect(result.code).toBe(2);
    expect(result.output).toContain('Could not read');
  });

  test('does not pass when the answer has no version', async () => {
    const answer = '<gupdate><app appid="x" status="error-unknownApplication"/></gupdate>';
    const result = await check('0.2.2', storeWith(answer).url);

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

  test('refuses a version that is not numbers and dots', async () => {
    const result = await check('0.2.x', storeWith(published('0.2.1')).url);

    expect(result.code).toBe(2);
  });
});
