import { EtfFileSchema, type Etf } from '../../../shared/schema/etf';
import { jsonFile, readJson, writeJsonBatch } from '../../core/io';
import type { RunContext } from '../../core/source';
import {
  YAHOO_CONCURRENCY,
  YahooPayloadError,
  describeYahooFailure,
  fetchYahooChart,
  mapWithConcurrency,
  type YahooFetchOptions,
} from '../../core/yahoo';
import { ETF_LIST, type EtfEntry } from './etf-list';

const FILE = 'etf.json';
const QUERY = 'interval=1d&range=5y&events=div%2Csplit';
const FX_SYMBOL = 'JPY=X';
const TRADING_DAYS = 252;
// range=5y の先頭は 5 年前の当日より数日後になりうる
const START_TOLERANCE_DAYS = 10;
// 分割比がこれに満たないと、値動きと区別できない
const MIN_SPLIT_RATIO = 1.5;
const MAX_DAILY_RATIO = 1.67;

interface ChartResult {
  meta?: { regularMarketPrice?: number; gmtoffset?: number };
  timestamp?: number[];
  indicators?: { quote?: Array<{ close?: Array<number | null> }> };
  events?: {
    dividends?: Record<string, { date: number; amount: number }>;
    splits?: Record<string, { date: number; numerator: number; denominator: number }>;
  };
}

export interface Point {
  date: string;
  close: number;
}

export interface Series {
  points: Point[];
  dividends: Array<{ date: string; amount: number }>;
}

const near = (value: number, target: number) => value > target * 0.75 && value < target * 1.33;

// Yahoo の close は分割調整済みのはずだが、分割日の前後に未調整や二重調整の値が混じる。
// 現在値を正として新しい順にたどり、分割比だけずれた値を戻す。
export function repairSplits(points: readonly Point[], anchor: number, ratios: readonly number[]): Point[] {
  const factors = ratios.flatMap((r) => (r >= MIN_SPLIT_RATIO || r <= 1 / MIN_SPLIT_RATIO ? [r, 1 / r] : []));
  const out = new Array<Point>(points.length);
  let ref = anchor;
  for (let i = points.length - 1; i >= 0; i--) {
    const point = points[i]!;
    const gap = point.close / ref;
    const factor = near(gap, 1) ? undefined : factors.find((f) => near(gap, f));
    const close = factor === undefined ? point.close : point.close / factor;
    if (close / ref > MAX_DAILY_RATIO || ref / close > MAX_DAILY_RATIO) {
      throw new YahooPayloadError(`unexplained price jump on ${point.date}`);
    }
    out[i] = { date: point.date, close };
    ref = close;
  }
  return out;
}

function parseSeries(result: ChartResult | undefined): Series {
  const price = result?.meta?.regularMarketPrice;
  const offset = result?.meta?.gmtoffset ?? 0;
  const day = (t: number) => new Date((t + offset) * 1000).toISOString().slice(0, 10);
  const closes = result?.indicators?.quote?.[0]?.close ?? [];
  const raw = (result?.timestamp ?? []).flatMap((t, i) => {
    const close = closes[i];
    return typeof close === 'number' && close > 0 ? [{ date: day(t), close }] : [];
  });
  if (typeof price !== 'number' || raw.length === 0) throw new YahooPayloadError('no price in response');
  const ratios = Object.values(result?.events?.splits ?? {}).map((s) => s.numerator / s.denominator);
  return {
    points: repairSplits(raw, price, ratios),
    dividends: Object.values(result?.events?.dividends ?? {}).map((d) => ({ date: day(d.date), amount: d.amount })),
  };
}

function shiftDate(date: string, { years = 0, days = 0 }): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() + years);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const lastAtOrBefore = (points: readonly Point[], date: string) => points.findLast((p) => p.date <= date);

/** years 年前の起点。履歴が足りなければ undefined。 */
function startIndex(points: readonly Point[], years: number): number | undefined {
  const target = shiftDate(points.at(-1)!.date, { years: -years });
  const i = points.findLastIndex((p) => p.date <= target);
  if (i >= 0) return i;
  return points[0]!.date <= shiftDate(target, { days: START_TOLERANCE_DAYS }) ? 0 : undefined;
}

