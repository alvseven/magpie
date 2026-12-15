import { useImperativeHandle, useRef, useState } from 'react';
import type { Ref } from 'react';
import { addTag, removeTag } from '@/lib/db';
import type { Bookmark, Tag } from '@/lib/types';
import { Popover, TagChip } from './ui';

export interface TagEditorHandle {
  focus: () => void;
}

interface Props {
  targets: Bookmark[];
  tags: Tag[];
  placement?: 'above' | 'below';
  ref?: Ref<TagEditorHandle>;
}

export function TagEditor({ targets, tags, placement = 'below', ref }: Props) {
  const [draft, setDraft] = useState('');
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => ({ focus: () => inputRef.current?.focus() }));

  const ids = targets.map((t) => t.id);
  const applied = new Map<string, number>();
  for (const t of targets) for (const tag of t.tags) applied.set(tag, (applied.get(tag) ?? 0) + 1);

  const name = draft.trim();
  const lower = name.toLowerCase();
  const suggestions = tags
    .filter((t) => applied.get(t.name) !== targets.length && t.name.toLowerCase().includes(lower))
    .slice(0, 7)
    .map((t) => t.name);
  const exists = tags.some((t) => t.name.toLowerCase() === lower);
  const options = name && !exists ? [...suggestions, name] : suggestions;

  const apply = async (tag: string | undefined) => {
    if (!tag || !ids.length) return;
    await addTag(ids, tags.find((t) => t.name.toLowerCase() === tag.toLowerCase())?.name ?? tag);
    setDraft('');
    setCursor(0);
  };
  const close = () => {
    setOpen(false);
    inputRef.current?.blur();
  };

  return (
    <>
      <div
        ref={boxRef}
        onClick={() => inputRef.current?.focus()}
        className="flex min-h-8 cursor-text flex-wrap items-center gap-1 rounded-md border border-line bg-surface px-1.5 py-[5px] focus-within:border-accent"
      >
        {[...applied].map(([tag, count]) => (
          <TagChip key={tag} name={tag} partial={count !== targets.length} onRemove={() => void removeTag(ids, tag)} />
        ))}
        <input
          ref={inputRef}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setCursor(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setCursor((c) => Math.min(c + 1, options.length - 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setCursor((c) => Math.max(c - 1, 0));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              void apply(options[cursor] ?? name);
            } else if (e.key === 'Backspace' && !draft && applied.size) {
              const last = [...applied.keys()].pop();
              if (last) void removeTag(ids, last);
            } else if (e.key === 'Tab') {
              setOpen(false);
            } else if (e.key === 'Escape') {
              e.stopPropagation();
              close();
            }
          }}
          placeholder={applied.size ? 'Add tag' : 'Add a tag'}
          aria-label="Add tag"
          className="h-5 min-w-16 flex-1 bg-transparent px-1 outline-none placeholder:text-faint"
        />
      </div>
      <Popover anchor={boxRef} open={open && options.length > 0} onClose={close} placement={placement === 'above' ? 'top-start' : 'bottom-start'} matchWidth>
        {options.map((option, i) => (
          <button type="button"
            key={option}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => void apply(option)}
            onMouseEnter={() => setCursor(i)}
            className={`flex h-7 w-full items-center gap-2 rounded-md px-2 text-left ${i === cursor ? 'bg-raised' : ''}`}
          >
            {i >= suggestions.length && <span className="text-muted">Create</span>}
            <TagChip name={option} />
          </button>
        ))}
      </Popover>
    </>
  );
}
