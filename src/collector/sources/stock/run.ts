import { readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import {
  AdjustmentsFileSchema,
  PerformanceFileSchema,
  PerformanceStateSchema,
  RankingFileSchema,
  StockDetailSchema,
  StocksFileSchema,
  StrategiesFileSchema,
  type Adjustment,
  type RankingRow,
  type StockMetrics,
  type StrategyScore,
} from '../../../shared/schema/stock';
import type { CollectorSource, RunContext, RunResult } from '../../core/source';
import { jsonFile, readJson, writeJsonBatch, type JsonFile } from '../../core/io';
import { createJQuantsClient, fetchMarketData } from './jquants';
import { updateAdjustments } from './adjustments';
import { collectEtfs } from './etf';
import { buildStockDetail, buildStockMetrics } from './metrics';
import { updatePerformance } from './performance';
import { activeStrategies, strategies } from './strategies';

const RANKING_LIMIT = 200;
const DETAIL_DIR = 'stocks';
// 採点や順位の付け方を変えたら上げる。成績推移が作り直される
const SCORING_VERSION = 2;
const MAX_NULL_RATIO = 0.3;
// Codes become file names, so anything outside J-Quants' 4-character alphanumeric form is dropped.
const CODE_PATTERN = /^[0-9A-Z]{4}$/;

const emptyCounts = () => ({ stocks: 0, rankings: 0, details: 0, performancePoints: 0, apiCalls: 0 });

function requestIntervalFrom(env: NodeJS.ProcessEnv): number | undefined {
  const raw = Number(env.JQUANTS_REQ_INTERVAL_MS);
  return env.JQUANTS_REQ_INTERVAL_MS !== undefined && env.JQUANTS_REQ_INTERVAL_MS !== '' && Number.isFinite(raw) && raw >= 0
    ? raw
    : undefined;
}

export function removeStaleDetails(dir: string, keep: Set<string>): void {
  let names: string[];
  try {
    names = readdirSync(join(dir, DETAIL_DIR));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw e;
  }
  for (const name of names) {
    if (name.endsWith('.json') && !keep.has(name)) rmSync(join(dir, DETAIL_DIR, name), { force: true });
  }
}

function lagDaysFrom(env: NodeJS.ProcessEnv, log: (line: string) => void): number | undefined {
  const value = env.JQUANTS_LAG_DAYS;
  if (value === undefined || value === '') return undefined;
  const raw = Number(value);
  if (Number.isInteger(raw) && raw >= 0) return raw;
  log(`JQUANTS_LAG_DAYS=${value} is not a non-negative integer; the default lag is used`);
  return undefined;
}

function removeInactiveRankings(dir: string): void {
  for (const { meta } of strategies) {
    if (!meta.active) rmSync(join(dir, `ranking-${meta.id}.json`), { force: true });
  }
}

function qualityErrors(metrics: StockMetrics[]): string[] {
  return (['profit', 'equity'] as const).flatMap((field) => {
    const missing = metrics.filter((m) => m[field] === null).length;
    if (missing <= metrics.length * MAX_NULL_RATIO) return [];
    return [`${field} is null for ${missing} of ${metrics.length} stocks`];
  });
}

export async function run(ctx: RunContext): Promise<RunResult> {
  const apiKey = ctx.env.JQUANTS_API_KEY;
  if (!apiKey) {
    return { counts: emptyCounts(), errors: ['JQUANTS_API_KEY is not set; stock data was left unchanged'] };
  }

  const client = createJQuantsClient({ apiKey, requestIntervalMs: requestIntervalFrom(ctx.env), signal: ctx.signal });
  const prevAdjustments = readJson(ctx.dir, 'adjustments.json', AdjustmentsFileSchema.nullable(), null);
  const log = (line: string) => console.log(`  stock: ${line}`);
  const market = await fetchMarketData(client, {
    now: ctx.now,
    lagDays: lagDaysFrom(ctx.env, log),
    signal: ctx.signal,
    log,
  });
  ctx.signal?.throwIfAborted();
  const adjustments = await updateAdjustments({
    prev: prevAdjustments,
    client,
    priceDate: market.priceDate,
    signal: ctx.signal,
    log,
  });
  const fetchErrors = [...market.errors, ...adjustments.errors];
  const adjustmentsByCode = new Map<string, Adjustment[]>();
  for (const entry of adjustments.file.entries) {
    const list = adjustmentsByCode.get(entry.code);
    if (list) list.push(entry);
    else adjustmentsByCode.set(entry.code, [entry]);
  }

  const stocks = market.stocks.filter((s) => CODE_PATTERN.test(s.code));
  const allMetrics: StockMetrics[] = [];
  for (const info of stocks) {
    const m = buildStockMetrics(
      info,
      market.statements.get(info.code) ?? [],
      market.prices.get(info.code),
      adjustmentsByCode.get(info.code),
    );
    if (m) allMetrics.push(m);
  }
  ctx.signal?.throwIfAborted();
  if (allMetrics.length === 0) {
    return {
      counts: { ...emptyCounts(), apiCalls: client.requestCount },
      errors: [...fetchErrors, 'no stock had both a statement and a price; stock data was left unchanged'],
    };
  }

  const metricsByCode = new Map(allMetrics.map((m) => [m.code, m]));
  const active = activeStrategies();
  const files: Record<string, JsonFile> = {
    'strategies.json': jsonFile(
      StrategiesFileSchema,
      strategies.map((s) => s.meta),
    ),
    'stocks.json': jsonFile(StocksFileSchema, allMetrics),
    'adjustments.json': jsonFile(AdjustmentsFileSchema, adjustments.file),
  };
  const rankings: Record<string, RankingRow[]> = {};
  for (const strategy of active) {
    const rows = strategy
      .rank(allMetrics, { limit: RANKING_LIMIT, now: ctx.now })
      .map((row) => ({ ...row, priceDate: market.priceDate }));
    rankings[strategy.meta.id] = rows;
    files[`ranking-${strategy.meta.id}.json`] = jsonFile(RankingFileSchema, rows);
  }

  const prevFile = readJson(ctx.dir, 'performance.json', PerformanceFileSchema.nullable(), null);
  const prevState = readJson(ctx.dir, 'performance-state.json', PerformanceStateSchema.nullable(), null);
  // 別の採点や無効な戦略で選んだ保有銘柄の記録は、連鎖させず基準 100 から記録し直す
  const stale =
    prevState !== null &&
    (prevState.scoringVersion !== SCORING_VERSION ||
      Object.keys(prevState.picks).some((id) => !active.some((s) => s.meta.id === id)));
  const performance = updatePerformance({
    prevFile: stale ? null : prevFile,
    prevState: stale ? null : prevState,
    rankings,
    prices: market.prices,
    priceDate: market.priceDate,
    adjustments: adjustments.file,
    log,
  });
  if (performance) {
    files['performance.json'] = jsonFile(PerformanceFileSchema, performance.file);
    files['performance-state.json'] = jsonFile(PerformanceStateSchema, {
      ...performance.state,
      scoringVersion: SCORING_VERSION,
    });
  }

  const detailFiles = new Set<string>();
  for (const info of stocks) {
    const statements = market.statements.get(info.code) ?? [];
    const metrics = metricsByCode.get(info.code);
    const scores: Record<string, StrategyScore> = {};
    if (metrics) for (const strategy of active) scores[strategy.meta.id] = strategy.score(metrics);

    const name = `${info.code}.json`;
    detailFiles.add(name);
    files[`${DETAIL_DIR}/${name}`] = jsonFile(
      StockDetailSchema,
      {
        ...buildStockDetail(
          info,
          statements,
          market.prices.get(info.code),
          scores,
          ctx.now,
          adjustmentsByCode.get(info.code),
        ),
        priceDate: market.priceDate,
      },
    );
  }

  ctx.signal?.throwIfAborted();
  writeJsonBatch(ctx.dir, files);
  ctx.signal?.throwIfAborted();
  removeStaleDetails(ctx.dir, detailFiles);
  removeInactiveRankings(ctx.dir);

  const quality = qualityErrors(allMetrics);

  return {
    counts: {
      stocks: allMetrics.length,
      rankings: active.length,
      details: detailFiles.size,
      performancePoints: performance?.file.benchmark.length ?? 0,
      apiCalls: client.requestCount,
    },
    errors: [...fetchErrors, ...quality],
    forceFailed: quality.length > 0,
  };
}

// ETF は J-Quants のキーや障害に依存しないので、先に集める
async function runWithEtfs(ctx: RunContext): Promise<RunResult> {
  const etf = await collectEtfs(ctx);
  const result = await run(ctx);
  return {
    ...result,
    counts: { ...result.counts, etfs: etf.count },
    errors: [...result.errors, ...etf.errors],
  };
}

export const source: CollectorSource = { id: 'stock', run: runWithEtfs };
