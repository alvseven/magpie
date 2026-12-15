import type { Folder, Link, Media, MediaKind, ParsedBookmark, TimelinePage } from './types';

type Json = any;

const MIN_PLAUSIBLE = Date.UTC(2018, 0, 1);

function findKey(node: Json, key: string, depth = 0): Json {
  if (!node || typeof node !== 'object' || depth > 12) return undefined;
  if (key in node) return node[key];
  for (const value of Object.values(node)) {
    const found = findKey(value, key, depth + 1);
    if (found !== undefined) return found;
  }
  return undefined;
}

function decodeEntities(text: string) {
  return text.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&amp;', '&');
}

function domainOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function bookmarkedAtFromSortIndex(sortIndex: string | undefined, now = Date.now()) {
  if (!sortIndex || !/^\d+$/.test(sortIndex)) return undefined;
  const ms = Number(BigInt(sortIndex) >> 20n);
  return ms > MIN_PLAUSIBLE && ms < now + 86_400_000 ? ms : undefined;
}

function unavailable(id: string, sortIndex: string | undefined, reason: string): ParsedBookmark {
  return {
    id,
    unavailable: true,
    reason,
    sortIndex,
    bookmarkedAt: bookmarkedAtFromSortIndex(sortIndex),
    authorId: '',
    authorHandle: '',
    authorName: '',
    authorAvatar: '',
    text: '',
    createdAt: 0,
    likes: 0,
    reposts: 0,
    replies: 0,
    views: 0,
    media: [],
    links: [],
    kinds: [],
    isReply: false,
  };
}

function fromNewSite(result: Json): Json {
  const { details, counts } = result;
  const urls: Json[] = result.url_entities ?? [];
  const media: Json[] = result.media_entities2 ?? [];
  const listed = new Set(urls.map((u) => u.url));
  const ownLinks = media.length > 0 || result.quoted_tweet_results;
  return {
    ...result,
    legacy: {
      full_text: ownLinks ? String(details.full_text ?? '').replaceAll(/https:\/\/t\.co\/\w+/g, (url) => (listed.has(url) ? url : '')) : details.full_text,
      created_at: details.created_at_ms ? new Date(Number(details.created_at_ms)).toISOString() : '',
      entities: { urls, media },
      favorite_count: counts?.favorite_count,
      retweet_count: counts?.retweet_count,
      reply_count: counts?.reply_count,
      in_reply_to_status_id_str: result.reply_to_results?.rest_id,
    },
    quoted_status_result: result.quoted_tweet_results,
  };
}

function unwrap(result: Json): Json {
  const post = result?.__typename === 'TweetWithVisibilityResults' ? result.tweet : result;
  return post?.details ? fromNewSite(post) : post;
}

function tweetText(result: Json) {
  const legacy = result.legacy ?? {};
  const note = result.note_tweet?.note_tweet_results?.result;
  let text: string = note?.text ?? legacy.full_text ?? '';
  const urls: Json[] = note?.entity_set?.urls ?? legacy.entities?.urls ?? [];
  for (const u of urls) if (u.url && u.expanded_url) text = text.split(u.url).join(u.expanded_url);
  for (const m of legacy.entities?.media ?? []) if (m.url) text = text.split(m.url).join('');
  const article = result.article?.article_results?.result;
  if (article?.title) {
    const preview = article.preview_text ? `${String(article.preview_text).trim()}…` : '';
    const rest = text.replaceAll(/https?:\/\/(?:x|twitter)\.com\/i\/article\/\d+/g, '').trim();
    return [decodeEntities(rest), article.title, preview].filter(Boolean).join('\n\n');
  }
  return decodeEntities(text).trim();
}

