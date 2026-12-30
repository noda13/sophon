import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LatestFileSchema, type StockMetrics } from '../../../shared/schema/stock';
import { computeMetrics } from './metrics';
import {
  buildLatestQuote,
  buildWatchlistCsv,
  parseCsv,
  parseDate,
  parseQuotesCsv,
  selectWatchlist,
} from './quotes';
import { exportWatchlist, importQuotes } from './quotes-files';
import { activeStrategies } from './strategies';

function stock(code: string, close: number | null = 1000): StockMetrics {
  const marketCap = 50e9;
  const profit = 6e9;
  const equity = 40e9;
  return {
    code,
    name: `架空${code}`,
    sector33Name: null,
    marketSegment: null,
    marketCap,
    profit,
    equity,
    ...computeMetrics({ marketCap, currentAssets: 45e9, totalAssets: 60e9, equity, profit }),
    close,
    equityRatio: 0.66,
    operatingMargin: 0.15,
    salesGrowth: 0.08,
  };
}

const HEADER = '銘柄コード,銘柄名,現在値,現在日付,前日終値,前日日付,配当';
const quote = (price: number) => ({ code: '9990', price, quotedOn: null, dividend: 20, usedPreviousClose: false });

describe('watchlist', () => {
  it('takes the top 20 of every ranking without duplicates', () => {
    const ranking = (from: number) =>
      Array.from({ length: 30 }, (_, i) => ({ code: String(from + i), name: 'x', rank: i + 1 }));
    const entries = selectWatchlist([ranking(1000), ranking(1010)]);
    expect(entries.map((e) => e.code)).toEqual(Array.from({ length: 30 }, (_, i) => String(1000 + i)));
  });

  it('keeps codes and names as text and escapes formulas', () => {
    const csv = buildWatchlistCsv([
      { code: '130A', name: '=架空,"商事"' },
      { code: '0001', name: '架空工業' },
    ]);
    expect(csv.startsWith(`\uFEFF${HEADER}\r\n`)).toBe(true);
    expect(csv).toContain('"=RssMarket(""130A.T"",""現在値"")"');
    const [, first, second] = parseCsv(csv);
    expect(first?.slice(0, 2)).toEqual(['="130A"', '="=架空,""商事"""']);
    expect(second?.slice(0, 2)).toEqual(['="0001"', '架空工業']);
    expect(second?.[6]).toBe('=RssMarket("0001.T","配当")');
  });

  it('is skipped entirely when imported before Excel filled it in', () => {
    const parsed = parseQuotesCsv(buildWatchlistCsv([{ code: '9990', name: '架空' }]));
    expect(parsed).toEqual({ quotes: [], skipped: ['9990'] });
  });
});

describe('parseQuotesCsv', () => {
  it('reads BOM, CRLF, thousands separators and reordered columns', () => {
    const csv =
      '\uFEFF配当,前日日付,前日終値,現在日付,現在値,銘柄コード\r\n"1,200",2026/12/29,"11,000",2026-12-30,"12,345.5",0001\r\n,,,,,\r\n';
    expect(parseQuotesCsv(csv).quotes).toEqual([
      { code: '0001', price: 12345.5, quotedOn: '2026-12-30', dividend: 1200, usedPreviousClose: false },
    ]);
  });

  it('falls back to the previous close and skips rows without a price', () => {
    const csv = [
      HEADER,
      '9990,架空,-,,980,2026/12/9,-',
      '9991,架空,,2026/12/30,0,,',
      '9992,架空,#NAME?,#NAME?,#NAME?,#NAME?,#NAME?',
    ].join('\n');
    expect(parseQuotesCsv(csv)).toEqual({
      quotes: [{ code: '9990', price: 980, quotedOn: '2026-12-09', dividend: null, usedPreviousClose: true }],
      skipped: ['9991', '9992'],
    });
  });

  it('rejects a file without the expected columns', () => {
    expect(() => parseQuotesCsv('a,b\n1,2')).toThrow('CSV UTF-8');
  });

  it('normalises dates', () => {
    expect(parseDate('2026年1月5日')).toBe('2026-01-05');
    expect(parseDate('2026/12/30 15:30')).toBe('2026-12-30');
    expect(parseDate('2026/13/01')).toBeNull();
    expect(parseDate('2026/02/30')).toBeNull();
    expect(parseDate('12/30')).toBeNull();
  });
});

