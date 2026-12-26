import { ADVISORY_RECENT_DAYS, type Advisory } from '../../../../shared/schema/tech';
import { Card } from '../../../ui/Card';
import { EmptyState } from '../../../ui/EmptyState';
import { safeHref } from '../../../ui/safeHref';
import { arrangeRelated, NO_STACK_MATCHER, type StackMatcher } from '../logic/stack';
import { RelatedBadge } from './RelatedBadge';

export const ADVISORY_INITIAL_COUNT = 5;
export const PACKAGE_INITIAL_COUNT = 3;

const SEVERITY_RANK = { critical: 0, high: 1 } as const;

function compareAdvisories(a: Advisory, b: Advisory): number {
  return (
    Number(b.kev) - Number(a.kev) ||
    SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
    (b.epss ?? -1) - (a.epss ?? -1)
  );
}

function PackageList({ packages, matcher }: { packages: Advisory['packages']; matcher: StackMatcher }) {
  return (
    <ul className="space-y-0.5">
      {packages.map((p, i) => (
        <li key={i} className="break-all text-xs text-fg-muted">
          <span className="font-medium text-fg">{p.name}</span>（{p.ecosystem}）{matcher.pkg(p) && <RelatedBadge />} {p.range} →{' '}
          {p.patched === undefined ? <span className="font-medium text-danger">修正版なし</span> : p.patched}
        </li>
      ))}
    </ul>
  );
}

function AdvisoryList({ items, matcher }: { items: readonly Advisory[]; matcher: StackMatcher }) {
  return (
    <ul className="divide-y divide-border">
      {items.map((item) => {
        const href = safeHref(item.url);
        const id = item.cve ?? item.ghsaId;
        // 該当パッケージが折りたたみに隠れないよう先頭へ寄せる
        const packages = arrangeRelated(item.packages, matcher.pkg);
        const rest = packages.slice(PACKAGE_INITIAL_COUNT);
        return (
          <li key={item.ghsaId} className="space-y-1 break-words py-2.5 first:pt-0">
            <div className="flex flex-wrap items-center gap-2">
              {href?.startsWith('https:') ? (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-semibold text-fg transition-colors hover:text-accent"
                >
                  {id}
                </a>
              ) : (
                <span className="text-sm font-semibold text-fg">{id}</span>
              )}
              {matcher.advisory(item) && <RelatedBadge />}
              <span className="text-xs font-medium text-fg-muted">{item.severity}</span>
              {item.cvss !== undefined && <span className="text-xs text-fg-subtle">CVSS {item.cvss}</span>}
              {item.epss !== undefined && <span className="text-xs text-fg-subtle">EPSS {(item.epss * 100).toFixed(1)}%</span>}
              {item.kev && (
                <span className="rounded border border-danger/40 bg-danger-muted px-1.5 py-0.5 text-xs font-medium text-danger">
                  悪用確認済み
                </span>
              )}
            </div>
            <p className="text-xs leading-relaxed text-fg-muted">{item.summary}</p>
            <PackageList packages={packages.slice(0, PACKAGE_INITIAL_COUNT)} matcher={matcher} />
            {rest.length > 0 && (
              <details>
                <summary className="cursor-pointer text-xs text-fg-muted hover:text-fg">他 {rest.length} パッケージ</summary>
                <PackageList packages={rest} matcher={matcher} />
              </details>
            )}
          </li>
        );
      })}
    </ul>
  );
}

interface Props {
  items: readonly Advisory[] | undefined;
  matcher?: StackMatcher;
  onlyRelated?: boolean;
}

export function AdvisoryPanel({ items, matcher = NO_STACK_MATCHER, onlyRelated = false }: Props) {
  const sorted = arrangeRelated([...(items ?? [])].sort(compareAdvisories), matcher.advisory, onlyRelated);
  const rest = sorted.slice(ADVISORY_INITIAL_COUNT);
  return (
    <Card title="セキュリティアップデート">
      {items === undefined ? (
        <EmptyState title="セキュリティアップデートの情報を取得できません" description="次回の収集後に表示される場合があります" />
      ) : items.length === 0 ? (
        <EmptyState title={`直近${ADVISORY_RECENT_DAYS}日に公開された重大な脆弱性はありません`} />
      ) : sorted.length === 0 ? (
        <EmptyState title="使用技術に関係する項目はありません" />
      ) : (
        <>
          <AdvisoryList items={sorted.slice(0, ADVISORY_INITIAL_COUNT)} matcher={matcher} />
          {rest.length > 0 && (
            <details className="mt-2">
              <summary className="cursor-pointer text-sm text-fg-muted hover:text-fg">他 {rest.length} 件</summary>
              <div className="mt-3">
                <AdvisoryList items={rest} matcher={matcher} />
              </div>
            </details>
          )}
        </>
      )}
    </Card>
  );
}
