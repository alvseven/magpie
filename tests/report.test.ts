import { describe, expect, test } from 'bun:test';
import { admit, clean, describeError, parseStack, scrub, toEvent } from '../src/lib/report';

describe('what an error report may say', () => {
  test('keeps the words that say what broke', () => {
    expect(scrub("Cannot read properties of undefined (reading 'legacy')")).toBe("Cannot read properties of undefined (reading 'legacy')");
    expect(scrub("Couldn't find your bookmarks on X. Check that you're logged in.")).toBe("Couldn't find your bookmarks on X. Check that you're logged in.");
    expect(scrub('X answered 403')).toBe('X answered 403');
  });

  test('drops quoted text, which can be a piece of a post or of an answer', () => {
    expect(scrub(`Unexpected token 'h', "hello wor"... is not valid JSON`)).toBe(`Unexpected token 'h', <text> is not valid JSON`);
    expect(scrub("No tag named 'my secret plans'")).toBe('No tag named <text>');
    expect(scrub('Bad value `the whole post`')).toBe('Bad value <text>');
  });

  // Chrome quotes a piece of the answer it could not read, and the piece has quotes of its own. These are V8's own
  // messages, from made-up answers. Bun words them differently, so they are written out here.
  test('drops the whole piece of an answer that Chrome quotes, whatever quotes are inside it', () => {
    const sent = [
      `Unexpected token 'o', ...""someone",oops,"zzzz"... is not valid JSON`,
      `Unexpected token 'h', "hello {"fu"... is not valid JSON`,
      `Unexpected token 'u', ...","pinned":undefined,"... is not valid JSON`,
      `Unexpected token 'm', "{"note": my secret "... is not valid JSON`,
      `Unexpected token 's', ..."22222222, someone sa"... is not valid JSON`,
      `Unexpected token '<', "<!DOCTYPE "... is not valid JSON`,
    ].map(scrub);
    for (const message of sent) expect(message).toMatch(/^Unexpected token (?:'\w'|<text>), <text> is not valid JSON$/);
    // when the bad character is itself a quote, the rest of the message goes with it
    expect(scrub('Unexpected token \'`\', "{"a":`tick someone`}" is not valid JSON')).toBe("Unexpected token '<text>");
    expect(scrub(`"undefined" is not valid JSON`)).toBe('<text> is not valid JSON');
    expect(scrub(`Expected ',' or '}' after property value in JSON at position 20 (line 1 column 21)`)).toBe(
      'Expected <text> or <text> after property value in JSON at position 20 (line 1 column 21)',
    );
  });

  test('drops everything from the first quote to the last one, not pair by pair', () => {
    expect(scrub('bad value "a"someone"b" in the answer')).toBe('bad value <text> in the answer');
    expect(scrub('bad value `a`someone"b` end')).toBe('bad value <text> end');
    expect(scrub('cut short "someone said')).toBe('cut short <text>');
  });

  // A word in single quotes that looks like a name stays, for messages like "reading 'length'". A handle or a tag
  // written that way would stay too. None of magpie's own messages quotes one, and the browser's only quote code names.
  test('keeps a name in single quotes, and only a name', () => {
    expect(scrub("Cannot read properties of null (reading 'length')")).toBe("Cannot read properties of null (reading 'length')");
    expect(scrub("No tag named 'two words'")).toBe('No tag named <text>');
  });

  test('drops keys, addresses, handles, emails and ids', () => {
    // a made-up key, in the shape a provider's error message quotes one
    expect(scrub('Incorrect API key provided: sk-proj-abc123def456. Find yours at https://platform.openai.com/account/api-keys?x=1')).toBe( // gitleaks:allow
      'Incorrect API key provided: <token>. Find yours at <url>',
    );
    expect(scrub('could not load @someone or someone@example.com')).toBe('could not load <handle> or <email>');
    expect(scrub('post 1871234567890123456 is gone')).toBe('post <n> is gone');
    expect(scrub('token AbCdEfGhIjKlMnOpQrStUvWxYz012345 refused')).toBe('token <token> refused');
  });

  test('is short and on one line', () => {
    const out = scrub(`a\nb\t c ${'word '.repeat(200)}`);
    expect(out.startsWith('a b c word')).toBe(true);
    expect(out.length).toBeLessThanOrEqual(300);
  });
});

describe('the stack of an error', () => {
  const stack = [
    'TypeError: the message "with a post in it"',
    '    at parseTimeline (chrome-extension://abcdefghijklmnop/content-scripts/interceptor.js:12:345)',
    '    at chrome-extension://abcdefghijklmnop/background.js:1:99',
    '    at async t.<anonymous> (https://abs.twimg.com/responsive-web/main.abc.js?user=someone#frag:7:8)',
  ].join('\n');

  test('becomes places in the code, without the message', () => {
    expect(parseStack(stack)).toEqual([
      { file: 'chrome-extension://abcdefghijklmnop/content-scripts/interceptor.js', fn: 'parseTimeline', line: 12, col: 345 },
      { file: 'chrome-extension://abcdefghijklmnop/background.js', fn: '?', line: 1, col: 99 },
      { file: 'https://abs.twimg.com/responsive-web/main.abc.js', fn: 't.<anonymous>', line: 7, col: 8 },
    ]);
  });

  test('is empty when there is none', () => {
    expect(parseStack(undefined)).toEqual([]);
    expect(parseStack('no frames here')).toEqual([]);
  });
});