function periodReturn(points: readonly Point[], years: number, fx?: readonly Point[]): number | null {
  const i = startIndex(points, years);
  if (i === undefined) return null;
  const from = points[i]!;
  const to = points.at(-1)!;
  if (!fx) return to.close / from.close - 1;
  const fxFrom = lastAtOrBefore(fx, from.date);
  const fxTo = lastAtOrBefore(fx, to.date);
  if (!fxFrom || !fxTo) return null;
  return (to.close * fxTo.close) / (from.close * fxFrom.close) - 1;
}

function maxDrawdown(points: readonly Point[]): number {
  let peak = 0;
  let worst = 0;
  for (const { close } of points) {
    peak = Math.max(peak, close);
    worst = Math.min(worst, close / peak - 1);
  }
  return worst;
}

function annualVolatility(points: readonly Point[]): number | null {
  const logs = points.slice(1).map((p, i) => Math.log(p.close / points[i]!.close));
  if (logs.length < 2) return null;
  const mean = logs.reduce((a, b) => a + b, 0) / logs.length;
  const variance = logs.reduce((a, b) => a + (b - mean) ** 2, 0) / (logs.length - 1);
  return Math.sqrt(variance * TRADING_DAYS);
}

export function computeMetrics(series: Series, market: EtfEntry['market'], fx: readonly Point[] | null) {
  const { points, dividends } = series;
  const last = points.at(-1)!;
  const yearAgo = shiftDate(last.date, { years: -1 });
  const paid = dividends.filter((d) => d.date > yearAgo && d.date <= last.date).reduce((a, d) => a + d.amount, 0);
  // 下落率と値動きは、期間が揃わないと銘柄間で比べられない
  const from5y = startIndex(points, 5);
  const window = from5y === undefined ? null : points.slice(from5y);
  const jpy = (years: number) => {
    if (market === 'JP') return periodReturn(points, years);
    return fx ? periodReturn(points, years, fx) : null;
  };
  return {
    price: last.close,
    priceDate: last.date,
    distributionYield: startIndex(points, 1) === undefined ? null : paid / last.close,
    return1y: periodReturn(points, 1),
    return3y: periodReturn(points, 3),
    return5y: periodReturn(points, 5),
    returnJpy1y: jpy(1),
    returnJpy3y: jpy(3),
    returnJpy5y: jpy(5),
    maxDrawdown: window && maxDrawdown(window),
    volatility: window && annualVolatility(window),
  };
}

export interface CollectEtfsResult {
  count: number;
  errors: string[];
}

export async function collectEtfs(
  ctx: Pick<RunContext, 'dir' | 'now' | 'signal'>,
  opts: Omit<YahooFetchOptions, 'signal'> & { list?: readonly EtfEntry[] } = {},
): Promise<CollectEtfsResult> {
  const list = opts.list ?? ETF_LIST;
  const fetchOpts = { ...opts, signal: ctx.signal };
  const prev = readJson(ctx.dir, FILE, EtfFileSchema.nullable(), null);
  const prevByCode = new Map(prev?.etfs.map((e) => [e.code, e]));
  const errors: string[] = [];

  const load = async (symbol: string): Promise<Series | null> => {
    ctx.signal?.throwIfAborted();
    try {
      return await fetchYahooChart(symbol, QUERY, fetchOpts, parseSeries);
    } catch (error) {
      ctx.signal?.throwIfAborted();
      errors.push(`etf ${symbol}: ${describeYahooFailure(error)}`);
      return null;
    }
  };

  const fx = list.some((e) => e.market === 'US') ? await load(FX_SYMBOL) : null;
  let fetched = 0;
  const rows = await mapWithConcurrency(list, YAHOO_CONCURRENCY, async (entry): Promise<Etf | null> => {
    const { symbol, ...info } = entry;
    const series = await load(symbol);
    const old = prevByCode.get(entry.code);
    if (!series) return old ? { ...old, ...info, stale: true } : null;
    fetched++;
    const metrics = computeMetrics(series, entry.market, fx?.points ?? null);
    // 為替だけ失敗した回に、円換算の列が空にならないようにする
    if (entry.market === 'US' && !fx && old) {
      metrics.returnJpy1y = old.returnJpy1y;
      metrics.returnJpy3y = old.returnJpy3y;
      metrics.returnJpy5y = old.returnJpy5y;
    }
    return { ...info, ...metrics };
  });

  const etfs = rows.filter((e): e is Etf => e !== null);
  ctx.signal?.throwIfAborted();
  if (fetched > 0) {
    writeJsonBatch(ctx.dir, { [FILE]: jsonFile(EtfFileSchema, { updatedAt: ctx.now.toISOString(), etfs }) });
  }
  return { count: fetched, errors };
}
