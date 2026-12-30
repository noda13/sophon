import { useMemo } from 'react';
import { EventsFileSchema, NewsFileSchema } from '../../../../shared/schema/econ';
import { AnyMetaSchema } from '../../../../shared/schema/meta';
import { useFreshness } from '../../../composables/useFreshness';
import { useSourceQuery } from '../../../composables/useSourceQuery';
import { Disclaimer } from '../../../ui/Disclaimer';
import { FreshnessBadge, toFreshnessBadgeProps } from '../../../ui/FreshnessBadge';
import { Loading } from '../../../ui/Loading';
import { EventCalendar } from '../components/EventCalendar';
import { NewsFeed } from '../components/NewsFeed';
import { STALE_AFTER_HOURS } from '../composables/useEconDashboard';
import { selectTopNews } from '../logic/dashboard';

// 公開サイト用。指標とそこから作るリスク評価は配信しないので、取得もしない
export function EconNewsPage() {
  const news = useSourceQuery('econ', 'news.json', NewsFileSchema);
  const events = useSourceQuery('econ', 'events.json', EventsFileSchema);
  const meta = useSourceQuery('econ', 'meta.json', AnyMetaSchema);
  const freshness = useFreshness(meta.data, { staleAfterHours: STALE_AFTER_HOURS });
  const topNews = useMemo(() => selectTopNews(news.data ?? []), [news.data]);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-fg">Econoguard</h1>
          <p className="text-xs text-fg-subtle">経済ニュースと今後の予定</p>
        </div>
        {meta.data && <FreshnessBadge {...toFreshnessBadgeProps(freshness)} />}
      </header>

      <Disclaimer />

      {freshness.health !== 'ok' && freshness.errors.length > 0 && (
        <ul className="space-y-1 text-xs text-fg-subtle">
          {freshness.errors.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      )}

      {news.isPending || events.isPending ? (
        <Loading />
      ) : (
        <>
          <EventCalendar events={events.data ?? []} isError={events.isError} />
          <NewsFeed articles={topNews} hasAnyNews={(news.data?.length ?? 0) > 0} isError={news.isError} />
        </>
      )}
    </div>
  );
}
