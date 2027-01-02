import { BRIDGE_SOURCE, PAGE_SOURCE } from '@/lib/types';
import type { BridgeCommand, PageMessage } from '@/lib/types';

export default defineContentScript({
  matches: ['https://x.com/*'],
  runAt: 'document_start',
  main() {
    const pending = new Map<string, (response: unknown) => void>();
    const toPage = (command: BridgeCommand) => window.postMessage({ source: BRIDGE_SOURCE, ...command }, location.origin);
    const send = async (message: unknown) => {
      try {
        return await browser.runtime.sendMessage(message);
      } catch {
        return undefined;
      }
    };

    window.addEventListener('message', (event) => {
      if (event.source !== window || event.data?.source !== PAGE_SOURCE || !browser.runtime?.id) return;
      const message = event.data as PageMessage;
      if (message.kind === 'result') {
        pending.get(message.reqId)?.({ ok: message.ok, failed: message.failed });
        pending.delete(message.reqId);
        return;
      }
      void send(message.kind === 'report' ? { type: 'mp:report', report: message.report } : { type: 'mp:from-page', payload: message });
    });

    browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (message?.cmd !== 'unbookmark') return;
      const reqId = crypto.randomUUID();
      pending.set(reqId, sendResponse);
      void ready.then(() => toPage({ kind: 'unbookmark', reqId, ids: message.ids }));
      return true;
    });

    const ready = send({ type: 'mp:hello' }).then((response) => {
      if (response?.api) toPage({ kind: 'init', api: response.api });
      if (response?.sync) toPage({ kind: 'sync', phase: response.phase ?? 'main', folderIds: response.folderIds ?? [] });
    });
  },
});
