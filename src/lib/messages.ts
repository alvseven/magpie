import { describeError } from './report';
import type { Where } from './report';

export interface UnbookmarkResult {
  ok?: string[];
  failed?: string[];
}

export const requestSync = () => void browser.runtime.sendMessage({ type: 'mp:start-sync' });

export const checkSync = () => void browser.runtime.sendMessage({ type: 'mp:check-sync' });

export function unbookmarkOnX(ids: string[]): Promise<UnbookmarkResult | undefined> {
  return browser.runtime.sendMessage({ type: 'mp:unbookmark', ids }).catch(() => undefined);
}

/** Hands an error to the background, which decides whether to send it. Never throws. */
export function reportError(error: unknown, where: Where, handled: boolean): void {
  try {
    void browser.runtime.sendMessage({ type: 'mp:report', report: describeError(error, where, handled) }).catch(() => {});
  } catch {
    // the extension was reloaded under this page; there is nobody to tell
  }
}
