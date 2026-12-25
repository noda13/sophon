import { describe, expect, it, vi } from 'vitest';
import type { Adjustment } from '../../../shared/schema/stock';
import { MAX_DAYS_PER_RUN, updateAdjustments } from './adjustments';
import { formatIsoDate } from './jquants';

const priceDate = '2026-03-09';
const clientOf = (fetch: (date: string) => Adjustment[] = () => []) => ({
  fetchAdjustments: vi.fn(async (date: Date) => fetch(formatIsoDate(date))),
});

describe('updateAdjustments', () => {
  it('backfills at most the cap, newest first, and logs that it is incomplete', async () => {
    const client = clientOf();
    const log = vi.fn();

    const { file, errors } = await updateAdjustments({ prev: null, client, priceDate, log });

    expect(client.fetchAdjustments).toHaveBeenCalledTimes(MAX_DAYS_PER_RUN);
    expect(formatIsoDate(client.fetchAdjustments.mock.calls[0]![0])).toBe(priceDate);
    expect(file.dates).toHaveLength(MAX_DAYS_PER_RUN);
    expect(errors).toEqual([]);
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/backfill incomplete/));
  });

  it('counts holidays as fetched and fetches only new days once complete', async () => {
    let prev = null;
    for (let i = 0; i < 3; i++) prev = (await updateAdjustments({ prev, client: clientOf(), priceDate })).file;
    const client = clientOf();
    const log = vi.fn();

    await updateAdjustments({ prev, client, priceDate: '2026-03-10', log });

    expect(client.fetchAdjustments).toHaveBeenCalledTimes(1);
    expect(log).not.toHaveBeenCalled();
  });

  it('leaves a failed day unfetched, reports it and retries it next time', async () => {
    const client = clientOf((date) => {
      if (date === '2026-03-06') throw new Error('HTTP 500');
      return date === '2026-03-05' ? [{ code: '1301', date, factor: 0.5 }] : [];
    });

    const first = await updateAdjustments({ prev: null, client, priceDate });

    expect(first.errors).toEqual(['adjustments for 2026-03-06: HTTP 500']);
    expect(first.file.dates).not.toContain('2026-03-06');
    expect(first.file.entries).toEqual([{ code: '1301', date: '2026-03-05', factor: 0.5 }]);

    const second = await updateAdjustments({ prev: first.file, client: clientOf(), priceDate });
    expect(second.file.dates).toContain('2026-03-06');
  });

  it('stops after consecutive failures', async () => {
    const client = clientOf(() => {
      throw new Error('down');
    });

    const { errors } = await updateAdjustments({ prev: null, client, priceDate });

    expect(errors).toHaveLength(3);
    expect(client.fetchAdjustments).toHaveBeenCalledTimes(3);
  });

  it('drops dates and entries older than the retention window', async () => {
    const prev = { dates: ['2025-01-06'], entries: [{ code: '1301', date: '2025-01-06', factor: 0.5 }] };

    const { file } = await updateAdjustments({ prev, client: clientOf(), priceDate });

    expect(file.dates).not.toContain('2025-01-06');
    expect(file.entries).toEqual([]);
  });
});
