import type { KevItem } from '../../../../shared/schema/tech';
import { Card } from '../../../ui/Card';
import { EmptyState } from '../../../ui/EmptyState';
import { safeHref } from '../../../ui/safeHref';
import { arrangeRelated, NO_STACK_MATCHER, type StackMatcher } from '../logic/stack';
import { RelatedBadge } from './RelatedBadge';

export const KEV_INITIAL_COUNT = 5;

function KevList({ items, matcher }: { items: readonly KevItem[]; matcher: StackMatcher }) {
  return (
    <ul className="divide-y divide-border">
      {items.map((item) => {
        const href = safeHref(`https://nvd.nist.gov/vuln/detail/${encodeURIComponent(item.cve)}`);
        return (
          <li key={item.cve} className="space-y-1 break-words py-2.5 first:pt-0">
            <div className="flex flex-wrap items-center gap-2">
              {href === null ? (
                <span className="text-sm font-semibold text-fg">{item.cve}</span>
              ) : (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-semibold text-fg transition-colors hover:text-accent"
                >
                  {item.cve}
                </a>
              )}
              <span className="text-xs text-fg-muted">
                {item.vendor} {item.product}
              </span>
              {matcher.kev(item) && <RelatedBadge />}
              {item.ransomware && (
                <span className="rounded border border-danger/40 bg-danger-muted px-1.5 py-0.5 text-xs font-medium text-danger">
                  ランサムウェア悪用
                </span>
              )}
            </div>
            <p className="text-xs leading-relaxed text-fg-muted">{item.name}</p>
            <p className="text-xs text-fg-subtle">
              追加 {item.dateAdded} / 対応期限 {item.dueDate}
            </p>
            {item.requiredAction && (
              <details>
                <summary className="cursor-pointer text-xs text-fg-muted hover:text-fg">対処</summary>
                <p className="text-xs leading-relaxed text-fg-muted">{item.requiredAction}</p>
              </details>
            )}
          </li>
        );
      })}
    </ul>
  );
}

interface Props {
  items: readonly KevItem[] | undefined;
  matcher?: StackMatcher;
  onlyRelated?: boolean;
}

export function KevPanel({ items, matcher = NO_STACK_MATCHER, onlyRelated = false }: Props) {
  const byDate = [...(items ?? [])].sort((a, b) => b.dateAdded.localeCompare(a.dateAdded) || b.cve.localeCompare(a.cve));
  const sorted = arrangeRelated(byDate, matcher.kev, onlyRelated);
  const rest = sorted.slice(KEV_INITIAL_COUNT);
  return (
    <Card title="悪用確認済み脆弱性（KEV）">
      {items === undefined ? (
        <EmptyState title="KEV の情報を取得できません" description="次回の収集後に表示される場合があります" />
      ) : items.length === 0 ? (
        <EmptyState title="直近30日に追加された脆弱性はありません" />
      ) : sorted.length === 0 ? (
        <EmptyState title="使用技術に関係する項目はありません" />
      ) : (
        <>
          <KevList items={sorted.slice(0, KEV_INITIAL_COUNT)} matcher={matcher} />
          {rest.length > 0 && (
            <details className="mt-2">
              <summary className="cursor-pointer text-sm text-fg-muted hover:text-fg">他 {rest.length} 件</summary>
              <div className="mt-3">
                <KevList items={rest} matcher={matcher} />
              </div>
            </details>
          )}
        </>
      )}
    </Card>
  );
}
