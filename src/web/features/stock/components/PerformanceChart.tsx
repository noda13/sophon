import { Legend, Line, LineChart, ReferenceLine, ResponsiveContainer } from 'recharts';
import type { PerformanceFile, StrategyMeta } from '../../../../shared/schema/stock';
import { Card } from '../../../ui/Card';
import { EmptyState } from '../../../ui/EmptyState';
import { ChartGrid, ChartTooltip, ChartXAxis, ChartYAxis, chartColors, chartMargin } from '../../../ui/chart';
import { t } from '../logic/i18n';
import {
  BENCHMARK_KEY,
  formatReturnPct,
  hasEnoughHistory,
  latestReturnPct,
  mergePerformanceRows,
} from '../logic/performance';

// 暗い背景で互いに区別でき、ベンチマークの灰色と混同しない色にする
const STRATEGY_COLORS = ['#60a5fa', '#34d399', '#fbbf24', '#f472b6', '#a78bfa', '#fb923c'] as const;
const BENCHMARK_COLOR = '#9ca3af';

interface Props {
  performance: PerformanceFile;
  strategies: readonly StrategyMeta[];
}

interface Series {
  key: string;
  name: string;
  color: string;
  latest: number | null;
}

function buildSeries(performance: PerformanceFile, strategies: readonly StrategyMeta[]): Series[] {
  const known: string[] = strategies.map((s) => s.id);
  const ids = Object.keys(performance.strategies).filter((id) => (performance.strategies[id]?.length ?? 0) > 0);
  const ordered = [...known.filter((id) => ids.includes(id)), ...ids.filter((id) => !known.includes(id))];

  const series: Series[] = ordered.map((id, i) => ({
    key: id,
    name: strategies.find((s) => s.id === id)?.displayName ?? id,
    color: STRATEGY_COLORS[i % STRATEGY_COLORS.length] ?? BENCHMARK_COLOR,
    latest: latestReturnPct(performance.strategies[id] ?? []),
  }));
  if (performance.benchmark.length > 0) {
    series.push({
      key: BENCHMARK_KEY,
      name: t('performanceBenchmark'),
      color: BENCHMARK_COLOR,
      latest: latestReturnPct(performance.benchmark),
    });
  }
  return series;
}

export function PerformanceChart({ performance, strategies }: Props) {
  if (!hasEnoughHistory(performance)) {
    return (
      <Card title={t('performanceTitle')}>
        <EmptyState title={t('performanceAccumulating')} />
      </Card>
    );
  }

  const series = buildSeries(performance, strategies);
  const rows = mergePerformanceRows(performance);

  return (
    <Card title={t('performanceTitle')}>
      <ResponsiveContainer width="100%" height={300}>
        <LineChart data={rows} margin={chartMargin}>
          <ChartGrid />
          <ChartXAxis dataKey="date" />
          <ChartYAxis domain={['auto', 'auto']} />
          <ChartTooltip />
          <Legend wrapperStyle={{ fontSize: '12px' }} />
          <ReferenceLine y={100} stroke={chartColors.axis} strokeDasharray="3 3" strokeOpacity={0.6} />
          {series.map((s) => (
            <Line
              key={s.key}
              type="monotone"
              dataKey={s.key}
              name={s.name}
              stroke={s.color}
              strokeWidth={s.key === BENCHMARK_KEY ? 1.5 : 2}
              strokeDasharray={s.key === BENCHMARK_KEY ? '5 4' : undefined}
              dot={{ r: 2 }}
              connectNulls
            />
          ))}
        </LineChart>
      </ResponsiveContainer>

      <div className="mt-3 space-y-2">
        <p className="text-xs font-medium text-fg-muted">{t('performanceLatest')}</p>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg">
          {series.map((s) => (
            <li key={s.key} className="flex items-center gap-1">
              <span aria-hidden className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
              <span>{s.name}</span>
              <span className="tabular-nums text-fg-muted">{formatReturnPct(s.latest)}</span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-fg-subtle">{t('performanceNote')}</p>
      </div>
    </Card>
  );
}
