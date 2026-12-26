import type { EolItem } from '../../../../shared/schema/tech';
import { Card } from '../../../ui/Card';
import { EmptyState } from '../../../ui/EmptyState';
import { type EolTone, eolStatus, formatEolDate, groupEol } from '../logic/eol';
import { arrangeRelated, NO_STACK_MATCHER, type StackMatcher } from '../logic/stack';
import { RelatedBadge } from './RelatedBadge';

const CARD_TONE: Record<EolTone, string> = {
  unknown: 'border-border bg-surface-raised',
  expired: 'border-border bg-surface-raised',
  critical: 'border-danger/40 bg-danger-muted',
  warning: 'border-warning/40 bg-warning-muted',
  safe: 'border-success/30 bg-success-muted',
};

const BADGE_TONE: Record<EolTone, string> = {
  unknown: 'border-border text-fg-muted',
  expired: 'border-border text-fg-subtle',
  critical: 'border-danger/40 text-danger',
  warning: 'border-warning/40 text-warning',
  safe: 'border-success/40 text-success',
};

function EolList({ items, matcher }: { items: readonly EolItem[]; matcher: StackMatcher }) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-3">
      {items.map((item) => {
        const { tone, label } = eolStatus(item.daysLeft);
        return (
          <li key={`${item.product}-${item.cycle}`} className={`min-w-0 rounded-lg border px-3 py-3 ${CARD_TONE[tone]}`}>
            <div className="truncate text-sm font-semibold text-fg">{item.product}</div>
            <div className="mb-2 break-words text-xs text-fg-muted">
              {item.cycle}
              {item.latest && <span className="ml-1 text-fg-subtle">({item.latest})</span>}
            </div>
            <div className="mb-2 text-xs text-fg-subtle">EOL: {formatEolDate(item.eol)}</div>
            <div className="flex flex-wrap items-center gap-1">
              <span className={`rounded border px-2 py-0.5 text-xs font-medium ${BADGE_TONE[tone]}`}>{label}</span>
              {matcher.eol(item) && <RelatedBadge />}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

interface Props {
  items: readonly EolItem[];
  today?: Date;
  matcher?: StackMatcher;
  onlyRelated?: boolean;
}

export function EolPanel({ items, today = new Date(), matcher = NO_STACK_MATCHER, onlyRelated = false }: Props) {
  const groups = groupEol(items, today);
  const arrange = (list: readonly EolItem[]) => arrangeRelated(list, matcher.eol, onlyRelated);
  const upcoming = arrange(groups.upcoming);
  const ended = arrange(groups.ended);
  const later = arrange(groups.later);
  const noneRelated = onlyRelated && upcoming.length + ended.length + later.length === 0;
  return (
    <Card title="EOL / サポート期限">
      {items.length === 0 ? (
        <EmptyState title="EOL 情報がありません" />
      ) : noneRelated ? (
        <EmptyState title="使用技術に関係する項目はありません" />
      ) : (
        <div className="space-y-4">
          <section aria-label="180日以内に終了">
            <h3 className="mb-2 text-xs font-medium text-fg-muted">180日以内に終了</h3>
            {upcoming.length > 0 ? (
              <EolList items={upcoming} matcher={matcher} />
            ) : (
              <p className="text-sm text-fg-subtle">該当する版はありません</p>
            )}
          </section>
          {ended.length > 0 && (
            <section aria-label="直近180日に終了">
              <h3 className="mb-2 text-xs font-medium text-fg-muted">直近180日に終了</h3>
              <EolList items={ended} matcher={matcher} />
            </section>
          )}
          {later.length > 0 && (
            <details>
              <summary className="cursor-pointer text-sm text-fg-muted hover:text-fg">
                181日以降・期限未定（{later.length} 件）
              </summary>
              <div className="mt-3">
                <EolList items={later} matcher={matcher} />
              </div>
            </details>
          )}
        </div>
      )}
    </Card>
  );
}