describe('buildLatestQuote', () => {
  const strategies = activeStrategies();

  it('reproduces the original scores at the same price', () => {
    const metrics = stock('9990');
    const latest = buildLatestQuote(quote(1000), metrics, strategies);
    expect(latest.scores).toEqual(Object.fromEntries(strategies.map((s) => [s.meta.id, s.score(metrics)])));
    expect(latest).toMatchObject({ change: 0, per: metrics.per, pbr: metrics.pbr, dividendYield: 0.02 });
  });

  it('scales the valuation with the price', () => {
    const metrics = stock('9990');
    const latest = buildLatestQuote(quote(1200), metrics, strategies);
    expect(latest.per).toBeCloseTo((metrics.per as number) * 1.2);
    expect(latest.pbr).toBeCloseTo((metrics.pbr as number) * 1.2);
  });

  it.each([
    [700, true],
    [701, false],
    [1499, false],
    [1500, true],
  ])('flags a suspected split at price %d: %s', (price, suspectedSplit) => {
    const latest = buildLatestQuote(quote(price), stock('9990'), strategies);
    expect(latest.suspectedSplit).toBe(suspectedSplit);
    expect(latest.scores === null).toBe(suspectedSplit);
    expect(latest.dividendYield === null).toBe(suspectedSplit);
  });

  it('has no scores without a close to compare with', () => {
    const latest = buildLatestQuote(quote(1000), stock('9990', null), strategies);
    expect(latest).toMatchObject({ change: null, per: null, pbr: null, scores: null, suspectedSplit: false });
    expect(latest.dividendYield).toBe(0.02);
  });
});

describe('export and import', () => {
  let dir: string;
  const now = new Date('2026-12-30T00:00:00Z');

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'quotes-'));
    const metrics = stock('9990');
    const [strategy] = activeStrategies();
    const row = { ...metrics, rank: 1, snapshotAt: now.toISOString(), priceDate: '2026-10-07' };
    writeFileSync(join(dir, 'stocks.json'), JSON.stringify([metrics]));
    writeFileSync(
      join(dir, `ranking-${strategy?.meta.id}.json`),
      JSON.stringify([{ ...row, strategyScore: strategy?.score(metrics) }]),
    );
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const saveQuotes = (line: string) => {
    mkdirSync(join(dir, 'rss'), { recursive: true });
    writeFileSync(join(dir, 'rss', 'quotes.csv'), `${HEADER}\r\n${line}\r\n`);
  };

  it('writes the watchlist and imports the saved quotes', () => {
    const { path, count } = exportWatchlist(dir);
    expect(count).toBe(1);
    expect(readFileSync(path, 'utf-8')).toContain('9990.T');

    saveQuotes('9990,架空,"1,100",2026/12/30,1090,2026/12/29,22');
    expect(importQuotes(dir, now)).toEqual({
      count: 1,
      skipped: [],
      suspected: [],
      missing: [],
      previousClose: 0,
      undated: 0,
    });
    const latest = LatestFileSchema.parse(JSON.parse(readFileSync(join(dir, 'latest.json'), 'utf-8')));
    expect(latest.priceDate).toBe('2026-10-07');
    expect(latest.quotes['9990']).toMatchObject({ price: 1100, quotedOn: '2026-12-30', dividendYield: 0.02 });
  });

  it('reports missing watchlist stocks and leaves out unknown codes', () => {
    saveQuotes('9999,架空,500,2026/12/30,490,2026/12/29,1\r\n9998,架空,-,,300,?,-');
    expect(() => importQuotes(dir, now)).toThrow('left unchanged');

    writeFileSync(join(dir, 'stocks.json'), JSON.stringify([stock('9990'), stock('9998')]));
    expect(importQuotes(dir, now)).toMatchObject({
      count: 1,
      skipped: ['9999'],
      missing: ['9990'],
      previousClose: 1,
      undated: 1,
    });
    const latest = LatestFileSchema.parse(JSON.parse(readFileSync(join(dir, 'latest.json'), 'utf-8')));
    expect(Object.keys(latest.quotes)).toEqual(['9998']);
  });

  it('keeps the previous latest.json when nothing has a price', () => {
    writeFileSync(join(dir, 'latest.json'), 'previous');
    saveQuotes('9990,架空,#NAME?,,#NAME?,,');
    expect(() => importQuotes(dir, now)).toThrow('left unchanged');
    expect(readFileSync(join(dir, 'latest.json'), 'utf-8')).toBe('previous');
  });
});
