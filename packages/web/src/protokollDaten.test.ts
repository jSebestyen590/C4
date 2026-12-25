import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { aktionenFolgenInvalidieren } from './protokollDaten';

describe('aktionenFolgenInvalidieren', () => {
  it('refreshes Todos and Themen besides events, members and Posten', async () => {
    const qc = new QueryClient();
    const spy = vi.spyOn(qc, 'invalidateQueries').mockResolvedValue();
    await aktionenFolgenInvalidieren(qc);
    const keys = spy.mock.calls.map(([f]) => f?.queryKey?.[0]);
    expect(keys).toContain('todos');
    expect(keys).toContain('themen');
  });
});
