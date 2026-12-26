import { describe, expect, it } from 'vitest';
import { isNewItem, NO_VISIT, recordVisit, VISIT_GAP_MS } from './visit';

const T = 1_000_000_000;

describe('recordVisit', () => {
  it('初回訪問では新着を付けず、次の訪問で増えた項目だけを新着にする', () => {
    const first = recordVisit(NO_VISIT, { kev: ['a'] }, T);
    expect(isNewItem(first, 'kev', 'a')).toBe(false);

    const second = recordVisit(first, { kev: ['a', 'b'] }, T + VISIT_GAP_MS + 1);
    expect(isNewItem(second, 'kev', 'a')).toBe(false);
    expect(isNewItem(second, 'kev', 'b')).toBe(true);

    const reload = recordVisit(second, { kev: ['a', 'b'] }, T + VISIT_GAP_MS + 2);
    expect(isNewItem(reload, 'kev', 'b')).toBe(true);
  });

  it('前回取得できなかった種類は、その前の記録と比べる', () => {
    const first = recordVisit(NO_VISIT, { kev: ['a'] }, T);
    const failed = recordVisit(first, { kev: undefined }, T + VISIT_GAP_MS + 1);
    const third = recordVisit(failed, { kev: ['a', 'b'] }, T + 2 * VISIT_GAP_MS + 2);
    expect(isNewItem(third, 'kev', 'a')).toBe(false);
    expect(isNewItem(third, 'kev', 'b')).toBe(true);
  });
});
