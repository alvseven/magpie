import type { ReactNode, Ref } from 'react';
import { keepAiTags } from '@/lib/db';
import { formatCount, formatDate, postUrl } from '@/lib/format';
import type { Bookmark, Folder, Media, Tag } from '@/lib/types';
import { TagEditor } from './TagEditor';
import type { TagEditorHandle } from './TagEditor';
import { AlertIcon, CloseIcon, CopyIcon, ExternalIcon, EyeIcon, HeartIcon, ReplyIcon, RepostIcon, SparkleIcon, TrashIcon } from './icons';
import { Avatar, IconButton } from './ui';

const URL_PATTERN = /(https?:\/\/[^\s]*[^\s.,;:!?])/g;

export function PostText({ text, className = 'text-[15px] leading-6' }: { text: string; className?: string }) {
  return (
    <p className={`whitespace-pre-wrap break-words ${className}`}>
      {text.split(URL_PATTERN).map((part, i) =>
        i % 2 ? (
          <a key={i} href={part} target="_blank" rel="noreferrer" className="text-accent underline-offset-2 hover:underline">
            {part.replace(/^https?:\/\/(www\.)?/, '').slice(0, 44)}
          </a>
        ) : (
          part
        ),
      )}
    </p>
  );
}

function MediaItem({ media, grid }: { media: Media; grid: boolean }) {
  const ratio = grid ? '1 / 1' : media.width && media.height ? `${media.width} / ${Math.min(media.height, media.width * 1.3)}` : '16 / 9';
  const className = 'size-full rounded-lg bg-raised object-cover';
  return (
    <div style={{ aspectRatio: ratio }} className="overflow-hidden rounded-lg bg-raised">
      {media.videoUrl ? (
        <video src={media.videoUrl} poster={media.thumb} controls preload="none" loop={media.type === 'animated_gif'} className={className} />
      ) : (
        <a href={media.thumb} target="_blank" rel="noreferrer">
          <img src={media.thumb} alt="" loading="lazy" className={className} />
        </a>
      )}
    </div>
  );
}

export function PostBody({ bookmark: b }: { bookmark: Bookmark }) {
  return (
    <div className="space-y-3">
      {b.status !== 'ok' && (
        <p className="flex items-center gap-2 rounded-md bg-raised px-2.5 py-2 text-muted">
          <AlertIcon className="shrink-0" />
          {b.status === 'gone' ? 'No longer in your X bookmarks.' : (b.reason ?? 'Unavailable on X.')}
        </p>
      )}
      {b.text && <PostText text={b.text} />}
      {b.quoted && (
        <div className="rounded-lg border border-line px-3 py-2.5 text-muted">
          <span className="font-medium text-ink">@{b.quoted.handle}</span>
          <p className="mt-0.5 line-clamp-5 whitespace-pre-wrap break-words">{b.quoted.text}</p>
        </div>
      )}
      {b.media.length > 0 && (
        <div className={`grid gap-1.5 ${b.media.length > 1 ? 'grid-cols-2' : ''}`}>
          {b.media.map((m, i) => <MediaItem key={i} media={m} grid={b.media.length > 1} />)}
        </div>
      )}
    </div>
  );
}

export function PaneHeader({ children }: { children: ReactNode }) {
  return <header className="flex h-14 shrink-0 items-center gap-2.5 border-b border-line px-4">{children}</header>;
}

interface Props {
  bookmark: Bookmark;
  tags: Tag[];
  folders: Folder[];
  editorRef?: Ref<TagEditorHandle>;
  onAuthor: (handle: string) => void;
  onCopy: (targets: Bookmark[]) => void;
  onRemove: (targets: Bookmark[]) => void;
  onClose: () => void;
}

export function Preview({ bookmark: b, tags, folders, editorRef, onAuthor, onCopy, onRemove, onClose }: Props) {
  const inFolders = folders.filter((f) => b.folderIds.includes(f.id));
  const stats: [string, typeof HeartIcon, number][] = [['Likes', HeartIcon, b.likes], ['Reposts', RepostIcon, b.reposts], ['Replies', ReplyIcon, b.replies], ['Views', EyeIcon, b.views]];
  const facts: [string, ReactNode][] = [];
  if (b.createdAt) facts.push(['Posted', formatDate(b.createdAt)]);
  if (b.bookmarkedAt) facts.push(['Saved', formatDate(b.bookmarkedAt)]);
  if (inFolders.length) facts.push(['X folders', inFolders.map((f) => f.name).join(', ')]);
  if (b.links.length) {
    facts.push([
      'Links',
      <span key="links" className="block space-y-0.5">
        {b.links.map((l) => (
          <a key={l.url} href={l.url} target="_blank" rel="noreferrer" className="block truncate text-accent underline-offset-2 hover:underline">{l.display}</a>
        ))}
      </span>,
    ]);
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PaneHeader>
        <Avatar src={b.authorAvatar} size={32} />
        <div className="min-w-0 flex-1 leading-[18px]">
          <p className="truncate font-semibold">{b.authorName || 'Unknown author'}</p>
          {b.authorHandle ? (
            <button type="button" onClick={() => onAuthor(b.authorHandle)} title={`All bookmarks from @${b.authorHandle}`} className="block max-w-full truncate text-muted hover:text-accent">
              @{b.authorHandle}
            </button>
          ) : (
            <p className="text-muted">Unavailable</p>
          )}
        </div>
        <IconButton label="Copy post (C)" onClick={() => onCopy([b])}><CopyIcon /></IconButton>
        <a href={postUrl(b.authorHandle, b.id)} target="_blank" rel="noreferrer" aria-label="Open on X" title="Open on X" className="press grid size-7 shrink-0 place-items-center rounded-md text-muted hover:bg-raised hover:text-ink">
          <ExternalIcon />
        </a>
        <IconButton label="Remove bookmark" danger onClick={() => onRemove([b])}><TrashIcon /></IconButton>
        <IconButton label="Close preview" onClick={onClose}><CloseIcon /></IconButton>
      </PaneHeader>

      <div className="scroll-stable min-h-0 flex-1 space-y-4 py-4 pl-4 pr-1">
        <PostBody bookmark={b} />

        {b.status === 'ok' && (
          <div className="flex gap-4 text-[12px] text-muted">
            {stats.map(([label, Icon, value]) => (
              <span key={label} title={label} className="flex items-center gap-1 [&>svg]:size-[13px]"><Icon />{formatCount(value)}</span>
            ))}
          </div>
        )}

        {facts.length > 0 && (
          <dl className="grid grid-cols-[72px_minmax(0,1fr)] gap-y-1.5 border-t border-line pt-4">
            {facts.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-faint">{label}</dt>
                <dd className="min-w-0 text-muted">{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>

      <footer className="shrink-0 border-t border-line p-4">
        <p className="mb-1.5 flex items-center justify-between font-medium">
          Tags <span className="kbd text-faint">T</span>
        </p>
        <TagEditor ref={editorRef} targets={[b]} tags={tags} placement="above" />
        {b.aiTags?.length ? (
          <p className="mt-2 flex items-center gap-1.5 text-[12px] text-muted">
            <SparkleIcon width={13} height={13} className="shrink-0 text-accent" />
            <span className="min-w-0 flex-1 truncate">AI added {b.aiTags.join(', ')}</span>
            <button type="button" onClick={() => void keepAiTags([b.id])} className="press h-6 shrink-0 rounded-md border border-line px-2 text-ink hover:bg-raised">Keep</button>
          </p>
        ) : null}
      </footer>
    </div>
  );
}
