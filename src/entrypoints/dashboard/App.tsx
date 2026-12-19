import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { AiPanel } from '@/components/AiPanel';
import { Ask } from '@/components/Ask';
import { Palette } from '@/components/Palette';
import type { Command } from '@/components/Palette';
import { PaneHeader, PostText, Preview } from '@/components/Preview';
import { Row, SkeletonRow } from '@/components/Row';
import { Sidebar } from '@/components/Sidebar';
import type { Author, Counts } from '@/components/Sidebar';
import { TagEditor } from '@/components/TagEditor';
import type { TagEditorHandle } from '@/components/TagEditor';
import { Triage } from '@/components/Triage';
import { AlertIcon, BoltIcon, BookmarkIcon, CloseIcon, CopyIcon, FolderIcon, InboxIcon, Logo, SearchIcon, SparkleIcon, SyncIcon, TagIcon, TrashIcon } from '@/components/icons';
import { Avatar, Menu } from '@/components/ui';
import type { AiSettings } from '@/lib/ai';
import { db, getMeta, getSync, keepAiTags, setMeta, undoAiRun } from '@/lib/db';
import type { AiRun } from '@/lib/db';
import { MOD, MOD_K, formatForCopy } from '@/lib/format';
import { checkSync, requestSync, unbookmarkOnX } from '@/lib/messages';
import { applyFilters, pickRediscover } from '@/lib/filter';
import type { Filters, Period, Sort, View } from '@/lib/filter';
import type { Bookmark, MediaKind, SyncState } from '@/lib/types';
import { useAsk } from '@/lib/useAsk';

interface Rediscover {
  day: string;
  ids: string[];
}

const PAGE = 120;
const today = () => new Date().toLocaleDateString('en-CA');
const DEFAULTS = { query: '', kind: 'all', period: 'any' } as const;

const KINDS: [MediaKind | 'all', string][] = [['all', 'Anything'], ['image', 'Images'], ['video', 'Videos'], ['link', 'Links'], ['text', 'Text only']];
const PERIODS: [Period, string][] = [['any', 'Any time'], ['week', 'Last 7 days'], ['month', 'Last 30 days'], ['year', 'Last 12 months'], ['older', 'Older than a year']];
const SORTS: [Sort, string][] = [['saved-desc', 'Recently saved'], ['saved-asc', 'First saved'], ['posted-desc', 'Newest posts'], ['posted-asc', 'Oldest posts'], ['likes', 'Most liked']];

