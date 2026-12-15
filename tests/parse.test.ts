import { describe, expect, test } from 'bun:test';
import { applyFilters, parseQuery, pickRediscover } from '../src/lib/filter';
import type { Filters } from '../src/lib/filter';
import { bookmarkedAtFromSortIndex, nextFolderPage, parseFolders, parseTimeline } from '../src/lib/parse';
import { formatForCopy } from '../src/lib/format';
import type { Bookmark } from '../src/lib/types';

const savedAt = Date.UTC(2026, 10, 1);
const sortIndex = (BigInt(savedAt) << 20n).toString();

const tweet = (id: string, extra: object = {}) => ({
  entryId: `tweet-${id}`,
  sortIndex,
  content: {
    itemContent: {
      tweet_results: {
        result: {
          __typename: 'Tweet',
          rest_id: id,
          core: { user_results: { result: { rest_id: '9', core: { screen_name: 'Ana', name: 'Ana Dev' }, avatar: { image_url: 'https://pbs.twimg.com/a.jpg' } } } },
          views: { count: '1200' },
          legacy: {
            full_text: 'Postgres indexing tips &amp; tricks https://t.co/abc https://t.co/img',
            created_at: 'Wed Oct 10 20:19:24 +0000 2018',
            favorite_count: 42,
            retweet_count: 3,
            reply_count: 1,
            entities: {
              urls: [{ url: 'https://t.co/abc', expanded_url: 'https://www.example.com/post', display_url: 'example.com/post' }],
              media: [{ url: 'https://t.co/img', type: 'photo', media_url_https: 'https://pbs.twimg.com/m.jpg' }],
            },
            extended_entities: { media: [{ url: 'https://t.co/img', type: 'photo', media_url_https: 'https://pbs.twimg.com/m.jpg' }] },
          },
          ...extra,
        },
      },
    },
  },
});

const timeline = (entries: object[]) => ({
  data: { bookmark_timeline_v2: { timeline: { instructions: [{ type: 'TimelineAddEntries', entries }] } } },
});

describe('parseTimeline', () => {
  test('reads a post, its author, links, media and cursor', () => {
    const page = parseTimeline(
      timeline([tweet('1'), { entryId: 'cursor-bottom-1', content: { value: 'NEXT', cursorType: 'Bottom' } }]),
    );
    expect(page.cursor).toBe('NEXT');
    const b = page.bookmarks[0]!;
    expect(b).toMatchObject({
      id: '1',
      unavailable: false,
      authorHandle: 'Ana',
      authorName: 'Ana Dev',
      text: 'Postgres indexing tips & tricks https://www.example.com/post',
      likes: 42,
      views: 1200,
      kinds: ['image', 'link'],
      bookmarkedAt: savedAt,
    });
    expect(b.links[0]?.domain).toBe('example.com');
    expect(b.createdAt).toBe(Date.UTC(2018, 9, 10, 20, 19, 24));
  });

  test('unwraps visibility wrappers and legacy user fields', () => {
    const entry = tweet('2');
    const result = entry.content.itemContent.tweet_results.result as any;
    result.core.user_results.result = { rest_id: '9', legacy: { screen_name: 'old', name: 'Old Shape', profile_image_url_https: 'x' } };
    entry.content.itemContent.tweet_results.result = { __typename: 'TweetWithVisibilityResults', tweet: result } as any;
    expect(parseTimeline(timeline([entry])).bookmarks[0]).toMatchObject({ authorHandle: 'old', unavailable: false });
  });

  test('uses the title and preview of an article post', () => {
    const entry = tweet('7', { article: { article_results: { result: { title: 'How indexes work &amp; why', preview_text: 'A short tour of B-trees.\nStart here' } } } });
    const legacy = (entry.content.itemContent.tweet_results.result as any).legacy;
    legacy.full_text = 'https://t.co/art';
    legacy.entities = { urls: [{ url: 'https://t.co/art', expanded_url: 'http://x.com/i/article/123', display_url: 'x.com/i/article/123' }] };
    legacy.extended_entities = undefined;
    const b = parseTimeline(timeline([entry])).bookmarks[0]!;
    expect(b.text).toBe('How indexes work &amp; why\n\nA short tour of B-trees.\nStart here…');
    expect(b.links[0]?.url).toBe('http://x.com/i/article/123');
    expect(b.kinds).toEqual(['link']);
  });

  test('prefers long-form note text', () => {
    const entry = tweet('3', { note_tweet: { note_tweet_results: { result: { text: 'the full long post', entity_set: { urls: [] } } } } });
    expect(parseTimeline(timeline([entry])).bookmarks[0]?.text).toBe('the full long post');
  });

  test('flags tombstones and missing results as unavailable', () => {
    const tombstone = { entryId: 'tweet-4', sortIndex, content: { itemContent: { tweet_results: { result: { __typename: 'TweetTombstone', tombstone: { text: { text: 'This Post is from a suspended account.' } } } } } } };
    const missing = { entryId: 'tweet-5', sortIndex, content: { itemContent: { tweet_results: {} } } };
    const [a, b] = parseTimeline(timeline([tombstone, missing])).bookmarks;
    expect(a).toMatchObject({ id: '4', unavailable: true, reason: 'This Post is from a suspended account.' });
    expect(b).toMatchObject({ id: '5', unavailable: true });
  });

  test('returns nothing for an unexpected shape', () => {
    expect(parseTimeline({ data: {} })).toEqual({ bookmarks: [], cursor: undefined });
    expect(parseTimeline(null)).toEqual({ bookmarks: [], cursor: undefined });
  });
});

