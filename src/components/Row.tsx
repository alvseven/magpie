import { memo } from 'react';
import { formatCount, formatShortDate } from '@/lib/format';
import type { Bookmark } from '@/lib/types';
import { CheckIcon, HeartIcon, LinkIcon, VideoIcon } from './icons';
import { Avatar, TagChip } from './ui';

export const ROW_GRID = 'grid grid-cols-[16px_24px_minmax(0,136px)_minmax(0,1fr)_28px_60px] select-none items-center gap-x-3 px-4';

interface Props {
  bookmark: Bookmark;
  active: boolean;
  selected: boolean;
  selecting: boolean;
  showLikes: boolean;
  onOpen: (id: string, mode: 'open' | 'toggle' | 'range') => void;
}

export const Row = memo(function Row({ bookmark: b, active, selected, selecting, showLikes, onOpen }: Props) {
  const dead = b.status !== 'ok';
  const cover = b.media[0];

  return (
    <div
      role="option"
      aria-selected={active}
      data-id={b.id}
      onClick={(e) => onOpen(b.id, e.shiftKey ? 'range' : e.metaKey || e.ctrlKey ? 'toggle' : 'open')}
      style={{ '--surface-here': active ? 'var(--raised)' : selected ? 'var(--tint)' : 'var(--surface)' } as React.CSSProperties}
      className={`group h-10 cursor-default border-b border-line ${ROW_GRID} ${active ? 'bg-raised' : selected ? 'bg-tint' : 'hover:bg-raised/50'}`}
    >
      <button
        role="checkbox"
        aria-checked={selected}
        aria-label="Select"
        onClick={(e) => {
          e.stopPropagation();
          onOpen(b.id, e.shiftKey ? 'range' : 'toggle');
        }}
        className={`grid size-4 place-items-center rounded-[4px] border ${selected ? 'border-accent bg-accent text-on-accent' : `border-faint text-transparent ${selecting ? '' : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100'}`}`}
      >
        <CheckIcon width={11} height={11} strokeWidth={3} />
      </button>
      <Avatar src={b.authorAvatar} size={24} ring={active} />
      <span className={`truncate font-medium ${dead ? 'text-muted' : ''}`}>{b.authorName || b.authorHandle || 'Unavailable'}</span>
      <span className="flex min-w-0 items-center gap-1.5 overflow-hidden">
        <span className={`min-w-0 flex-1 truncate ${dead ? 'text-faint line-through' : 'text-muted'}`}>
          {dead && !b.text ? (b.reason ?? 'Unavailable on X') : b.text.replace(/\s+/g, ' ')}
        </span>
        {b.tags.slice(0, 2).map((tag) => <span key={tag} className="flex max-w-24 shrink-0"><TagChip name={tag} /></span>)}
        {b.tags.length > 2 && <span className="shrink-0 text-[11.5px] text-faint">+{b.tags.length - 2}</span>}
      </span>
      <span className="relative grid size-7 place-items-center text-faint">
        {cover ? (
          <>
            <img src={cover.thumb} alt="" loading="lazy" className="size-7 rounded-[5px] bg-raised object-cover" />
            {cover.type !== 'photo' && <VideoIcon width={12} height={12} className="absolute text-white drop-shadow" />}
          </>
        ) : b.links.length ? (
          <LinkIcon width={13} height={13} />
        ) : null}
      </span>
      <span className="flex items-center justify-end gap-1 whitespace-nowrap text-[11.5px] text-faint">
        {showLikes ? (<><HeartIcon width={11} height={11} />{formatCount(b.likes)}</>) : formatShortDate(b.createdAt)}
      </span>
    </div>
  );
});

export function SkeletonRow() {
  return (
    <div className={`h-10 border-b border-line ${ROW_GRID}`}>
      <span />
      <span className="skeleton size-6 rounded-full" />
      <span className="skeleton h-3 w-24" />
      <span className="skeleton h-3 w-4/5" />
      <span />
      <span className="skeleton ml-auto h-3 w-10" />
    </div>
  );
}
