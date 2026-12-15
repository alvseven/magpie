import type { Ref } from 'react';
import { PROVIDERS } from '@/lib/ai';
import type { AiSettings } from '@/lib/ai';
import type { AskState } from '@/lib/useAsk';
import { SparkleIcon } from './icons';

interface Props {
  settings: AiSettings | null;
  state: AskState;
  draft: string;
  inputRef: Ref<HTMLInputElement>;
  onDraft: (draft: string) => void;
  onAsk: (question: string) => void;
  onStop: () => void;
  onOpen: (id: string) => void;
  onSetup: () => void;
}

const EXAMPLES = ['What did I save about databases?', 'Which tools did people recommend?', 'What did I save in the last 7 days?'];

export function Ask({ settings, state, draft, inputRef, onDraft, onAsk, onStop, onOpen, onSetup }: Props) {
  const busy = state.status === 'searching' || state.status === 'reading';

  if (!settings) {
    return (
      <div className="mx-auto max-w-sm px-6 py-24 text-center">
        <p className="text-[15px] font-semibold">Ask about what you saved</p>
        <p className="mt-2 leading-5 text-muted">Ask a question and get an answer from your own bookmarks, with the posts it came from. It needs your own Anthropic or OpenAI API key.</p>
        <button type="button" onClick={onSetup} className="press mt-4 h-8 rounded-md bg-solid px-3 font-medium text-on-solid">Connect AI</button>
      </div>
    );
  }

  return (
    <section aria-label="Ask AI" className="shrink-0 border-b border-line px-4 pb-4">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const question = draft.trim();
          if (question && !busy) onAsk(question);
        }}
      >
        <label className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-md border border-line px-2.5 focus-within:border-accent">
          <SparkleIcon className="shrink-0 text-accent" />
          <input
            ref={inputRef}
            autoFocus
            value={draft}
            maxLength={500}
            onChange={(e) => onDraft(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && e.currentTarget.blur()}
            placeholder="Ask a question about your bookmarks"
            aria-label="Question"
            className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-faint"
          />
        </label>
        {busy ? (
          <button key="stop" type="button" onClick={onStop} className="press h-9 w-16 rounded-md border border-line hover:bg-raised">Stop</button>
        ) : (
          <button key="ask" type="submit" disabled={!draft.trim()} className="press h-9 w-16 rounded-md bg-solid font-medium text-on-solid disabled:opacity-60">Ask</button>
        )}
      </form>

      {state.status === 'idle' && (
        <div className="mt-3 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {EXAMPLES.map((example) => (
              <button key={example} type="button" onClick={() => onAsk(example)} className="press h-7 rounded-md border border-line px-2 text-muted hover:bg-raised hover:text-ink">{example}</button>
            ))}
          </div>
          <p className="text-[12px] leading-[18px] text-muted">
            Sends your question, your tag names and up to 40 matching posts (text only, with their authors, dates and tags) to {PROVIDERS[settings.provider].name}, using your own API credit. Questions and answers are not saved.
          </p>
        </div>
      )}

      <div aria-live="polite">
        {busy && (
          <p className="mt-4 flex items-center gap-2 text-muted">
            <SparkleIcon className="animate-pulse text-accent motion-reduce:animate-none" />
            {state.status === 'searching' ? 'Searching your bookmarks…' : `Reading ${state.reading} ${state.reading === 1 ? 'post' : 'posts'}…`}
          </p>
        )}
        {state.status === 'error' && <p role="alert" className="mt-4 text-danger">{state.message}</p>}
        {state.answer && (
          <div className="mt-4 max-h-[42vh] overflow-y-auto">
            <p className="mb-1 font-medium">{state.question}</p>
            <p className="max-w-[72ch] whitespace-pre-wrap break-words text-[14px] leading-[22px]">
              {state.answer.parts.map((part, i) =>
                'text' in part ? (
                  part.text
                ) : (
                  <button key={i} type="button" onClick={() => onOpen(part.id)} aria-label={`Open source ${part.n}`} className="ml-0.5 inline-grid h-[18px] min-w-[18px] place-items-center rounded bg-tint px-1 align-[1px] text-[11.5px] font-medium text-accent hover:bg-raised">{part.n}</button>
                ),
              )}
            </p>
            {state.answer.read > 0 && (
              <p className="mt-3 text-[12px] text-muted">
                {state.answer.ids.length ? `From the ${state.answer.read} closest matches. The relevant ones are below.` : `Read the ${state.answer.read} closest matches.`} AI can be wrong, so check the posts.
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