test('parseFolders reads the folder slice', () => {
  const json = { data: { viewer: { user_results: { result: { bookmark_collections_slice: { items: [{ id: '77', name: 'Design' }, { id: '', name: 'x' }] } } } } } };
  expect(parseFolders(json)).toEqual([{ id: '77', name: 'Design' }]);
});

test('bookmarkedAtFromSortIndex rejects implausible values', () => {
  expect(bookmarkedAtFromSortIndex('12345')).toBeUndefined();
  expect(bookmarkedAtFromSortIndex(undefined)).toBeUndefined();
  expect(bookmarkedAtFromSortIndex(sortIndex, savedAt + 1000)).toBe(savedAt);
});

const make = (over: Partial<Bookmark>): Bookmark => ({
  id: '1', status: 'ok', order: 1, tags: [], folderIds: [], firstSeenAt: 0, lastSeenAt: 0, authorId: '', authorHandle: 'ana', authorName: 'Ana',
  authorAvatar: '', text: '', createdAt: 0, likes: 0, reposts: 0, replies: 0, views: 0, media: [], links: [], kinds: ['text'], isReply: false, ...over,
});

const base: Filters = { view: { type: 'all' }, query: '', kind: 'all', period: 'any', sort: 'saved-desc' };
const now = Date.UTC(2026, 11, 5);
const list = [
  make({ id: 'a', order: 3, authorHandle: 'Ana', text: 'Postgres indexing', likes: 5, createdAt: now - 2 * 86_400_000, tags: ['db'] }),
  make({ id: 'b', order: 2, authorHandle: 'bob', text: 'CSS grid', likes: 50, createdAt: now - 400 * 86_400_000, kinds: ['image'], folderIds: ['f1'] }),
  make({ id: 'c', order: 1, authorHandle: 'bob', text: 'gone post', status: 'gone' }),
];
const ids = (f: Partial<Filters>) => applyFilters(list, { ...base, ...f }, now).map((b) => b.id);

describe('filters', () => {
  test('parseQuery separates handles from terms', () => {
    expect(parseQuery('from:@Ana @bob postgres')).toEqual({ handles: ['ana', 'bob'], terms: ['postgres'] });
  });
  test('views', () => {
    expect(ids({})).toEqual(['a', 'b']);
    expect(ids({ view: { type: 'untagged' } })).toEqual(['b']);
    expect(ids({ view: { type: 'unavailable' } })).toEqual(['c']);
    expect(ids({ view: { type: 'folder', id: 'f1' } })).toEqual(['b']);
    expect(ids({ view: { type: 'tag', id: 'db' } })).toEqual(['a']);
  });
  test('search, type, period and sort', () => {
    expect(ids({ query: '@ana' })).toEqual(['a']);
    expect(ids({ query: 'from:bob grid' })).toEqual(['b']);
    expect(ids({ query: 'nothing' })).toEqual([]);
    expect(ids({ kind: 'image' })).toEqual(['b']);
    expect(ids({ period: 'week' })).toEqual(['a']);
    expect(ids({ period: 'older' })).toEqual(['b']);
    expect(ids({ sort: 'likes' })).toEqual(['b', 'a']);
    expect(ids({ sort: 'saved-asc' })).toEqual(['b', 'a']);
    const undated = make({ id: 'u', status: 'unavailable', createdAt: 0 });
    const sorted = (sort: Filters['sort']) => applyFilters([undated, ...list], { ...base, sort }, now).map((b) => b.id);
    expect(sorted('posted-asc')).toEqual(['b', 'a', 'u']);
    expect(sorted('posted-desc')).toEqual(['a', 'b', 'u']);
  });
  test('rediscover picks distinct available bookmarks', () => {
    const picks = pickRediscover(list, 3, now);
    expect(picks.sort()).toEqual(['a', 'b']);
  });
});

