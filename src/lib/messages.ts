export interface UnbookmarkResult {
  ok?: string[];
  failed?: string[];
}

export const requestSync = () => void browser.runtime.sendMessage({ type: 'mp:start-sync' });

export const checkSync = () => void browser.runtime.sendMessage({ type: 'mp:check-sync' });

export function unbookmarkOnX(ids: string[]): Promise<UnbookmarkResult | undefined> {
  return browser.runtime.sendMessage({ type: 'mp:unbookmark', ids }).catch(() => undefined);
}
