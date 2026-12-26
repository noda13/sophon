import type { Article } from '../../../../shared/schema/tech';
import { safeHref } from '../../../ui/safeHref';
import { CategoryBadge } from './CategoryBadge';
import { ImportanceBadge } from './ImportanceBadge';
import { RelatedBadge } from './RelatedBadge';

function formatPublishedAt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '---';
  return d.toLocaleString('ja-JP', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export function ArticleCard({ article, related = false }: { article: Article; related?: boolean }) {
  const href = safeHref(article.originalUrl);
  return (
    <article className="rounded-lg border border-border bg-surface-raised p-4 transition-colors hover:border-border-strong">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <ImportanceBadge importance={article.importance} />
        {related && <RelatedBadge />}
        <span className="rounded border border-border bg-surface-overlay px-2 py-0.5 text-xs text-fg-muted">
          {article.source}
        </span>
        <time dateTime={article.publishedAt} className="ml-auto text-xs text-fg-subtle">
          {formatPublishedAt(article.publishedAt)}
        </time>
      </div>
      <h3 className="mb-1.5 break-words text-sm font-semibold leading-snug text-fg">
        {href === null ? (
          article.originalTitle
        ) : (
          <a href={href} target="_blank" rel="noopener noreferrer" className="transition-colors hover:text-accent">
            {article.originalTitle}
          </a>
        )}
      </h3>
      <p className="mb-3 break-words text-xs leading-relaxed text-fg-muted">{article.summaryJa}</p>
      <div className="flex flex-wrap items-center gap-2">
        <CategoryBadge category={article.category} />
        {article.kev && (
          <span className="rounded border border-danger/40 bg-danger-muted px-2 py-0.5 text-xs font-medium text-danger">
            悪用確認済み
          </span>
        )}
        {article.cves?.map((cve) => (
          <span key={cve} className="rounded border border-border bg-surface-overlay px-2 py-0.5 text-xs text-fg-muted">
            {cve}
          </span>
        ))}
      </div>
    </article>
  );
}
