import { describe, expect, test } from 'bun:test';
import { pickExamples, pickModel, readAnswer, systemPrompt, toBatches, toPrompt } from '../src/lib/ai';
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

describe('ai tagging', () => {
  const posts = [post('a', 'Partial indexes in Postgres'), post('b', 'A photo of my lunch'), post('c', 'Borrow checker tips')];
  const tags = ['Postgres', 'rust'];

  test('keeps only tags the person already has', () => {
    const raw = JSON.stringify({ posts: [{ n: 1, tags: ['postgres', 'databases'] }, { n: 2, tags: [] }, { n: 3, tags: ['rust', 'Rust'] }, { n: 9, tags: ['rust'] }] });
    expect([...readAnswer(raw, posts, tags, false)]).toEqual([['a', ['Postgres']], ['c', ['rust']]]);
  });

  test('accepts new tags only when allowed, and reuses them', () => {
    const raw = JSON.stringify({ posts: [{ n: 1, tags: ['Postgres'] }, { n: 2, tags: ['food'] }, { n: 3, tags: ['Food', 'x'.repeat(40)] }] });
    expect([...readAnswer(raw, posts, tags, true)]).toEqual([['a', ['Postgres']], ['b', ['food']], ['c', ['food']]]);
  });

  test('rejects an answer that is not JSON', () => {
    expect(() => readAnswer('sure, here you go', posts, tags, false)).toThrow();
  });

  test('describes posts by number with quoted text and link domains', () => {
    const prompt = toPrompt([post('a', 'Read this', { quoted: { handle: 'pg', text: 'Vacuum explained' }, links: [{ url: 'https://example.com/a', display: 'example.com/a', domain: 'example.com' }] })], tags);
    expect(prompt).toContain('- Postgres\n- rust');
    expect(prompt).toContain('"n": 1');
    expect(prompt).toContain('@pg: Vacuum explained');
    expect(prompt).toContain('example.com');
    expect(prompt).not.toContain('https://example.com/a');
  });

  test('shows the model posts the person tagged themselves, not ones the AI tagged', () => {
    const library = [
      post('a', 'You are a senior editor.\nRewrite this.', { tags: ['prompt'], order: 2 }),
      post('b', 'x'.repeat(300), { tags: ['prompt'], order: 1 }),
      post('c', 'Tagged by the AI', { tags: ['prompt'], aiTags: ['prompt'], order: 3 }),
      post('d', 'Other tag', { tags: ['misc'] }),
    ];
    const examples = pickExamples(library, ['prompt']);
    expect([...examples.keys()]).toEqual(['prompt']);
    expect(examples.get('prompt')).toEqual(['You are a senior editor. Rewrite this.', `${'x'.repeat(240)}…`]);
    expect(toPrompt(posts, ['prompt'], examples)).toContain('- prompt\n  filed here: "You are a senior editor. Rewrite this."');
  });

  test('splits posts into batches by count and by length', () => {
    expect(toBatches(Array.from({ length: 45 }, (_, i) => post(String(i), 'short'))).map((b) => b.length)).toEqual([20, 20, 5]);
    expect(toBatches([post('a', 'x'.repeat(9000)), post('b', 'x'.repeat(9000)), post('c', 'short')]).map((b) => b.length)).toEqual([1, 2]);
  });

  test('only allows new tags in the prompt when asked', () => {
    expect(systemPrompt(false)).toContain('Only use tags from the list');
    expect(systemPrompt(true)).toContain('one new tag');
  });

  test('keeps the chosen model, then falls back to a preferred or first one', () => {
    const models = [{ id: 'claude-haiku-5-5', name: 'Haiku' }, { id: 'claude-opus-5-5', name: 'Opus' }];
    expect(pickModel(models, 'anthropic', 'claude-haiku-5-5')).toBe('claude-haiku-5-5');
    expect(pickModel(models, 'anthropic', 'gone')).toBe('claude-opus-5-5');
    expect(pickModel([{ id: 'gpt-9', name: 'gpt-9' }, { id: 'gpt-9-mini', name: 'gpt-9-mini' }], 'openai')).toBe('gpt-9-mini');
    expect(pickModel([{ id: 'x', name: 'x' }], 'openai')).toBe('x');
  });
});
