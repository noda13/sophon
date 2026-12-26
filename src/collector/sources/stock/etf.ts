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
// 1 回の分配金が価格のこの割合を超えるのは、分割前の金額が残っている場合
const MAX_DIVIDEND_YIELD = 0.05;
// Yahoo は同じ分配金を数日ずらして二重に載せることがある
const DUPLICATE_DIVIDEND_DAYS = 5;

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

export interface Dividend {
  date: string;
  amount: number;
}

export interface Series {
  points: Point[];
  dividends: Dividend[];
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

/** 分配金を補正後の価格と同じ、分割調整後の基準に揃える。 */
export function normalizeDividends(
  dividends: readonly Dividend[],
  points: readonly Point[],
  splits: ReadonlyArray<{ date: string; ratio: number }>,
): Dividend[] {
  const out: Dividend[] = [];
  for (const { date, amount } of [...dividends].sort((a, b) => a.date.localeCompare(b.date))) {
    const close = points.find((p) => p.date >= date)?.close;
    const ratio = splits.filter((s) => s.date > date).reduce((a, s) => a * s.ratio, 1);
    const unadjusted =
      close !== undefined && amount / close > MAX_DIVIDEND_YIELD && amount / ratio / close <= MAX_DIVIDEND_YIELD;
    const next = { date, amount: unadjusted ? amount / ratio : amount };
    const prev = out.at(-1);
    const duplicated =
      prev !== undefined &&
      date <= shiftDate(prev.date, { days: DUPLICATE_DIVIDEND_DAYS }) &&
      Math.abs(next.amount / prev.amount - 1) < 0.01;
    if (!duplicated) out.push(next);
  }
  return out;
}

/** 分配金を権利落ち日の終値で再投資した場合の価格系列。 */
function reinvest(points: readonly Point[], dividends: readonly Dividend[]): Point[] {
  const pending = [...dividends].sort((a, b) => a.date.localeCompare(b.date));
  let units = 1;
  let next = 0;
  return points.map(({ date, close }) => {
    for (; next < pending.length && pending[next]!.date <= date; next++) units *= 1 + pending[next]!.amount / close;
    return { date, close: close * units };
  });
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
  const splits = Object.values(result?.events?.splits ?? {}).map((s) => ({
    date: day(s.date),
    ratio: s.numerator / s.denominator,
  }));
  const points = repairSplits(
    raw,
    price,
    splits.map((s) => s.ratio),
  );
  const dividends = Object.values(result?.events?.dividends ?? {}).map((d) => ({ date: day(d.date), amount: d.amount }));
  return { points, dividends: normalizeDividends(dividends, points, splits) };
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
  const total = reinvest(points, dividends);
  const jpy = (series: readonly Point[], years: number) => {
    if (market === 'JP') return periodReturn(series, years);
    return fx ? periodReturn(series, years, fx) : null;
  };
  return {
    price: last.close,
    priceDate: last.date,
    distributionYield: startIndex(points, 1) === undefined ? null : paid / last.close,
    return1y: periodReturn(points, 1),
    return3y: periodReturn(points, 3),
    return5y: periodReturn(points, 5),
    returnJpy1y: jpy(points, 1),
    returnJpy3y: jpy(points, 3),
    returnJpy5y: jpy(points, 5),
    totalReturn1y: periodReturn(total, 1),
    totalReturn3y: periodReturn(total, 3),
    totalReturn5y: periodReturn(total, 5),
    totalReturnJpy1y: jpy(total, 1),
    totalReturnJpy3y: jpy(total, 3),
    totalReturnJpy5y: jpy(total, 5),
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
      metrics.totalReturnJpy1y = old.totalReturnJpy1y;
      metrics.totalReturnJpy3y = old.totalReturnJpy3y;
      metrics.totalReturnJpy5y = old.totalReturnJpy5y;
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
