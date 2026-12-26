import { useCallback, useMemo } from 'react';
import { ArticlesFileSchema, ImportanceSchema } from '../../../../shared/schema/tech';
import { type ListSearchRoute, useListSearch } from '../../../composables/useListSearch';
import { useSourceQuery } from '../../../composables/useSourceQuery';
import { filterArticles, paginate } from '../logic/articles';
import { ALL_CATEGORIES, type CategoryFilter, DEFAULT_CATEGORY, isCategoryFilter } from '../logic/categories';
import { type ArticlesSearch, articlesSearchSchema } from '../search';

export const ARTICLES_PAGE_SIZE = 20;

export function useArticles(route: ListSearchRoute<ArticlesSearch>) {
  const { search, setSearch, resetSearch } = useListSearch(route, articlesSearchSchema);
  const query = useSourceQuery('tech', 'articles.json', ArticlesFileSchema);

  const category: CategoryFilter = search.category ?? DEFAULT_CATEGORY;
  const filtered = useMemo(
    () =>
      filterArticles(query.data ?? [], {
        category: category === ALL_CATEGORIES ? undefined : category,
        importance: search.importance,
        q: search.q,
      }),
    [query.data, category, search.importance, search.q],
  );
  const page = useMemo(() => paginate(filtered, search.page ?? 1, ARTICLES_PAGE_SIZE), [filtered, search.page]);

  // 絞り込みを変えたら 1 ページ目に戻す
  const setCategory = useCallback(
    (value: string) => {
      const next = isCategoryFilter(value) && value !== DEFAULT_CATEGORY ? value : undefined;
      setSearch({ category: next, page: undefined });
    },
    [setSearch],
  );
  const setImportance = useCallback(
    (value: string) =>
      setSearch({ importance: ImportanceSchema.safeParse(value).data, page: undefined }),
    [setSearch],
  );
  const setQuery = useCallback(
    (q: string) => setSearch({ q: q === '' ? undefined : q, page: undefined }),
    [setSearch],
  );
  const setPage = useCallback((next: number) => setSearch({ page: next === 1 ? undefined : next }), [setSearch]);

  return {
    category,
    importance: search.importance ?? '',
    q: search.q ?? '',
    articles: page.items,
    page: page.page,
    pageSize: ARTICLES_PAGE_SIZE,
    totalCount: page.totalCount,
    // 既定の security でも絞り込んでいるので、記事があるのに 0 件なら絞り込みが原因
    isFiltered:
      search.importance !== undefined ||
      (search.q ?? '') !== '' ||
      (category !== ALL_CATEGORIES && filterArticles(query.data ?? [], {}).length > 0),
    isPending: query.isPending,
    error: query.error,
    setCategory,
    setImportance,
    setQuery,
    setPage,
    resetFilters: resetSearch,
  };
}
