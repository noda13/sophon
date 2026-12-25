import { describe, it, expect } from 'vitest';
import { annualProfit, buildStockDetail, buildStockMetrics, computeMetrics, computeNetCash } from './metrics';
import type { StatementRaw } from './jquants';
describe('computeNetCash', () => {
  it('returns null when currentAssets is null', () => {
    expect(computeNetCash({ marketCap: 1000, currentAssets: null, totalAssets: 500, equity: 300, profit: null })).toBeNull();
  });

  it('returns null when totalAssets is null', () => {
    expect(computeNetCash({ marketCap: 1000, currentAssets: 200, totalAssets: null, equity: 300, profit: null })).toBeNull();
  });

  it('returns null when equity is null', () => {
    expect(computeNetCash({ marketCap: 1000, currentAssets: 200, totalAssets: 500, equity: null, profit: null })).toBeNull();
  });

  it('returns null when all balance-sheet fields are null (missing data scenario)', () => {
    expect(computeNetCash({ marketCap: 1000, currentAssets: null, totalAssets: null, equity: null, profit: null })).toBeNull();
  });

  it('computes correctly when all fields are present', () => {
    // NetCash = currentAssets + investSec*0.7 - (totalAssets - equity)
    // = 200 + 0 - (500 - 300) = 200 - 200 = 0
    expect(computeNetCash({ marketCap: 1000, currentAssets: 200, totalAssets: 500, equity: 300, profit: null })).toBe(0);
  });

  it('handles positive net cash', () => {
    // = 400 - (500 - 300) = 400 - 200 = 200
    expect(computeNetCash({ marketCap: 1000, currentAssets: 400, totalAssets: 500, equity: 300, profit: null })).toBe(200);
  });

  it('handles negative net cash (net debt)', () => {
    // = 100 - (500 - 300) = 100 - 200 = -100
    expect(computeNetCash({ marketCap: 1000, currentAssets: 100, totalAssets: 500, equity: 300, profit: null })).toBe(-100);
  });

  it('includes investmentSecurities at 70%', () => {
    // = 200 + 100*0.7 - (500-300) = 200 + 70 - 200 = 70
    expect(computeNetCash({ marketCap: 1000, currentAssets: 200, totalAssets: 500, equity: 300, investmentSecurities: 100, profit: null })).toBe(70);
  });
});

describe('computeMetrics', () => {
  it('netCashRatio is null when balance-sheet data is missing', () => {
    const result = computeMetrics({ marketCap: 1000, currentAssets: null, totalAssets: null, equity: null, profit: null });
    expect(result.netCash).toBeNull();
    expect(result.netCashRatio).toBeNull();
  });

  it('netCashRatio is null when marketCap is 0', () => {
    const result = computeMetrics({ marketCap: 0, currentAssets: 200, totalAssets: 500, equity: 300, profit: null });
    expect(result.netCashRatio).toBeNull();
  });

  it('netCashRatio is computed correctly when data is present', () => {
    // netCash = 200 - 200 = 0, netCashRatio = 0/1000 = 0
    const result = computeMetrics({ marketCap: 1000, currentAssets: 200, totalAssets: 500, equity: 300, profit: null });
    expect(result.netCashRatio).toBe(0);
  });

  it('cashNeutralPer is null when netCash is null', () => {
    const result = computeMetrics({ marketCap: 1000, currentAssets: null, totalAssets: null, equity: null, profit: 100 });
    expect(result.cashNeutralPer).toBeNull();
  });

  it('per is null for loss-making companies', () => {
    const result = computeMetrics({ marketCap: 1000, currentAssets: 200, totalAssets: 500, equity: 300, profit: -50 });
    expect(result.per).toBeNull();
  });

  it('pbr is null when equity is null or zero', () => {
    const result = computeMetrics({ marketCap: 1000, currentAssets: null, totalAssets: null, equity: null, profit: null });
    expect(result.pbr).toBeNull();
  });
});

