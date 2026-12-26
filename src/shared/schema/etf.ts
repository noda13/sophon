import { z } from 'zod';

export const ETF_MARKETS = ['JP', 'US'] as const;
export const ETF_CATEGORIES = ['index', 'dividend', 'reit', 'bond', 'gold'] as const;
export const EtfMarketSchema = z.enum(ETF_MARKETS);
export const EtfCategorySchema = z.enum(ETF_CATEGORIES);

// 公開済みの etf.json には分配金込みの項目がない
const addedReturn = z.number().nullable().default(null);

// 利回り・騰落率・下落率・値動きは小数（0.05 = 5%）。expenseRatioPct だけは公表値の % をそのまま持つ
export const EtfSchema = z.object({
  code: z.string(),
  name: z.string(),
  market: EtfMarketSchema,
  category: EtfCategorySchema,
  price: z.number(),
  priceDate: z.string(),
  distributionYield: z.number().nullable(),
  return1y: z.number().nullable(),
  return3y: z.number().nullable(),
  return5y: z.number().nullable(),
  returnJpy1y: z.number().nullable(),
  returnJpy3y: z.number().nullable(),
  returnJpy5y: z.number().nullable(),
  totalReturn1y: addedReturn,
  totalReturn3y: addedReturn,
  totalReturn5y: addedReturn,
  totalReturnJpy1y: addedReturn,
  totalReturnJpy3y: addedReturn,
  totalReturnJpy5y: addedReturn,
  maxDrawdown: z.number().nullable(),
  volatility: z.number().nullable(),
  expenseRatioPct: z.number().nullable(),
  expenseRatioCheckedAt: z.string().nullable(),
  expenseRatioUrl: z.string().nullable(),
  // 今回の取得に失敗し、前回の値を残した
  stale: z.boolean().optional(),
});

export const EtfFileSchema = z.object({
  updatedAt: z.string(),
  etfs: z.array(EtfSchema),
});

export type EtfMarket = z.infer<typeof EtfMarketSchema>;
export type EtfCategory = z.infer<typeof EtfCategorySchema>;
export type Etf = z.infer<typeof EtfSchema>;
export type EtfFile = z.infer<typeof EtfFileSchema>;
