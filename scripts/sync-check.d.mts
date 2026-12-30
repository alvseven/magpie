export interface SyncResult {
  status: 'idle' | 'running' | 'error';
  count?: number;
  message?: string;
}

export function judge(sync: SyncResult | null | undefined, last: number | undefined): { ok: boolean; message: string };
