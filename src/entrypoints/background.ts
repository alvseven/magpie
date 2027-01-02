import { applyFolderSnapshot, db, getMeta, getSync, markMissingAsGone, setMeta, upsertBookmarks } from '@/lib/db';
import { admit, clean, describeError, REPORT_URL, reportId, syncFailure, toEvent } from '@/lib/report';
import type { Report, ReportLogEntry } from '@/lib/report';
import type { PageMessage, SyncState, XApiInfo } from '@/lib/types';

const BOOKMARKS_URL = 'https://x.com/i/bookmarks';
const STALLED_AFTER = 5 * 60_000;

export default defineBackground(() => {
  const helloWaiters = new Map<number, () => void>();

  async function openDashboard() {
    const url = browser.runtime.getURL('/dashboard.html');
    const [existing] = await browser.runtime.getContexts({ contextTypes: ['TAB'], documentUrls: [url] });
    if (existing && existing.tabId >= 0) {
      await browser.tabs.update(existing.tabId, { active: true });
      await browser.windows.update(existing.windowId, { focused: true });
    } else {
      await browser.tabs.create({ url });
    }
  }

  const setSync = (state: SyncState) => setMeta('sync', state);

  let reports: Promise<void> = Promise.resolve();
  function deliver(report: Report) {
    reports = reports.then(async () => {
      try {
        if ((await getMeta<boolean>('reports')) === false) return;
        const log = admit((await getMeta<ReportLogEntry[]>('report-log')) ?? [], reportId(report), Date.now());
        if (!log) return;
        await setMeta('report-log', log);
        let installId = await getMeta<string>('install-id');
        if (!installId) {
          installId = crypto.randomUUID();
          await setMeta('install-id', installId);
        }
        const context = { version: browser.runtime.getManifest().version, installId, userAgent: navigator.userAgent, at: Date.now() };
        await fetch(REPORT_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(toEvent(report, context)) });
      } catch {
        // a report that can't be sent must never break magpie
      }
    });
  }

  self.addEventListener('error', (event) => deliver(describeError(event.error, 'background', false)));
  self.addEventListener('unhandledrejection', (event) => deliver(describeError(event.reason, 'background', false)));

  async function waitForHello(tabId: number) {
    const ready = await Promise.race([
      new Promise<boolean>((resolve) => {
        helloWaiters.set(tabId, () => resolve(true));
      }),
      new Promise<boolean>((resolve) => {
        setTimeout(() => resolve(false), 25_000);
      }),
    ]);
    helloWaiters.delete(tabId);
    return ready;
  }

  async function closeTab(tabId?: number) {
    if (tabId !== undefined) await browser.tabs.remove(tabId).catch(() => {});
  }

  let starting = false;

  async function startSync() {
    if (starting) return;
    starting = true;
    let state: SyncState;
    try {
      const current = await getSync();
      if (current.status === 'running' && current.tabId !== undefined) {
        const alive = await browser.tabs.get(current.tabId).catch(() => null);
        if (alive) return;
      }
      const startedAt = Date.now();
      await setSync({ status: 'running', startedAt, count: 0 });
      const tab = await browser.tabs.create({ url: BOOKMARKS_URL, active: false });
      state = { status: 'running', startedAt, count: 0, tabId: tab.id };
      await setSync(state);
    } finally {
      starting = false;
    }
    if (state.tabId === undefined || !(await waitForHello(state.tabId))) {
      await enqueue(async () => {
        const latest = await getSync();
        if (latest.status === 'running' && latest.startedAt === state.startedAt) {
          await finishSync(state, "Couldn't open X. Check your connection and try again.", 'background');
        }
      });
    }
  }

  async function failOrphanedSync(force: boolean) {
    const sync = await getSync();
    if (sync.status !== 'running' || starting) return;
    const alive = !force && sync.tabId !== undefined && (await browser.tabs.get(sync.tabId).catch(() => null));
    if (!alive) await finishSync({ ...sync, tabId: force ? undefined : sync.tabId }, 'The sync was interrupted. Sync again to continue.');
  }

  async function stopStalledSync() {
    const sync = await getSync();
    if (sync.status !== 'running' || Date.now() - (sync.activeAt ?? sync.startedAt ?? 0) < STALLED_AFTER) return;
    await finishSync(sync, 'X stopped responding, so the sync was stopped. Sync again to continue.', 'background');
  }

  // `reportFrom` is set for the failures that can mean magpie or X broke, not for a tab the user closed.
  async function finishSync(state: SyncState, error?: string, reportFrom?: Report['where']) {
    if (error && reportFrom) deliver(syncFailure(error, reportFrom));
    const count = state.startedAt ? await db.bookmarks.where('lastSeenAt').aboveOrEqual(state.startedAt).count() : 0;
    if (!error && !state.unconfirmed && count > 0 && state.startedAt) await markMissingAsGone(state.startedAt);
    await setSync(
      error
        ? { status: 'error', message: error, finishedAt: Date.now(), count }
        : { status: 'idle', finishedAt: Date.now(), count, warning: state.warning },
    );
    await closeTab(state.tabId);
    if (!error) await openDashboard();
  }

  async function fromPage(message: PageMessage, tabId?: number) {
    let sync = await getSync();
    const isSyncTab = sync.status === 'running' && tabId !== undefined && tabId === sync.tabId;
    if (isSyncTab) {
      sync = { ...sync, activeAt: Date.now() };
      await setSync(sync);
    }

    if (message.kind === 'page') {
      await upsertBookmarks(message.bookmarks, message.folderId);
      if (isSyncTab && sync.startedAt) {
        const count = await db.bookmarks.where('lastSeenAt').aboveOrEqual(sync.startedAt).count();
        await setSync({ ...sync, count });
      }
    } else if (message.kind === 'folders') {
      await db.transaction('rw', db.folders, async () => {
        if (!message.append) await db.folders.clear();
        await db.folders.bulkPut(message.folders);
      });
    } else if (message.kind === 'folder-snapshot') {
      await applyFolderSnapshot(message.folderId, message.ids);
    } else if (message.kind === 'api') {
      const saved = (await getMeta<XApiInfo>('xapi')) ?? { queryIds: {} };
      await setMeta('xapi', { queryIds: { ...saved.queryIds, ...message.api.queryIds } });
    } else if (message.kind === 'removed') {
      await db.bookmarks.bulkDelete(message.ids);
    } else if (message.kind === 'sync-status' && isSyncTab) {
      if (message.phase === 'need-foreground') {
        await setSync({ ...sync, unconfirmed: true });
        await browser.tabs.update(tabId, { active: true });
      }
      if (message.phase === 'warning') await setSync({ ...sync, warning: message.message });
      if (message.phase === 'main-done') {
        const [folder] = await db.folders.toArray();
        if (folder) {
          await setSync({ ...sync, phase: 'folders' });
          await browser.tabs.update(tabId, { url: `${BOOKMARKS_URL}/${folder.id}` });
        } else {
          await finishSync(sync);
        }
      }
      if (message.phase === 'done') await finishSync(sync);
      if (message.phase === 'error') await finishSync(sync, message.message ?? 'Sync failed', 'content');
    }
  }

  async function unbookmark(ids: string[]) {
    type Result = { ok: string[]; failed: string[] };
    let result: Result | undefined;
    const send = (tabId: number) =>
      Promise.race([
        browser.tabs.sendMessage(tabId, { cmd: 'unbookmark', ids }).catch(() => undefined) as Promise<Result | undefined>,
        new Promise<undefined>((resolve) => {
          setTimeout(resolve, 20_000 + ids.length * 5000);
        }),
      ]);

    for (const tab of await browser.tabs.query({ url: 'https://x.com/*' })) {
      if (tab.id === undefined) continue;
      result = await send(tab.id);
      if (result) break;
    }

    if (!result) {
      const tab = await browser.tabs.create({ url: BOOKMARKS_URL, active: false });
      if (tab.id !== undefined && (await waitForHello(tab.id))) result = await send(tab.id);
      await closeTab(tab.id);
    }

    if (!result) return { ok: [], failed: ids };
    await db.bookmarks.bulkDelete(result.ok);
    return result;
  }

  async function handle(message: any, tabId?: number) {
    if (message?.type === 'mp:hello') {
      if (tabId !== undefined) helloWaiters.get(tabId)?.();
      const sync = await getSync();
      return {
        sync: sync.status === 'running' && sync.tabId === tabId,
        phase: sync.phase ?? 'main',
        folderIds: (await db.folders.toArray()).map((f) => f.id),
        api: await getMeta<XApiInfo>('xapi'),
      };
    }
    if (message?.type === 'mp:from-page') return fromPage(message.payload, tabId);
    if (message?.type === 'mp:start-sync') return void startSync();
    if (message?.type === 'mp:check-sync') return enqueue(stopStalledSync);
    if (message?.type === 'mp:unbookmark') return unbookmark(message.ids);
    if (message?.type === 'mp:report') {
      const report = clean(message.report);
      if (report) deliver(report);
    }
  }

  let queue: Promise<unknown> = Promise.resolve();
  const enqueue = <T,>(run: () => Promise<T>) => {
    const result = queue.then(run, run);
    queue = result;
    return result;
  };

  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const run = () => Promise.resolve(handle(message, sender.tab?.id));
    const result = message?.type === 'mp:from-page' ? enqueue(run) : run();
    result.then(sendResponse, (error: unknown) => {
      deliver(describeError(error, 'background', true));
      sendResponse({ error: error instanceof Error ? error.message : String(error) });
    });
    return true;
  });

  browser.tabs.onRemoved.addListener((tabId) => {
    void enqueue(async () => {
      const sync = await getSync();
      if (sync.status === 'running' && sync.tabId === tabId) {
        await finishSync({ ...sync, tabId: undefined }, 'The sync tab was closed before it finished.');
      }
    });
  });

  browser.runtime.onStartup.addListener(() => void enqueue(() => failOrphanedSync(true)));
  void enqueue(() => failOrphanedSync(false));

  browser.action.onClicked.addListener(() => void openDashboard());
  browser.runtime.onInstalled.addListener(({ reason }) => {
    if (reason === 'install') void openDashboard();
  });
});
