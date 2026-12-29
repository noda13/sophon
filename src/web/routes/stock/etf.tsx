import { useQuery } from '@tanstack/react-query';
import { createFileRoute, redirect } from '@tanstack/react-router';
import { ETF_CATEGORIES, ETF_MARKETS } from '../../../shared/schema/etf';
import { useListSearch } from '../../composables/useListSearch';
import { CATEGORY_LABELS, EtfTable, MARKET_LABELS } from '../../features/stock/components/EtfTable';
import { StockError } from '../../features/stock/components/StockError';
import { StockNav } from '../../features/stock/components/StockNav';
import { etfSearchSchema } from '../../features/stock/composables/etfSearch';
import { stockQueryOptions } from '../../features/stock/composables/stockQueries';
import { showsMarketData } from '../../features/stock/logic/visibility';
import { formatDateTime } from '../../features/stock/logic/formatters';
import { t } from '../../features/stock/logic/i18n';
import { Disclaimer } from '../../ui/Disclaimer';
import { EmptyState } from '../../ui/EmptyState';
import { Loading } from '../../ui/Loading';
import { Select } from '../../ui/Select';

export const Route = createFileRoute('/stock/etf')({
  validateSearch: etfSearchSchema,
  beforeLoad: () => {
    if (!showsMarketData()) throw redirect({ to: '/', replace: true });
  },
  component: EtfPage,
});

const ALL = 'all';
const MARKET_OPTIONS = [{ value: ALL, label: 'すべて' }, ...ETF_MARKETS.map((v) => ({ value: v, label: MARKET_LABELS[v] }))];
const CATEGORY_OPTIONS = [
  { value: ALL, label: 'すべて' },
  ...ETF_CATEGORIES.map((v) => ({ value: v, label: CATEGORY_LABELS[v] })),
];

function EtfPage() {
  return (
    <div className="space-y-4">
      <StockNav current="/stock/etf" />
      <Disclaimer />
      <EtfList />
    </div>
  );
}

function EtfList() {
  const { search, setSearch } = useListSearch(Route, etfSearchSchema);
  const query = useQuery(stockQueryOptions.etfs());

  if (query.isPending) return <Loading />;
  if (query.error) {
    // collector が初回に書くまでは 404 になる
    if (query.error.message.includes('HTTP 404')) return <EmptyState title="ETF のデータはまだありません" />;
    return <StockError title={t('fetchError')} error={query.error} />;
  }

  const { etfs, updatedAt } = query.data;
  const shown = etfs.filter(
    (e) => (!search.market || e.market === search.market) && (!search.category || e.category === search.category),
  );
  const priceDate = etfs.map((e) => e.priceDate).sort().at(-1);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">ETF 比較</h1>
        <p className="mt-1 text-sm text-fg-muted">
          騰落率は円換算で、分配金込み、税引き前です（分配金を権利落ち日の終値で再投資して計算）。米国 ETF
          の下段はドル建てで、円換算との差は為替の動きです。分配利回りは直近 12 か月の分配金合計 ÷ 現在値（税引き前）です。
        </p>
        <p className="mt-1 text-sm text-fg-muted">
          最大下落率と値動きは分配金を含まない現地通貨の価格で、直近 5 年を計算しています。期間が足りないものは「—」です。
        </p>
        {priceDate && <p className="mt-1 text-xs text-fg-muted">株価基準日 {priceDate}</p>}
      </div>
      <div className="flex flex-wrap gap-3">
        <Select
          label="市場"
          options={MARKET_OPTIONS}
          value={search.market ?? ALL}
          onChange={(v) => setSearch({ market: ETF_MARKETS.find((m) => m === v) })}
        />
        <Select
          label="分類"
          options={CATEGORY_OPTIONS}
          value={search.category ?? ALL}
          onChange={(v) => setSearch({ category: ETF_CATEGORIES.find((c) => c === v) })}
        />
      </div>
      <p className="text-xs text-fg-muted" aria-live="polite">
        {shown.length} / {etfs.length} 件
      </p>
      <EtfTable etfs={shown} search={search} setSearch={setSearch} />
      <p className="text-xs text-fg-subtle">
        {t('dataFetchedAt')}: {formatDateTime(updatedAt)}
      </p>
    </div>
  );
}
