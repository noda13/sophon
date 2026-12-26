import { Card } from '../../../ui/Card';
import { EMPTY_VALUE, scoreBarPercent, scoreLevel } from '../logic/formatters';
import { t } from '../logic/i18n';
import type { LabeledScore } from '../logic/scores';
import { LEVEL_BAR } from './tones';

export function StrategyScoreCard({ item }: { item: LabeledScore }) {
  const { score, reason } = item.score;
  return (
    <Card>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="font-semibold">{item.label}</h3>
        <span className="font-mono text-2xl font-bold">{score}</span>
      </div>
      <div
        role="meter"
        aria-label={item.label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={scoreBarPercent(score)}
        className="mb-3 h-3 w-full rounded-full bg-surface-overlay"
      >
        <div
          className={`h-3 rounded-full ${LEVEL_BAR[scoreLevel(score)]}`}
          style={{ width: `${scoreBarPercent(score)}%` }}
        />
      </div>
      <p className="text-xs text-fg-muted">{reason}</p>
      {item.components.length > 0 && (
        <dl aria-label={`${item.label}${t('scoreBreakdown')}`} className="mt-3 space-y-1 border-t border-surface-overlay pt-2">
          {item.components.map((c) => (
            <div key={c.id} className="flex justify-between gap-2 text-xs">
              <dt className="text-fg-muted">{c.label}</dt>
              <dd className="font-mono">{c.value ?? EMPTY_VALUE}</dd>
            </div>
          ))}
        </dl>
      )}
    </Card>
  );
}
