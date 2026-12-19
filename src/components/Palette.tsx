import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { applyFilters } from '@/lib/filter';
import type { Bookmark } from '@/lib/types';
import { SearchIcon, SparkleIcon } from './icons';
import { Avatar } from './ui';

export interface Command {
  id: string;
  section: 'Actions' | 'Go to' | 'People';
  label: string;
  hint?: string;
  icon?: ReactNode;
  run: () => void;
}

interface Props {
  commands: Command[];
  bookmarks: Bookmark[];
  onSearch: (query: string) => void;
  onAsk: (question: string) => void;
  onOpen: (id: string) => void;
  onClose: () => void;
}

interface Entry extends Omit<Command, 'section'> {
  section: string;
}

export function Palette({ commands, bookmarks, onSearch, onAsk, onOpen, onClose }: Props) {
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const q = query.trim().toLowerCase();

  const entries = useMemo<Entry[]>(() => {
    if (!q) return commands.filter((c) => c.section !== 'People');
    const matched: Entry[] = [];
    for (const section of ['Actions', 'Go to', 'People'] as const) {
      matched.push(...commands.filter((c) => c.section === section && `${c.label} ${c.hint ?? ''}`.toLowerCase().includes(q)).slice(0, 6));
    }
    const posts = applyFilters(bookmarks, { view: { type: 'all' }, query: q, kind: 'all', period: 'any', sort: 'saved-desc' }).slice(0, 6);
    matched.push(
      ...posts.map((b) => ({
        id: `post-${b.id}`,
        section: 'Bookmarks',
        label: b.text.replaceAll(/\s+/g, ' ').slice(0, 90) || 'Unavailable post',
        hint: b.authorHandle ? `@${b.authorHandle}` : undefined,
        icon: <Avatar src={b.authorAvatar} size={16} />,
        run: () => onOpen(b.id),
      })),
      { id: 'search', section: 'Search', label: `Search bookmarks for “${query.trim()}”`, icon: <SearchIcon />, run: () => onSearch(query.trim()) },
      { id: 'ask', section: 'Search', label: `Ask AI “${query.trim()}”`, icon: <SparkleIcon />, run: () => onAsk(query.trim()) },
    );
    return matched;
  }, [q, query, commands, bookmarks, onOpen, onSearch, onAsk]);

  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);

  const run = (entry: Entry | undefined) => {
    if (!entry) return;
    onClose();
    entry.run();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/35 pt-[14vh]" onMouseDown={onClose}>
      <div role="dialog" aria-label="Command palette" onMouseDown={(e) => e.stopPropagation()} className="w-[600px] max-w-[92vw] overflow-hidden rounded-xl bg-overlay shadow-pop">
        <div className="flex items-center gap-2.5 border-b border-line px-4">
          <SearchIcon className="shrink-0 text-muted" />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setCursor(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setCursor((c) => Math.min(c + 1, entries.length - 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setCursor((c) => Math.max(c - 1, 0));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                run(entries[cursor]);
              } else if (e.key === 'Escape') {
                e.stopPropagation();
                onClose();
              }
            }}
            placeholder="Search bookmarks, jump to a tag, folder or person…"
            aria-label="Command palette"
            className="h-12 min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-faint"
          />
          <span className="kbd text-faint">esc</span>
        </div>
        <div ref={listRef} className="h-[min(52vh,420px)] overflow-y-auto p-1.5">
          {entries.map((entry, i) => (
            <div key={entry.id}>
              {entry.section !== entries[i - 1]?.section && (
                <p className="px-2.5 pb-1 pt-2 text-[11.5px] font-medium text-faint">{entry.section}</p>
              )}
              <button type="button"
                data-active={i === cursor}
                onMouseMove={() => setCursor(i)}
                onClick={() => run(entry)}
                className={`flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-left ${i === cursor ? 'bg-raised' : ''}`}
              >
                <span className="grid w-4 shrink-0 place-items-center text-muted">{entry.icon}</span>
                <span className="min-w-0 flex-1 truncate">{entry.label}</span>
                {entry.hint && <span className="shrink-0 text-[11.5px] text-faint">{entry.hint}</span>}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