describe('describing an error', () => {
  test('reads an Error', () => {
    const error = new TypeError("Cannot read properties of undefined (reading 'legacy')");
    const report = describeError(error, 'content', true);
    expect(report).toMatchObject({ type: 'TypeError', message: "Cannot read properties of undefined (reading 'legacy')", where: 'content', handled: true });
    expect(report.frames.length).toBeGreaterThan(0);
  });

  test('reads something thrown that is not an Error', () => {
    expect(describeError('plain "text"', 'dashboard', false)).toEqual({ type: 'Error', message: 'plain <text>', frames: [], where: 'dashboard', handled: false });
    expect(describeError({ secret: 'sk-abcdefgh12345678' }, 'background', false).message).toBe('Something that is not an error was thrown'); // gitleaks:allow -- made up
  });
});

describe('a report that arrives from a page', () => {
  test('is scrubbed again and cut to size, because the page is not trusted', () => {
    const report = clean({
      type: 'Type Error <script>',
      message: 'post "by @someone"',
      where: 'content',
      handled: 'yes',
      frames: Array.from({ length: 80 }, () => ({ file: 'https://x.com/a.js?u=someone', fn: 'f "quoted"', line: 1.5, col: '2' })),
      extra: 'dropped',
    });
    expect(report).toEqual({
      type: 'Error',
      message: 'post <text>',
      where: 'content',
      handled: false,
      frames: Array.from({ length: 30 }, () => ({ file: 'https://x.com/a.js', fn: '?', line: undefined, col: undefined })),
    });
  });

  test('is refused when it is not a report', () => {
    expect(clean(null)).toBeUndefined();
    expect(clean({ type: 'Error', message: 'm', where: 'elsewhere', frames: [] })).toBeUndefined();
    expect(clean({ type: 'Error', where: 'content' })).toBeUndefined();
  });
});

describe('the event that is sent', () => {
  const report = describeError(new RangeError('too far'), 'background', false);
  const event = toEvent(report, { version: '0.2.1', installId: 'install-1', userAgent: 'Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36', at: 0 });

  test('carries the error, the version, the place and the browser, and nothing else', () => {
    expect(Object.keys(event).toSorted()).toEqual(['api_key', 'distinct_id', 'event', 'properties', 'timestamp']);
    expect(event.event).toBe('$exception');
    expect(event.distinct_id).toBe('install-1');
    expect(event.timestamp).toBe('1970-01-01T00:00:00.000Z');
    expect(Object.keys(event.properties).toSorted()).toEqual([
      '$browser',
      '$browser_version',
      '$exception_level',
      '$exception_list',
      '$geoip_disable',
      '$lib',
      '$process_person_profile',
      'magpie_version',
      'where',
    ]);
    expect(event.properties).toMatchObject({
      magpie_version: '0.2.1',
      where: 'background',
      $browser: 'Chrome',
      $browser_version: 140,
      $geoip_disable: true,
      $process_person_profile: false,
    });
    const [exception] = event.properties.$exception_list;
    expect(exception).toMatchObject({ type: 'RangeError', value: 'too far', mechanism: { handled: false, synthetic: false } });
    expect(exception?.stacktrace.type).toBe('raw');
  });

  test('puts the frame that threw last and marks magpie frames as its own', () => {
    const event = toEvent(
      {
        type: 'Error',
        message: 'm',
        where: 'content',
        handled: true,
        frames: [
          { file: 'chrome-extension://abcdefghijklmnop/content-scripts/interceptor.js', fn: 'inner', line: 1, col: 2 },
          { file: 'https://abs.twimg.com/main.js', fn: 'outer', line: 3, col: 4 },
        ],
      },
      { version: '0.2.1', installId: 'i', userAgent: 'something else', at: 0 },
    );
    expect(event.properties.$exception_list[0]?.stacktrace.frames).toEqual([
      { platform: 'web:javascript', filename: 'https://abs.twimg.com/main.js', function: 'outer', lineno: 3, colno: 4, in_app: false },
      { platform: 'web:javascript', filename: 'chrome-extension://abcdefghijklmnop/content-scripts/interceptor.js', function: 'inner', lineno: 1, colno: 2, in_app: true },
    ]);
    expect(event.properties.$browser).toBe('Other');
  });
});

describe('how often a report is sent', () => {
  const day = 24 * 60 * 60_000;

  test('the same error is sent once a day', () => {
    const log = admit([], 'a', 1000);
    expect(log).toEqual([{ id: 'a', at: 1000 }]);
    expect(admit(log ?? [], 'a', 2000)).toBeUndefined();
    expect(admit(log ?? [], 'a', 1000 + day)).toEqual([{ id: 'a', at: 1000 + day }]);
  });

  test('no more than twenty a day, whatever they are', () => {
    const full = Array.from({ length: 20 }, (_, i) => ({ id: `e${i}`, at: 1000 }));
    expect(admit(full, 'new', 2000)).toBeUndefined();
    expect(admit(full, 'new', 1000 + day)).toEqual([{ id: 'new', at: 1000 + day }]);
  });
});
