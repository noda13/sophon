import { describe, expect, it } from 'vitest';
import {
  PERFORMANCE_PICK_COUNT,
  type PerformanceFile,
  type PerformanceState,
  type RankingRow,
} from '../../../shared/schema/stock';
import { MAX_SERIES_POINTS, updatePerformance } from './performance';

const row = (code: string, rank: number) => ({ code, rank }) as RankingRow;
const px = (close: number, adjFactor = 1) => ({ close, adjFactor });
const prices = (entries: Record<string, number | [number, number]>) =>
  new Map(Object.entries(entries).map(([code, v]) => [code, Array.isArray(v) ? px(v[0], v[1]) : px(v)]));

const firstRun = () => {
  const result = updatePerformance({
    prevFile: null,
    prevState: null,
    rankings: { a: [row('1001', 1), row('1002', 2)], b: [row('1003', 1)] },
    prices: prices({ '1001': 100, '1002': 200, '1003': 300, '1004': 400 }),
    priceDate: '2026-03-02',
  });
  if (!result) throw new Error('expected a result');
  return result;
};

describe('updatePerformance', () => {
  it('starts every series and the benchmark at 100 on the first run', () => {
    const { file, state } = firstRun();

    expect(file.priceDate).toBe('2026-03-02');
    expect(file.strategies).toEqual({
      a: [{ date: '2026-03-02', index: 100 }],
      b: [{ date: '2026-03-02', index: 100 }],
    });
    expect(file.benchmark).toEqual([{ date: '2026-03-02', index: 100 }]);
    expect(state).toEqual({
      priceDate: '2026-03-02',
      picks: {
        a: [
          { code: '1001', close: 100 },
          { code: '1002', close: 200 },
        ],
        b: [{ code: '1003', close: 300 }],
      },
      universe: { '1001': 100, '1002': 200, '1003': 300, '1004': 400 },
    });
  });

  it('keeps only the top picks by rank that have a price', () => {
    const rows = Array.from({ length: 30 }, (_, i) => row(String(2000 + i), 30 - i));
    const all = Object.fromEntries(rows.map((r) => [r.code, 10]));
    delete all['2029'];

    const result = updatePerformance({
      prevFile: null,
      prevState: null,
      rankings: { a: rows },
      prices: prices(all),
      priceDate: '2026-03-02',
    });

    const picked = result?.state.picks['a']?.map((p) => p.code);
    // rank 1 is 2029 (no price), so the 20 best ranks yield 19 priced picks.
    expect(picked).toHaveLength(PERFORMANCE_PICK_COUNT - 1);
    expect(picked?.[0]).toBe('2028');
  });

  it('compounds the mean step return of the previous picks and the whole universe', () => {
    const { file, state } = firstRun();

    const next = updatePerformance({
      prevFile: file,
      prevState: state,
      rankings: { a: [row('1004', 1)], b: [row('1001', 1)] },
      prices: prices({ '1001': 110, '1002': 180, '1003': 330, '1004': 400 }),
      priceDate: '2026-03-03',
    });

    // a: mean(+10%, -10%) = 0; b: +10%; benchmark: mean(+10%, -10%, +10%, 0) = 2.5%
    expect(next?.file.strategies['a']).toEqual([
      { date: '2026-03-02', index: 100 },
      { date: '2026-03-03', index: 100 },
    ]);
    expect(next?.file.strategies['b']?.at(-1)).toEqual({ date: '2026-03-03', index: 110 });
    expect(next?.file.benchmark.at(-1)).toEqual({ date: '2026-03-03', index: 102.5 });
    expect(next?.state.picks['a']).toEqual([{ code: '1004', close: 400 }]);
    expect(next?.state.universe).toEqual({ '1001': 110, '1002': 180, '1003': 330, '1004': 400 });
  });

  it('corrects a split with the adjustment factor', () => {
    const { file, state } = firstRun();

    const next = updatePerformance({
      prevFile: file,
      prevState: state,
      rankings: { a: [], b: [] },
      // 1001 split 2:1 (AdjFactor 0.5): 100 -> 50 is flat, 1002 gains 10%.
      prices: prices({ '1001': [50, 0.5], '1002': 220, '1003': 300, '1004': 400 }),
      priceDate: '2026-03-03',
    });

    expect(next?.file.strategies['a']?.at(-1)?.index).toBe(105);
  });

  describe('a gap of several days between runs', () => {
    // 2026-03-02 (Mon) -> 2026-03-09 (Mon)
    const between = ['2026-03-03', '2026-03-04', '2026-03-05', '2026-03-06'];
    const split = (date: string) => ({ code: '1001', date, factor: 0.5 });
    const run = (dates: string[], entries: ReturnType<typeof split>[], close: number, adjFactor = 1) => {
      const { file, state } = firstRun();
      const log: string[] = [];
      const next = updatePerformance({
        prevFile: file,
        prevState: state,
        rankings: { a: [], b: [] },
        prices: prices({ '1001': [close, adjFactor], '1002': 220 }),
        priceDate: '2026-03-09',
        adjustments: { dates, entries },
        log: (line) => log.push(line),
      });
      return { index: next?.file.strategies['a']?.at(-1)?.index, benchmark: next?.file.benchmark.at(-1)?.index, log };
    };

    it('applies the factors inside the gap, but not those on or before the previous price date', () => {
      const result = run(between, [split('2026-03-02'), split('2026-03-04')], 50);

      expect(result).toEqual({ index: 105, benchmark: 105, log: [] });
    });

    it('multiplies several factors and counts the price date only once', () => {
      const result = run([...between, '2026-03-09'], [split('2026-03-04'), split('2026-03-09')], 25, 0.5);

      expect(result).toEqual({ index: 105, benchmark: 105, log: [] });
    });

    it('applies only the price date factor and logs when a weekday in the gap was not fetched', () => {
      const result = run(between.slice(1), [split('2026-03-04')], 100, 1);

      expect(result.index).toBe(105);
      expect(result.log).toEqual([expect.stringMatching(/1 weekdays between 2026-03-02 and 2026-03-09/)]);
    });
  });

  it('skips codes without a price and carries the index forward when none remain', () => {
    const { file, state } = firstRun();

    const next = updatePerformance({
      prevFile: file,
      prevState: state,
      rankings: { a: [], b: [] },
      prices: prices({ '1001': 120, '1004': 400 }),
      priceDate: '2026-03-03',
    });

    expect(next?.file.strategies['a']?.at(-1)?.index).toBe(120);
    expect(next?.file.strategies['b']?.at(-1)).toEqual({ date: '2026-03-03', index: 100 });
  });

  it('returns null when the price date has not advanced', () => {
    const { file, state } = firstRun();
    const input = { prevFile: file, prevState: state, rankings: { a: [], b: [] }, prices: prices({ '1001': 1 }) };

    expect(updatePerformance({ ...input, priceDate: '2026-03-02' })).toBeNull();
    expect(updatePerformance({ ...input, priceDate: '2026-03-01' })).toBeNull();
  });

  it('ignores single-code step returns beyond 50%', () => {
    const { file, state } = firstRun();

    const next = updatePerformance({
      prevFile: file,
      prevState: state,
      rankings: { a: [], b: [] },
      prices: prices({ '1001': 300, '1002': 220, '1003': 300, '1004': 400 }),
      priceDate: '2026-03-03',
    });

    // 1001 (+200%) is dropped, leaving only 1002 (+10%).
    expect(next?.file.strategies['a']?.at(-1)?.index).toBe(110);
  });

  it('rounds the index to 4 decimals', () => {
    const state: PerformanceState = { priceDate: '2026-03-02', picks: { a: [{ code: '1001', close: 3 }] }, universe: {} };
    const file: PerformanceFile = { priceDate: '2026-03-02', strategies: { a: [{ date: '2026-03-02', index: 100 }] }, benchmark: [] };

    const next = updatePerformance({ prevFile: file, prevState: state, rankings: { a: [] }, prices: prices({ '1001': 4 }), priceDate: '2026-03-03' });

    expect(next?.file.strategies['a']?.at(-1)?.index).toBe(133.3333);
  });

  it('caps each series at the most recent points', () => {
    const series = Array.from({ length: MAX_SERIES_POINTS }, (_, i) => ({ date: `d${i}`, index: 100 + i }));
    const file: PerformanceFile = { priceDate: 'd399', strategies: { a: series }, benchmark: series };
    const state: PerformanceState = { priceDate: 'd399', picks: { a: [{ code: '1001', close: 100 }] }, universe: { '1001': 100 } };

    const next = updatePerformance({ prevFile: file, prevState: state, rankings: { a: [] }, prices: prices({ '1001': 100 }), priceDate: 'e' });

    expect(next?.file.strategies['a']).toHaveLength(MAX_SERIES_POINTS);
    expect(next?.file.strategies['a']?.[0]).toEqual({ date: 'd1', index: 101 });
    expect(next?.file.benchmark).toHaveLength(MAX_SERIES_POINTS);
  });

  it('starts a new strategy at 100 and drops one that is no longer active', () => {
    const { file, state } = firstRun();

    const next = updatePerformance({
      prevFile: file,
      prevState: state,
      rankings: { a: [row('1001', 1)], c: [row('1002', 1)] },
      prices: prices({ '1001': 100, '1002': 200 }),
      priceDate: '2026-03-03',
    });

    expect(Object.keys(next?.file.strategies ?? {}).sort()).toEqual(['a', 'c']);
    expect(next?.file.strategies['c']).toEqual([{ date: '2026-03-03', index: 100 }]);
    expect(Object.keys(next?.state.picks ?? {}).sort()).toEqual(['a', 'c']);
  });
});
