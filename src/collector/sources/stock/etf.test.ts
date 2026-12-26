import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { EtfFileSchema } from '../../../shared/schema/etf';
import { readJson } from '../../core/io';
import { collectEtfs, computeMetrics, normalizeDividends, repairSplits, type Point } from './etf';
import type { EtfEntry } from './etf-list';

const point = (date: string, close: number): Point => ({ date, close });

describe('repairSplits', () => {
  it('未調整と二重調整の値を現在値の水準に戻す', () => {
    const points = [
      point('2026-06-03', 3490),
      point('2026-06-04', 34900),
      point('2026-06-05', 3477),
      point('2026-06-08', 340.4),
      point('2026-06-09', 3424),
    ];
    expect(repairSplits(points, 3424, [10]).map((p) => Math.round(p.close))).toEqual([3490, 3490, 3477, 3404, 3424]);
  });

  it('分割で説明できない段差は失敗にする', () => {
    const points = [point('2026-06-03', 100), point('2026-06-04', 300)];
    expect(() => repairSplits(points, 300, [])).toThrow(/price jump/);
  });
});

describe('normalizeDividends', () => {
  const points = [point('2023-01-10', 1400), point('2023-04-07', 1500), point('2024-04-04', 2200)];
  const splits = [{ date: '2024-01-17', ratio: 30 }];

  it('分割前の金額が残った分配金を調整し、数日ずれた重複を除く', () => {
    const dividends = [
      { date: '2023-04-07', amount: 32 },
      { date: '2023-01-10', amount: 145 },
      { date: '2023-01-07', amount: 145 / 30 },
    ];
    const result = normalizeDividends(dividends, points, splits);
    expect(result.map((d) => d.date)).toEqual(['2023-01-07', '2023-04-07']);
    expect(result.map((d) => d.amount)).toEqual([145 / 30, 32]);
  });

  it('分割後の分配金と調整済みの分配金はそのまま使う', () => {
    const dividends = [
      { date: '2023-04-07', amount: 32 },
      { date: '2024-04-04', amount: 150 },
    ];
    expect(normalizeDividends(dividends, points, splits)).toEqual(dividends);
  });
});

describe('computeMetrics', () => {
  const series = {
    points: [point('2021-06-01', 100), point('2023-06-01', 200), point('2025-06-01', 100), point('2026-06-01', 150)],
    dividends: [
      { date: '2025-06-01', amount: 9 },
      { date: '2025-12-01', amount: 2 },
      { date: '2026-06-01', amount: 1 },
    ],
  };
  const fx = [point('2021-06-01', 100), point('2025-06-01', 150), point('2026-06-01', 120)];

  it('直近 12 か月の分配金と期間ごとの騰落率を出す', () => {
    const m = computeMetrics(series, 'US', fx);
    expect(m.distributionYield).toBeCloseTo(3 / 150);
    expect(m.return1y).toBeCloseTo(0.5);
    expect(m.return5y).toBeCloseTo(0.5);
    expect(m.returnJpy1y).toBeCloseTo((150 * 120) / (100 * 150) - 1);
    expect(m.maxDrawdown).toBeCloseTo(-0.5);
    expect(m.volatility).toBeGreaterThan(0);
  });

  it('分配金を権利落ち日の終値で再投資した騰落率を出す', () => {
    const paying = {
      points: [point('2025-06-01', 100), point('2025-12-01', 50), point('2026-06-01', 100)],
      dividends: [
        { date: '2025-06-01', amount: 10 },
        { date: '2025-11-30', amount: 5 },
        { date: '2026-06-01', amount: 2 },
      ],
    };
    const m = computeMetrics(paying, 'US', [point('2025-06-01', 100), point('2026-06-01', 110)]);
    expect(m.return1y).toBeCloseTo(0);
    expect(m.totalReturn1y).toBeCloseTo(1.1 * 1.02 - 1);
    expect(m.totalReturnJpy1y).toBeCloseTo(1.1 * 1.02 * 1.1 - 1);
    expect(m.totalReturn3y).toBeNull();
  });

  it('国内は円換算が価格の騰落率と同じになる', () => {
    expect(computeMetrics(series, 'JP', null).returnJpy1y).toBeCloseTo(0.5);
  });

  it('期間が足りない指標は null にする', () => {
    const short = { points: [point('2025-03-01', 100), point('2026-06-01', 110)], dividends: [] };
    const m = computeMetrics(short, 'JP', null);
    expect(m.return1y).toBeCloseTo(0.1);
    expect([m.return3y, m.return5y, m.maxDrawdown, m.volatility]).toEqual([null, null, null, null]);
    expect(m.distributionYield).toBe(0);
  });
});

describe('collectEtfs', () => {
  const server = setupServer();
  let dir: string;
  beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
  afterAll(() => server.close());
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'etf-'));
  });
  afterEach(() => {
    server.resetHandlers();
    rmSync(dir, { recursive: true, force: true });
  });

  const list: EtfEntry[] = ['1111', '2222'].map((code) => ({
    code,
    symbol: `${code}.T`,
    name: code,
    market: 'JP',
    category: 'index',
    expenseRatioPct: null,
    expenseRatioCheckedAt: null,
    expenseRatioUrl: null,
  }));
  const chart = () =>
    HttpResponse.json({
      chart: {
        result: [
          {
            meta: { regularMarketPrice: 110, gmtoffset: 32400 },
            timestamp: [Date.UTC(2025, 0, 6) / 1000, Date.UTC(2026, 5, 1) / 1000],
            indicators: { quote: [{ close: [100, 110] }] },
          },
        ],
      },
    });
  const serve = (failing: string[]) =>
    server.use(
      http.get('https://query1.finance.yahoo.com/v8/finance/chart/:symbol', ({ params }) =>
        failing.includes(String(params.symbol)) ? new HttpResponse(null, { status: 404 }) : chart(),
      ),
    );
  const collect = () => collectEtfs({ dir, now: new Date('2026-06-02T00:00:00Z') }, { list, retries: 0 });
  const saved = () => readJson(dir, 'etf.json', EtfFileSchema.nullable(), null);

  it('失敗した銘柄は errors に積み、前回の値を残す', async () => {
    serve([]);
    expect(await collect()).toEqual({ count: 2, errors: [] });

    serve(['2222.T']);
    const result = await collect();
    expect(result).toEqual({ count: 1, errors: ['etf 2222.T: HTTP 404'] });
    expect(saved()?.etfs.map((e) => [e.code, e.price, e.stale ?? false])).toEqual([
      ['1111', 110, false],
      ['2222', 110, true],
    ]);
  });

  it('すべて失敗したら書き込まない', async () => {
    serve(['1111.T', '2222.T']);
    expect((await collect()).errors).toHaveLength(2);
    expect(saved()).toBeNull();
  });
});