describe('copy', () => {
  test('formats a post as plain text', () => {
    const post = make({
      id: '42',
      authorName: 'Ana Dev',
      authorHandle: 'ana',
      text: 'Partial indexes are underrated',
      createdAt: Date.UTC(2026, 9, 3, 12),
      quoted: { handle: 'bob', text: 'Indexes?' },
      media: [{ type: 'photo', thumb: 'https://pbs.twimg.com/m.jpg' }],
    });
    expect(formatForCopy(post)).toBe(
      ['Ana Dev (@ana) · Oct 3, 2026', 'Partial indexes are underrated', 'Quoting @bob:\nIndexes?', 'https://pbs.twimg.com/m.jpg', 'https://x.com/ana/status/42'].join('\n\n'),
    );
  });
});

const newPost = (id: string, extra: object = {}) => ({
  __typename: 'Tweet',
  rest_id: id,
  core: { user_results: { result: { __typename: 'User', rest_id: '9', core: { screen_name: 'Ana', name: 'Ana Dev' }, avatar: { image_url: 'https://pbs.twimg.com/a.jpg' } } } },
  counts: { favorite_count: 42, retweet_count: 3, reply_count: 1 },
  details: { created_at_ms: 1_539_202_764_000, full_text: 'Postgres indexing tips &amp; tricks https://t.co/abc https://t.co/img' },
  legacy: { lang: 'en', entities: { urls: [{ expanded_url: 'https://www.example.com/post' }] } },
  url_entities: [{ url: 'https://t.co/abc', expanded_url: 'https://www.example.com/post', display_url: 'example.com/post' }],
  media_entities2: [{ type: 'photo', media_url_https: 'https://pbs.twimg.com/m.jpg', original_info: { width: 10, height: 20 } }],
  views: { count: '1200' },
  ...extra,
});

const newEntry = (id: string, result: object | null) => ({
  entry_id: `tweet-${id}`,
  sort_index: sortIndex,
  content: { __typename: 'TimelineTimelineItem', itemContent: { __typename: 'TimelineTweet', tweet_results: { rest_id: id, result } } },
});

describe("X's new site", () => {
  test('reads the same post the same way as the old site', () => {
    const cursor = { entry_id: 'cursor-bottom-1', sort_index: '1', content: { __typename: 'TimelineTimelineCursor', cursor_type: 'Bottom', value: 'NEXT' } };
    const page = parseTimeline(timeline([newEntry('1', newPost('1')), cursor]));
    const [old] = parseTimeline(timeline([tweet('1')])).bookmarks;
    const [post] = page.bookmarks;
    expect(page.cursor).toBe('NEXT');
    expect(post?.text).toBe('Postgres indexing tips & tricks https://www.example.com/post');
    expect(post?.bookmarkedAt).toBe(savedAt);
    expect({ ...post, media: undefined }).toEqual({ ...old, media: undefined });
    expect(post?.media).toEqual([{ type: 'photo', thumb: 'https://pbs.twimg.com/m.jpg', videoUrl: undefined, width: 10, height: 20 }]);
  });

  test('reads long posts, quotes, replies and limited-visibility posts', () => {
    const result = newPost('1', {
      note_tweet: { note_tweet_results: { result: { text: 'The long version', entity_set: { urls: [] } } } },
      quoted_tweet_results: { result: newPost('2', { details: { full_text: 'Quoted' }, media_entities2: [], url_entities: [] }) },
      reply_to_results: { rest_id: '7' },
    });
    const [post] = parseTimeline(timeline([newEntry('1', { __typename: 'TweetWithVisibilityResults', tweet: result })])).bookmarks;
    expect(post).toMatchObject({ text: 'The long version', quoted: { handle: 'Ana', text: 'Quoted' }, isReply: true, unavailable: false });
  });

  test('marks missing posts as unavailable, but stops on a format it does not know', () => {
    const page = parseTimeline(timeline([newEntry('1', null), newEntry('2', { __typename: 'TweetUnavailable', message: 'Gone' })]));
    expect(page.bookmarks.map((b) => [b.id, b.unavailable])).toEqual([['1', true], ['2', true]]);
    expect(() => parseTimeline(timeline([newEntry('3', { __typename: 'Tweet', rest_id: '3' })]))).toThrow();
  });

  test('reads folders and the next page of them', () => {
    const json = { data: { viewer_v2: { user_results: { result: { bookmark_collections_slice: { items: [{ id: '5', name: 'Work' }], slice_info: { next_cursor: 'MORE' } } } } } } };
    expect(parseFolders(json)).toEqual([{ id: '5', name: 'Work' }]);
    expect(nextFolderPage(json)).toBe('MORE');
    expect(nextFolderPage({ data: {} })).toBeUndefined();
  });
});
