import { useCallback, useEffect, useRef, useState } from 'react';
import { explain } from './ai';
import type { AiSettings } from './ai';
import { ask } from './ask';
import type { Answer } from './ask';
import type { Bookmark } from './types';

export interface AskState {
  status: 'idle' | 'searching' | 'reading' | 'done' | 'error';
  question: string;
  reading: number;
  answer?: Answer;
  message?: string;
}

const IDLE: AskState = { status: 'idle', question: '', reading: 0 };

export function useAsk() {
  const [state, setState] = useState<AskState>(IDLE);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => () => abort.current?.abort(), []);

  const start = useCallback(async (settings: AiSettings, question: string, bookmarks: Bookmark[], tags: string[]) => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    const { signal } = controller;
    setState({ status: 'searching', question, reading: 0 });
    try {
      const answer = await ask(settings, question, bookmarks, tags, signal, (reading) => {
        if (!signal.aborted) setState({ status: 'reading', question, reading });
      });
      if (!signal.aborted) setState({ status: 'done', question, reading: 0, answer });
    } catch (error) {
      if (!signal.aborted) setState({ status: 'error', question, reading: 0, message: explain(error) });
    }
  }, []);

  const stop = useCallback(() => {
    abort.current?.abort();
    setState(IDLE);
  }, []);

  return { state, start, stop };
}
