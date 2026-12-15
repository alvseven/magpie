import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';
import { tagHue } from '@/lib/format';
import { CheckIcon, ChevronIcon, CloseIcon } from './icons';

type Placement = 'bottom-start' | 'bottom-end' | 'top-start';

interface PopoverProps {
  anchor: RefObject<HTMLElement | null>;
  open: boolean;
  onClose: () => void;
  placement?: Placement;
  matchWidth?: boolean;
  className?: string;
  children: ReactNode;
}

export function Popover({ anchor, open, onClose, placement = 'bottom-start', matchWidth, className = '', children }: PopoverProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties | null>(null);

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const rect = anchor.current?.getBoundingClientRect();
      if (!rect) return;
      const next: CSSProperties = { position: 'fixed', minWidth: rect.width };
      if (matchWidth) next.width = rect.width;
      if (placement === 'top-start') next.bottom = window.innerHeight - rect.top + 6;
      else next.top = rect.bottom + 6;
      if (placement === 'bottom-end') next.right = window.innerWidth - rect.right;
      else next.left = rect.left;
      next.transformOrigin = `${placement === 'top-start' ? 'bottom' : 'top'} ${placement === 'bottom-end' ? 'right' : 'left'}`;
      setStyle(next);
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open, anchor, placement, matchWidth]);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (!ref.current?.contains(target) && !anchor.current?.contains(target)) onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      onClose();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open, anchor, onClose]);

  if (!open || !style) return null;
  return createPortal(
    <div ref={ref} style={style} className={`pop z-50 rounded-lg bg-overlay p-1 text-ink shadow-pop ${className}`}>
      {children}
    </div>,
    document.body,
  );
}

export function Avatar({ src, size, ring }: { src: string; size: number; ring?: boolean }) {
  const [failed, setFailed] = useState(false);
  const style = { width: size, height: size };
  const className = `block shrink-0 rounded-full bg-raised ${ring ? 'sheen-ring' : ''}`;
  return src && !failed ? (
    <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} style={style} className={className} />
  ) : (
    <span style={style} className={className} />
  );
}

export function TagChip({ name, partial, onRemove }: { name: string; partial?: boolean; onRemove?: () => void }) {
  const hue = tagHue(name);
  return (
    <span
      className="inline-flex h-5 min-w-0 max-w-40 items-center gap-1 rounded-[5px] px-1.5 text-[11.5px] font-medium leading-none"
      style={{
        background: `hsl(${hue} 70% 50% / ${partial ? 0.06 : 0.14})`,
        color: `light-dark(hsl(${hue} 70% 26%), hsl(${hue} 80% 78%))`,
        opacity: partial ? 0.75 : 1,
      }}
    >
      <span className="truncate leading-5">{name}</span>
      {onRemove && (
        <button type="button" onClick={onRemove} aria-label={`Remove tag ${name}`} className="-mr-0.5 grid size-3.5 place-items-center rounded-sm opacity-60 hover:opacity-100">
          <CloseIcon width={10} height={10} strokeWidth={2.500} />
        </button>
      )}
    </span>
  );
}

interface MenuProps<T extends string> {
  label: string;
  value: T;
  options: [T, string][];
  defaultValue?: T;
  onChange: (value: T) => void;
}

export function Menu<T extends string>({ label, value, options, defaultValue, onChange }: MenuProps<T>) {
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const anchor = useRef<HTMLButtonElement>(null);
  const changed = defaultValue !== undefined && value !== defaultValue;

  const toggle = (next: boolean) => {
    if (next) setCursor(Math.max(0, options.findIndex(([v]) => v === value)));
    setOpen(next);
  };
  const choose = (index: number) => {
    const option = options[index];
    if (option) onChange(option[0]);
    setOpen(false);
  };

  return (
    <>
      <button type="button"
        ref={anchor}
        onClick={() => toggle(!open)}
        onKeyDown={(event) => {
          if (!open) {
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              toggle(true);
            }
            return;
          }
          if (event.key === 'ArrowDown') setCursor((c) => Math.min(c + 1, options.length - 1));
          else if (event.key === 'ArrowUp') setCursor((c) => Math.max(c - 1, 0));
          else if (event.key === 'Enter' || event.key === ' ') choose(cursor);
          else return;
          event.preventDefault();
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`press flex h-7 shrink-0 items-center gap-1.5 rounded-md border px-2 ${changed ? 'border-accent text-ink' : 'border-line text-ink'} ${open ? 'bg-raised' : 'hover:bg-raised'}`}
      >
        <span className="text-faint">{label}</span>
        <span className="stack text-left font-medium">
          {options.map(([v, text]) => (
            <span key={v} data-hidden={v === value ? undefined : ''}>{text}</span>
          ))}
        </span>
        <ChevronIcon width={12} height={12} className="text-faint" />
      </button>
      <Popover anchor={anchor} open={open} onClose={() => setOpen(false)} placement="bottom-end">
        <div role="listbox" aria-label={label}>
          {options.map(([v, text], i) => (
            <button type="button"
              key={v}
              role="option"
              aria-selected={v === value}
              onMouseEnter={() => setCursor(i)}
              onClick={() => choose(i)}
              className={`flex h-7 w-full items-center justify-between gap-6 whitespace-nowrap rounded-md px-2 text-left ${i === cursor ? 'bg-raised' : ''}`}
            >
              {text}
              <CheckIcon width={13} height={13} className={v === value ? 'text-accent' : 'invisible'} />
            </button>
          ))}
        </div>
      </Popover>
    </>
  );
}

export function IconButton({ label, onClick, danger, children }: { label: string; onClick: () => void; danger?: boolean; children: ReactNode }) {
  return (
    <button type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`press grid size-7 shrink-0 place-items-center rounded-md text-muted hover:bg-raised ${danger ? 'hover:text-danger' : 'hover:text-ink'}`}
    >
      {children}
    </button>
  );
}
