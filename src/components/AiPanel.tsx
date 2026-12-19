import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { AiError, PROVIDERS, PROVIDER_IDS, explain, listModels, pickExamples, pickModel, tagBatch, toBatches } from '@/lib/ai';
import type { AiModel, AiSettings, Provider } from '@/lib/ai';
import { addTag, applyAiTags, db, setMeta } from '@/lib/db';
import type { Bookmark, Tag } from '@/lib/types';
import { CloseIcon, SparkleIcon } from './icons';
import { TagChip } from './ui';

interface Props {
  settings: AiSettings | null;
  undoable: number;
  onUndo: () => Promise<boolean>;
  bookmarks: Bookmark[];
  tags: Tag[];
  onReview: () => void;
  onClose: () => void;
  setupOnly?: boolean;
}

interface Progress {
  state: 'running' | 'done' | 'stopped' | 'error';
  done: number;
  total: number;
  tagged: number;
  message?: string;
}

const WORKERS = 3;
const field = 'h-8 w-full rounded-md border border-line bg-surface px-2 outline-none focus:border-accent';
const quiet = 'press h-8 rounded-md border border-line px-3 hover:bg-raised disabled:opacity-60';
const solid = 'press h-8 rounded-md bg-solid px-3 font-medium text-on-solid disabled:opacity-60';

