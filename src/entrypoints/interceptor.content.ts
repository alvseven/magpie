import { nextFolderPage, parseFolders, parseTimeline } from '@/lib/parse';
import { describeError, reportId } from '@/lib/report';
import { BRIDGE_SOURCE, PAGE_SOURCE } from '@/lib/types';
import type { BridgeCommand, PageMessage, TimelinePage } from '@/lib/types';

interface Template {
  url: string;
  headers: Record<string, string>;
}

const OPS = /\/graphql\/([^/?]+)\/(Bookmarks|BookmarkTimeline|BookmarkFolderTimeline|bookmarkCollectionQuery|BookmarkFoldersSlice|bookmarkFolderPagesQuery|DeleteBookmark|BookmarkDelete)(?:\?|$)/;
const NEW_API = 'https://api.x.com/graphql';
const FALLBACK_IDS = new Map([
  ['DeleteBookmark', 'Wlmlj2-xzyS1GN3a6cj-mQ'],
  ['BookmarkDelete', 'jTTS9lZmxUq-eYwmY8pHiA'],
  ['BookmarkTimeline', 'uYKnEAcymStYOTlLy6La-A'],
  ['bookmarkCollectionQuery', 'ngYF_xMwF3T732LyVlcblQ'],
  ['bookmarkFolderPagesQuery', '-9h_-Q7-Fj-JJQzwHhFDQQ'],
]);

