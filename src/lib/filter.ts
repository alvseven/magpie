import type { Bookmark, MediaKind } from './types';

export type View =
  | { type: 'all' }
  | { type: 'untagged' }
  | { type: 'ai' }
  | { type: 'ask' }
  | { type: 'unavailable' }
  | { type: 'folder'; id: string }
  | { type: 'tag'; id: string }
  | { type: 'author'; id: string };

export type Sort = 'saved-desc' | 'saved-asc' | 'posted-desc' | 'posted-asc' | 'likes';
export type Period = 'any' | 'week' | 'month' | 'year' | 'older';

export interface Filters {
  view: View;
  query: string;
  kind: MediaKind | 'all';
  period: Period;
  sort: Sort;
}

const DAY = 86_400_000;

export function parseQuery(query: string) {
  const handles: string[] = [];
  const terms: string[] = [];
  for (const token of query.toLowerCase().split(/\s+/).filter(Boolean)) {
    const handle = /^(?:from:@?|@)([a-z0-9_]+)$/.exec(token);
    if (handle?.[1]) handles.push(handle[1]);
    else terms.push(token);
  }
  return { handles, terms };
}

function inView(b: Bookmark, view: View) {
  if (view.type === 'ask') return false;
  if (view.type === 'unavailable') return b.status !== 'ok';
  if (view.type === 'all') return b.status !== 'gone';
  if (b.status !== 'ok') return false;
  if (view.type === 'author') return b.authorHandle.toLowerCase() === view.id.toLowerCase();
  if (view.type === 'untagged') return b.tags.length === 0;
  if (view.type === 'ai') return Boolean(b.aiTags?.length);
  if (view.type === 'folder') return b.folderIds.includes(view.id);
  if (view.type === 'tag') return b.tags.includes(view.id);
  return true;
}

function inPeriod(b: Bookmark, period: Period, now: number) {
  if (period === 'any') return true;
  if (!b.createdAt) return false;
  const age = now - b.createdAt;
  if (period === 'week') return age <= 7 * DAY;
  if (period === 'month') return age <= 30 * DAY;
  if (period === 'year') return age <= 365 * DAY;
  return age > 365 * DAY;
}

const undatedLast = (a: Bookmark, b: Bookmark) => Number(!a.createdAt) - Number(!b.createdAt);

const sorters: Record<Sort, (a: Bookmark, b: Bookmark) => number> = {
  'saved-desc': (a, b) => b.order - a.order,
  'saved-asc': (a, b) => a.order - b.order,
  'posted-desc': (a, b) => undatedLast(a, b) || b.createdAt - a.createdAt,
  'posted-asc': (a, b) => undatedLast(a, b) || a.createdAt - b.createdAt,
  likes: (a, b) => b.likes - a.likes,
};

export function applyFilters(all: Bookmark[], f: Filters, now = Date.now()) {
  const { handles, terms } = parseQuery(f.query);
  return all
    .filter((b) => {
      if (!inView(b, f.view)) return false;
      if (f.kind !== 'all' && !b.kinds.includes(f.kind) && !(f.kind === 'video' && b.kinds.includes('gif'))) return false;
      if (!inPeriod(b, f.period, now)) return false;
      if (handles.length && !handles.includes(b.authorHandle.toLowerCase())) return false;
      if (!terms.length) return true;
      const haystack = [b.text, b.authorName, b.authorHandle, b.quoted?.text, b.quoted?.handle, ...b.links.map((l) => l.url), ...b.tags]
        .join(' ')
        .toLowerCase();
      return terms.every((t) => haystack.includes(t));
    })
    .sort(sorters[f.sort]);
}

export function pickRediscover(all: Bookmark[], count: number, now = Date.now(), random = Math.random) {
  const ok = all.filter((b) => b.status === 'ok');
  const old = ok.filter((b) => now - (b.bookmarkedAt ?? b.createdAt) > 30 * DAY);
  const pool = old.length >= count ? old : ok;
  const picks: string[] = [];
  const candidates = [...pool];
  while (picks.length < count && candidates.length) {
    const [pick] = candidates.splice(Math.floor(random() * candidates.length), 1);
    if (pick) picks.push(pick.id);
  }
  return picks;
}