export function AiPanel({ settings, undoable, onUndo, bookmarks, tags, onReview, onClose, setupOnly }: Props) {
  const [editing, setEditing] = useState(!settings);
  const [provider, setProvider] = useState<Provider>(settings?.provider ?? 'anthropic');
  const [key, setKey] = useState('');
  const [models, setModels] = useState<AiModel[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState<Progress | null>(null);
  const [draft, setDraft] = useState('');
  const abort = useRef<AbortController | null>(null);

  const inbox = useMemo(() => bookmarks.filter((b) => b.status === 'ok' && !b.tags.length).sort((a, b) => b.order - a.order), [bookmarks]);
  const running = progress?.state === 'running';
  const needsTags = !tags.length && !settings?.allowNew;

  const close = () => {
    abort.current?.abort();
    onClose();
  };
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === 'Escape') close();
  });

  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    document.addEventListener('keydown', listener);
    return () => {
      document.removeEventListener('keydown', listener);
      abort.current?.abort();
    };
  }, []);

  const savedProvider = settings?.provider;
  const savedKey = settings?.apiKey;
  useEffect(() => {
    if (!savedProvider || !savedKey || editing || models.length) return;
    listModels(savedProvider, savedKey).then(setModels, () => {});
  }, [savedProvider, savedKey, editing, models.length]);

  const connect = async () => {
    setBusy(true);
    setError('');
    try {
      const apiKey = key.trim();
      const found = await listModels(provider, apiKey);
      if (!found.length) throw new AiError('That key works, but it has no model magpie can use.');
      const sameProvider = settings?.provider === provider;
      await setMeta('ai', { provider, apiKey, model: pickModel(found, provider, sameProvider ? settings.model : undefined), allowNew: settings?.allowNew ?? false });
      if (setupOnly) return onClose();
      setModels(found);
      setKey('');
      setEditing(false);
    } catch (error_) {
      setError(explain(error_));
    } finally {
      setBusy(false);
    }
  };

  const run = async () => {
    if (!settings) return;
    const controller = new AbortController();
    abort.current = controller;
    const startedAt = Date.now();
    const queue = toBatches(inbox);
    const state = { done: 0, total: inbox.length, tagged: 0 };
    let names = tags.map((t) => t.name);
    const examples = pickExamples(bookmarks, names);
    setProgress({ state: 'running', ...state });
    const step = async (batch: Bookmark[]) => {
      const picks = await tagBatch(settings, batch, names, examples, controller.signal);
      if (controller.signal.aborted) return;
      state.tagged += await applyAiTags(picks, startedAt);
      names = [...new Set([...names, ...[...picks.values()].flat()])];
      state.done += batch.length;
      setProgress({ state: 'running', ...state });
    };
    const worker = async () => {
      for (let batch = queue.shift(); batch && !controller.signal.aborted; batch = queue.shift()) await step(batch);
    };
    try {
      const seed = settings.allowNew ? queue.shift() : undefined;
      if (seed) await step(seed);
      await Promise.all(Array.from({ length: WORKERS }, worker));
      setProgress({ state: controller.signal.aborted ? 'stopped' : 'done', ...state });
    } catch (error_) {
      const stopped = controller.signal.aborted;
      controller.abort();
      setProgress(stopped ? { state: 'stopped', ...state } : { state: 'error', ...state, message: explain(error_) });
    }
  };

  const stop = () => {
    abort.current?.abort();
    setProgress((p) => (p ? { ...p, state: 'stopped' } : p));
  };

  const undo = async () => {
    if (await onUndo()) setProgress(null);
  };

  const turnOff = async () => {
    if (!confirm('Remove your API key and turn AI off? Tags already applied are kept.')) return;
    await db.meta.delete('ai');
    setModels([]);
    setEditing(true);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/35 pt-[12vh]" onMouseDown={close}>
      <div role="dialog" aria-label={editing || !settings ? 'Connect AI' : 'AI tagging'} onMouseDown={(e) => e.stopPropagation()} className="w-[480px] max-w-[92vw] overflow-hidden rounded-xl bg-overlay shadow-pop">
        <header className="flex h-12 items-center gap-2.5 border-b border-line px-4">
          <SparkleIcon className="text-accent" />
          <span className="flex-1 font-semibold">{editing || !settings ? 'Connect AI' : 'AI tagging'}</span>
          <button type="button" onClick={close} aria-label="Close" className="press grid size-7 place-items-center rounded-md text-muted hover:bg-raised hover:text-ink"><CloseIcon /></button>
        </header>

        {editing || !settings ? (
          <form
            className="space-y-4 p-4"
            onSubmit={(e) => {
              e.preventDefault();
              void connect();
            }}
          >
            <p className="leading-5 text-muted">
              Optional, and off until you add a key. AI tagging sends the text of your untagged posts, your tag names and a few posts you already tagged as examples. Ask AI sends your question, your tag names and up to 40 posts that match it, with their authors, dates and tags. This happens only when you run tagging, open triage or ask a question, and it goes straight to the AI provider you choose. Text only for now: images are not sent.
            </p>
            <p className="leading-5 text-muted">
              Your key is saved in this browser only, without encryption, so anyone who can use this computer could read it. Use a key made just for magpie, so you can revoke it at any time.
            </p>
            <div>
              <p className="mb-1.5 font-medium">Provider</p>
              <div className="grid grid-cols-2 gap-2">
                {PROVIDER_IDS.map((id) => (
                  <button key={id} type="button" aria-pressed={provider === id} onClick={() => setProvider(id)} className={`press h-8 rounded-md border ${provider === id ? 'border-accent bg-tint font-medium' : 'border-line hover:bg-raised'}`}>
                    {PROVIDERS[id].name}
                  </button>
                ))}
              </div>
            </div>
            <label className="block">
              <span className="mb-1.5 flex items-center justify-between font-medium">
                API key
                <a href={PROVIDERS[provider].keysUrl} target="_blank" rel="noreferrer" className="font-normal text-accent underline-offset-2 hover:underline">Get a key</a>
              </span>
              <input type="password" value={key} onChange={(e) => setKey(e.target.value)} autoFocus autoComplete="off" spellCheck={false} placeholder={`Your ${PROVIDERS[provider].name} API key`} className={field} />
            </label>
            <p className="min-h-5 text-danger" role="alert">{error}</p>
            <div className="flex justify-end gap-2">
              {settings && <button type="button" onClick={() => setEditing(false)} className={quiet}>Cancel</button>}
              <button type="submit" disabled={busy || !key.trim()} className={solid}>{busy ? 'Checking key…' : 'Connect'}</button>
            </div>
          </form>
        ) : (
          <div className="space-y-4 p-4">
            <div>
              <p className="font-medium">Your tags</p>
              <p className="mb-2 leading-5 text-muted">The AI sorts your posts into these. Add the ones you want, then run it. Tagging a few posts yourself first shows it what each tag means.</p>
              {tags.length > 0 && (
                <div className="mb-2 flex max-h-24 flex-wrap gap-1 overflow-y-auto">
                  {tags.map((t) => <TagChip key={t.name} name={t.name} />)}
                </div>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const name = draft.trim();
                  if (name && !tags.some((t) => t.name.toLowerCase() === name.toLowerCase())) void addTag([], name);
                  setDraft('');
                }}
              >
                <input value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus disabled={running} placeholder="Type a tag and press Enter" aria-label="New tag" className={field} />
              </form>
            </div>

            <label className="flex items-start gap-2.5">
              <input type="checkbox" checked={settings.allowNew} disabled={running} onChange={(e) => void setMeta('ai', { ...settings, allowNew: e.target.checked })} className="mt-[3px] accent-(--accent)" />
              <span className="leading-5">
                Also let the AI create new tags
                <span className="block text-muted">Off by default: the AI only picks from your tags above, and leaves a post untagged when none fits.</span>
              </span>
            </label>

            <div className="rounded-lg border border-line p-3">
              {progress ? (
                <div className="space-y-2.5">
                  <div className="h-1 overflow-hidden rounded-full bg-raised">
                    <div className="sheen h-full origin-left transition-transform duration-200 ease-out" style={{ transform: `scaleX(${progress.total ? progress.done / progress.total : 1})` }} />
                  </div>
                  <p aria-live="polite">
                    {running ? `Read ${progress.done} of ${progress.total} posts` : progress.state === 'done' ? `Read all ${progress.total} posts` : `Stopped after ${progress.done} of ${progress.total} posts`}
                    {`, tagged ${progress.tagged}.`}
                    {!running && progress.done > progress.tagged && <span className="text-muted"> {progress.done - progress.tagged} had no fitting tag and stay in your inbox.</span>}
                  </p>
                  {progress.message && <p className="text-danger" role="alert">{progress.message}</p>}
                  <div className="flex justify-end gap-2">
                    {running ? (
                      <button type="button" onClick={stop} className={quiet}>Stop</button>
                    ) : (
                      <>
                        {undoable > 0 && <button type="button" onClick={() => void undo()} className={quiet}>Undo this run</button>}
                        {progress.tagged > 0 && <button type="button" onClick={onReview} className={solid}>Review AI tags</button>}
                        {!progress.tagged && <button type="button" onClick={() => setProgress(null)} className={quiet}>Back</button>}
                      </>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <p className="leading-5 text-muted">
                    {!inbox.length
                      ? 'Your inbox is empty. There is nothing to tag.'
                      : needsTags
                        ? 'Add at least one tag above, or let the AI create them, so it has something to pick from.'
                        : 'Tags every untagged post in your inbox. AI tags are marked so you can review or undo them. This uses your own API credit.'}
                  </p>
                  <div className="flex items-center justify-end gap-2">
                    {undoable > 0 && <button type="button" onClick={() => void undo()} className={quiet}>Undo last run</button>}
                    <button type="button" onClick={() => void run()} disabled={!inbox.length || needsTags} className={solid}>
                      Auto-tag {inbox.length} {inbox.length === 1 ? 'post' : 'posts'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-2.5 border-t border-line pt-4">
            <div className="flex items-end gap-2">
                <label className="min-w-0 flex-1">
                  <span className="mb-1.5 block font-medium">{PROVIDERS[settings.provider].name} model</span>
                  <select value={settings.model} disabled={running} onChange={(e) => void setMeta('ai', { ...settings, model: e.target.value })} className={field}>
                    {(models.length ? models : [{ id: settings.model, name: settings.model }]).map((m) => (
                      <option key={m.id} value={m.id}>{m.name}</option>
                    ))}
                  </select>
                </label>
                <button type="button" onClick={() => setEditing(true)} disabled={running} className={quiet}>Change key</button>
              </div>
              <button type="button" onClick={() => void turnOff()} disabled={running} className="text-muted underline-offset-2 hover:text-danger hover:underline">Remove key and turn off</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
