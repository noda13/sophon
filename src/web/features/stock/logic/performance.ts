import type { PerformanceFile, PerformancePoint } from '../../../../shared/schema/stock';

export const BENCHMARK_KEY = 'benchmark';

export type PerformanceRow = Record<string, number | string | undefined> & { date: string };

// 戦略ごとに価格日が揃わないことがあるため、日付の和集合に並べて欠けた値は undefined にする
export function mergePerformanceRows(file: PerformanceFile): PerformanceRow[] {
  const byDate = new Map<string, PerformanceRow>();
  const put = (key: string, points: readonly PerformancePoint[]) => {
    for (const { date, index } of points) {
      const row: PerformanceRow = byDate.get(date) ?? { date };
      row[key] = index;
      byDate.set(date, row);
    }
  };
  for (const [id, points] of Object.entries(file.strategies)) put(id, points);
  put(BENCHMARK_KEY, file.benchmark);
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function latestReturnPct(points: readonly PerformancePoint[]): number | null {
  const last = points.reduce<PerformancePoint | null>((acc, p) => (acc === null || p.date > acc.date ? p : acc), null);
  return last === null ? null : last.index - 100;
}

export function hasEnoughHistory(file: PerformanceFile): boolean {
  return Object.values(file.strategies).some((points) => points.length >= 2) || file.benchmark.length >= 2;
}

export function formatReturnPct(pct: number | null): string {
  if (pct === null) return '—';
  return `${pct > 0 ? '+' : ''}${pct.toFixed(2)}%`;
}
