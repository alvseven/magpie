// Error reports. A report says what broke in magpie's code and where: the kind of error, a scrubbed message,
// places in the code, the magpie version and the browser. It never carries a post, a tag, a handle or a key.
// Only the background sends them, and PRIVACY.md describes exactly what is here.

export const REPORT_URL = 'https://us.i.posthog.com/i/v0/e/';
// A write-only project key. It is public by design and can only add events.
const PROJECT_KEY = 'phc_oLfZrQK87nXLPm9ga29i4rdwYq8hPoT98HAC8zBUmvhG'; // gitleaks:allow -- public project key, not a secret

export type Where = 'background' | 'dashboard' | 'content';

export interface Frame {
  file: string;
  fn: string;
  line?: number;
  col?: number;
}

export interface Report {
  type: string;
  message: string;
  frames: Frame[];
  where: Where;
  handled: boolean;
}

export interface ReportLogEntry {
  id: string;
  at: number;
}

const MAX_MESSAGE = 300;
const MAX_FRAMES = 30;
const DAY = 24 * 60 * 60_000;
const MAX_PER_DAY = 20;
const NAME = /^[A-Za-z_$][\w$]{0,59}$/;
const FUNCTION = /^[\w$.<> ]{1,80}$/;
const WHERES: Where[] = ['background', 'dashboard', 'content'];

// What a report or a frame looks like before it is checked: any field may be missing or of any kind.
interface Unchecked {
  type?: unknown;
  message?: unknown;
  where?: unknown;
  handled?: unknown;
  frames?: unknown;
  file?: unknown;
  fn?: unknown;
  line?: unknown;
  col?: unknown;
}

const isObject = (value: unknown): value is Unchecked => typeof value === 'object' && value !== null;

/** Removes everything that could be a piece of what the user saved or typed, and keeps the words that say what broke. */
export function scrub(text: string): string {
  return text
    .replaceAll(/\b[a-z][a-z0-9+.-]*:\/\/[^\s"'`<>)]+/gi, '<url>')
    .replaceAll(/[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}/gi, '<email>')
    .replace(/(?<=Unexpected token '.{1,2}', ).*(?= is not valid JSON)/su, '<text>')
    .replace(/["`].*["`]|["`].*$/s, '<text>')
    .replaceAll(/(?<![A-Za-z0-9])'([^']*)'(?![A-Za-z0-9])/g, (quoted, inner: string) => (/^[A-Za-z_$][\w$]{0,39}$/.test(inner) ? quoted : '<text>'))
    .replaceAll(/(?<![\w<])@\w{1,15}\b/g, '<handle>')
    .replaceAll(/\b(?:sk|pk|phc|key)[-_][\w-]{6,}|[\w-]{24,}/gi, '<token>')
    .replaceAll(/\d{6,}/g, '<n>')
    .replaceAll(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_MESSAGE);
}

// A script's address without its query. A page's address is cut to its origin, because the path says what was being read.
function cleanFile(file: unknown): string {
  if (typeof file !== 'string' || !/^[a-z][a-z0-9+.-]*:\/\/[^\s"'`<>]+$/i.test(file)) return '?';
  const bare = file.replace(/[?#].*$/, '');
  if (bare.startsWith('chrome-extension://') || /\.m?js$/.test(bare)) return bare.slice(0, 200);
  return /^[a-z][a-z0-9+.-]*:\/\/[^/]+/i.exec(bare)?.[0] ?? '?';
}

const cleanFunction = (fn: unknown): string => (typeof fn === 'string' && FUNCTION.test(fn) ? fn : '?');
const cleanNumber = (n: unknown): number | undefined => (typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : undefined);

export function parseStack(stack: string | undefined): Frame[] {
  return (stack ?? '')
    .split('\n')
    .flatMap((line) => {
      const match = /^\s*at (?:async )?(?:(.*?) \()?(.+?):(\d+):(\d+)\)?$/.exec(line);
      if (!match) return [];
      return { file: cleanFile(match[2]), fn: cleanFunction(match[1]), line: Number(match[3]), col: Number(match[4]) };
    })
    .slice(0, MAX_FRAMES);
}

export function describeError(error: unknown, where: Where, handled: boolean): Report {
  if (error instanceof Error) {
    return { type: NAME.test(error.name) ? error.name : 'Error', message: scrub(error.message), frames: parseStack(error.stack), where, handled };
  }
  return { type: 'Error', message: typeof error === 'string' ? scrub(error) : 'Something that is not an error was thrown', frames: [], where, handled };
}

/** A sync that failed, as a report. The message is one of magpie's own sentences, sometimes with X's status in it. */
export function syncFailure(message: string, where: Where): Report {
  return { type: 'SyncError', message: scrub(message), frames: [], where, handled: true };
}

/** Rebuilds a report that came through a message. Any script on x.com can write one, so nothing in it is trusted. */
export function clean(input: unknown): Report | undefined {
  if (!isObject(input)) return undefined;
  const { type, message, frames } = input;
  const where = WHERES.find((known) => known === input.where);
  if (typeof message !== 'string' || !where || !Array.isArray(frames)) return undefined;
  return {
    type: typeof type === 'string' && NAME.test(type) ? type : 'Error',
    message: scrub(message),
    where,
    handled: input.handled === true,
    frames: frames.slice(0, MAX_FRAMES).map((frame: unknown) => {
      const { file, fn, line, col } = isObject(frame) ? frame : {};
      return { file: cleanFile(file), fn: cleanFunction(fn), line: cleanNumber(line), col: cleanNumber(col) };
    }),
  };
}

export const reportId = (report: Report): string => {
  const [top] = report.frames;
  return `${report.type}|${report.message}|${top ? `${top.file}:${top.line}:${top.col}` : ''}`;
};

/** The log to save if this report may be sent, or undefined if it may not: the same error goes once a day, and at most twenty a day. */
export function admit(log: ReportLogEntry[], id: string, now: number): ReportLogEntry[] | undefined {
  const recent = log.filter((entry) => now - entry.at < DAY);
  if (recent.length >= MAX_PER_DAY || recent.some((entry) => entry.id === id)) return undefined;
  return [...recent, { id, at: now }];
}

function browserOf(userAgent: string) {
  for (const [token, name] of [['Edg', 'Edge'], ['OPR', 'Opera'], ['Chrome', 'Chrome']] as const) {
    const match = new RegExp(`\\b${token}/(\\d+)`).exec(userAgent);
    if (match) return { name, version: Number(match[1]) };
  }
  return { name: 'Other', version: undefined };
}

export function toEvent(report: Report, context: { version: string; installId: string; userAgent: string; at: number }) {
  const browser = browserOf(context.userAgent);
  return {
    api_key: PROJECT_KEY,
    event: '$exception',
    distinct_id: context.installId,
    timestamp: new Date(context.at).toISOString(),
    properties: {
      $exception_list: [
        {
          type: report.type,
          value: report.message,
          mechanism: { handled: report.handled, synthetic: false },
          stacktrace: {
            type: 'raw',
            frames: report.frames.toReversed().map((frame) => ({
              platform: 'web:javascript',
              filename: frame.file,
              function: frame.fn,
              lineno: frame.line,
              colno: frame.col,
              in_app: frame.file.startsWith('chrome-extension://'),
            })),
          },
        },
      ],
      $exception_level: 'error',
      magpie_version: context.version,
      where: report.where,
      $browser: browser.name,
      $browser_version: browser.version,
      $lib: 'magpie',
      $geoip_disable: true,
      $process_person_profile: false,
    },
  };
}
