import { describe, expect, it } from 'vitest';
import { EOL_NO_DATE_DAYS } from '../../../../shared/schema/tech';
import { daysUntilEol, eolStatus, formatEolDate, groupEol } from './eol';

describe('eolStatus', () => {
  it.each([
    [EOL_NO_DATE_DAYS, 'unknown', 'EOL未定'],
    [-1, 'expired', 'EOL済'],
    [0, 'critical', '残0日'],
    [89, 'critical', '残89日'],
    [90, 'warning', '残90日'],
    [179, 'warning', '残179日'],
    [180, 'safe', '残180日'],
  ])('daysLeft=%i は %s', (days, tone, label) => {
    expect(eolStatus(days)).toEqual({ tone, label });
  });
});

describe('formatEolDate', () => {
  it('日付なしはダッシュにする', () => {
    expect(formatEolDate(false)).toBe('—');
    expect(formatEolDate('2028-04-30')).toBe('2028-04-30');
  });
});

describe('daysUntilEol', () => {
  const today = new Date(2026, 11, 26, 23, 30);

  it('閲覧者の暦日で数える', () => {
    expect(daysUntilEol('2026-12-26', today)).toBe(0);
    expect(daysUntilEol('2026-12-27', today)).toBe(1);
    expect(daysUntilEol('2026-12-25', today)).toBe(-1);
    expect(daysUntilEol(false, today)).toBe(EOL_NO_DATE_DAYS);
  });
});

describe('groupEol', () => {
  const item = (cycle: string, eol: string | false) => ({ product: 'p', cycle, eol, daysLeft: 0 });

  it('180日以内は近い順、終了済みは新しい順、残りは後ろに分ける', () => {
    const groups = groupEol(
      [
        item('none', false),
        item('later', '2027-06-30'),
        item('d180', '2027-06-24'),
        item('d5', '2026-12-31'),
        item('old', '2026-07-01'),
        item('ago100', '2026-09-17'),
        item('ago1', '2026-12-25'),
        item('gone', '2026-01-01'),
      ],
      new Date(2026, 11, 26),
    );
    expect(groups.upcoming.map((i) => i.cycle)).toEqual(['d5', 'd180']);
    expect(groups.ended.map((i) => i.cycle)).toEqual(['ago1', 'ago100', 'old']);
    expect(groups.later.map((i) => i.cycle)).toEqual(['later', 'none']);
    expect(groups.upcoming[0]!.daysLeft).toBe(5);
  });
});
