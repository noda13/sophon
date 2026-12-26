import { describe, expect, it } from 'vitest';
import { needsBackfill, updateIndicatorHistory } from './indicator-history';

const NOW = new Date('2026-12-26T00:00:00Z');

describe('updateIndicatorHistory', () => {
  it('1 日 1 件にまとめ、90 日より前を捨てる', () => {
    const history = {
      SPX: [
        { date: '2026-09-27', value: 1 },
        { date: '2026-12-25', value: 2 },
      ],
    };
    const fresh = {
      SPX: [
        { date: '2026-12-25', value: 3 },
        { date: '2026-12-24', value: 4 },
      ],
    };
    expect(updateIndicatorHistory(history, fresh, NOW)).toEqual({
      SPX: [
        { date: '2026-12-24', value: 4 },
        { date: '2026-12-25', value: 3 },
      ],
    });
  });
});

describe('needsBackfill', () => {
  it('30 日以上前の値がない指標を対象にする', () => {
    const history = { A: [{ date: '2026-10-01', value: 1 }], B: [{ date: '2026-12-25', value: 1 }] };
    expect([...needsBackfill(history, ['A', 'B', 'C'], NOW)]).toEqual(['B', 'C']);
  });
});
