import type { IndicatorPoint } from '../../../../shared/schema/econ';

const WIDTH = 100;
const HEIGHT = 24;
const DAY_MS = 24 * 60 * 60 * 1000;

export function Sparkline({ points, label }: { points: readonly IndicatorPoint[]; label: string }) {
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last || points.length < 2) return null;

  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const span = Math.max(...values) - min;
  const start = Date.parse(first.date);
  const days = (Date.parse(last.date) - start) / DAY_MS;
  const path = points
    .map((p) => {
      const x = ((Date.parse(p.date) - start) / DAY_MS / (days || 1)) * WIDTH;
      // 上下 1 の余白は線の太さが欠けないようにするため
      const y = span === 0 ? HEIGHT / 2 : HEIGHT - 1 - ((p.value - min) / span) * (HEIGHT - 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg
      role="img"
      aria-label={`${label}の推移（${first.date}〜${last.date}）`}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      preserveAspectRatio="none"
      className="mt-2 h-6 w-full text-accent"
    >
      <polyline points={path} fill="none" stroke="currentColor" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
