import type { Adjustment, FinancialStatement, StockDetail, StockMetrics, StrategyScore } from '../../../shared/schema/stock';
import { formatIsoDate, type PriceRaw, type StatementRaw, type StockInfo } from './jquants';

export interface MetricInputs {
  marketCap: number;
  currentAssets: number | null;
  totalAssets: number | null;
  equity: number | null;
  investmentSecurities?: number | null;
  profit: number | null;
}

export interface MetricOutputs {
  netCash: number | null;
  netCashRatio: number | null;
  cashNeutralPer: number | null;
  per: number | null;
  pbr: number | null;
}

export const HISTORY_LENGTH = 8;

export function computeMarketCap(sharesOutstanding: number, closePrice: number): number {
  return sharesOutstanding * closePrice;
}

// NetCash = current assets + 0.7 * investment securities - total liabilities (Kiyohara style).
// Investment securities are not collected, so they count as 0 (conservative).
export function computeNetCash(inputs: MetricInputs): number | null {
  if (inputs.currentAssets === null || inputs.totalAssets === null || inputs.equity === null) {
    return null;
  }
  const investSec = (inputs.investmentSecurities ?? 0) * 0.7;
  const totalLiabilities = inputs.totalAssets - inputs.equity;
  return inputs.currentAssets + investSec - totalLiabilities;
}

export function computeMetrics(inputs: MetricInputs): MetricOutputs {
  const netCash = computeNetCash(inputs);
  const netCashRatio = netCash === null || inputs.marketCap <= 0 ? null : netCash / inputs.marketCap;

  const profit = inputs.profit;
  const cashNeutralPer =
    netCash !== null && profit !== null && profit > 0 ? (inputs.marketCap - netCash) / profit : null;
  const per = profit !== null && profit > 0 ? inputs.marketCap / profit : null;

  const equity = inputs.equity;
  const pbr = equity !== null && equity > 0 ? inputs.marketCap / equity : null;

  return { netCash, netCashRatio, cashNeutralPer, per, pbr };
}

const MS_PER_DAY = 24 * 3_600_000;
// Wide enough for 52/53-week fiscal years.
const MIN_FULL_YEAR_DAYS = 350;
const MAX_FULL_YEAR_DAYS = 380;
const PERIOD_TOLERANCE_DAYS = 10;

function byDisclosedDesc(a: StatementRaw, b: StatementRaw): number {
  return b.disclosedDate.getTime() - a.disclosedDate.getTime();
}

// A correction of an old period is disclosed late, so the period end ranks before the disclosure date.
function byPeriodDesc(a: StatementRaw, b: StatementRaw): number {
  return b.periodEndDate.getTime() - a.periodEndDate.getTime() || byDisclosedDesc(a, b);
}

function daysBetween(from: Date, to: Date): number {
  return (to.getTime() - from.getTime()) / MS_PER_DAY;
}

function isFullYear(s: StatementRaw): boolean {
  const days = daysBetween(s.fiscalYearStartDate, s.fiscalYearEndDate);
  return days >= MIN_FULL_YEAR_DAYS && days <= MAX_FULL_YEAR_DAYS;
}

function isNear(a: number, b: number): boolean {
  return Math.abs(a - b) <= PERIOD_TOLERANCE_DAYS;
}

// Quarterly profit is cumulative from the fiscal-year start, so a trailing twelve months figure is
// last FY + current cumulative - the same cumulative period of last FY.
export function annualProfit(statements: StatementRaw[]): number | null {
  const sorted = [...statements].sort(byPeriodDesc);
  const latest = sorted[0];
  if (!latest) return null;
  if (latest.typeOfCurrentPeriod === 'FY' && isFullYear(latest)) return latest.profit;

  const lastFy = sorted.find(
    (s) =>
      s.typeOfCurrentPeriod === 'FY' &&
      isNear(daysBetween(s.fiscalYearEndDate, latest.fiscalYearStartDate), 0),
  );
  if (!lastFy || !isFullYear(lastFy)) return null;
  if (latest.typeOfCurrentPeriod === 'FY') return lastFy.profit;

  const previous = sorted.find(
    (s) =>
      s.typeOfCurrentPeriod === latest.typeOfCurrentPeriod &&
      isNear(daysBetween(lastFy.fiscalYearStartDate, s.fiscalYearStartDate), 0) &&
      isNear(
        daysBetween(s.periodStartDate, s.periodEndDate),
        daysBetween(latest.periodStartDate, latest.periodEndDate),
      ),
  );
  if (lastFy.profit === null || latest.profit === null || !previous || previous.profit === null) {
    return lastFy.profit;
  }
  return lastFy.profit + latest.profit - previous.profit;
}

type BalanceField = 'currentAssets' | 'totalAssets' | 'equity';

function newestValue(sorted: StatementRaw[], field: BalanceField): number | null {
  return sorted.find((s) => s[field] !== null)?.[field] ?? null;
}

