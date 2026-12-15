import { useState } from 'react';
import type { ReactNode } from 'react';
import { deleteTag } from '@/lib/db';
import type { View } from '@/lib/filter';
import { MOD_K, formatAgo, tagHue } from '@/lib/format';
import type { Folder, SyncState, Tag } from '@/lib/types';
import { AlertIcon, BoltIcon, BookmarkIcon, CloseIcon, FolderIcon, InboxIcon, Logo, SearchIcon, SparkleIcon, SyncIcon } from './icons';
import { Avatar } from './ui';

export interface Author {
  handle: string;
  name: string;
  avatar: string;
  count: number;
}

export interface Counts {
  all: number;
  untagged: number;
  ai: number;
  unavailable: number;
  folders: Map<string, number>;
  tags: Map<string, number>;
}

interface Props {
  view: View;
  onView: (view: View) => void;
  counts: Counts;
  folders: Folder[];
  tags: Tag[];
  authors: Author[];
  sync: SyncState;
  onSync: () => void;
  onPalette: () => void;
  onTriage: () => void;
  onAi: () => void;
}

interface ItemProps {
  active: boolean;
  icon: ReactNode;
  label: string;
  count: number;
  onClick: () => void;
  onDelete?: () => void;
}

function Item({ active, icon, label, count, onClick, onDelete }: ItemProps) {
  return (
    <div className="group/item relative">
      <button type="button"
        onClick={onClick}
        aria-current={active ? 'page' : undefined}
        className={`flex h-7 w-full items-center gap-2.5 rounded-md px-2 text-left ${active ? 'bg-shell-active text-shell-ink' : 'text-shell-muted hover:bg-shell-hover hover:text-shell-ink'}`}
      >
        <span className="grid w-4 shrink-0 place-items-center">{icon}</span>
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <span className={`text-[11.5px] text-shell-faint ${onDelete ? 'group-hover/item:invisible group-focus-within/item:invisible' : ''}`}>{count}</span>
      </button>
      {onDelete && (
        <button type="button"
          onClick={onDelete}
          aria-label={`Delete tag ${label}`}
          title="Delete tag"
          className="invisible absolute right-1 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded text-shell-muted hover:bg-shell-active hover:text-shell-ink focus-visible:visible group-hover/item:visible"
        >
          <CloseIcon width={12} height={12} />
        </button>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-px">
      <h2 className="px-2 pb-1 text-[11.5px] font-medium text-shell-faint">{title}</h2>
      {children}
    </section>
  );
}

export function Sidebar({ view, onView, counts, folders, tags, authors, sync, onSync, onPalette, onTriage, onAi }: Props) {
  const [allPeople, setAllPeople] = useState(false);
  const running = sync.status === 'running';
  const status = running
    ? sync.phase === 'folders'
      ? 'Reading folders'
      : `${sync.count ?? 0} bookmarks read`
    : sync.status === 'error'
      ? sync.message
      : sync.warning
        ? sync.warning
        : sync.finishedAt
          ? `Synced ${formatAgo(sync.finishedAt)}`
          : 'Not synced yet';
  const people = allPeople ? authors : authors.slice(0, 5);

  return (
    <aside className="flex min-h-0 min-w-0 flex-col bg-shell text-shell-ink">
      <div className="flex h-14 shrink-0 items-center gap-2 px-4">
        <Logo />
        <span className="text-[14px] font-semibold tracking-[-0.01em]">magpie</span>
      </div>

      <div className="shrink-0 px-2 pb-3">
        <button type="button" onClick={onPalette} className="flex h-7 w-full items-center gap-2 rounded-md border border-shell-line px-2 text-shell-muted hover:bg-shell-hover hover:text-shell-ink">
          <SearchIcon width={13} height={13} />
          <span className="flex-1 text-left">Search</span>
          <span className="kbd">{MOD_K}</span>
        </button>
        <button type="button"
          onClick={() => onView({ type: 'ask' })}
          aria-current={view.type === 'ask' ? 'page' : undefined}
          className={`mt-1.5 flex h-7 w-full items-center gap-2 rounded-md px-2 ${view.type === 'ask' ? 'bg-shell-active text-shell-ink' : 'text-shell-muted hover:bg-shell-hover hover:text-shell-ink'}`}
        >
          <SparkleIcon width={13} height={13} />
          <span className="flex-1 text-left">Ask AI</span>
        </button>
      </div>

      <nav className="scroll-stable min-h-0 flex-1 space-y-5 pb-4 pl-2">
        <div className="space-y-px">
          <Item active={view.type === 'all'} icon={<BookmarkIcon />} label="All bookmarks" count={counts.all} onClick={() => onView({ type: 'all' })} />
          <Item active={view.type === 'untagged'} icon={<InboxIcon />} label="Inbox" count={counts.untagged} onClick={() => onView({ type: 'untagged' })} />
          {counts.ai > 0 && <Item active={view.type === 'ai'} icon={<SparkleIcon />} label="Tagged by AI" count={counts.ai} onClick={() => onView({ type: 'ai' })} />}
          <Item active={view.type === 'unavailable'} icon={<AlertIcon />} label="Unavailable" count={counts.unavailable} onClick={() => onView({ type: 'unavailable' })} />
        </div>

        <Section title="Tags">
          {tags.map((t) => (
            <Item
              key={t.name}
              active={view.type === 'tag' && view.id === t.name}
              icon={<span className="size-2 rounded-full" style={{ background: `hsl(${tagHue(t.name)} 70% 60%)` }} />}
              label={t.name}
              count={counts.tags.get(t.name) ?? 0}
              onClick={() => onView({ type: 'tag', id: t.name })}
              onDelete={() => {
                if (!confirm(`Delete the tag “${t.name}”? The bookmarks themselves are kept.`)) return;
                if (view.type === 'tag' && view.id === t.name) onView({ type: 'all' });
                void deleteTag(t.name);
              }}
            />
          ))}
          {!tags.length && <p className="px-2 py-1 text-shell-faint">Open a bookmark and press T to add your first tag.</p>}
        </Section>

        {folders.length > 0 && (
          <Section title="X folders">
            {folders.map((f) => (
              <Item key={f.id} active={view.type === 'folder' && view.id === f.id} icon={<FolderIcon />} label={f.name} count={counts.folders.get(f.id) ?? 0} onClick={() => onView({ type: 'folder', id: f.id })} />
            ))}
          </Section>
        )}

        {authors.length > 0 && (
          <Section title="People">
            {people.map((a) => (
              <Item
                key={a.handle}
                active={view.type === 'author' && view.id.toLowerCase() === a.handle.toLowerCase()}
                icon={<span className="[&>*]:bg-shell-active!"><Avatar src={a.avatar} size={16} /></span>}
                label={a.name || `@${a.handle}`}
                count={a.count}
                onClick={() => onView({ type: 'author', id: a.handle })}
              />
            ))}
            {authors.length > 5 && (
              <button type="button" onClick={() => setAllPeople((v) => !v)} className="h-7 w-full rounded-md pl-[34px] pr-2 text-left text-shell-faint hover:bg-shell-hover hover:text-shell-ink">
                {allPeople ? 'Show fewer' : `Show all ${authors.length}`}
              </button>
            )}
          </Section>
        )}
      </nav>

      <div className="shrink-0 space-y-1 border-t border-shell-line p-2">
        <button type="button" onClick={onAi} className="flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-left text-shell-ink hover:bg-shell-hover">
          <span className="grid w-4 place-items-center"><SparkleIcon /></span>
          <span className="flex-1">AI tagging</span>
        </button>
        <button type="button"
          onClick={onTriage}
          disabled={!counts.untagged}
          className="flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-left text-shell-ink hover:bg-shell-hover disabled:text-shell-faint disabled:hover:bg-transparent"
        >
          <span className="grid w-4 place-items-center"><BoltIcon /></span>
          <span className="flex-1">Triage inbox</span>
          <span className="text-[11.5px] text-shell-faint">{counts.untagged}</span>
        </button>
        <button type="button" onClick={onSync} disabled={running} className="flex h-10 w-full items-center gap-2.5 rounded-md px-2 text-left hover:bg-shell-hover disabled:hover:bg-transparent">
          <span className="grid w-4 place-items-center"><SyncIcon className={running ? 'spin' : ''} /></span>
          <span className="min-w-0 flex-1 leading-4">
            <span className="block">{running ? 'Syncing from X' : 'Sync from X'}</span>
            <span className={`block truncate text-[11.5px] ${sync.status === 'error' ? 'text-[#f17c6e]' : 'text-shell-faint'}`} title={status} aria-live="polite">{status}</span>
          </span>
        </button>
      </div>
    </aside>
  );
}
