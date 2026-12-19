// Runs before `bun run zip`, because the Chrome Web Store refuses a package whose version
// is not larger than the published one.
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
const storeUrl =
  'https://clients2.google.com/service/update2/crx?response=updatecheck&acceptformat=crx3' +
  `&prodversion=140.0&x=${encodeURIComponent(`id=${extensionId}&uc`)}`;

// Only the tests set this, to answer in the store's place.
const updateUrl = process.env.MAGPIE_STORE_UPDATE_URL ?? storeUrl;

const say = (text) => process.stdout.write(`${text}\n`);
const warn = (text) => process.stderr.write(`${text}\n`);

// Chrome's rule for a manifest version: one to four numbers from 0 to 65535, with no leading zeros.
const isVersion = (text) => {
  const parts = text.split('.');

  return (
    parts.length >= 1 &&
    parts.length <= 4 &&
    parts.every((part) => /^(0|[1-9]\d{0,4})$/.test(part) && Number(part) <= 65_535)
  );
};

const isNewer = (version, than) => {
  const left = version.split('.').map(Number);
  const right = than.split('.').map(Number);

  for (let index = 0; index < 4; index += 1) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) return difference > 0;
  }

  return false;
};

const attributes = (tag) => {
  const found = new Map();

  for (const [, name, double, single] of tag.matchAll(/\s([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    found.set(name, double ?? single);
  }

  return found;
};

// Anything other than one published version for this extension is an answer we do not
// understand, and an answer we do not understand must never count as a pass.
const publishedVersion = (xml) => {
  const tags = (name) => xml.replaceAll(/<!--[\s\S]*?-->/g, '').match(new RegExp(`<${name}\\b[^>]*>`, 'g')) ?? [];

  const apps = tags('app');
  if (apps.length !== 1 || attributes(apps[0]).get('appid') !== extensionId) {
    throw new Error('the answer was not about this extension');
  }

  const checks = tags('updatecheck');
  if (checks.length !== 1) throw new Error(`the answer had ${checks.length} versions in it, not one`);

  const check = attributes(checks[0]);
  const version = check.get('version');
  if (check.get('status') !== 'ok' || version === undefined) throw new Error('the answer had no published version');
  if (!isVersion(version)) throw new Error(`the answer had a version Chrome does not accept, "${version}"`);

  return version;
};

const readPublished = async () => {
  const response = await fetch(updateUrl, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`the store answered ${response.status}`);

  return publishedVersion(await response.text());
};

const [given, ...extra] = process.argv.slice(2);

if (extra.length > 0) {
  warn('magpie: give one version at most, like: bun scripts/store-version.mjs 0.3.0');
  process.exit(1);
}

const local = given ?? JSON.parse(readFileSync(join(import.meta.dirname, '..', 'package.json'), 'utf8')).version;

if (typeof local !== 'string' || !isVersion(local)) {
  warn(
    `magpie: "${local}" is not a version the Chrome Web Store accepts.\n` +
      'Use one to four numbers from 0 to 65535 with no leading zeros, like 0.2.1.',
  );
  process.exit(1);
}

if (updateUrl !== storeUrl) {
  warn(`magpie: reading the published version from ${updateUrl}, not from the Chrome Web Store.`);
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

if (isNewer(local, published)) {
  say(`magpie: the Chrome Web Store has ${published}, this package is ${local}. It can be uploaded.`);
  process.exit(0);
}

warn(
  isNewer(published, local)
    ? `magpie: the Chrome Web Store has ${published}, which is newer than this package (${local}).`
    : `magpie: the Chrome Web Store already has ${published}. The store refuses a package with the same version.`,
);
warn(
  'If there is something new to release, raise "version" in package.json first.\n' +
    'If there is not, there is nothing to upload.',
);
process.exit(1);
