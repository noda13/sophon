import { describe, expect, it } from 'vitest';
import type { PerformanceFile } from '../../../../shared/schema/stock';
import { formatReturnPct, hasEnoughHistory, latestReturnPct, mergePerformanceRows } from './performance';

const file: PerformanceFile = {
  priceDate: '2026-12-10',
  strategies: {
    kiyohara: [
      { date: '2026-12-10', index: 103 },
      { date: '2026-12-03', index: 100 },
    ],
    graham: [{ date: '2026-12-10', index: 98 }],
  },
  benchmark: [
    { date: '2026-12-03', index: 100 },
    { date: '2026-12-10', index: 101.5 },
    { date: '2026-12-17', index: 102 },
  ],
};

describe('mergePerformanceRows', () => {
  it('日付の和集合を昇順に並べ、欠けた値は undefined にする', () => {
    const rows = mergePerformanceRows(file);
    expect(rows.map((r) => r.date)).toEqual(['2026-12-03', '2026-12-10', '2026-12-17']);
    expect(rows[0]).toEqual({ date: '2026-12-03', kiyohara: 100, benchmark: 100 });
    expect(rows[1]).toEqual({ date: '2026-12-10', kiyohara: 103, graham: 98, benchmark: 101.5 });
    expect(rows[2]?.kiyohara).toBeUndefined();
    expect(rows[2]?.benchmark).toBe(102);
  });

  it('空のファイルは空配列', () => {
    expect(mergePerformanceRows({ priceDate: '', strategies: {}, benchmark: [] })).toEqual([]);
  });
});

describe('latestReturnPct', () => {
  it('並びに依らず最新日の指数から 100 を引く', () => {
    expect(latestReturnPct(file.strategies.kiyohara ?? [])).toBe(3);
  });

  it('点がなければ null', () => {
    expect(latestReturnPct([])).toBeNull();
  });
});

describe('hasEnoughHistory', () => {
  it('どれかの系列に 2 点以上あれば true', () => {
    expect(hasEnoughHistory(file)).toBe(true);
  });

  it('全系列が 1 点以下なら false', () => {
    expect(
      hasEnoughHistory({
        priceDate: '2026-12-10',
        strategies: { kiyohara: [{ date: '2026-12-10', index: 100 }] },
        benchmark: [{ date: '2026-12-10', index: 100 }],
      }),
    ).toBe(false);
  });
});

describe('formatReturnPct', () => {
  it('正の値に + を付け、null は —', () => {
    expect(formatReturnPct(3)).toBe('+3.00%');
    expect(formatReturnPct(-1.234)).toBe('-1.23%');
    expect(formatReturnPct(0)).toBe('0.00%');
    expect(formatReturnPct(null)).toBe('—');
  });
});
