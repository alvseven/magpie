import Dexie from 'dexie';
import type { Table } from 'dexie';
import type { Bookmark, Folder, ParsedBookmark, SyncState, Tag } from './types';

export interface AiRun {
  at: number;
  items: { id: string; tags: string[] }[];
  created: string[];
}

interface Meta {
  key: string;
  value: unknown;
}

class MagpieDB extends Dexie {
  bookmarks!: Table<Bookmark, string>;
  folders!: Table<Folder, string>;
  tags!: Table<Tag, string>;
  meta!: Table<Meta, string>;

  constructor() {
    super('magpie');
    this.version(1).stores({
      bookmarks: 'id, authorHandle, status, lastSeenAt, *tags, *folderIds',
      folders: 'id',
      tags: 'name',
      meta: 'key',
    });
  }
}

export const db = new MagpieDB();

export async function getMeta<T>(key: string): Promise<T | undefined> {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a key is only ever written by setMeta with the matching type
  return (await db.meta.get(key))?.value as T | undefined;
}

export function setMeta(key: string, value: unknown) {
  return db.meta.put({ key, value });
}

export async function getSync(): Promise<SyncState> {
  return (await getMeta<SyncState>('sync')) ?? { status: 'idle' };
}

function merge(existing: Bookmark | undefined, p: ParsedBookmark, now: number, folderId?: string): Bookmark {
  const folderIds = new Set(existing?.folderIds ?? []);
  if (folderId) folderIds.add(folderId);
  const fromMainTimeline = !folderId;
  const order = fromMainTimeline || !existing ? Number(p.sortIndex ?? 0) || now : existing.order;
  const bookmarkedAt = fromMainTimeline || !existing ? p.bookmarkedAt : existing.bookmarkedAt;
  const kept = {
    order,
    bookmarkedAt,
    tags: existing?.tags ?? [],
    aiTags: existing?.aiTags,
    folderIds: [...folderIds],
    firstSeenAt: existing?.firstSeenAt ?? now,
    lastSeenAt: now,
  };
  const { unavailable, ...content } = p;
  if (unavailable) {
    return existing
      ? { ...existing, ...kept, status: 'unavailable', reason: p.reason }
      : { ...content, ...kept, status: 'unavailable' };
  }
  return { ...content, ...kept, status: 'ok', reason: undefined };
}

export async function upsertBookmarks(parsed: ParsedBookmark[], folderId?: string) {
  if (!parsed.length) return;
  const now = Date.now();
  await db.transaction('rw', db.bookmarks, async () => {
    const existing = await db.bookmarks.bulkGet(parsed.map((p) => p.id));
    await db.bookmarks.bulkPut(parsed.map((p, i) => merge(existing[i], p, now, folderId)));
  });
}

export async function applyFolderSnapshot(folderId: string, ids: string[]) {
  const keep = new Set(ids);
  await db.bookmarks
    .where('folderIds')
    .equals(folderId)
    .filter((b) => !keep.has(b.id))
    .modify((b) => {
      b.folderIds = b.folderIds.filter((f) => f !== folderId);
    });
}

export async function markMissingAsGone(syncStartedAt: number) {
  await db.bookmarks
    .where('lastSeenAt')
    .below(syncStartedAt)
    .filter((b) => b.status !== 'gone')
    .modify({ status: 'gone', reason: 'No longer in your X bookmarks' });
}

export async function addTag(ids: string[], name: string) {
  const tag = name.trim();
  if (!tag) return;
  await db.transaction('rw', db.bookmarks, db.tags, async () => {
    if (!(await db.tags.get(tag))) await db.tags.put({ name: tag, createdAt: Date.now() });
    await db.bookmarks.where('id').anyOf(ids).modify((b) => {
      if (!b.tags.includes(tag)) b.tags = [...b.tags, tag];
    });
  });
}

function dropTags(b: Bookmark, names: string[]) {
  b.tags = b.tags.filter((t) => !names.includes(t));
  const ai = b.aiTags?.filter((t) => !names.includes(t));
  if (ai?.length) b.aiTags = ai;
  else delete b.aiTags;
}

export function removeTag(ids: string[], name: string) {
  return db.bookmarks.where('id').anyOf(ids).modify((b) => dropTags(b, [name]));
}

export async function deleteTag(name: string) {
  await db.transaction('rw', db.bookmarks, db.tags, async () => {
    await db.bookmarks.where('tags').equals(name).modify((b) => dropTags(b, [name]));
    await db.tags.delete(name);
  });
}

export function applyAiTags(picks: Map<string, string[]>, runAt: number) {
  return db.transaction('rw', db.bookmarks, db.tags, db.meta, async () => {
    const saved = await getMeta<AiRun>('ai-run');
    const run = saved?.at === runAt ? saved : { at: runAt, items: [], created: [] };
    const names = new Set(await db.tags.toCollection().primaryKeys());
    let count = 0;
    for (const b of await db.bookmarks.bulkGet([...picks.keys()])) {
      const tags = b && picks.get(b.id);
      if (!b || !tags || b.status !== 'ok' || b.tags.length) continue;
      for (const name of tags) {
        if (names.has(name)) continue;
        names.add(name);
        run.created.push(name);
        await db.tags.put({ name, createdAt: Date.now() });
      }
      await db.bookmarks.update(b.id, { tags, aiTags: tags });
      run.items.push({ id: b.id, tags });
      count++;
    }
    if (count) await setMeta('ai-run', run);
    return count;
  });
}

export function undoAiRun() {
  return db.transaction('rw', db.bookmarks, db.tags, db.meta, async () => {
    const run = await getMeta<AiRun>('ai-run');
    if (!run) return;
    for (const item of run.items) {
      await db.bookmarks.where('id').equals(item.id).modify((b) => dropTags(b, item.tags.filter((t) => b.aiTags?.includes(t))));
    }
    for (const name of run.created) {
      if (!(await db.bookmarks.where('tags').equals(name).count())) await db.tags.delete(name);
    }
    await db.meta.delete('ai-run');
  });
}

export function keepAiTags(ids: string[]) {
  return db.bookmarks.where('id').anyOf(ids).modify((b) => {
    delete b.aiTags;
  });
}
