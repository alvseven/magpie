import { BRIDGE_SOURCE, PAGE_SOURCE, type BridgeCommand, type PageMessage } from '@/lib/types';

export default defineContentScript({
  matches: ['https://x.com/*'],
  runAt: 'document_start',
  main() {
    const pending = new Map<string, (response: unknown) => void>();
    const toPage = (command: BridgeCommand) => window.postMessage({ source: BRIDGE_SOURCE, ...command }, location.origin);

    window.addEventListener('message', (event) => {
      if (event.source !== window || event.data?.source !== PAGE_SOURCE) return;
      const message = event.data as PageMessage;
      if (message.kind === 'result') {
        pending.get(message.reqId)?.({ ok: message.ok, failed: message.failed });
        pending.delete(message.reqId);
        return;
      }
      browser.runtime.sendMessage({ type: 'mp:from-page', payload: message }).catch(() => {});
    });

    browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (message?.cmd !== 'unbookmark') return;
      const reqId = crypto.randomUUID();
      pending.set(reqId, sendResponse);
      void ready.then(() => toPage({ kind: 'unbookmark', reqId, ids: message.ids }));
      return true;
    });

    const ready = browser.runtime
      .sendMessage({ type: 'mp:hello' })
      .then((response) => {
        if (response?.api) toPage({ kind: 'init', api: response.api });
        if (response?.sync) toPage({ kind: 'sync', phase: response.phase ?? 'main', folderIds: response.folderIds ?? [] });
      })
      .catch(() => {});
  },
});
