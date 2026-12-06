import { useEffect, useMemo, useRef, useState } from 'react';
import { pickExamples, tagBatch, type AiSettings } from '@/lib/ai';
import { addTag, removeTag } from '@/lib/db';
import type { Bookmark, Tag } from '@/lib/types';
import { PostBody } from './Preview';
import { TagEditor, type TagEditorHandle } from './TagEditor';
import { CheckIcon, SparkleIcon } from './icons';
import { Avatar, TagChip } from './ui';

interface Props {
  bookmarks: Bookmark[];
  tags: Tag[];
  tagCounts: Map<string, number>;
  ai: AiSettings | null;
  onExit: (removals: Bookmark[]) => void;
}

const AHEAD = 12;

export function Triage({ bookmarks, tags, tagCounts, ai, onExit }: Props) {
  const [queue] = useState(() =>
    bookmarks
      .filter((b) => b.status === 'ok' && !b.tags.length)
      .sort((a, b) => b.order - a.order)
      .map((b) => b.id),
  );
  const [index, setIndex] = useState(0);
  const [marked, setMarked] = useState<Set<string>>(new Set());
  const [suggested, setSuggested] = useState<Map<string, string[]>>(new Map());
  const [aiFailed, setAiFailed] = useState(false);
  const asked = useRef(new Set<string>());
  const abort = useRef(new AbortController());
  const editorRef = useRef<TagEditorHandle>(null);

  const byId = useMemo(() => new Map(bookmarks.map((b) => [b.id, b])), [bookmarks]);
  const quick = useMemo(
    () => [...tags].sort((a, b) => (tagCounts.get(b.name) ?? 0) - (tagCounts.get(a.name) ?? 0)).slice(0, 9),
    [tags, tagCounts],
  );
  const current = byId.get(queue[index] ?? '');
  const done = index >= queue.length;
  const tagged = queue.filter((id) => byId.get(id)?.tags.length).length;

  const exit = () => onExit([...marked].map((id) => byId.get(id)).filter((b): b is Bookmark => Boolean(b)));
  const next = () => setIndex((i) => Math.min(i + 1, queue.length));
  const back = () => setIndex((i) => Math.max(i - 1, 0));
  const toggleTag = (name: string) => {
    if (!current) return;
    void (current.tags.includes(name) ? removeTag([current.id], name) : addTag([current.id], name));
  };
  const suggestion = current ? suggested.get(current.id) : undefined;
  const acceptSuggestion = () => {
    if (!current) return;
    for (const name of suggestion ?? []) if (!current.tags.includes(name)) void addTag([current.id], name);
  };
  const toggleMark = () => {
    if (!current) return;
    const willMark = !marked.has(current.id);
    setMarked((m) => {
      const copy = new Set(m);
      if (willMark) copy.add(current.id);
      else copy.delete(current.id);
      return copy;
    });
    if (willMark) next();
  };

  const handlers = useRef({ exit, next, back, toggleTag, toggleMark, acceptSuggestion, quick });
  handlers.current = { exit, next, back, toggleTag, toggleMark, acceptSuggestion, quick };

  useEffect(() => () => abort.current.abort(), []);

  useEffect(() => {
    if (!ai || aiFailed || (!tags.length && !ai.allowNew)) return;
    if (queue.slice(index, index + 4).every((id) => asked.current.has(id))) return;
    const posts = queue
      .slice(index, index + AHEAD)
      .filter((id) => !asked.current.has(id))
      .map((id) => byId.get(id))
      .filter((b): b is Bookmark => Boolean(b));
    if (!posts.length) return;
    for (const post of posts) asked.current.add(post.id);
    const names = tags.map((t) => t.name);
    tagBatch(ai, posts, names, pickExamples(bookmarks, names), abort.current.signal).then(
      (picks) => setSuggested((known) => new Map([...known, ...posts.map((p) => [p.id, picks.get(p.id) ?? []] as const)])),
      () => setAiFailed(true),
    );
  }, [index, ai, aiFailed, queue, byId, tags, bookmarks]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const h = handlers.current;
      const tagName = (event.target as HTMLElement).tagName;
      if (tagName === 'INPUT' || event.metaKey || event.ctrlKey) return;
      if (tagName === 'BUTTON' && (event.key === 'Enter' || event.key === ' ')) return;
      const quickTag = /^[1-9]$/.test(event.key) ? h.quick[Number(event.key) - 1] : undefined;
      if (quickTag) h.toggleTag(quickTag.name);
      else if (event.key === 'ArrowRight' || event.key === 'Enter' || event.key === ' ') h.next();
      else if (event.key === 'ArrowLeft') h.back();
      else if (event.key === 'Backspace' || event.key === 'Delete') h.toggleMark();
      else if (/^[nt]$/i.test(event.key)) editorRef.current?.focus();
      else if (event.key.toLowerCase() === 'a') h.acceptSuggestion();
      else if (event.key === 'Escape') h.exit();
      else return;
      event.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const keys: [string, string][] = [['←', 'Back'], ['→', 'Next'], ['1-9', 'Tag'], ['N', 'New tag'], ...(ai ? ([['A', 'Accept AI']] as [string, string][]) : []), ['⌫', 'Remove'], ['esc', 'Done']];

  return (
    <div role="dialog" aria-label="Triage inbox" className="fade fixed inset-0 z-40 flex flex-col bg-panel">
      <header className="flex h-14 shrink-0 items-center gap-4 border-b border-line bg-surface px-5">
        <span className="font-semibold">Triage inbox</span>
        <span className="w-16 text-[12px] text-muted">{Math.min(index + 1, queue.length)} of {queue.length}</span>
        <div className="h-1 flex-1 overflow-hidden rounded-full bg-raised">
          <div className="sheen h-full origin-left transition-transform duration-200 ease-out" style={{ transform: `scaleX(${queue.length ? index / queue.length : 1})` }} />
        </div>
        <button onClick={exit} className="press flex h-7 items-center gap-2 rounded-md border border-line px-2 hover:bg-raised">
          Done <span className="kbd text-faint">esc</span>
        </button>
      </header>

      <div className="scroll-stable flex min-h-0 flex-1 justify-center px-6 py-8">
        {done || !current ? (
          <div className="m-auto text-center">
            <div className="sheen mx-auto grid size-10 place-items-center rounded-full text-white"><CheckIcon width={18} height={18} strokeWidth={2.500} /></div>
            <h2 className="mt-4 text-[17px] font-semibold tracking-[-0.01em]">{queue.length ? 'Inbox triaged' : 'Nothing to triage'}</h2>
            <p className="mt-1 text-muted">
              {tagged} tagged{marked.size ? `, ${marked.size} marked for removal` : ''}{queue.length - tagged - marked.size > 0 ? `, ${queue.length - tagged - marked.size} skipped` : ''}.
            </p>
            <button onClick={exit} className="press mt-5 h-8 rounded-md bg-solid px-3 font-medium text-on-solid">
              {marked.size ? `Review ${marked.size} removal${marked.size === 1 ? '' : 's'}` : 'Back to bookmarks'}
            </button>
          </div>
        ) : (
          <article key={current.id} className={`h-fit w-full max-w-[560px] rounded-xl border bg-surface p-5 ${marked.has(current.id) ? 'border-danger' : 'border-line'}`}>
            <header className="mb-3 flex items-center gap-2.5">
              <Avatar src={current.authorAvatar} size={32} />
              <div className="min-w-0 flex-1 leading-[18px]">
                <p className="truncate font-semibold">{current.authorName}</p>
                <p className="truncate text-muted">@{current.authorHandle}</p>
              </div>
              <span className={`rounded-md px-2 py-0.5 text-[11.5px] font-medium text-danger ${marked.has(current.id) ? '' : 'invisible'}`}>Will be removed</span>
            </header>
            <PostBody bookmark={current} />
          </article>
        )}
      </div>

      <footer className="shrink-0 border-t border-line bg-surface">
        <div className={`mx-auto w-full max-w-[608px] space-y-2.5 px-6 py-3 ${done || !current ? 'invisible' : ''}`}>
          {ai && (
            <div className="flex h-6 items-center gap-2 overflow-hidden text-muted">
              <SparkleIcon width={13} height={13} className="shrink-0 text-accent" />
              {aiFailed ? (
                <span className="text-faint">AI suggestions are unavailable right now.</span>
              ) : !tags.length && !ai.allowNew ? (
                <span className="text-faint">Create a tag and suggestions will show up here.</span>
              ) : !suggestion ? (
                <span className="text-faint">Thinking of a tag…</span>
              ) : !suggestion.length ? (
                <span className="text-faint">No tag fits this one.</span>
              ) : (
                suggestion.map((name) => (
                  <button key={name} onClick={() => toggleTag(name)} className="press flex shrink-0">
                    <TagChip name={name} partial={!current?.tags.includes(name)} />
                  </button>
                ))
              )}
            </div>
          )}
          <TagEditor ref={editorRef} targets={current ? [current] : []} tags={tags} placement="above" />
          <div className="flex h-6 items-center gap-3 overflow-hidden">
            {quick.map((tag, i) => (
              <button key={tag.name} onClick={() => toggleTag(tag.name)} className="press flex shrink-0 items-center gap-1.5">
                <span className="kbd text-muted">{i + 1}</span>
                <TagChip name={tag.name} partial={!current?.tags.includes(tag.name)} />
              </button>
            ))}
            {!quick.length && <span className="text-faint">Your most used tags will appear here on keys 1 to 9.</span>}
          </div>
        </div>
        <div className="flex h-9 items-center justify-center gap-5 border-t border-line text-[12px] text-muted">
          {keys.map(([key, label]) => (
            <span key={key} className="flex items-center gap-1.5"><span className="kbd">{key}</span>{label}</span>
          ))}
        </div>
      </footer>
    </div>
  );
}
