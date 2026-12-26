import type {
  InvestmentStrategy,
  StockMetrics,
  RankingRow,
  RankingOpts,
} from './strategies/InvestmentStrategy';

export const BILLION = 100_000_000;

export interface RankConfig {
  defaultMaxMarketCap: number;
  eligible?: (s: StockMetrics) => boolean;
}

// Higher first, missing last.
function compareDesc(a: number | null, b: number | null): number {
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
  return b - a;
}

const earningsYield = (s: StockMetrics) => (s.profit !== null && s.marketCap > 0 ? s.profit / s.marketCap : null);
const roe = (s: StockMetrics) => (s.profit !== null && s.equity !== null && s.equity > 0 ? s.profit / s.equity : null);

export function rankStocks(
  strategy: Pick<InvestmentStrategy, 'score'>,
  stocks: StockMetrics[],
  opts: RankingOpts | undefined,
  config: RankConfig,
): RankingRow[] {
  const limit = opts?.limit ?? 50;
  const maxMarketCap = opts?.maxMarketCap ?? config.defaultMaxMarketCap;
  const minMarketCap = opts?.minMarketCap ?? 0;
  const excludeSectors = opts?.excludeSectors ?? [];
  const now = (opts?.now ?? new Date()).toISOString();

  const filtered = stocks.filter(s => {
    if (s.marketCap > maxMarketCap || s.marketCap < minMarketCap) return false;
    if (config.eligible && !config.eligible(s)) return false;
    if (excludeSectors.length > 0 && s.sector33Name && excludeSectors.includes(s.sector33Name)) return false;
    return true;
  });

  const scored = filtered.map(s => ({ ...s, rank: 0, strategyScore: strategy.score(s), snapshotAt: now }));
  scored.sort(
    (a, b) =>
      b.strategyScore.score - a.strategyScore.score ||
      compareDesc(earningsYield(a), earningsYield(b)) ||
      compareDesc(roe(a), roe(b)) ||
      a.code.localeCompare(b.code),
  );
  return scored.slice(0, limit).map((row, i) => ({ ...row, rank: i + 1 }));
}
