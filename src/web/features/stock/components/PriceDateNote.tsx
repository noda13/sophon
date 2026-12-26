import { t } from '../logic/i18n';

export function PriceDateNote({ priceDate }: { priceDate: string | null }) {
  if (!priceDate) return null;
  return (
    <p className="text-sm text-fg-muted">
      {`${t('priceBaseDate')} ${priceDate}${t('priceDelayNote')}`}
    </p>
  );
}