// Restates a share count as of periodEnd to the price date. adjFactor is a price multiplier
// (0.5 for a 1:2 split), so the share count is divided by it.
function adjustShares(shares: number, adjustments: Adjustment[], periodEnd: Date, priceDate: Date): number {
  const from = formatIsoDate(periodEnd);
  const to = formatIsoDate(priceDate);
  return adjustments.reduce((n, a) => (a.date > from && a.date <= to ? n / a.factor : n), shares);
}

function valuate(info: StockInfo, statements: StatementRaw[], price: PriceRaw, adjustments: Adjustment[]) {
  const sorted = [...statements].sort(byPeriodDesc);
  const reported = sorted.find((s) => s.sharesOutstanding !== null);
  const shares = reported
    ? adjustShares(reported.sharesOutstanding as number, adjustments, reported.periodEndDate, price.date)
    : info.sharesOutstanding;
  const marketCap = computeMarketCap(shares, price.close);
  if (!(marketCap > 0)) return null;

  const equity = newestValue(sorted, 'equity');
  const profit = annualProfit(sorted);
  const metrics = computeMetrics({
    marketCap,
    currentAssets: newestValue(sorted, 'currentAssets'),
    totalAssets: newestValue(sorted, 'totalAssets'),
    equity,
    investmentSecurities: null,
    profit,
  });
  return { marketCap, equity, profit, ...metrics };
}

export function buildStockMetrics(
  info: StockInfo,
  statements: StatementRaw[],
  price: PriceRaw | undefined,
  adjustments: Adjustment[] = [],
): StockMetrics | null {
  if (statements.length === 0 || !price) return null;

  const m = valuate(info, statements, price, adjustments);
  if (!m) return null;
  return {
    code: info.code,
    name: info.name,
    sector33Name: info.sector33Name ?? null,
    marketSegment: info.marketSegment ?? null,
    marketCap: m.marketCap,
    netCash: m.netCash,
    netCashRatio: m.netCashRatio,
    cashNeutralPer: m.cashNeutralPer,
    per: m.per,
    pbr: m.pbr,
    profit: m.profit,
    equity: m.equity,
  };
}

// A correction may restate only some figures, so the ones it omits come from the earlier disclosures.
function latestPerPeriod(statements: StatementRaw[]): StatementRaw[] {
  const periods = new Map<string, StatementRaw>();
  for (const s of [...statements].sort(byPeriodDesc)) {
    const key = `${formatIsoDate(s.periodEndDate)}-${s.typeOfCurrentPeriod}`;
    const newer = periods.get(key);
    periods.set(key, newer ? fillNulls(newer, s) : s);
  }
  return [...periods.values()];
}

function fillNulls(newer: StatementRaw, older: StatementRaw): StatementRaw {
  const reported = Object.entries(newer).filter(([, value]) => value !== null);
  return { ...older, ...Object.fromEntries(reported) };
}

function toFinancialStatement(code: string, s: StatementRaw): FinancialStatement {
  return {
    id: `static-${code}-${s.fiscalYear}-${formatIsoDate(s.periodEndDate)}-${s.typeOfCurrentPeriod}`,
    code: s.code,
    fiscalYear: s.fiscalYear,
    typeOfCurrentPeriod: s.typeOfCurrentPeriod,
    disclosedDate: s.disclosedDate.toISOString(),
    periodEndDate: s.periodEndDate.toISOString(),
    netSales: s.netSales,
    operatingProfit: s.operatingProfit,
    ordinaryProfit: s.ordinaryProfit,
    profit: s.profit,
    totalAssets: s.totalAssets,
    equity: s.equity,
    cashAndEquivalents: s.cashAndEquivalents,
    sharesOutstanding: s.sharesOutstanding,
  };
}

export function buildStockDetail(
  info: StockInfo,
  statements: StatementRaw[],
  price: PriceRaw | undefined,
  scores: Record<string, StrategyScore>,
  now: Date,
  adjustments: Adjustment[] = [],
): StockDetail {
  const history = latestPerPeriod(statements).slice(0, HISTORY_LENGTH);
  const m = price ? valuate(info, statements, price, adjustments) : null;
  const at = now.toISOString();

  return {
    profile: {
      code: info.code,
      name: info.name,
      sector33Name: info.sector33Name ?? null,
      sector33Code: info.sector33Code ?? null,
      sector17Code: info.sector17Code ?? null,
      marketSegment: info.marketSegment ?? null,
      scaleCategory: info.scaleCategory ?? null,
      updatedAt: at,
      snapshots: m
        ? [
            {
              id: `static-${info.code}`,
              snapshotAt: at,
              marketCap: m.marketCap,
              netCash: m.netCash,
              netCashRatio: m.netCashRatio,
              cashNeutralPer: m.cashNeutralPer,
              per: m.per,
              pbr: m.pbr,
            },
          ]
        : [],
    },
    history: history.map((s) => toFinancialStatement(info.code, s)),
    strategies: scores,
  };
}
