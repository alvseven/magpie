import Dexie, { type Table } from 'dexie';
import type { Bookmark, Folder, ParsedBookmark, SyncState, Tag } from './types';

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

export function removeTag(ids: string[], name: string) {
  return db.bookmarks.where('id').anyOf(ids).modify((b) => {
    b.tags = b.tags.filter((t) => t !== name);
  });
}

export async function deleteTag(name: string) {
  await db.transaction('rw', db.bookmarks, db.tags, async () => {
    await db.bookmarks.where('tags').equals(name).modify((b) => {
      b.tags = b.tags.filter((t) => t !== name);
    });
    await db.tags.delete(name);
  });
}
