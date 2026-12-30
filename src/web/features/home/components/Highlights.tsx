import { Link } from '@tanstack/react-router';
import { type ReactNode, useMemo } from 'react';
import { CompositeRiskSchema, EventsFileSchema } from '../../../../shared/schema/econ';
import { ArticlesFileSchema } from '../../../../shared/schema/tech';
import { useSourceQuery } from '../../../composables/useSourceQuery';
import { Card } from '../../../ui/Card';
import { safeHref } from '../../../ui/safeHref';
import { DeltaBadge } from '../../econ/components/DeltaBadge';
import { riskLevelConfig } from '../../econ/logic/riskColors';
import { showsMarketData } from '../../stock/logic/visibility';
import { useAdvisories } from '../../tech/composables/useAdvisories';
import { useEol } from '../../tech/composables/useEol';
import { useKev } from '../../tech/composables/useKev';
import { useTechStack } from '../../tech/composables/useTechStack';
import { eolStatus } from '../../tech/logic/eol';
import { arrangeRelated } from '../../tech/logic/stack';
import { useNewItems } from '../composables/useNewItems';
import { HIGHLIGHT_LIMIT, nearEol, nearEvents, recentKev, topAdvisories, topSecurityArticles } from '../logic/highlights';
import { SourceWarnings } from './SourceWarnings';

const LINK_CLASS = 'transition-colors hover:text-accent';
const MORE_CLASS = 'text-xs text-fg-muted hover:text-fg';

interface BlockProps<T> {
  title: string;
  className?: string;
  query: { data: T | undefined; isError: boolean };
  more: ReactNode;
  children: (data: T) => ReactNode;
}

function Block<T>({ title, className = '', query, more, children }: BlockProps<T>) {
  return (
    <section aria-label={title} className={`min-w-0 space-y-1.5 ${className}`}>
      <header className="flex items-baseline justify-between gap-2">
        <h3 className="text-xs font-medium text-fg-muted">{title}</h3>
        {more}
      </header>
      {query.data !== undefined ? (
        children(query.data)
      ) : (
        <p className="text-sm text-fg-subtle">{query.isError ? '取得できませんでした' : '読み込み中…'}</p>
      )}
    </section>
  );
}

function ExternalLink({ url, children }: { url: string; children: ReactNode }) {
  const href = safeHref(url);
  if (href === null) return <>{children}</>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
      {children}
    </a>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-fg-subtle">{children}</p>;
}

function NewBadge() {
  return <span className="mr-1.5 rounded bg-info-muted px-1.5 text-[10px] font-medium text-info">新着</span>;
}

function Rest({ total }: { total: number }) {
  if (total <= HIGHLIGHT_LIMIT) return null;
  return <p className="text-xs text-fg-subtle">他 {total - HIGHLIGHT_LIMIT} 件</p>;
}

// 公開サイトには composite-risk.json が無いので、取得ごと省くために分ける
function CompositeRiskBlock() {
  const risk = useSourceQuery('econ', 'composite-risk.json', CompositeRiskSchema);
  return (
    <Block
      title="経済の総合リスク"
      query={risk}
      more={
        <Link to="/econ" className={MORE_CLASS}>
          詳細を見る
        </Link>
      }
    >
      {(data) => {
        const config = riskLevelConfig[data.level] ?? riskLevelConfig.moderate!;
        return (
          <div className="flex flex-wrap items-baseline gap-2">
            <span className={`text-2xl font-bold ${config.color}`}>
              {Number.isFinite(data.compositeScore) ? data.compositeScore : '--'}
            </span>
            <span className="text-sm text-fg-subtle">/100</span>
            <span className={`rounded-full border px-2 py-0.5 text-xs font-bold ${config.borderColor} ${config.color}`}>
              {config.label}
            </span>
            <DeltaBadge delta={data.delta} />
          </div>
        );
      }}
    </Block>
  );
}

