import { z } from 'zod';

export const STRATEGY_IDS = ['kiyohara', 'graham', 'buffett', 'lynch', 'dividend', 'composite'] as const;
export const StrategyIdSchema = z.enum(STRATEGY_IDS);
export type StrategyId = z.infer<typeof StrategyIdSchema>;

export const StrategyScoreSchema = z.object({
  score: z.number(),
  components: z.record(z.string(), z.number().nullable()),
  reason: z.string(),
});

export const StrategyMetaSchema = z.object({
  id: StrategyIdSchema,
  displayName: z.string(),
  description: z.string(),
  active: z.boolean(),
});

// 追加前に公開されたデータにはないので optional
const addedMetrics = {
  close: z.number().nullable().optional(),
  equityRatio: z.number().nullable().optional(),
  operatingMargin: z.number().nullable().optional(),
  salesGrowth: z.number().nullable().optional(),
};

export const StockMetricsSchema = z.object({
  code: z.string(),
  name: z.string(),
  sector33Name: z.string().nullable(),
  marketSegment: z.string().nullable(),
  marketCap: z.number(),
  netCash: z.number().nullable(),
  netCashRatio: z.number().nullable(),
  cashNeutralPer: z.number().nullable(),
  per: z.number().nullable(),
  pbr: z.number().nullable(),
  profit: z.number().nullable(),
  equity: z.number().nullable(),
  ...addedMetrics,
});

export const RankingRowSchema = StockMetricsSchema.extend({
  rank: z.number(),
  strategyScore: StrategyScoreSchema,
  snapshotAt: z.string(),
  priceDate: z.string().nullable().optional(),
});

export const FinancialStatementSchema = z.object({
  id: z.string(),
  code: z.string(),
  fiscalYear: z.number(),
  typeOfCurrentPeriod: z.string(),
  disclosedDate: z.string(),
  periodEndDate: z.string(),
  netSales: z.number().nullable(),
  operatingProfit: z.number().nullable(),
  ordinaryProfit: z.number().nullable(),
  profit: z.number().nullable(),
  totalAssets: z.number().nullable(),
  equity: z.number().nullable(),
  cashAndEquivalents: z.number().nullable(),
  sharesOutstanding: z.number().nullable(),
});

export const SnapshotSchema = z.object({
  id: z.string(),
  snapshotAt: z.string(),
  marketCap: z.number(),
  netCash: z.number().nullable(),
  netCashRatio: z.number().nullable(),
  cashNeutralPer: z.number().nullable(),
  per: z.number().nullable(),
  pbr: z.number().nullable(),
  ...addedMetrics,
});

export const StockProfileSchema = z.object({
  code: z.string(),
  name: z.string(),
  sector33Name: z.string().nullable(),
  sector33Code: z.string().nullable(),
  sector17Code: z.string().nullable(),
  marketSegment: z.string().nullable(),
  scaleCategory: z.string().nullable(),
  updatedAt: z.string(),
  snapshots: z.array(SnapshotSchema),
  statements: z.array(FinancialStatementSchema).optional(),
});

export const StockDetailSchema = z.object({
  profile: StockProfileSchema,
  history: z.array(FinancialStatementSchema),
  strategies: z.record(z.string(), StrategyScoreSchema),
  priceDate: z.string().nullable().optional(),
});

export const StrategiesFileSchema = z.array(StrategyMetaSchema);
export const StocksFileSchema = z.array(StockMetricsSchema);
export const RankingFileSchema = z.array(RankingRowSchema);

export type StrategyScore = z.infer<typeof StrategyScoreSchema>;
export type StrategyMeta = z.infer<typeof StrategyMetaSchema>;
export type StockMetrics = z.infer<typeof StockMetricsSchema>;
export type RankingRow = z.infer<typeof RankingRowSchema>;
export type FinancialStatement = z.infer<typeof FinancialStatementSchema>;
export type StockDetail = z.infer<typeof StockDetailSchema>;

export const LatestQuoteSchema = z.object({
  price: z.number(),
  quotedOn: z.string().nullable(),
  // ランキングの株価日の終値からの騰落率（0.1 = +10%）
  change: z.number().nullable(),
  per: z.number().nullable(),
  pbr: z.number().nullable(),
  dividendYield: z.number().nullable(),
  scores: z.record(z.string(), StrategyScoreSchema).nullable(),
  suspectedSplit: z.boolean(),
});

export const LatestFileSchema = z.object({
  importedAt: z.string(),
  priceDate: z.string().nullable(),
  quotes: z.record(z.string(), LatestQuoteSchema),
});

export type LatestQuote = z.infer<typeof LatestQuoteSchema>;
export type LatestFile = z.infer<typeof LatestFileSchema>;

export const PERFORMANCE_PICK_COUNT = 20;

export const PerformancePointSchema = z.object({
  date: z.string(),
  index: z.number(),
});

// 戦略ごとの「前回の上位 N 銘柄を買い、次の価格日に入れ替える」累積指数（初回 = 100）。
// benchmark は全銘柄の等ウェイト。web が読むのはこのファイルだけ。
export const PerformanceFileSchema = z.object({
  priceDate: z.string(),
  strategies: z.record(z.string(), z.array(PerformancePointSchema)),
  benchmark: z.array(PerformancePointSchema),
});

export const PerformancePickSchema = z.object({
  code: z.string(),
  close: z.number(),
});

// collector が次回の騰落率を出すための持ち越し状態。サイズが大きいので web には読ませない。
export const PerformanceStateSchema = z.object({
  priceDate: z.string(),
  picks: z.record(z.string(), z.array(PerformancePickSchema)),
  universe: z.record(z.string(), z.number()),
  scoringVersion: z.number().optional(),
});

export type PerformanceFile = z.infer<typeof PerformanceFileSchema>;
export type PerformanceState = z.infer<typeof PerformanceStateSchema>;
export type PerformancePoint = z.infer<typeof PerformancePointSchema>;

export const AdjustmentSchema = z.object({
  code: z.string(),
  date: z.string(),
  factor: z.number().positive(),
});

// 株式分割・併合の調整係数。dates は取得済みの日で、休場日も含む。collector だけが使うので web には配らない。
export const AdjustmentsFileSchema = z.object({
  dates: z.array(z.string()),
  entries: z.array(AdjustmentSchema),
});

export type Adjustment = z.infer<typeof AdjustmentSchema>;
export type AdjustmentsFile = z.infer<typeof AdjustmentsFileSchema>;
