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

// The answer is read strictly: one small `gupdate` element holding nothing but plain elements with
// plain attributes. Comments, CDATA, loose text, a repeated attribute, another encoding or anything
// else the store does not send today is an answer we do not understand, and an answer we do not
// understand must never count as a pass. It is not a full XML reader, and is not meant to be one.
const declaration = /^\uFEFF?(?:<\?xml version="1\.[01]"(?: encoding="(?:UTF-8|utf-8)")?(?: standalone="(?:yes|no)")?[ \t\r\n]*\?>)?[ \t\r\n]*/;
const element =
  /<(\/?)([A-Za-z][\w.-]*)((?:[ \t\r\n]+[A-Za-z_][\w.:-]*[ \t\r\n]*=[ \t\r\n]*(?:"[^"<]*"|'[^'<]*'))*)[ \t\r\n]*(\/?)>[ \t\r\n]*/y;
const attribute = /([A-Za-z_][\w.:-]*)[ \t\r\n]*=[ \t\r\n]*(?:"([^"]*)"|'([^']*)')/g;

// The real answer is about 1,000 characters and three elements deep.
const largestAnswer = 20_000;
const deepestAnswer = 8;

const elements = (xml) => {
  const found = [];
  const open = [];
  if (xml.length > largestAnswer) throw new Error('the answer was far larger than expected');

  element.lastIndex = xml.match(declaration)[0].length;

  while (element.lastIndex < xml.length) {
    const tag = element.exec(xml);
    if (tag === null) throw new Error('the answer was not in the expected format');

    const [, closes, name, rest, empty] = tag;

    if (closes === '/') {
      if (rest !== '' || empty !== '' || open.pop() !== name) throw new Error('the answer was not in the expected format');
    } else {
      const attributes = new Map();

      for (const [, key, double, single] of rest.matchAll(attribute)) {
        if (attributes.has(key)) throw new Error('the answer repeated an attribute');
        attributes.set(key, double ?? single);
      }

      if (open.length === 0 && (found.length > 0 || name !== 'gupdate')) {
        throw new Error('the answer was not in the expected format');
      }

      found.push({ attributes, name, path: open.join('/') });
      if (empty === '') open.push(name);
      if (open.length > deepestAnswer) throw new Error('the answer was not in the expected format');
    }
  }

  if (open.length > 0 || found.length === 0) throw new Error('the answer was not in the expected format');

  return found;
};

const publishedVersion = (xml) => {
  const all = elements(xml);
  const named = (name) => all.filter((entry) => entry.name === name);

  const [app, ...otherApps] = named('app');
  const isOurs = app?.path === 'gupdate' && app.attributes.get('appid') === extensionId;
  if (!isOurs || otherApps.length > 0) throw new Error('the answer was not about this extension alone');
  if (app.attributes.get('status') !== 'ok') throw new Error('the store reported a problem with this extension');

  const checks = named('updatecheck');
  if (checks.length !== 1 || checks[0].path !== 'gupdate/app') {
    throw new Error('the answer did not have exactly one published version');
  }

  const version = checks[0].attributes.get('version');
  if (checks[0].attributes.get('status') !== 'ok' || version === undefined) {
    throw new Error('the answer had no published version');
  }
  if (!isVersion(version)) throw new Error('the answer had a version Chrome does not accept');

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