export function Highlights({ today = new Date() }: { today?: Date }) {
  const kev = useKev();
  const articles = useSourceQuery('tech', 'articles.json', ArticlesFileSchema);
  const eol = useEol();
  const events = useSourceQuery('econ', 'events.json', EventsFileSchema);
  const advisories = useAdvisories();
  const { matcher } = useTechStack();

  const ids = useMemo(
    () => ({
      advisories: advisories.data?.map((item) => item.ghsaId),
      kev: kev.data?.map((item) => item.cve),
      articles: articles.data?.map((item) => item.id),
    }),
    [advisories.data, kev.data, articles.data],
  );
  const isNew = useNewItems(ids);

  return (
    <Card title="今日の重要事項">
      <SourceWarnings />
      <div className="grid gap-4 sm:grid-cols-2">
        <Block
          title={matcher.registered ? '使用技術に関係するセキュリティアップデート' : 'critical のセキュリティアップデート'}
          className="sm:col-span-2"
          query={advisories}
          more={
            <Link to="/tech" search={matcher.registered ? { mine: true } : {}} className={MORE_CLASS}>
              {matcher.registered ? 'アップデートを見る' : '使用技術を登録'}
            </Link>
          }
        >
          {(data) => {
            const items = topAdvisories(data, matcher);
            if (items.length === 0) return <Empty>該当するアップデートはありません</Empty>;
            return (
              <>
                <ul className="space-y-1 text-sm">
                  {items.slice(0, HIGHLIGHT_LIMIT).map((item) => {
                    const pkg = arrangeRelated(item.packages, matcher.pkg)[0];
                    return (
                      <li key={item.ghsaId} className="break-all">
                        {isNew('advisories', item.ghsaId) && <NewBadge />}
                        <span className="font-medium text-fg">
                          <ExternalLink url={item.url}>{item.cve ?? item.ghsaId}</ExternalLink>
                        </span>
                        <span className="ml-2 text-xs text-fg-muted">
                          {item.severity}
                          {item.kev && '・悪用確認済み'}
                          {pkg && ` ${pkg.name} ${pkg.range} → ${pkg.patched ?? '修正版なし'}`}
                        </span>
                      </li>
                    );
                  })}
                </ul>
                <Rest total={items.length} />
              </>
            );
          }}
        </Block>
        <Block
          title="直近7日に追加された KEV"
          query={kev}
          more={
            <Link to="/tech" className={MORE_CLASS}>
              KEV を見る
            </Link>
          }
        >
          {(data) => {
            const items = recentKev(data, today);
            if (items.length === 0) return <Empty>追加はありません</Empty>;
            return (
              <>
                <ul className="space-y-1 text-sm">
                  {items.slice(0, HIGHLIGHT_LIMIT).map((item) => (
                    <li key={item.cve} className="truncate">
                      {isNew('kev', item.cve) && <NewBadge />}
                      <span className="font-medium text-fg">
                        <ExternalLink url={`https://nvd.nist.gov/vuln/detail/${encodeURIComponent(item.cve)}`}>
                          {item.cve}
                        </ExternalLink>
                      </span>
                      <span className="ml-2 text-xs text-fg-muted">
                        {item.vendor} {item.product}
                      </span>
                    </li>
                  ))}
                </ul>
                <Rest total={items.length} />
              </>
            );
          }}
        </Block>
        <Block
          title="直近7日の重要度が高い security 記事"
          query={articles}
          more={
            <Link to="/tech" search={{ importance: '高' }} className={MORE_CLASS}>
              記事を見る
            </Link>
          }
        >
          {(data) => {
            const items = topSecurityArticles(data, today);
            if (items.length === 0) return <Empty>該当する記事はありません</Empty>;
            return (
              <ul className="space-y-1 text-sm">
                {items.map((item) => (
                  <li key={item.id} className="line-clamp-2 break-words text-fg">
                    {isNew('articles', item.id) && <NewBadge />}
                    <ExternalLink url={item.originalUrl}>{item.originalTitle}</ExternalLink>
                  </li>
                ))}
              </ul>
            );
          }}
        </Block>
        <Block
          title="90日以内の EOL"
          query={eol}
          more={
            <Link to="/tech" className={MORE_CLASS}>
              EOL を見る
            </Link>
          }
        >
          {(data) => {
            const items = nearEol(data, today);
            if (items.length === 0) return <Empty>該当する版はありません</Empty>;
            return (
              <>
                <ul className="space-y-1 text-sm">
                  {items.slice(0, HIGHLIGHT_LIMIT).map((item) => (
                    <li key={`${item.product}-${item.cycle}`} className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-fg">
                        {item.product} {item.cycle}
                      </span>
                      <span className="shrink-0 text-xs text-fg-muted">{eolStatus(item.daysLeft).label}</span>
                    </li>
                  ))}
                </ul>
                <Rest total={items.length} />
              </>
            );
          }}
        </Block>
        <Block
          title="7日以内の経済予定"
          query={events}
          more={
            <Link to="/econ" className={MORE_CLASS}>
              予定を見る
            </Link>
          }
        >
          {(data) => {
            const items = nearEvents(data, today);
            if (items.length === 0) return <Empty>予定はありません</Empty>;
            return (
              <>
                <ul className="space-y-1 text-sm">
                  {items.slice(0, HIGHLIGHT_LIMIT).map(({ event, days }) => (
                    <li key={`${event.date}-${event.titleJa}`} className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-fg">{event.titleJa}</span>
                      <span className="shrink-0 text-xs text-fg-muted">
                        {days === 0 ? '今日' : days === 1 ? '明日' : `${days}日後`}
                      </span>
                    </li>
                  ))}
                </ul>
                <Rest total={items.length} />
              </>
            );
          }}
        </Block>
        {showsMarketData() && <CompositeRiskBlock />}
      </div>
    </Card>
  );
}
