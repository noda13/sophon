import type { LatestStatus } from '../composables/useRanking';
import { t } from '../logic/i18n';

function quotedRange(from: string | null, to: string | null): string {
  if (!from || !to) return t('latestDateUnknown');
  return from === to ? from : `${from}〜${to}`;
}

export function PriceDateNote({
  priceDate,
  latest,
  latestFailed,
}: {
  priceDate: string | null;
  latest?: LatestStatus | null;
  latestFailed?: boolean;
}) {
  if (!priceDate) return null;
  return (
    <div className="text-sm text-fg-muted">
      <p>{`${t('priceBaseDate')} ${priceDate}`}</p>
      {latestFailed && <p role="status">{t('latestFailed')}</p>}
      {latest?.stale === true && <p role="status">{t('latestStale')}</p>}
      {latest?.stale === false && (
        <>
          <p>{`${t('latestPriceDate')} ${quotedRange(latest.quotedFrom, latest.quotedTo)}（${latest.count} 銘柄）`}</p>
          <p className="text-xs">{t('latestScoreScope')}</p>
        </>
      )}
    </div>
  );
}