export function App() {
  const bookmarks = useLiveQuery(() => db.bookmarks.toArray(), []);
  const folders = useLiveQuery(() => db.folders.toArray(), [], []);
  const tags = useLiveQuery(() => db.tags.orderBy('name').toArray(), [], []);
  const sync = useLiveQuery(getSync, [], { status: 'idle' } as SyncState);
  const rediscover = useLiveQuery(async () => (await getMeta<Rediscover>('rediscover')) ?? null, []);
  const ai = useLiveQuery(async () => (await getMeta<AiSettings>('ai')) ?? null, [], null);
  const aiRun = useLiveQuery(async () => (await getMeta<AiRun>('ai-run')) ?? null, [], null);

  const [filters, setFilters] = useState<Filters>({ view: { type: 'all' }, ...DEFAULTS, sort: 'saved-desc' });
  const [activeId, setActiveId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [visible, setVisible] = useState(PAGE);
  const [palette, setPalette] = useState(false);
  const [triage, setTriage] = useState(false);
  const [aiPanel, setAiPanel] = useState<'tag' | 'setup' | null>(null);
  const [draft, setDraft] = useState('');
  const { state: asked, start: startAsk, stop: stopAsk } = useAsk();
  const [notice, setNotice] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<TagEditorHandle>(null);
  const anchor = useRef<string | null>(null);

  const all = useMemo(() => bookmarks ?? [], [bookmarks]);
  const byId = useMemo(() => new Map(all.map((b) => [b.id, b])), [all]);
  const asking = filters.view.type === 'ask';
  const results = useMemo(
    () => (asking ? (asked.answer?.ids ?? []).flatMap((id) => byId.get(id) ?? []) : applyFilters(all, filters)),
    [all, filters, asking, asked.answer, byId],
  );

  const { counts, authors } = useMemo(() => {
    const c: Counts = { all: 0, untagged: 0, ai: 0, unavailable: 0, folders: new Map(), tags: new Map() };
    const people = new Map<string, Author>();
    for (const b of all) {
      if (b.status !== 'gone') c.all++;
      if (b.status !== 'ok') {
        c.unavailable++;
        continue;
      }
      if (!b.tags.length) c.untagged++;
      if (b.aiTags?.length) c.ai++;
      for (const f of b.folderIds) c.folders.set(f, (c.folders.get(f) ?? 0) + 1);
      for (const t of b.tags) c.tags.set(t, (c.tags.get(t) ?? 0) + 1);
      if (!b.authorHandle) continue;
      const key = b.authorHandle.toLowerCase();
      const person = people.get(key);
      if (person) person.count++;
      else people.set(key, { handle: b.authorHandle, name: b.authorName, avatar: b.authorAvatar, count: 1 });
    }
    return { counts: c, authors: [...people.values()].sort((a, b) => b.count - a.count || a.handle.localeCompare(b.handle)) };
  }, [all]);

  const undoable = useMemo(
    () => (aiRun?.items ?? []).filter((item) => item.tags.some((t) => byId.get(item.id)?.aiTags?.includes(t))).length,
    [aiRun, byId],
  );
  const undoRun = useCallback(async (count: number) => {
    if (!confirm(`Remove the AI tags from ${count === 1 ? 'the 1 post' : `the ${count} posts`} you haven't kept yet? Tags you kept stay.`)) return false;
    await undoAiRun();
    return true;
  }, []);

  const update = useCallback((patch: Partial<Filters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setVisible(PAGE);
    setSelected(new Set());
    listRef.current?.scrollTo(0, 0);
  }, []);

  const goTo = useCallback((view: View) => update({ view, ...DEFAULTS }), [update]);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- drops selected rows that a filter or a removal took out of the list
    setSelected((current) => {
      if (!current.size) return current;
      const present = new Set(results.map((b) => b.id));
      const next = new Set([...current].filter((id) => present.has(id)));
      return next.size === current.size ? current : next;
    });
  }, [results]);

  useEffect(() => {
    if (rediscover === undefined || !bookmarks?.length) return;
    if (rediscover?.day === today()) return;
    void setMeta('rediscover', { day: today(), ids: pickRediscover(bookmarks, 3) });
  }, [rediscover, bookmarks]);

  const syncing = sync.status === 'running';
  useEffect(() => {
    if (!syncing) return;
    checkSync();
    const timer = setInterval(checkSync, 30_000);
    return () => clearInterval(timer);
  }, [syncing]);

  const hasMore = results.length > visible;
  useEffect(() => {
    const node = sentinelRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => entry?.isIntersecting && setVisible((v) => v + PAGE), { rootMargin: '800px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  const resultsRef = useRef(results);
  useEffect(() => {
    resultsRef.current = results;
  }, [results]);

  const open = useCallback((id: string, mode: 'open' | 'toggle' | 'range') => {
    const list = resultsRef.current;
    const from = mode === 'range' && anchor.current ? list.findIndex((b) => b.id === anchor.current) : -1;
    const to = list.findIndex((b) => b.id === id);
    if (mode === 'open') {
      setActiveId(id);
      setSelected((s) => (s.size ? new Set() : s));
    } else {
      setSelected((current) => {
        const next = new Set(current);
        if (from >= 0 && to >= 0) {
          for (const b of list.slice(Math.min(from, to), Math.max(from, to) + 1)) next.add(b.id);
        } else if (next.has(id)) {
          next.delete(id);
        } else {
          next.add(id);
        }
        return next;
      });
    }
    if (mode !== 'range') anchor.current = id;
  }, []);

  const remove = useCallback(async (targets: Bookmark[]) => {
    if (!targets.length) return;
    const onX = targets.filter((b) => b.status !== 'gone');
    const localOnly = targets.flatMap((b) => (b.status === 'gone' ? [b.id] : []));
    if (onX.length) {
      const label = onX.length === 1 ? 'this bookmark' : `${onX.length} bookmarks`;
      if (!confirm(`Remove ${label} from your X bookmarks too? This can't be undone from magpie.`)) return;
    }
    await db.bookmarks.bulkDelete(localOnly);
    setSelected(new Set());
    setActiveId((id) => (id && targets.some((t) => t.id === id) ? null : id));
    if (!onX.length) return;
    setNotice(`Removing ${onX.length === 1 ? 'bookmark' : `${onX.length} bookmarks`} on X…`);
    const result = await unbookmarkOnX(onX.map((b) => b.id));
    const failed = result?.failed?.length ?? onX.length;
    setNotice(failed ? `Couldn't remove ${failed} on X. Check that you're logged in and try again.` : 'Removed from X.');
  }, []);

  const copy = useCallback(async (targets: Bookmark[]) => {
    if (!targets.length) return;
    try {
      await navigator.clipboard.writeText(targets.map(formatForCopy).join('\n\n---\n\n'));
      setNotice(targets.length === 1 ? 'Post copied.' : `${targets.length} posts copied.`);
    } catch {
      setNotice("Couldn't copy. Click the page and try again.");
    }
  }, []);

  const startSync = requestSync;
  const openPost = useCallback((id: string) => {
    setSelected(new Set());
    setActiveId(id);
  }, []);
  const askAi = useCallback((question: string) => {
    goTo({ type: 'ask' });
    setDraft(question);
    setActiveId(null);
    if (ai) void startAsk(ai, question, all, tags.map((t) => t.name));
  }, [ai, all, tags, goTo, startAsk]);
  useEffect(() => {
    if (!ai) stopAsk();
  }, [ai, stopAsk]);
  const search = useCallback((query: string) => update({ view: { type: 'all' }, ...DEFAULTS, query }), [update]);

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (!triage && !aiPanel) setPalette((v) => !v);
      return;
    }
    if (palette || triage || aiPanel || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    const typing = ['INPUT', 'SELECT', 'TEXTAREA'].includes(event.target instanceof HTMLElement ? event.target.tagName : '');
    if (typing) return;
    if (event.key === '/') {
      event.preventDefault();
      searchRef.current?.focus();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const index = results.findIndex((b) => b.id === activeId);
      const next = Math.max(0, Math.min(results.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)));
      const target = results[next];
      if (!target) return;
      setVisible((v) => (next >= v ? next + PAGE : v));
      setActiveId(target.id);
      anchor.current = target.id;
      requestAnimationFrame(() => listRef.current?.querySelector(`[data-id="${target.id}"]`)?.scrollIntoView({ block: 'nearest' }));
    } else if (event.key.toLowerCase() === 't' && (activeId || selected.size)) {
      event.preventDefault();
      editorRef.current?.focus();
    } else if (event.key.toLowerCase() === 'c' && (activeId || selected.size)) {
      event.preventDefault();
      const current = activeId ? byId.get(activeId) : undefined;
      void copy(selected.size ? results.filter((b) => selected.has(b.id)) : current ? [current] : []);
    } else if (event.key === 'Escape') {
      if (selected.size) setSelected(new Set());
      else setActiveId(null);
    }
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    document.addEventListener('keydown', listener);
    return () => document.removeEventListener('keydown', listener);
  }, []);

  const commands = useMemo<Command[]>(() => {
    const go = (label: string, icon: React.ReactNode, view: View, hint?: string): Command => ({
      id: `go-${view.type}-${'id' in view ? view.id : ''}`,
      section: 'Go to',
      label,
      icon,
      hint,
      run: () => goTo(view),
    });
    return [
      { id: 'sync', section: 'Actions', label: 'Sync from X', icon: <SyncIcon />, run: startSync },
      { id: 'triage', section: 'Actions', label: 'Triage inbox', icon: <BoltIcon />, hint: `${counts.untagged} untagged`, run: () => setTriage(true) },
      { id: 'ai', section: 'Actions', label: 'AI tagging', icon: <SparkleIcon />, run: () => setAiPanel('tag') },
      { id: 'ask-ai', section: 'Actions', label: 'Ask AI about your bookmarks', icon: <SparkleIcon />, run: () => goTo({ type: 'ask' }) },
      go('All bookmarks', <BookmarkIcon />, { type: 'all' }),
      go('Inbox', <InboxIcon />, { type: 'untagged' }),
      ...(counts.ai ? [go('Tagged by AI', <SparkleIcon />, { type: 'ai' })] : []),
      go('Unavailable', <AlertIcon />, { type: 'unavailable' }),
      ...tags.map((t) => go(t.name, <TagIcon />, { type: 'tag', id: t.name }, 'tag')),
      ...folders.map((f) => go(f.name, <FolderIcon />, { type: 'folder', id: f.id }, 'X folder')),
      ...authors.map<Command>((a) => ({
        id: `person-${a.handle}`,
        section: 'People',
        label: a.name || a.handle,
        hint: `@${a.handle} · ${a.count}`,
        icon: <Avatar src={a.avatar} size={16} />,
        run: () => goTo({ type: 'author', id: a.handle }),
      })),
    ];
  }, [tags, folders, authors, counts.untagged, counts.ai, goTo, startSync]);

  const loading = !bookmarks;

  if (bookmarks && !all.length) {
    return (
      <main className="grid h-full place-items-center bg-panel p-8">
        <div className="w-full max-w-[360px]">
          <Logo size={40} />
          <h1 className="mt-5 text-[20px] font-semibold tracking-[-0.02em]">Bring in your X bookmarks</h1>
          <p className="mt-2 text-[14px] leading-[22px] text-muted">
            magpie opens your bookmarks in a background tab, reads them, and closes it. Everything stays in this browser.
          </p>
          <button type="button" onClick={startSync} disabled={sync.status === 'running'} className="press mt-6 flex h-9 items-center gap-2 rounded-md bg-solid px-3.5 font-medium text-on-solid disabled:opacity-70">
            <SyncIcon className={sync.status === 'running' ? 'spin' : ''} />
            <span className="stack">
              <span data-hidden={sync.status === 'running' ? '' : undefined}>Sync from X</span>
              <span data-hidden={sync.status === 'running' ? undefined : ''}>Reading {sync.count ?? 0}</span>
            </span>
          </button>
          <p className="mt-3 h-5 text-danger">{sync.status === 'error' ? sync.message : ''}</p>
        </div>
      </main>
    );
  }

  const active = activeId ? byId.get(activeId) : undefined;
  const selectedBookmarks = results.filter((b) => selected.has(b.id));
  const filtered = Boolean(filters.query) || filters.kind !== 'all' || filters.period !== 'any';
  const picks = (rediscover?.ids ?? []).map((id) => byId.get(id)).filter((b): b is Bookmark => b?.status === 'ok');
  const view = filters.view;
  const allSelected = results.length > 0 && selected.size === results.length;
  const title =
    view.type === 'folder'
      ? (folders.find((f) => f.id === view.id)?.name ?? 'Folder')
      : view.type === 'tag'
        ? view.id
        : view.type === 'author'
          ? `@${view.id}`
          : { all: 'All bookmarks', untagged: 'Inbox', ai: 'Tagged by AI', ask: 'Ask AI', unavailable: 'Unavailable' }[view.type];
  const emptyCopy = filtered
    ? 'No bookmarks match these filters.'
    : { untagged: 'Inbox zero. Every bookmark has a tag.', ai: 'No AI tags waiting for review.', unavailable: 'Nothing is unavailable. Deleted posts and suspended accounts show up here after a sync.' }[view.type as string] ?? 'Nothing here yet.';

  return (
    <div className="grid h-full grid-cols-[224px_minmax(0,1fr)_clamp(320px,28vw,400px)] grid-rows-[minmax(0,1fr)]">
      <Sidebar view={view} onView={goTo} counts={counts} folders={folders} tags={tags} authors={authors} sync={sync} onSync={startSync} onPalette={() => setPalette(true)} onTriage={() => setTriage(true)} onAi={() => setAiPanel('tag')} />

      <main className="flex min-h-0 min-w-0 flex-col bg-surface">
        <header className={`shrink-0 ${asking ? '' : 'border-b border-line'}`}>
          <div className="flex h-14 items-center gap-2 px-4">
            <h1 className="truncate text-[15px] font-semibold tracking-[-0.01em]">{title}</h1>
            <span className="text-muted">{loading || asking ? '' : results.length}</span>
            <span className="flex-1" />
            {view.type === 'ai' && results.length > 0 && (
              <>
                {undoable > 0 && <button type="button" onClick={() => void undoRun(undoable)} className="press h-7 rounded-md px-2 text-muted hover:bg-raised hover:text-ink">Undo last run</button>}
                <button type="button"
                  onClick={() => {
                    if (selected.size) return void keepAiTags([...selected]);
                    if (results.length > 1 && !confirm(`Mark all ${results.length} posts as reviewed? They keep their tags and leave this list.`)) return;
                    void keepAiTags(results.map((b) => b.id));
                  }}
                  className="press h-7 rounded-md border border-line px-2 hover:bg-raised"
                >
                  {selected.size ? `Keep ${selected.size} selected` : `Keep all ${results.length}`}
                </button>
              </>
            )}
            <button type="button"
              onClick={() => setSelected(allSelected ? new Set() : new Set(results.map((b) => b.id)))}
              disabled={!results.length}
              className="stack h-7 items-center rounded-md px-2 text-muted hover:bg-raised hover:text-ink disabled:invisible"
            >
              <span data-hidden={allSelected ? '' : undefined}>Select all</span>
              <span data-hidden={allSelected ? undefined : ''}>Deselect all</span>
            </button>
          </div>
          {!asking && <div className="flex h-10 items-start gap-2 px-4">
            <label className="flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-md border border-line px-2 focus-within:border-accent">
              <SearchIcon width={13} height={13} className="shrink-0 text-faint" />
              <input
                ref={searchRef}
                value={filters.query}
                onChange={(e) => update({ query: e.target.value })}
                onKeyDown={(e) => e.key === 'Escape' && e.currentTarget.blur()}
                placeholder="Filter this list"
                aria-label="Filter bookmarks"
                className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-faint"
              />
              <span className="grid w-5 shrink-0 place-items-center">
                {filters.query ? (
                  <button type="button" onClick={() => update({ query: '' })} aria-label="Clear text filter" className="grid size-5 place-items-center rounded text-muted hover:bg-raised hover:text-ink"><CloseIcon width={12} height={12} /></button>
                ) : (
                  <span className="kbd text-faint">/</span>
                )}
              </span>
            </label>
            <Menu label="Show" value={filters.kind} options={KINDS} defaultValue="all" onChange={(kind) => update({ kind })} />
            <Menu label="Posted" value={filters.period} options={PERIODS} defaultValue="any" onChange={(period) => update({ period })} />
            <Menu label="Sort" value={filters.sort} options={SORTS} onChange={(sort) => update({ sort })} />
          </div>}
        </header>
        {asking && <Ask settings={ai} state={asked} draft={draft} inputRef={searchRef} onDraft={setDraft} onAsk={askAi} onStop={stopAsk} onOpen={openPost} onSetup={() => setAiPanel('setup')} />}

        <div ref={listRef} role="listbox" aria-label="Bookmarks" className="scroll-stable min-h-0 flex-1">
          {loading && Array.from({ length: 14 }, (_, i) => <SkeletonRow key={i} />)}
          {results.slice(0, visible).map((b) => (
            <Row key={b.id} bookmark={b} active={b.id === activeId} selected={selected.has(b.id)} selecting={selected.size > 0} showLikes={filters.sort === 'likes'} onOpen={open} />
          ))}
          {results.length > visible && <div ref={sentinelRef} className="h-px" />}
          {!loading && !asking && !results.length && (
            <div className="mx-auto max-w-xs px-6 py-24 text-center">
              <p className="text-muted">{emptyCopy}</p>
              {filtered && (
                <button type="button" onClick={() => update(DEFAULTS)} className="press mt-3 h-7 rounded-md border border-line px-2.5 hover:bg-raised">Clear filters</button>
              )}
            </div>
          )}
        </div>
      </main>

      <aside className="min-h-0 min-w-0 border-l border-line bg-panel">
        {selected.size > 0 ? (
          <div className="flex h-full flex-col">
            <PaneHeader>
              <span className="flex-1 font-semibold">{selected.size} selected</span>
              <button type="button" onClick={() => setSelected(new Set())} className="press flex h-7 items-center gap-2 rounded-md px-2 text-muted hover:bg-raised hover:text-ink">
                Clear <span className="kbd text-faint">esc</span>
              </button>
            </PaneHeader>
            <div className="space-y-5 p-4">
              <div>
                <p className="mb-1.5 flex items-center justify-between font-medium">Tags for all selected <span className="kbd text-faint">T</span></p>
                <TagEditor ref={editorRef} targets={selectedBookmarks} tags={tags} />
              </div>
              <button type="button" onClick={() => void copy(selectedBookmarks)} className="press flex h-8 w-full items-center justify-center gap-2 rounded-md border border-line hover:bg-raised">
                <CopyIcon /> Copy {selected.size === 1 ? 'post' : `${selected.size} posts`}
              </button>
              <button type="button" onClick={() => void remove(selectedBookmarks)} className="press flex h-8 w-full items-center justify-center gap-2 rounded-md border border-line text-danger hover:bg-raised">
                <TrashIcon /> Remove from X
              </button>
              <p className="text-[12px] leading-[18px] text-faint">Shift-click a row to select a range. {MOD}-click adds single rows.</p>
            </div>
          </div>
        ) : active ? (
          <Preview key={active.id} bookmark={active} tags={tags} folders={folders} editorRef={editorRef} onAuthor={(handle) => goTo({ type: 'author', id: handle })} onCopy={(targets) => void copy(targets)} onRemove={(targets) => void remove(targets)} onClose={() => setActiveId(null)} />
        ) : (
          <div className="flex h-full flex-col">
            <PaneHeader>
              <div className="min-w-0 flex-1 leading-[18px]">
                <p className="font-semibold">Rediscover</p>
                <p className="truncate text-muted">Saved a while back</p>
              </div>
              <button type="button" onClick={() => void setMeta('rediscover', { day: today(), ids: pickRediscover(all, 3) })} disabled={loading} className="press h-7 rounded-md px-2 text-muted hover:bg-raised hover:text-ink">Shuffle</button>
            </PaneHeader>
            <div className="scroll-stable min-h-0 flex-1 py-1 pl-1">
              {picks.map((b) => (
                <button type="button" key={b.id} onClick={() => openPost(b.id)} className="block w-full rounded-md px-3 py-3 text-left hover:bg-raised">
                  <span className="mb-1 flex items-center gap-2">
                    <Avatar src={b.authorAvatar} size={18} />
                    <span className="truncate font-medium">{b.authorName}</span>
                    <span className="truncate text-faint">@{b.authorHandle}</span>
                  </span>
                  <span className="line-clamp-3 text-muted [&_a]:pointer-events-none"><PostText text={b.text} className="" /></span>
                </button>
              ))}
            </div>
            <div className="grid shrink-0 grid-cols-2 gap-x-4 gap-y-2 border-t border-line p-4 text-[12px] text-muted">
              {([[MOD_K, 'Search everything'], ['/', 'Filter this list'], ['↑↓', 'Move through list'], ['T', 'Tag'], ['C', 'Copy post'], ['esc', 'Close or deselect']] as const).map(([key, label]) => (
                <span key={key} className="flex items-center gap-2"><span className="kbd">{key}</span>{label}</span>
              ))}
            </div>
          </div>
        )}
      </aside>

      {palette && <Palette commands={commands} bookmarks={all} onSearch={search} onAsk={askAi} onOpen={openPost} onClose={() => setPalette(false)} />}
      {triage && (
        <Triage
          bookmarks={all}
          tags={tags}
          tagCounts={counts.tags}
          ai={ai}
          onExit={(removals) => {
            setTriage(false);
            void remove(removals);
          }}
        />
      )}
      {aiPanel && (
        <AiPanel
          settings={ai}
          undoable={undoable}
          onUndo={() => undoRun(undoable)}
          bookmarks={all}
          tags={tags}
          onReview={() => {
            setAiPanel(null);
            goTo({ type: 'ai' });
          }}
          onClose={() => setAiPanel(null)}
          setupOnly={aiPanel === 'setup'}
        />
      )}
      {notice && <div role="status" className="fade fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-md bg-solid px-3 py-2 text-on-solid shadow-pop">{notice}</div>}
    </div>
  );
}
