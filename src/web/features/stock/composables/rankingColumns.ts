import { createColumnHelper } from '@tanstack/react-table';
import type { LatestQuote, RankingRow, StrategyScore } from '../../../../shared/schema/stock';
import type { DataTableFeatures } from '../../../composables/useDataTable';
import { t } from '../logic/i18n';

export type RankingTableRow = RankingRow & {
  quote: LatestQuote | null;
  latestScore: StrategyScore | null;
};

const helper = createColumnHelper<DataTableFeatures, RankingTableRow>();

// null は undefined にして、並べ替えで昇降どちらでも末尾に寄せる
const orUndefined = (n: number | null): number | undefined => n ?? undefined;

export const rankingColumns = helper.columns([
  helper.accessor('rank', { header: t('colRank'), enableGlobalFilter: false }),
  helper.accessor('code', { header: t('colCode') }),
  helper.accessor('name', { header: t('colName') }),
  helper.accessor((r) => r.sector33Name ?? undefined, { id: 'sector', header: t('colSector') }),
  helper.accessor('marketCap', { header: t('colMarketCap'), enableGlobalFilter: false }),
  helper.accessor((r) => orUndefined(r.netCash), { id: 'netCash', header: t('colNetCash'), enableGlobalFilter: false }),
  helper.accessor((r) => orUndefined(r.netCashRatio), { id: 'ncr', header: t('colNcr'), enableGlobalFilter: false }),
  helper.accessor((r) => orUndefined(r.cashNeutralPer), { id: 'cnper', header: t('colCnper'), enableGlobalFilter: false }),
  helper.accessor((r) => orUndefined(r.per), { id: 'per', header: t('colPer'), enableGlobalFilter: false }),
  helper.accessor((r) => orUndefined(r.pbr), { id: 'pbr', header: t('colPbr'), enableGlobalFilter: false }),
  helper.accessor((r) => r.strategyScore.score, { id: 'score', header: t('colScore'), enableGlobalFilter: false }),
]);

const latestColumn = (
  id: string,
  header: string,
  value: (row: RankingTableRow) => number | null | undefined,
) =>
  helper.accessor((r) => value(r) ?? undefined, {
    id,
    header,
    enableGlobalFilter: false,
    // 既定の扱いでは降順のときに値の無い行が先頭に来る
    sortUndefined: 'last',
  });

export const rankingColumnsWithLatest = helper.columns([
  ...rankingColumns,
  latestColumn('latestPrice', t('colLatestPrice'), (r) => r.quote?.price),
  latestColumn('change', t('colChange'), (r) => r.quote?.change),
  latestColumn('latestPer', t('colLatestPer'), (r) => r.quote?.per),
  latestColumn('latestPbr', t('colLatestPbr'), (r) => r.quote?.pbr),
  latestColumn('dividendYield', t('colDividendYield'), (r) => r.quote?.dividendYield),
  latestColumn('latestScore', t('colLatestScore'), (r) => r.latestScore?.score),
]);

export type RankingColumnId =
  | 'rank'
  | 'code'
  | 'name'
  | 'sector'
  | 'marketCap'
  | 'netCash'
  | 'ncr'
  | 'cnper'
  | 'per'
  | 'pbr'
  | 'score'
  | 'latestPrice'
  | 'change'
  | 'latestPer'
  | 'latestPbr'
  | 'dividendYield'
  | 'latestScore';
