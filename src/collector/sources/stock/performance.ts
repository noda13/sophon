import {
  PERFORMANCE_PICK_COUNT,
  type PerformanceFile,
  type PerformancePoint,
  type PerformanceState,
  type RankingRow,
} from '../../../shared/schema/stock';
import type { PriceRaw } from './jquants';

export const MAX_SERIES_POINTS = 400;
const BASE_INDEX = 100;
// 分割・併合の補正漏れ（権利落ち日の AdjFactor 欠落など）を平均に混ぜないための上限。
const MAX_STEP_RETURN = 0.5;

export interface PerformanceInput {
  prevFile: PerformanceFile | null;
  prevState: PerformanceState | null;
  rankings: Record<string, RankingRow[]>;
  prices: ReadonlyMap<string, Pick<PriceRaw, 'close' | 'adjFactor'>>;
  priceDate: string;
}

const round4 = (n: number) => Math.round(n * 1e4) / 1e4;

function meanReturn(
  held: Iterable<[string, number]>,
  prices: PerformanceInput['prices'],
): number | null {
  let sum = 0;
  let n = 0;
  for (const [code, prevClose] of held) {
    const price = prices.get(code);
    if (!price || !(prevClose > 0)) continue;
    const r = price.close / (prevClose * price.adjFactor) - 1;
    if (!Number.isFinite(r) || Math.abs(r) > MAX_STEP_RETURN) continue;
    sum += r;
    n++;
  }
  return n === 0 ? null : sum / n;
}

function extend(
  prevSeries: PerformancePoint[] | undefined,
  ret: number | null,
  date: string,
): PerformancePoint[] {
  const last = prevSeries?.at(-1);
  if (!prevSeries || !last) return [{ date, index: BASE_INDEX }];
  const index = ret === null ? last.index : round4(last.index * (1 + ret));
  return [...prevSeries, { date, index }].slice(-MAX_SERIES_POINTS);
}

export function updatePerformance(input: PerformanceInput): { file: PerformanceFile; state: PerformanceState } | null {
  const { prevFile, prevState, rankings, prices, priceDate } = input;
  if (prevState && priceDate <= prevState.priceDate) return null;

  const strategies: PerformanceFile['strategies'] = {};
  const picks: PerformanceState['picks'] = {};
  for (const [id, rows] of Object.entries(rankings)) {
    const prevPicks = prevState?.picks[id];
    const ret = prevPicks ? meanReturn(prevPicks.map((p) => [p.code, p.close]), prices) : null;
    strategies[id] = extend(prevFile?.strategies[id], ret, priceDate);

    picks[id] = [...rows]
      .sort((a, b) => a.rank - b.rank)
      .slice(0, PERFORMANCE_PICK_COUNT)
      .flatMap((row) => {
        const price = prices.get(row.code);
        return price ? [{ code: row.code, close: price.close }] : [];
      });
  }

  const benchmarkRet = prevState ? meanReturn(Object.entries(prevState.universe), prices) : null;
  const universe: PerformanceState['universe'] = {};
  for (const [code, price] of prices) universe[code] = price.close;

  return {
    file: { priceDate, strategies, benchmark: extend(prevFile?.benchmark, benchmarkRet, priceDate) },
    state: { priceDate, picks, universe },
  };
}
