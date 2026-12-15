import { describe, expect, test } from 'bun:test';
import { findPosts, readPlan, readReply, toQuestion } from '../src/lib/ask';
import type { Plan } from '../src/lib/ask';
import type { Bookmark } from '../src/lib/types';

const post = (id: string, text: string, extra: Partial<Bookmark> = {}): Bookmark => ({
  id,
  status: 'ok',
  order: 0,
  tags: [],
  folderIds: [],
  firstSeenAt: 0,
  lastSeenAt: 0,
  authorId: '1',
  authorHandle: 'someone',
  authorName: 'Someone',
  authorAvatar: '',
  text,
  createdAt: 0,
  likes: 0,
  reposts: 0,
  replies: 0,
  views: 0,
  media: [],
  links: [],
  kinds: ['text'],
  isReply: false,
  ...extra,
});

const plan = (extra: Partial<Plan> = {}): Plan => ({ terms: [], authors: [], after: '', before: '', date: 'saved', ...extra });
const ids = (bookmarks: Bookmark[], p: Plan) => findPosts(bookmarks, p).posts.map((b) => b.id);
const noon = (day: string) => Date.parse(`${day}T12:00:00`);

describe('finding posts for a question', () => {
  test('ranks posts matching more and rarer terms first', () => {
    const library = [post('a', 'An index for every query'), post('b', 'Partial index in Postgres'), post('c', 'Index funds'), post('d', 'Lunch')];
    expect(ids(library, plan({ terms: ['index', 'postgres'] }))[0]).toBe('b');
    expect(ids(library, plan({ terms: ['index', 'postgres'] }))).not.toContain('d');
  });

  test('matches word starts, whole short words, accents and scripts without spaces', () => {
    const library = [post('a', 'Databases, explained'), post('b', 'He said it again'), post('c', 'New AI model'), post('d', 'Programação funcional'), post('e', '東京の地図です')];
    expect(ids(library, plan({ terms: ['database'] }))).toEqual(['a']);
    expect(ids(library, plan({ terms: ['ai'] }))).toEqual(['c']);
    expect(ids(library, plan({ terms: ['programacao'] }))).toEqual(['d']);
    expect(ids(library, plan({ terms: ['地図'] }))).toEqual(['e']);
  });

  test('finds posts by tag even when the text does not mention it', () => {
    expect(ids([post('a', 'Look at this', { tags: ['open-source'] }), post('b', 'Other')], plan({ terms: ['open-source'] }))).toEqual(['a']);
  });

  test('limits by author and by saved or posted day, both ends included', () => {
    const library = [
      post('a', 'One', { authorHandle: 'ana', bookmarkedAt: noon('2026-12-01'), createdAt: noon('2024-05-01') }),
      post('b', 'Two', { authorHandle: 'ana_2', bookmarkedAt: noon('2026-12-03'), createdAt: noon('2024-05-02') }),
      post('c', 'Three', { authorHandle: 'bob', bookmarkedAt: noon('2026-12-05'), createdAt: noon('2023-01-01') }),
    ];
    expect(ids(library, plan({ authors: ['@ana'] }))).toEqual(['a']);
    expect(ids(library, plan({ after: '2026-12-01', before: '2026-12-03' })).sort()).toEqual(['a', 'b']);
    expect(ids(library, plan({ after: '2024-05-02', date: 'posted' }))).toEqual(['b']);
  });

  test('without a topic, returns the newest posts, capped', () => {
    const library = Array.from({ length: 60 }, (_, i) => post(String(i), 'text', { order: i }));
    const found = findPosts(library, plan());
    expect(found.posts).toHaveLength(40);
    expect(found.posts[0]?.id).toBe('59');
  });

  test('skips posts removed from X and keeps long posts within the size limit', () => {
    expect(ids([post('a', 'rust', { status: 'gone' })], plan({ terms: ['rust'] }))).toEqual([]);
    const long = Array.from({ length: 40 }, (_, i) => post(String(i), `rust ${'x'.repeat(5000)}`));
    expect(findPosts(long, plan({ terms: ['rust'] })).posts).toHaveLength(21);
    expect(findPosts(long, plan({ terms: ['rust'] })).total).toBe(40);
  });
});

describe('question and answer', () => {
  const posts = [post('a', 'Alpha'), post('b', 'Beta'), post('c', 'Gamma')];
  const reply = (answer: string, cited: unknown[] = []) => readReply(JSON.stringify({ answer, posts: cited }), posts);

  test('numbers citations in the order they appear and adds uncited sources after', () => {
    expect(reply('See [3] and [1, 3].', [2, 3])).toEqual({
      parts: [{ text: 'See ' }, { id: 'c', n: 1 }, { text: ' and ' }, { id: 'a', n: 2 }, { id: 'c', n: 1 }, { text: '.' }],
      ids: ['c', 'a', 'b'],
      read: 3,
    });
  });

  test('expands citation ranges, within the posts that were sent', () => {
    for (const range of ['[2-3]', '[2 – 3]', '[2-900000000]']) {
      expect(reply(`See ${range}`).parts).toEqual([{ text: 'See ' }, { id: 'b', n: 1 }, { id: 'c', n: 2 }]);
    }
  });

  test('drops citations of posts that were never sent', () => {
    expect(reply('Yes [9].', [0, 12, 'x'])).toEqual({ parts: [{ text: 'Yes ' }, { text: '.' }], ids: [], read: 3 });
  });

  test('rejects answers that are empty or not JSON', () => {
    expect(() => reply('  ')).toThrow();
    expect(() => readReply('sure!', posts)).toThrow();
    expect(() => readPlan('null')).toThrow();
  });

  test('reads a plan even when fields are missing or of the wrong type', () => {
    expect(readPlan(JSON.stringify({ terms: ['a', 1], date: 'whenever' }))).toEqual(plan({ terms: ['a'] }));
  });

  test('sends clipped text and link domains, not addresses', () => {
    const sent = toQuestion('Why?', { posts: [post('a', 'x'.repeat(2000), { links: [{ url: 'https://example.com/secret', display: '', domain: 'example.com' }] })], total: 7 });
    expect(sent).toContain('1 of 7');
    expect(sent).toContain(`${'x'.repeat(1500)}…`);
    expect(sent).toContain('example.com');
    expect(sent).not.toContain('secret');
    expect(sent).toContain('Question: Why?');
  });
});