describe('buildStockMetrics / buildStockDetail', () => {
  const info = { code: '1301', name: '極洋', sector33Name: '水産・農林業', sector33Code: '0050', marketSegment: 'プライム', sharesOutstanding: 0 };
  const stmt = (over: Partial<StatementRaw>): StatementRaw => ({
    code: '1301',
    fiscalYear: 2025,
    typeOfCurrentPeriod: 'FY',
    disclosedDate: new Date('2025-05-01T00:00:00Z'),
    periodEndDate: new Date('2025-03-31T00:00:00Z'),
    periodStartDate: new Date('2024-04-01T00:00:00Z'),
    fiscalYearStartDate: new Date('2024-04-01T00:00:00Z'),
    fiscalYearEndDate: new Date('2025-03-31T00:00:00Z'),
    netSales: 1000,
    operatingProfit: 100,
    ordinaryProfit: 90,
    profit: 50,
    totalAssets: 500,
    equity: 300,
    currentAssets: 400,
    cashAndEquivalents: null,
    sharesOutstanding: 10,
    ...over,
  });
  const price = { code: '1301', date: new Date('2026-03-06T00:00:00Z'), close: 100, adjFactor: 1 };

  // 2Q of the fiscal year starting April of `year`.
  const half = (year: number, profit: number, over: Partial<StatementRaw> = {}) =>
    stmt({
      typeOfCurrentPeriod: '2Q',
      periodStartDate: new Date(`${year}-04-01`),
      periodEndDate: new Date(`${year}-09-30`),
      fiscalYearStartDate: new Date(`${year}-04-01`),
      fiscalYearEndDate: new Date(`${year + 1}-03-31`),
      disclosedDate: new Date(`${year}-11-01`),
      profit,
      ...over,
    });

  it.each([
    { name: 'doubles the shares after a 1:2 split', date: '2025-10-01', factor: 0.5, marketCap: 2000 },
    { name: 'shrinks the shares after a 5:1 reverse split', date: '2025-10-01', factor: 5, marketCap: 200 },
    { name: 'applies a split on the price date', date: '2026-03-06', factor: 0.5, marketCap: 2000 },
    { name: 'ignores a split on the period end', date: '2025-03-31', factor: 0.5, marketCap: 1000 },
    { name: 'ignores a split before the period end', date: '2025-01-06', factor: 0.5, marketCap: 1000 },
    { name: 'ignores a split after the price date', date: '2026-03-09', factor: 0.5, marketCap: 1000 },
  ])('$name', ({ date, factor, marketCap }) => {
    const adjustments = [{ code: '1301', date, factor }];
    expect(buildStockMetrics(info, [stmt({})], price, adjustments)?.marketCap).toBe(marketCap);
    const detail = buildStockDetail(info, [stmt({})], price, {}, new Date('2026-06-01T00:00:00Z'), adjustments);
    expect(detail.profile.snapshots[0]?.marketCap).toBe(marketCap);
  });

  it('adjusts from the period end of the statement that supplied the share count', () => {
    const statements = [stmt({}), half(2025, 30, { sharesOutstanding: null })];
    const adjustments = [{ code: '1301', date: '2025-06-02', factor: 0.5 }];
    expect(buildStockMetrics(info, statements, price, adjustments)?.marketCap).toBe(2000);
  });

  it('annualizes the latest quarter and takes the balance sheet from the newest statement', () => {
    const statements = [
      stmt({}),
      half(2024, 20),
      half(2025, 30, { equity: 400, totalAssets: null, sharesOutstanding: 20 }),
    ];
    const m = buildStockMetrics(info, statements, price);
    expect(m).toMatchObject({ marketCap: 2000, profit: 60, per: 2000 / 60, equity: 400, pbr: 5, netCash: 300 });
  });

  it('computes the snapshot from statements older than the history limit', () => {
    const revisions = Array.from({ length: 8 }, (_, i) => half(2025, 30, { disclosedDate: new Date(Date.UTC(2025, 10, i + 2)) }));
    const d = buildStockDetail(info, [stmt({}), half(2024, 20), ...revisions], price, {}, new Date('2026-06-01T00:00:00Z'));
    expect(d.history.every((s) => s.typeOfCurrentPeriod === '2Q')).toBe(true);
    expect(d.profile.snapshots[0]?.per).toBe(1000 / 60);
  });

  describe('annualProfit', () => {
    it('uses the FY profit when the latest period is a full year', () => {
      expect(annualProfit([half(2024, 20), stmt({})])).toBe(50);
    });

    it('adds the current cumulative quarter and subtracts the previous-year one', () => {
      expect(annualProfit([half(2025, 30), stmt({}), half(2024, 20)])).toBe(60);
    });

    it('falls back to the last FY without a previous-year same period', () => {
      expect(annualProfit([half(2025, 30), stmt({}), half(2024, 20, { typeOfCurrentPeriod: '1Q' })])).toBe(50);
    });

    it('is null without any FY or statement', () => {
      expect(annualProfit([half(2025, 30), half(2024, 20)])).toBeNull();
      expect(annualProfit([])).toBeNull();
    });

    it('is null when the only FY does not immediately precede the current fiscal year', () => {
      expect(annualProfit([half(2026, 30), stmt({}), half(2025, 20)])).toBeNull();
    });

    it('takes the newest correction of a period without letting an old correction become the latest', () => {
      const lateFyFix = stmt({ profit: 70, disclosedDate: new Date('2025-12-01') });
      const fixed = half(2025, 40, { disclosedDate: new Date('2025-11-20') });
      expect(annualProfit([stmt({}), lateFyFix, half(2024, 20), half(2025, 30), fixed])).toBe(90);
    });

    it('does not use an irregular fiscal period as a year', () => {
      const short = stmt({
        profit: 15,
        periodEndDate: new Date('2025-12-31'),
        fiscalYearStartDate: new Date('2025-04-01'),
        fiscalYearEndDate: new Date('2025-12-31'),
      });
      expect(annualProfit([stmt({}), short])).toBe(50);
      expect(annualProfit([short])).toBeNull();

      const afterShort = half(2026, 30, {
        periodStartDate: new Date('2026-01-01'),
        periodEndDate: new Date('2026-06-30'),
        fiscalYearStartDate: new Date('2026-01-01'),
        fiscalYearEndDate: new Date('2026-12-31'),
      });
      expect(annualProfit([stmt({}), short, afterShort])).toBeNull();
    });
  });

  it('returns null without a price, statements or a positive market cap', () => {
    expect(buildStockMetrics(info, [stmt({})], undefined)).toBeNull();
    expect(buildStockMetrics(info, [], price)).toBeNull();
    expect(buildStockMetrics(info, [stmt({ sharesOutstanding: null })], price)).toBeNull();
  });

  it('limits history to 8 statements, newest first, and builds a snapshot', () => {
    const many = Array.from({ length: 10 }, (_, i) => stmt({ fiscalYear: 2000 + i, disclosedDate: new Date(Date.UTC(2000 + i, 0, 1)) }));
    const d = buildStockDetail(info, many, price, {}, new Date('2026-06-01T00:00:00Z'));
    expect(d.history).toHaveLength(8);
    expect(d.history[0]?.fiscalYear).toBe(2009);
    expect(d.profile.snapshots).toHaveLength(1);
    expect(d.profile.updatedAt).toBe('2026-06-01T00:00:00.000Z');
  });

  it('has no snapshot when the price is missing', () => {
    expect(buildStockDetail(info, [stmt({})], undefined, {}, new Date()).profile.snapshots).toEqual([]);
  });
});
