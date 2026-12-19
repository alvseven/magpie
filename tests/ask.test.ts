import { afterEach, describe, expect, test } from 'bun:test';
import { ask, findPosts, readPlan, readReply, toQuestion } from '../src/lib/ask';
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

  test('with only a person or a period, returns the newest posts, capped', () => {
    const library = Array.from({ length: 60 }, (_, i) => post(String(i), 'text', { order: i, authorHandle: 'writer', createdAt: Date.parse('2024-05-02T12:00:00') }));

    const byPerson = findPosts(library, plan({ authors: ['writer'] }));
    expect(byPerson.posts).toHaveLength(40);
    expect(byPerson.posts[0]?.id).toBe('59');

    const byPeriod = findPosts(library, plan({ after: '2024-05-01', date: 'posted' }));
    expect(byPeriod.posts).toHaveLength(40);
  });

  test('without a topic, a person or a period, finds nothing', () => {
    const library = Array.from({ length: 60 }, (_, i) => post(String(i), 'text', { order: i }));

    expect(findPosts(library, plan())).toEqual({ posts: [], total: 0 });
    expect(findPosts(library, plan({ terms: ['  ', '!!!'] }))).toEqual({ posts: [], total: 0 });
    expect(findPosts(library, plan({ after: 'yesterday', before: 'soon' }))).toEqual({ posts: [], total: 0 });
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

describe('what a question sends', () => {
  const settings = { provider: 'openai', apiKey: 'test-key-not-real', model: 'test-model', allowNew: false } as const;
  const realFetch = globalThis.fetch;
  const standIn = (answer: (url: Parameters<typeof fetch>[0], init?: RequestInit) => Promise<Response>) => {
    globalThis.fetch = Object.assign(answer, { preconnect: realFetch.preconnect });
  };

  type Sent = { body: string; headers: Headers; url: string };

  // Answers in the provider's place: first with a search plan, then with an answer.
  const provider = (plan: Partial<Plan>, onRequest?: (count: number) => void) => {
    const sent: Sent[] = [];
    const reply = (content: string) => Response.json({ choices: [{ finish_reason: 'stop', message: { content } }] });

    standIn(async (url, init) => {
      if (init?.signal?.aborted) throw new DOMException('stopped', 'AbortError');
      sent.push({ body: String(init?.body), headers: new Headers(init?.headers), url: String(url) });
      onRequest?.(sent.length);
      return sent.length === 1 ? reply(JSON.stringify(plan)) : reply(JSON.stringify({ answer: 'Here [1].', posts: [1] }));
    });

    return sent;
  };

  const request = (sent: Sent[], index: number) => {
    const found = sent[index];
    if (!found) throw new Error(`request ${index + 1} was never made`);
    return found;
  };

  const library = (count: number, text: string) =>
    Array.from({ length: count }, (_, index) => post(String(index), `${text} ${index}`, { order: index, authorHandle: 'writer' }));

  const posts = (request: Sent) => {
    const content = (JSON.parse(request.body) as { messages: { content: string }[] }).messages[1]?.content ?? '';
    return JSON.parse(content.slice(content.indexOf('['), content.lastIndexOf(']') + 1)) as Record<string, unknown>[];
  };

  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  test('asks the provider twice, and only the provider', async () => {
    const sent = provider({ terms: ['rust'] });

    const answer = await ask(settings, 'what did I save about rust?', library(3, 'rust'), ['dev'], new AbortController().signal, () => {});

    expect(sent.map((request) => request.url)).toEqual(Array(2).fill('https://api.openai.com/v1/chat/completions'));
    expect(answer.read).toBe(3);
  });

  test('sends the key in the header and nowhere in what it writes', async () => {
    const sent = provider({ terms: ['rust'] });

    await ask(settings, 'rust?', library(3, 'rust'), [], new AbortController().signal, () => {});

    for (const request of sent) {
      expect(request.headers.get('authorization')).toBe('Bearer test-key-not-real');
      expect(request.body).not.toContain('test-key-not-real');
    }
  });

  test('sends no posts with the first request', async () => {
    const sent = provider({ terms: ['rust'] });

    await ask(settings, 'rust?', library(3, 'a post about rust'), ['dev'], new AbortController().signal, () => {});

    expect(request(sent, 0).body).not.toContain('a post about rust');
    expect(request(sent, 0).body).toContain('dev');
  });

  test('sends at most 40 posts when more match', async () => {
    const sent = provider({ terms: ['rust'] });

    await ask(settings, 'rust?', library(120, 'rust'), [], new AbortController().signal, () => {});

    expect(posts(request(sent, 1))).toHaveLength(40);
  });

  test('sends only the listed fields of a post', async () => {
    const sent = provider({ terms: ['rust'] });
    const saved = post('1', 'rust', {
      authorAvatar: 'https://example.invalid/avatar.png',
      links: [{ url: 'https://example.invalid/private/path', display: '', domain: 'example.invalid' }],
      media: [{ type: 'photo', thumb: 'https://example.invalid/photo.jpg' }],
      quoted: { handle: 'quoted', text: 'a quoted post' },
      tags: ['dev'],
      createdAt: Date.parse('2024-05-02T12:00:00'),
      bookmarkedAt: Date.parse('2024-05-03T12:00:00'),
    });

    await ask(settings, 'rust?', [saved], [], new AbortController().signal, () => {});

    const allowed = new Set(['n', 'author', 'text', 'posted', 'saved', 'quoting', 'links', 'tags']);
    for (const sentPost of posts(request(sent, 1))) expect(Object.keys(sentPost).filter((key) => !allowed.has(key))).toEqual([]);
    expect(request(sent, 1).body).not.toContain('avatar.png');
    expect(request(sent, 1).body).not.toContain('/private/path');
    expect(request(sent, 1).body).not.toContain('photo.jpg');
  });

  test('makes no second request when nothing matches', async () => {
    const sent = provider({ terms: ['zebra'] });

    const answer = await ask(settings, 'zebra?', library(3, 'rust'), [], new AbortController().signal, () => {});

    expect(sent).toHaveLength(1);
    expect(answer.read).toBe(0);
  });

  test('sends no posts for a question with no topic, person or period', async () => {
    const sent = provider({ terms: [], authors: [], after: '', before: '' });

    const answer = await ask(settings, 'hi', library(60, 'a private post'), [], new AbortController().signal, () => {});

    expect(sent).toHaveLength(1);
    expect(request(sent, 0).body).not.toContain('a private post');
    expect(answer.read).toBe(0);
    expect(answer.parts).toEqual([{ text: expect.stringContaining('a topic, a person or a time range') }]);
  });

  test('sends no posts once the question was stopped', async () => {
    const controller = new AbortController();
    const sent = provider({ terms: ['rust'] }, (count) => {
      if (count === 1) controller.abort();
    });

    const outcome = await ask(settings, 'rust?', library(3, 'rust'), [], controller.signal, () => {}).then(
      () => 'answered',
      () => 'stopped',
    );

    expect(outcome).toBe('stopped');
    expect(sent).toHaveLength(1);
  });
});
