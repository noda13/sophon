import { useState } from 'react';
import { ImportanceSchema } from '../../../../shared/schema/tech';
import type { ListSearchRoute } from '../../../composables/useListSearch';
import { EmptyState } from '../../../ui/EmptyState';
import { ErrorBox } from '../../../ui/ErrorBox';
import { FreshnessBadge } from '../../../ui/FreshnessBadge';
import { Loading } from '../../../ui/Loading';
import { Pagination } from '../../../ui/Pagination';
import { Tabs } from '../../../ui/Tabs';
import { AdvisoryPanel } from '../components/AdvisoryPanel';
import { ArticleCard } from '../components/ArticleCard';
import { EolPanel } from '../components/EolPanel';
import { KevPanel } from '../components/KevPanel';
import { SearchBox } from '../components/SearchBox';
import { TechNav } from '../components/TechNav';
import { TechStackDialog } from '../components/TechStackDialog';
import { useAdvisories } from '../composables/useAdvisories';
import { useArticles } from '../composables/useArticles';
import { useEol } from '../composables/useEol';
import { useKev } from '../composables/useKev';
import { useTechFreshness } from '../composables/useTechFreshness';
import { useTechStack } from '../composables/useTechStack';
import { CATEGORY_TAB_ITEMS } from '../logic/categories';
import type { ArticlesSearch } from '../search';

export function ArticlesPage({ route }: { route: ListSearchRoute<ArticlesSearch> }) {
  const list = useArticles(route);
  const eol = useEol();
  const kev = useKev();
  const advisories = useAdvisories();
  const freshness = useTechFreshness();
  const { stack, matcher, save, clear } = useTechStack();
  const [stackOpen, setStackOpen] = useState(false);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <TechNav />
        {freshness && <FreshnessBadge {...freshness} />}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => setStackOpen(true)}
          className="rounded-md border border-border bg-surface-raised px-3 py-1.5 text-sm text-fg-muted hover:text-fg"
        >
          使用技術を設定
        </button>
        {matcher.registered && (
          <label className="flex items-center gap-2 text-sm text-fg">
            <input
              type="checkbox"
              checked={list.onlyRelated}
              onChange={(e) => list.setOnlyRelated(e.target.checked)}
              className="accent-accent"
            />
            関係ありだけ表示
          </label>
        )}
      </div>
      <TechStackDialog
        open={stackOpen}
        onOpenChange={setStackOpen}
        stack={stack}
        onSave={save}
        onClear={clear}
        productCandidates={eol.data?.map((item) => item.product)}
        packageCandidates={advisories.data?.flatMap((item) => item.packages)}
      />

      {kev.isPending ? <Loading /> : <KevPanel items={kev.data} matcher={matcher} onlyRelated={list.onlyRelated} />}

      {advisories.isPending ? (
        <Loading />
      ) : (
        <AdvisoryPanel items={advisories.data} matcher={matcher} onlyRelated={list.onlyRelated} />
      )}

      {eol.error ? (
        <ErrorBox message={eol.error.message} />
      ) : (
        eol.data && eol.data.length > 0 && <EolPanel items={eol.data} matcher={matcher} onlyRelated={list.onlyRelated} />
      )}

      <div className="space-y-3">
        <Tabs
          items={CATEGORY_TAB_ITEMS}
          value={list.category}
          onChange={list.setCategory}
          ariaLabel="カテゴリ"
        />
        <div className="flex flex-wrap items-center gap-2">
          <SearchBox value={list.q} onChange={list.setQuery} />
          <select
            aria-label="重要度"
            value={list.importance}
            onChange={(e) => list.setImportance(e.target.value)}
            className="rounded-md border border-border bg-surface-raised px-3 py-1.5 text-sm text-fg focus:border-accent focus:outline-none"
          >
            <option value="">重要度: すべて</option>
            {ImportanceSchema.options.map((importance) => (
              <option key={importance} value={importance}>
                重要度: {importance}
              </option>
            ))}
          </select>
        </div>
      </div>

      {list.error ? (
        <ErrorBox message={list.error.message} />
      ) : list.isPending ? (
        <Loading />
      ) : list.articles.length === 0 ? (
        <EmptyState
          title="記事がありません"
          description={list.isFiltered ? '条件に合う記事がありません。絞り込みを変えてください' : 'データ収集後に表示されます'}
        />
      ) : (
        <>
          <p className="text-xs text-fg-subtle">{list.totalCount} 件</p>
          <div className="space-y-3">
            {list.articles.map((article) => (
              <ArticleCard key={article.id} article={article} related={matcher.article(article)} />
            ))}
          </div>
          <Pagination
            page={list.page}
            pageSize={list.pageSize}
            totalCount={list.totalCount}
            onPageChange={list.setPage}
          />
        </>
      )}
    </div>
  );
}
