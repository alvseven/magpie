// Checks that sync still works against the real X.
//
// It loads the built extension in a browser profile that is already signed in to X, starts a sync the way
// the dashboard button does, and waits for it to end. It only reads: nothing is added, removed or changed on X.
// The profile stays where it is. This script never reads, prints or copies what is inside it.
//
//   bun run build
//   bun scripts/sync-check.mjs --extension .output/chrome-mv3 --profile <dir> --state <file> --chrome <browser>
//
// --profile   a browser profile folder, signed in to X by hand once (run with --headed to do that)
// --state     a file where the bookmark count of the last good run is kept
// --chrome    a Chromium or Chrome for Testing binary. Branded Chrome no longer loads unpacked extensions from a flag.
// --headed    show the window
//
// It prints one line and exits 0 when the sync worked, 1 when it did not, 2 when the check itself could not run.
// The line never contains a bookmark. Telling someone about a failure is left to whatever runs this.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const DROP = 0.7;
const SYNC_TIMEOUT = 15 * 60_000;

/** Decides whether a finished sync counts as working. `sync` is magpie's own sync state, `last` the count of the last good run. */
export function judge(sync, last) {
  if (!sync || sync.status === 'running') return { ok: false, message: 'Sync did not finish in time.' };
  if (sync.status === 'error') return { ok: false, message: `Sync failed: ${sync.message ?? 'no reason given'}` };
  const count = sync.count ?? 0;
  if (count === 0) return { ok: false, message: 'Sync finished with no bookmarks.' };
  if (last && count < last * DROP) return { ok: false, message: `Sync returned ${count} bookmarks, down from ${last} on the last run.` };
  return { ok: true, message: `Sync returned ${count} bookmarks.` };
}

const sleep = (ms) =>
  new Promise((done) => {
    setTimeout(done, ms);
  });

// Reads magpie's sync state from the dashboard page's own database.
const READ_SYNC = `new Promise((done, fail) => {
  const open = indexedDB.open('magpie');
  open.onerror = () => fail(open.error);
  open.onsuccess = () => {
    const get = open.result.transaction('meta').objectStore('meta').get('sync');
    get.onsuccess = () => { open.result.close(); done(get.result ? get.result.value : null); };
    get.onerror = () => fail(get.error);
  };
})`;

/**
 * Runs one sync in the given profile and returns magpie's sync state when it ends, or the last state seen at the timeout.
 * `browserArgs` is for tests, which point the browser at a stand-in for x.com.
 */
export async function runCheck({ extension, profile, chrome, headed = false, port = 9391, timeout = SYNC_TIMEOUT, browserArgs = [] }) {
  const browser = spawn(
    chrome,
    [
      `--user-data-dir=${resolve(profile)}`,
      `--load-extension=${resolve(extension)}`,
      `--disable-extensions-except=${resolve(extension)}`,
      `--remote-debugging-port=${port}`,
      '--no-first-run',
      ...(headed ? [] : ['--headless=new']),
      ...browserArgs,
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  // a browser that cannot be started is reported below as one that did not start
  browser.on('error', () => {});

  try {
    let version;
    for (let tries = 0; tries < 80 && !version; tries++) {
      await sleep(250);
      version = await fetch(`http://127.0.0.1:${port}/json/version`).then((r) => r.json(), () => undefined);
    }
    if (!version) throw new Error('The browser did not start.');

    const socket = new WebSocket(version.webSocketDebuggerUrl);
    await new Promise((opened, failed) => {
      socket.addEventListener('open', opened);
      socket.addEventListener('error', () => failed(new Error('Could not connect to the browser.')));
    });
    let lastId = 0;
    const waiting = new Map();
    const send = (method, params = {}, sessionId = undefined) =>
      new Promise((answered) => {
        lastId += 1;
        waiting.set(lastId, answered);
        socket.send(JSON.stringify({ id: lastId, method, params, sessionId }));
      });
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data));
      waiting.get(message.id)?.(message.result ?? message);
      waiting.delete(message.id);
    });

    const attach = async (targetId) => (await send('Target.attachToTarget', { targetId, flatten: true })).sessionId;
    const evaluate = async (sessionId, expression) => {
      const answer = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
      if (answer.exceptionDetails) throw new Error(`The page could not run a step of the check: ${answer.exceptionDetails.text}`);
      return answer.result?.value;
    };

    // Other extensions can be present in a profile, so magpie is found by its name, not by its position.
    let origin;
    for (let tries = 0; tries < 40 && !origin; tries++) {
      await sleep(250);
      const { targetInfos } = await send('Target.getTargets');
      for (const target of targetInfos.filter((t) => t.type === 'service_worker' && t.url.startsWith('chrome-extension://'))) {
        const session = await attach(target.targetId);
        const name = await evaluate(session, 'chrome.runtime.getManifest().name').catch(() => undefined);
        await send('Target.detachFromTarget', { sessionId: session });
        if (name === 'magpie') origin = target.url.slice(0, target.url.indexOf('/', 'chrome-extension://'.length));
      }
    }
    if (!origin) throw new Error('magpie did not load in the browser.');

    const { targetId } = await send('Target.createTarget', { url: `${origin}/dashboard.html` });
    const dashboard = await attach(targetId);
    await sleep(1500);

    const startedAt = Date.now();
    await evaluate(dashboard, `chrome.runtime.sendMessage({ type: 'mp:start-sync' }).then(() => true)`);

    let sync = null;
    while (Date.now() - startedAt < timeout) {
      await sleep(2000);
      sync = await evaluate(dashboard, READ_SYNC);
      // magpie checks this itself from the dashboard, to stop a sync that went quiet
      await evaluate(dashboard, `chrome.runtime.sendMessage({ type: 'mp:check-sync' }).then(() => true)`);
      if (sync && sync.status !== 'running' && (sync.finishedAt ?? 0) >= startedAt) break;
    }
    socket.close();
    return sync && { status: sync.status, count: sync.count, message: sync.message };
  } finally {
    browser.kill();
  }
}

function option(name) {
  const at = process.argv.indexOf(`--${name}`);
  return at === -1 ? undefined : process.argv[at + 1];
}

if (import.meta.main) {
  const [extension, profile, state, chrome] = ['extension', 'profile', 'state', 'chrome'].map(option);
  if (!extension || !profile || !state || !chrome) {
    process.stderr.write('usage: bun scripts/sync-check.mjs --extension <built folder> --profile <dir> --state <file> --chrome <browser> [--headed]\n');
    process.exit(2);
  }
  try {
    const last = existsSync(state) ? JSON.parse(readFileSync(state, 'utf8')).count : undefined;
    const sync = await runCheck({ extension, profile, chrome, headed: process.argv.includes('--headed') });
    const verdict = judge(sync, last);
    if (verdict.ok) writeFileSync(state, `${JSON.stringify({ count: sync.count, at: new Date().toISOString() })}\n`);
    process.stdout.write(`${verdict.ok ? 'PASS' : 'FAIL'} ${verdict.message}\n`);
    process.exit(verdict.ok ? 0 : 1);
  } catch (error) {
    process.stdout.write(`ERROR The check could not run: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(2);
  }
}
