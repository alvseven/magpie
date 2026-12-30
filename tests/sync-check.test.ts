import { describe, expect, test } from 'bun:test';
import { judge } from '../scripts/sync-check.mjs';

describe('judging a sync check', () => {
  test('passes when bookmarks came back', () => {
    expect(judge({ status: 'idle', count: 120 }, undefined)).toEqual({ ok: true, message: 'Sync returned 120 bookmarks.' });
    expect(judge({ status: 'idle', count: 100 }, 120)).toEqual({ ok: true, message: 'Sync returned 100 bookmarks.' });
  });

  test('fails when the sync ended in an error, and says which', () => {
    expect(judge({ status: 'error', count: 0, message: 'X answered 403' }, 120)).toEqual({ ok: false, message: 'Sync failed: X answered 403' });
  });

  test('fails when nothing came back', () => {
    expect(judge({ status: 'idle', count: 0 }, 120)).toEqual({ ok: false, message: 'Sync finished with no bookmarks.' });
    expect(judge({ status: 'idle' }, undefined)).toEqual({ ok: false, message: 'Sync finished with no bookmarks.' });
  });

  test('fails on a large drop from the last run', () => {
    expect(judge({ status: 'idle', count: 60 }, 120)).toEqual({ ok: false, message: 'Sync returned 60 bookmarks, down from 120 on the last run.' });
  });

  test('fails when the sync never finished', () => {
    expect(judge({ status: 'running', count: 10 }, 120)).toEqual({ ok: false, message: 'Sync did not finish in time.' });
    expect(judge(undefined, 120)).toEqual({ ok: false, message: 'Sync did not finish in time.' });
  });
});
