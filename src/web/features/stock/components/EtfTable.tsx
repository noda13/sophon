import { createColumnHelper } from '@tanstack/react-table';
import type { ReactNode } from 'react';
import type { Etf, EtfCategory, EtfMarket } from '../../../../shared/schema/etf';
import { type DataTableFeatures, useDataTable } from '../../../composables/useDataTable';
import { DataTable } from '../../../ui/DataTable';
import { safeHref } from '../../../ui/safeHref';
import type { EtfSearch } from '../composables/etfSearch';
import { EMPTY_VALUE } from '../logic/formatters';

export const MARKET_LABELS: Record<EtfMarket, string> = { JP: '国内', US: '米国' };
export const CATEGORY_LABELS: Record<EtfCategory, string> = {
  index: '指数',
  dividend: '分配金',
  reit: 'REIT',
  bond: '債券',
  gold: '金',
};

const percent = (value: number | null, digits = 1) =>
  value === null ? EMPTY_VALUE : `${(value * 100).toFixed(digits)}%`;
const signed = (value: number | null) => (value !== null && value > 0 ? `+${percent(value)}` : percent(value));

function ExpenseRatio({ etf }: { etf: Etf }) {
  if (etf.expenseRatioPct === null) return EMPTY_VALUE;
  const text = `${etf.expenseRatioPct}%`;
  const href = etf.expenseRatioUrl ? safeHref(etf.expenseRatioUrl) : undefined;
  if (!href) return text;
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      title={`${etf.expenseRatioCheckedAt ?? ''} 確認`}
      className="text-accent hover:underline"
    >
      {text}
    </a>
  );
}

interface NumberColumn {
  id: string;
  label: string;
  value: (e: Etf) => number | null;
  cell: (e: Etf) => ReactNode;
}

const DEFAULT_SORT = 'jpy5';

const totalReturnColumn = (
  id: string,
  label: string,
  total: (e: Etf) => number | null,
  usd: (e: Etf) => number | null,
): NumberColumn => ({
  id,
  label,
  value: total,
  cell: (e) => (
    <>
      {signed(total(e))}
      {e.market === 'US' && <span className="block text-xs text-fg-muted">ドル {signed(usd(e))}</span>}
    </>
  ),
});

const NUMBERS: NumberColumn[] = [
  { id: 'yield', label: '分配利回り', value: (e) => e.distributionYield, cell: (e) => percent(e.distributionYield, 2) },
  totalReturnColumn('jpy1', '1年(円)', (e) => e.totalReturnJpy1y, (e) => e.totalReturn1y),
  totalReturnColumn('jpy3', '3年(円)', (e) => e.totalReturnJpy3y, (e) => e.totalReturn3y),
  totalReturnColumn('jpy5', '5年(円)', (e) => e.totalReturnJpy5y, (e) => e.totalReturn5y),
  { id: 'drawdown', label: '最大下落率', value: (e) => e.maxDrawdown, cell: (e) => percent(e.maxDrawdown) },
  { id: 'volatility', label: '値動き(年率)', value: (e) => e.volatility, cell: (e) => percent(e.volatility) },
  { id: 'fee', label: '信託報酬', value: (e) => e.expenseRatioPct, cell: (e) => <ExpenseRatio etf={e} /> },
];

const column = createColumnHelper<DataTableFeatures, Etf>();

const columns = column.columns([
  column.accessor('name', { id: 'name', header: '銘柄', sortFn: 'text' }),
  ...NUMBERS.map((n) =>
    // null は undefined にして、昇順でも降順でも末尾に置く
    column.accessor((e) => n.value(e) ?? undefined, {
      id: n.id,
      header: n.label,
      sortFn: 'basic',
      sortUndefined: 'last',
    }),
  ),
]);

const CELLS = new Map(NUMBERS.map((n) => [n.id, n.cell]));

function NameCell({ etf }: { etf: Etf }) {
  return (
    <div className="min-w-40">
      <div className="font-medium">{etf.name}</div>
      <div className="text-xs text-fg-muted">
        <span className="font-mono">{etf.code}</span> · {MARKET_LABELS[etf.market]} · {CATEGORY_LABELS[etf.category]}
        {etf.stale && ' · 前回の値'}
      </div>
    </div>
  );
}

interface EtfTableProps {
  etfs: readonly Etf[];
  search: EtfSearch;
  setSearch: (partial: Partial<EtfSearch>) => void;
}

export function EtfTable({ etfs, search, setSearch }: EtfTableProps) {
  // 対象は数十本なので 1 ページに収める
  // 廃止した列を指す古い URL も既定の並びにする
  const known = search.sort === 'name' || CELLS.has(search.sort ?? '');
  const table = useDataTable(etfs, columns, {
    search: known ? search : { ...search, sort: DEFAULT_SORT, desc: true },
    setSearch,
    defaultPageSize: 100,
  });

  const headers = table.getHeaderGroups().flatMap((group) =>
    group.headers.map((header) => {
      const col = header.column;
      const sorted = col.getIsSorted();
      return {
        id: col.id,
        label: String(col.columnDef.header ?? col.id),
        align: col.id === 'name' ? ('left' as const) : ('right' as const),
        sortDirection: sorted,
        onSort: () => col.toggleSorting(sorted ? sorted === 'asc' : col.id !== 'name'),
      };
    }),
  );
  const rows = table.getRowModel().rows.map((row) => ({
    id: row.original.code,
    cells: row.getAllCells().map((cell) => {
      const render = CELLS.get(cell.column.id);
      return render ? (
        <span className="font-mono whitespace-nowrap">{render(row.original)}</span>
      ) : (
        <NameCell etf={row.original} />
      );
    }),
  }));

  return <DataTable headers={headers} rows={rows} caption="ETF 一覧" emptyMessage="条件に合う ETF がありません" />;
}
