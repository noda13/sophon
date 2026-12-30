import { useCallback, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { RankingRow, StrategyId } from '../../../../shared/schema/stock';
import { type ListSearchRoute, useListSearch } from '../../../composables/useListSearch';
import { useDataTable } from '../../../composables/useDataTable';
import { SourceHttpError } from '../../../composables/useSourceQuery';
import { type RankingFilter, filterRanking, hasActiveFilter, okuToYen, sectorOptions } from '../logic/filters';
import { type RankingTableRow, rankingColumns, rankingColumnsWithLatest } from './rankingColumns';
import { stockQueryOptions } from './stockQueries';
import {
  DEFAULT_STRATEGY,
  RANKING_PAGE_SIZE,
  type RankingSearch,
  rankingSearchSchema,
} from './rankingSearch';

const NO_ROWS: readonly RankingRow[] = [];

export type LatestStatus = { stale: true } | { stale: false; quotedFrom: string | null; quotedTo: string | null; count: number };

export function useRanking(route: ListSearchRoute<RankingSearch>) {
  const { search, setSearch, resetSearch } = useListSearch(route, rankingSearchSchema);
  const strategy: StrategyId = search.strategy ?? DEFAULT_STRATEGY;

  const strategiesQuery = useQuery(stockQueryOptions.strategies());
  const rankingQuery = useQuery(stockQueryOptions.ranking(strategy));

  const latestQuery = useQuery(stockQueryOptions.latest());

  const strategies = useMemo(() => strategiesQuery.data?.filter((s) => s.active) ?? [], [strategiesQuery.data]);
  const strategyMeta = strategiesQuery.data?.find((s) => s.id === strategy);

  const allRows = rankingQuery.data ?? NO_ROWS;
  const sectors = useMemo(() => sectorOptions(allRows), [allRows]);

  const filter = useMemo<RankingFilter>(
    () => ({
      minMarketCap: okuToYen(search.minCap),
      maxMarketCap: okuToYen(search.maxCap),
      excludeSectors: search.exclude,
    }),
    [search.minCap, search.maxCap, search.exclude],
  );
  const priceDate = allRows[0]?.priceDate ?? null;
  const latestFile = latestQuery.data;
  // 別の株価日を元にした騰落率やスコアは、表のランキングと比べられない
  const quotes = latestFile && priceDate && latestFile.priceDate === priceDate ? latestFile.quotes : null;
  const latest = useMemo<LatestStatus | null>(() => {
    if (!latestFile || !priceDate) return null;
    if (!quotes) return { stale: true };
    const values = Object.values(quotes);
    const dates = values.flatMap((q) => q.quotedOn ?? []).sort();
    return { stale: false, quotedFrom: dates[0] ?? null, quotedTo: dates.at(-1) ?? null, count: values.length };
  }, [latestFile, priceDate, quotes]);
  const rows = useMemo<RankingTableRow[]>(
    () =>
      filterRanking(allRows, filter).map((row) => {
        const quote = quotes?.[row.code] ?? null;
        return { ...row, quote, latestScore: quote?.scores?.[strategy] ?? null };
      }),
    [allRows, filter, quotes, strategy],
  );

  const columns = quotes ? rankingColumnsWithLatest : rankingColumns;
  // 最新株価の列は latest.json が使えるときだけある。無い列の並べ替えを渡すと table が警告する
  const sortable = columns.some((c) => (c.id ?? ('accessorKey' in c ? c.accessorKey : undefined)) === search.sort);
  const table = useDataTable(rows, columns, {
    search: sortable ? search : { ...search, sort: undefined, desc: undefined },
    setSearch,
    defaultPageSize: RANKING_PAGE_SIZE,
  });

  const setStrategy = useCallback(
    (id: StrategyId) => setSearch({ strategy: id === DEFAULT_STRATEGY ? undefined : id, page: undefined }),
    [setSearch],
  );
  const setMinCap = useCallback(
    (oku: number | undefined) => setSearch({ minCap: oku, page: undefined }),
    [setSearch],
  );
  const setMaxCap = useCallback(
    (oku: number | undefined) => setSearch({ maxCap: oku, page: undefined }),
    [setSearch],
  );
  const setExcludeSectors = useCallback(
    (sectorNames: string[]) => setSearch({ exclude: sectorNames.length > 0 ? sectorNames : undefined, page: undefined }),
    [setSearch],
  );
  const setQuery = useCallback(
    (q: string) => table.setGlobalFilter(q),
    [table],
  );
  const setPage = useCallback((page: number) => table.setPageIndex(page - 1), [table]);

  // 絞り込み条件だけを外す。戦略、並べ替え、検索語は残す
  const resetFilters = useCallback(
    () => setSearch({ minCap: undefined, maxCap: undefined, exclude: undefined, page: undefined }),
    [setSearch],
  );

  return {
    strategy,
    strategies,
    strategyMeta,
    setStrategy,
    isPending: rankingQuery.isPending,
    error: rankingQuery.error,
    snapshotAt: allRows[0]?.snapshotAt ?? null,
    priceDate,
    latest,
    // latest.json は取り込むまで無いので、404 は失敗に数えない
    latestFailed:
      latestQuery.error !== null &&
      !(latestQuery.error instanceof SourceHttpError && latestQuery.error.status === 404),
    sectors,
    minCap: search.minCap,
    maxCap: search.maxCap,
    excludeSectors: search.exclude ?? [],
    query: search.q ?? '',
    setMinCap,
    setMaxCap,
    setExcludeSectors,
    setQuery,
    hasFilter: hasActiveFilter(filter),
    resetFilters,
    resetSearch,
    table,
    sourceCount: allRows.length,
    matchedCount: table.getPrePaginatedRowModel().rows.length,
    page: search.page ?? 1,
    pageSize: search.pageSize ?? RANKING_PAGE_SIZE,
    setPage,
  };
}