function parseTweet(entryId: string, sortIndex: string | undefined, raw: Json): ParsedBookmark {
  const id = entryId.replace(/^tweet-/, '');
  const result = unwrap(raw);
  if (!result) return unavailable(id, sortIndex, 'This post is no longer available');
  if (result.__typename === 'Tweet' && typeof result.legacy?.full_text !== 'string') throw new Error("X sent a post in a format magpie can't read");
  if (!result.legacy) {
    const reason = result.tombstone?.text?.text ?? result.message ?? result.reason ?? 'This post is unavailable';
    return unavailable(id, sortIndex, String(reason));
  }

  const legacy = result.legacy;
  const user = result.core?.user_results?.result ?? {};
  const note = result.note_tweet?.note_tweet_results?.result;

  const media: Media[] = (legacy.extended_entities?.media ?? legacy.entities?.media ?? []).map((m: Json) => {
    const variants: Json[] = (m.video_info?.variants ?? []).filter((v: Json) => v.content_type === 'video/mp4');
    const best = variants.sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0))[0];
    const size = m.original_info ?? {};
    return { type: m.type, thumb: m.media_url_https, videoUrl: best?.url, width: size.width, height: size.height };
  });

  const links: Link[] = (note?.entity_set?.urls ?? legacy.entities?.urls ?? [])
    .filter((u: Json) => /^https?:\/\//i.test(u.expanded_url ?? ''))
    .map((u: Json) => ({ url: u.expanded_url, display: u.display_url ?? u.expanded_url, domain: domainOf(u.expanded_url) }));

  const kinds: MediaKind[] = [];
  if (media.some((m) => m.type === 'photo')) kinds.push('image');
  if (media.some((m) => m.type === 'video')) kinds.push('video');
  if (media.some((m) => m.type === 'animated_gif')) kinds.push('gif');
  if (links.length) kinds.push('link');
  if (!kinds.length) kinds.push('text');

  const quotedResult = unwrap(result.quoted_status_result?.result);
  const quotedUser = quotedResult?.core?.user_results?.result;
  const quoted = quotedResult?.legacy
    ? {
        handle: quotedUser?.core?.screen_name ?? quotedUser?.legacy?.screen_name ?? '',
        text: tweetText(quotedResult),
      }
    : undefined;

  return {
    id: result.rest_id ?? id,
    unavailable: false,
    sortIndex,
    bookmarkedAt: bookmarkedAtFromSortIndex(sortIndex),
    authorId: user.rest_id ?? legacy.user_id_str ?? '',
    authorHandle: user.core?.screen_name ?? user.legacy?.screen_name ?? '',
    authorName: user.core?.name ?? user.legacy?.name ?? '',
    authorAvatar: user.avatar?.image_url ?? user.legacy?.profile_image_url_https ?? '',
    text: tweetText(result),
    createdAt: Date.parse(legacy.created_at) || 0,
    likes: legacy.favorite_count ?? 0,
    reposts: legacy.retweet_count ?? 0,
    replies: legacy.reply_count ?? 0,
    views: Number(result.views?.count ?? 0) || 0,
    media,
    links,
    kinds,
    isReply: Boolean(legacy.in_reply_to_status_id_str),
    quoted,
  };
}

export function parseTimeline(json: Json): TimelinePage {
  const instructions: Json[] = findKey(json?.data, 'instructions') ?? [];
  const bookmarks: ParsedBookmark[] = [];
  let cursor: string | undefined;

  for (const instruction of instructions) {
    const entries: Json[] = instruction.entries ?? (instruction.entry ? [instruction.entry] : []);
    for (const entry of entries) {
      const entryId: string = entry.entryId ?? entry.entry_id ?? '';
      if (entryId.startsWith('tweet-')) {
        bookmarks.push(parseTweet(entryId, entry.sortIndex ?? entry.sort_index, entry.content?.itemContent?.tweet_results?.result));
      } else if (entryId.startsWith('cursor-bottom')) {
        cursor = entry.content?.value;
      }
    }
  }

  return { bookmarks, cursor };
}

export function parseFolders(json: Json): Folder[] {
  const slice = findKey(json?.data, 'bookmark_collections_slice');
  return (slice?.items ?? [])
    .filter((item: Json) => item?.id && item?.name)
    .map((item: Json) => ({ id: String(item.id), name: String(item.name) }));
}

export function nextFolderPage(json: Json): string | undefined {
  return findKey(json?.data, 'bookmark_collections_slice')?.slice_info?.next_cursor ?? undefined;
}
