import type { Bookmark } from './types';

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
const date = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' });
const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

export const formatCount = (n: number) => compact.format(n);
const short = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' });
const monthYear = new Intl.DateTimeFormat('en', { month: 'short', year: 'numeric' });

export function formatShortDate(ms: number, now = Date.now()) {
  if (!ms) return '';
  return new Date(ms).getFullYear() === new Date(now).getFullYear() ? short.format(ms) : monthYear.format(ms);
}

export const formatDate = (ms: number) => (ms ? date.format(ms) : '');

export function formatAgo(ms: number, now = Date.now()) {
  const minutes = Math.round((ms - now) / 60_000);
  if (minutes === 0) return 'just now';
  if (Math.abs(minutes) < 60) return relative.format(minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return relative.format(hours, 'hour');
  return relative.format(Math.round(hours / 24), 'day');
}

export function tagHue(name: string) {
  let hash = 2_166_136_261;
  for (const char of name) hash = Math.imul(hash ^ char.charCodeAt(0), 16_777_619) >>> 0;
  return hash % 360;
}

const mac = typeof navigator === 'undefined' || /Mac|iPhone|iPad/.test(navigator.platform);
export const MOD = mac ? '⌘' : 'Ctrl';
export const MOD_K = mac ? '⌘K' : 'Ctrl K';

export const postUrl = (handle: string, id: string) => `https://x.com/${handle || 'i'}/status/${id}`;

export function formatForCopy(b: Bookmark) {
  const author = b.authorHandle ? `${b.authorName || b.authorHandle} (@${b.authorHandle})` : 'Unknown author';
  const parts = [[author, formatDate(b.createdAt)].filter(Boolean).join(' · ')];
  if (b.text) parts.push(b.text);
  if (b.quoted) parts.push(`Quoting @${b.quoted.handle}:\n${b.quoted.text}`);
  const media = b.media.map((m) => m.videoUrl ?? m.thumb).filter(Boolean);
  if (media.length) parts.push(media.join('\n'));
  parts.push(postUrl(b.authorHandle, b.id));
  return parts.join('\n\n');
}
