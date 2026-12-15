export interface UnbookmarkResult {
  ok?: string[];
  failed?: string[];
}

export const requestSync = () => void browser.runtime.sendMessage({ type: 'mp:start-sync' });

export function unbookmarkOnX(ids: string[]): Promise<UnbookmarkResult | undefined> {
  return browser.runtime.sendMessage({ type: 'mp:unbookmark', ids }).catch(() => undefined);
}
