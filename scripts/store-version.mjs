// Compares the version in package.json with the one published in the Chrome Web Store.
// Runs before `bun run zip`, because the store refuses a package whose version is not larger.
//
//   bun scripts/store-version.mjs            checks the version in package.json
//   bun scripts/store-version.mjs 0.3.0      checks another version
//
// Exit codes: 0 the version can be uploaded, 1 it cannot, 2 the store could not be read.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const extensionId = 'cmpjnlgenjgmbodjohafgnppddpbhcja';

// Chrome's own update service. It needs no login and answers with the published version.
// `prodversion` is the Chrome version asking, and only has to be recent.
const updateUrl =
  process.env.MAGPIE_STORE_UPDATE_URL ??
  'https://clients2.google.com/service/update2/crx?response=updatecheck&acceptformat=crx3' +
    `&prodversion=140.0&x=${encodeURIComponent(`id=${extensionId}&uc`)}`;

const say = (text) => process.stdout.write(`${text}\n`);
const warn = (text) => process.stderr.write(`${text}\n`);

const isVersion = (text) => /^\d+(\.\d+){0,3}$/.test(text);

// Negative when a is older than b, zero when they are the same version, positive when newer.
const compare = (a, b) => {
  const left = a.split('.').map(Number);
  const right = b.split('.').map(Number);

  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) return difference;
  }

  return 0;
};

const readPublished = async () => {
  const response = await fetch(updateUrl, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`the store answered ${response.status}`);

  const version = (await response.text()).match(/<updatecheck\b[^>]*\bversion="([^"]+)"/)?.[1];
  if (version === undefined || !isVersion(version)) throw new Error('the answer had no version in it');

  return version;
};

const root = join(import.meta.dirname, '..');
const local = process.argv[2] ?? JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;

if (typeof local !== 'string' || !isVersion(local)) {
  warn(`magpie: "${local}" is not a version the Chrome Web Store accepts. Use up to four numbers, like 0.2.1.`);
  process.exit(2);
}

let published;

try {
  published = await readPublished();
} catch (error) {
  warn(
    `magpie: Could not read the published version from the Chrome Web Store (${error.message}).\n` +
      'Nothing was checked. Look at the version in the store dashboard before uploading a package.\n' +
      'To build the package anyway, run: bun wxt zip',
  );
  process.exit(2);
}

if (compare(local, published) > 0) {
  say(`magpie: the Chrome Web Store has ${published}, this package is ${local}. It can be uploaded.`);
  process.exit(0);
}

warn(
  compare(local, published) === 0
    ? `magpie: the Chrome Web Store already has ${published}. The store refuses a package with the same version.`
    : `magpie: the Chrome Web Store has ${published}, which is newer than this package (${local}).`,
);
warn(
  'If there is something new to release, raise "version" in package.json first.\n' +
    'If there is not, there is nothing to upload.',
);
process.exit(1);
