const ja = {
  rankingTitle: 'ランキング',
  rankingSubtitle: '（スコア降順）',
  noData: 'データがありません',
  noMatch: '条件に合う銘柄がありません',
  fetchError: 'データ取得エラー',
  unknownError: '不明なエラー',
  dataFetchedAt: 'データ取得',
  updatedAt: '更新',
  priceBaseDate: '株価基準日',
  backToRanking: '← ランキングに戻る',

  colRank: '順位',
  colCode: 'コード',
  colName: '銘柄名',
  colSector: '業種',
  colMarketCap: '時価総額',
  colNetCash: 'NetCash',
  colNcr: 'NCR',
  colCnper: 'CNPER',
  colPer: 'PER',
  colPbr: 'PBR',
  colScore: 'スコア',
  colLatestPrice: '最新株価',
  colChange: '騰落率',
  colLatestPer: '最新PER',
  colLatestPbr: '最新PBR',
  colDividendYield: '配当利回り',
  colLatestScore: '最新スコア',
  suspectedSplit: '分割の疑い',
  latestPriceDate: 'RSS 株価',
  latestDateUnknown: '日付不明',
  latestScoreScope:
    '最新の株価とスコアは、各ランキングの上位 20 銘柄を合わせた範囲だけです。圏外の銘柄は、最新の株価なら上位に入る場合でも拾えません。',
  latestFailed: 'RSS の株価を読み込めませんでした。pnpm quotes import を実行し直してください。',
  latestStale:
    'RSS の株価は別の株価基準日を元にしています。RSS の株価を取り直してください（pnpm quotes export を実行し、値を取得して保存したあと pnpm quotes import）。',

  strategyLabel: '視点',
  searchLabel: 'コード・銘柄名・業種で検索',
  minMarketCapLabel: '時価総額の下限（億円）',
  maxMarketCapLabel: '時価総額の上限（億円）',
  capInvalid: '0 以上の数値を入力してください',
  capReversed: '下限が上限を超えています',
  excludeSectorsLabel: '除外する業種',
  excludeSectorsNone: '除外なし',
  resetFilters: '絞り込みを解除',
  resultCount: '件',

  stockFetchFailed: '銘柄データの取得に失敗しました',
  financialChart: '財務推移（単位：億円）',
  externalLinks: '外部リンク',
  investmentScores: '投資視点スコア',
  noFinancialData: '財務データがありません',

  metricMarketCap: '時価総額',
  metricNetCash: 'ネットキャッシュ',
  metricNcr: 'NCR',
  metricCnper: 'CNPER',
  metricPer: 'PER',
  metricPbr: 'PBR',
  metricClose: '終値',
  metricEquityRatio: '自己資本比率',
  metricOperatingMargin: '営業利益率',
  metricSalesGrowth: '増収率（前年同期比）',
  netCashNote: 'ネットキャッシュは、流動資産が取れない場合、現金同等物から負債を引いた保守的な代替値です。',
  scoreBreakdown: 'の内訳',

  chartNetSales: '売上',
  chartProfit: '利益',
  chartCash: '現預金',
  chartEquity: '純資産',

  performanceTitle: '戦略の成績推移',
  performanceAccumulating: '成績データを蓄積中です（日次で更新されます）',
  performanceBenchmark: '全銘柄平均',
  performanceLatest: '最新の騰落率',
  performanceNote:
    '指数は最初の収集日を 100 として数えます。各戦略は上位 20 銘柄を等ウェイトで保有し、価格日ごとに入れ替えた場合の指数です。過去の成績は将来の成果を保証しません。',
} as const;

export type MessageKey = keyof typeof ja;

export function t(key: MessageKey): string {
  return ja[key];
}