export default defineContentScript({
  matches: ['https://x.com/*'],
  world: 'MAIN',
  runAt: 'document_start',
  main() {
    const origFetch = window.fetch.bind(window);
    const queryIds: Record<string, string> = {};
    let template: Template | null = null;
    let folderTemplate: Template | null = null;
    let authorization: string | undefined;
    let lastPageAt = 0;
    let syncing = false;
    let bundlesScanned = false;

    const post = (message: PageMessage) => window.postMessage({ source: PAGE_SOURCE, ...message }, location.origin);
    // An X response magpie can't read is the first sign that X changed. Each kind is reported once per page.
    const reported = new Set<string>();
    const report = (error: unknown) => {
      const described = describeError(error, 'content', true);
      const id = reportId(described);
      if (reported.has(id) || reported.size >= 5) return;
      reported.add(id);
      post({ kind: 'report', report: described });
    };
    const sleep = (ms: number) =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, ms);
      });
    const matchOp = (url: string) => {
      const [, queryId, op] = OPS.exec(url) ?? [];
      return queryId && op ? { queryId, op } : null;
    };
    const isApi = (url: string) => url.includes('/i/api/') || url.startsWith('https://api.x.com/');
    const isNewSite = () => Boolean(document.querySelector('script[src*="/x-web/"], link[href*="/x-web/"]'));
    const idOf = (op: string) => queryIds[op] ?? FALLBACK_IDS.get(op);
    const variablesOf = (url: string) => {
      try {
        return JSON.parse(new URL(url, location.origin).searchParams.get('variables') ?? '{}');
      } catch {
        return {};
      }
    };

    function onResponse(op: string, queryId: string, request: Template & { body?: string }, json: unknown) {
      if (queryIds[op] !== queryId) {
        queryIds[op] = queryId;
        post({ kind: 'api', api: { queryIds: { [op]: queryId } } });
      }
      if (request.headers.authorization) authorization = request.headers.authorization;
      if (op === 'Bookmarks' || op === 'BookmarkTimeline') {
        template = { url: request.url, headers: request.headers };
        lastPageAt = Date.now();
        post({ kind: 'page', bookmarks: parseTimeline(json).bookmarks });
      } else if (op === 'BookmarkFolderTimeline' || op === 'bookmarkCollectionQuery') {
        folderTemplate = { url: request.url, headers: request.headers };
        const variables = variablesOf(request.url);
        const folderId = variables.bookmark_collection_id ?? variables.bookmarkCollectionId;
        if (folderId) post({ kind: 'page', bookmarks: parseTimeline(json).bookmarks, folderId: String(folderId) });
      } else if (op === 'BookmarkFoldersSlice' || op === 'bookmarkFolderPagesQuery') {
        post({ kind: 'folders', folders: parseFolders(json), append: Boolean(variablesOf(request.url).cursor) });
      } else if (op === 'DeleteBookmark' || op === 'BookmarkDelete') {
        const variables = JSON.parse(request.body ?? '{}')?.variables;
        const id = variables?.tweet_id ?? variables?.tweetId;
        if (id && !(json as { errors?: unknown[] })?.errors?.length) post({ kind: 'removed', ids: [String(id)] });
      }
    }

    const xhr = XMLHttpRequest.prototype;
    const { open, setRequestHeader, send } = xhr;
    const requests = new WeakMap<XMLHttpRequest, Template & { body?: string }>();

    xhr.open = function (this: XMLHttpRequest, ...args: unknown[]) {
      requests.set(this, { url: String(args[1]), headers: {} });
      return (open as (...a: unknown[]) => void).apply(this, args);
    };

    xhr.setRequestHeader = function (name, value) {
      const request = requests.get(this);
      if (request) request.headers[name.toLowerCase()] = value;
      if (name.toLowerCase() === 'authorization' && request && isApi(request.url)) authorization = value;
      return setRequestHeader.call(this, name, value);
    };

    xhr.send = function (body) {
      const request = requests.get(this);
      const match = request && matchOp(request.url);
      if (request && match) {
        if (typeof body === 'string') request.body = body;
        this.addEventListener('load', () => {
          if (this.status !== 200) return;
          try {
            const textual = this.responseType === '' || this.responseType === 'text';
            onResponse(match.op, match.queryId, request, textual ? JSON.parse(this.responseText) : this.response);
          } catch (error) {
            // a response magpie can't read must never break the page's own request
            report(error);
          }
        });
      }
      return send.call(this, body);
    };

    window.fetch = async function (input: RequestInfo | URL, init?: RequestInit) {
      const response = await origFetch(input, init);
      try {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (isApi(url)) {
          const sent = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined)).get('authorization');
          if (sent) authorization = sent;
        }
        const match = matchOp(url);
        if (match && response.ok) {
          const headers: Record<string, string> = {};
          new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined)).forEach((v, k) => {
            headers[k.toLowerCase()] = v;
          });
          const body = typeof init?.body === 'string' ? init.body : undefined;
          response
            .clone()
            .json()
            .then((json) => onResponse(match.op, match.queryId, { url, headers, body }, json))
            .catch(report);
        }
      } catch (error) {
        // reading a response for magpie must never break the page's own request
        report(error);
      }
      return response;
    };

    const csrf = () => /(?:^|; )ct0=([^;]+)/.exec(document.cookie)?.[1] ?? '';

    function buildTemplate(op: string, variables: Record<string, unknown>): Template | null {
      if (!authorization || !isNewSite()) return null;
      const url = `${NEW_API}/${idOf(op)}/${op}?variables=${encodeURIComponent(JSON.stringify(variables))}`;
      return { url, headers: { authorization, 'x-twitter-auth-type': 'OAuth2Session' } };
    }

    async function request(base: Template, vars: Record<string, unknown>): Promise<unknown> {
      const url = new URL(base.url, location.origin);
      const variables = { ...variablesOf(url.href), ...vars };
      if (variables.cursor === undefined) delete variables.cursor;
      url.searchParams.set('variables', JSON.stringify(variables));
      for (let attempt = 0; attempt < 4; attempt++) {
        const response = await origFetch(url, {
          credentials: 'include',
          headers: { ...base.headers, 'x-csrf-token': csrf() },
        });
        if (response.status === 429) {
          await sleep(20_000 * (attempt + 1));
          continue;
        }
        const json = await response.json().catch(() => null);
        const problem: string | undefined = json?.errors?.[0]?.message;
        if (!response.ok || !json || (problem && !json.data)) {
          throw new Error(`X answered ${response.status}${problem ? ` (${problem.slice(0, 160)})` : ''}`);
        }
        return json;
      }
      throw new Error('X is rate limiting requests. Try again in a few minutes.');
    }

    async function paginate(base: Template, vars: Record<string, unknown>, folderId?: string) {
      const ids: string[] = [];
      let cursor: string | undefined;
      let count: number | undefined = 100;
      for (;;) {
        let page: TimelinePage;
        try {
          const json = await request(base, count ? { ...vars, cursor, count } : { ...vars, cursor });
          page = parseTimeline(json);
          const problem = (json as { errors?: { message?: string }[] }).errors?.[0];
          if (problem && !page.bookmarks.length) throw new Error(`X couldn't load your bookmarks${problem.message ? ` (${problem.message.slice(0, 160)})` : ''}`);
        } catch (error) {
          if (count && !cursor) {
            count = undefined;
            continue;
          }
          throw Object.assign(error as Error, { firstPage: !cursor });
        }
        post({ kind: 'page', bookmarks: page.bookmarks, folderId });
        ids.push(...page.bookmarks.map((b) => b.id));
        if (!page.bookmarks.length || !page.cursor || page.cursor === cursor) return ids;
        cursor = page.cursor;
        await sleep(500);
      }
    }

    async function scrollSync() {
      post({ kind: 'sync-status', phase: 'need-foreground' });
      const startedAt = Date.now();
      if (isNewSite()) {
        const askedAt = Date.now();
        while (lastPageAt < askedAt && Date.now() - askedAt < 12_000) {
          window.scrollTo(0, document.documentElement.scrollHeight);
          await sleep(500);
        }
        if (template && lastPageAt >= askedAt) {
          await paginate(template, {});
          return;
        }
      } else if (!lastPageAt) {
        await sleep(8000);
      }
      if (!lastPageAt) throw new Error("Couldn't find your bookmarks on X. Check that you're logged in. If you are, X may have changed its site and magpie needs an update.");
      lastPageAt = Date.now();
      while (Date.now() - lastPageAt < 10_000) {
        if (Date.now() - startedAt > 30 * 60_000) throw new Error('Reading your bookmarks took too long. Sync again to continue.');
        window.scrollTo(0, document.documentElement.scrollHeight);
        await sleep(1200);
      }
    }

    async function syncBookmarks() {
      let base = template;
      for (let waited = 0; !base && waited < 20_000; waited += 250) {
        await sleep(250);
        base = template ?? buildTemplate('BookmarkTimeline', { count: 20 });
      }
      if (!base) return scrollSync();
      try {
        await paginate(base, {});
      } catch (error) {
        if (!(error as { firstPage?: boolean }).firstPage) throw error;
        await scrollSync();
      }
    }

    async function readFolderList() {
      const base = buildTemplate('bookmarkFolderPagesQuery', {});
      if (!base) return;
      let cursor: string | undefined;
      for (let page = 0; page < 50; page++) {
        const json = await request(base, { cursor });
        const folders = parseFolders(json);
        if (!folders.length) return;
        post({ kind: 'folders', folders, append: page > 0 });
        const next = nextFolderPage(json);
        if (!next || next === cursor) return;
        cursor = next;
      }
    }

    async function syncFolders(folderIds: string[]) {
      let base = folderTemplate;
      for (let waited = 0; !base && waited < 20_000; waited += 250) {
        await sleep(250);
        base = folderTemplate ?? buildTemplate('bookmarkCollectionQuery', { count: 20 });
      }
      if (!base) throw new Error("X didn't load the folder page");
      const key = base.url.includes('/bookmarkCollectionQuery') ? 'bookmarkCollectionId' : 'bookmark_collection_id';
      for (const folderId of folderIds) {
        const ids = await paginate(base, { [key]: folderId }, folderId);
        post({ kind: 'folder-snapshot', folderId, ids });
      }
    }

    async function runSync(phase: 'main' | 'folders', folderIds: string[]) {
      if (syncing) return;
      syncing = true;
      try {
        if (phase === 'main') {
          await syncBookmarks();
          await readFolderList().catch(() => {});
          post({ kind: 'sync-status', phase: 'main-done' });
        } else {
          await syncFolders(folderIds).catch((error: unknown) => {
            post({ kind: 'sync-status', phase: 'warning', message: `Folders weren't synced: ${error instanceof Error ? error.message : String(error)}` });
          });
          post({ kind: 'sync-status', phase: 'done' });
        }
      } catch (error) {
        post({ kind: 'sync-status', phase: 'error', message: (error as Error).message });
      } finally {
        syncing = false;
      }
    }

    async function findDeleteId(op: string) {
      if (queryIds[op] || bundlesScanned) return;
      const bundles = performance
        .getEntriesByType('resource')
        .map((entry) => entry.name)
        .filter((name) => /abs\.twimg\.com\/[^?]*\.js/.test(name));
      if (!bundles.length) return;
      bundlesScanned = true;
      for (const bundle of bundles) {
        if (queryIds[op]) return;
        try {
          const source = await (await origFetch(bundle)).text();
          const match = /queryId:"([^"]+)",operationName:"DeleteBookmark"|id:`([^`]+)`,metadata:\{\},name:`BookmarkDelete`/.exec(source);
          const id = match?.[1] ?? match?.[2];
          if (id) queryIds[op] = id;
        } catch {
          // this bundle couldn't be read; the next one may have it
        }
      }
    }

    async function unbookmark(reqId: string, ids: string[]) {
      const newSite = isNewSite();
      const op = newSite ? 'BookmarkDelete' : 'DeleteBookmark';
      await findDeleteId(op);
      const queryId = idOf(op);
      for (let waited = 0; !authorization && waited < 10_000; waited += 250) await sleep(250);
      if (!authorization) {
        post({ kind: 'result', reqId, ok: [], failed: ids });
        return;
      }
      const ok: string[] = [];
      const failed: string[] = [];
      for (const id of ids) {
        try {
          const response = await origFetch(`${newSite ? NEW_API : '/i/api/graphql'}/${queryId}/${op}`, {
            method: 'POST',
            credentials: 'include',
            headers: {
              authorization,
              'x-csrf-token': csrf(),
              'x-twitter-auth-type': 'OAuth2Session',
              'content-type': 'application/json',
            },
            body: JSON.stringify({ variables: newSite ? { tweetId: id } : { tweet_id: id }, queryId }),
          });
          const json = await response.json().catch(() => null);
          (response.ok && !json?.errors?.length ? ok : failed).push(id);
        } catch {
          failed.push(id);
        }
        if (ids.length > 1) await sleep(300);
      }
      post({ kind: 'result', reqId, ok, failed });
    }

    window.addEventListener('message', (event) => {
      if (event.source !== window || event.data?.source !== BRIDGE_SOURCE) return;
      const command = event.data as BridgeCommand;
      if (command.kind === 'init') {
        for (const [op, id] of Object.entries(command.api.queryIds)) queryIds[op] ??= id;
      }
      if (command.kind === 'sync') void runSync(command.phase, command.folderIds);
      if (command.kind === 'unbookmark') void unbookmark(command.reqId, command.ids);
    });
  },
});
